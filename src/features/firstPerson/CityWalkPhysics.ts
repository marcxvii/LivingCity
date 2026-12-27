import RAPIER from '@dimforge/rapier3d-compat';
import { BUILDING_DEFS } from '../../content/buildings';
import { FURNITURE_DEFS } from '../../content/furniture';
import { decomposeOrthogonalPolygonToRects, getHouseFootprint } from '../../house/houseFootprint';
import { HOUSE_LIMITS } from '../../house/houseTypes';
import type { WorldGeometrySnapshot } from '../../workers/protocol';
import { getFootprintSize, gridToWorldCenter, MAP_CONFIG } from '../../world/mapConfig';
import {
  buildHouseWallSegments,
  getBuildingCenterAndYaw,
  getWalkableHouseDesign,
  houseLocalToWorld,
  isWalkableHouse,
} from './houseWalkGeometry';

/**
 * Rapier 3D collision world generated dynamically from the player's actual Living City layout.
 * Walkable custom/edited houses generate hollow exterior walls with open front doorways,
 * interior partition walls with open room doorways, raised floor slabs, and solid furniture OBBs
 * so the player can walk straight from the street into their own decorated home!
 */
export class CityWalkPhysics {
  private world: RAPIER.World | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private staticBodies: RAPIER.RigidBody[] = [];
  private ready = false;
  private vy = 0;
  private grounded = true;
  private readonly capsuleHalfHeight = 0.52;
  private readonly capsuleRadius = 0.25;
  private readonly eyeOffset = 0.85; // ~1.62m standing eye height over ground / 1.80m over raised slab

  async init(geo: WorldGeometrySnapshot, spawnX: number, spawnZ: number, spawnGroundY = 0): Promise<void> {
    this.dispose();
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Flat playable valley floor
    const floorBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(260, 0.5, 260), floorBody);

    // Map border walls (gentle containment inside the river valley)
    for (const [cx, cz, wx, wz] of [
      [-252, 0, 4, 512],
      [252, 0, 4, 512],
      [0, -252, 512, 4],
      [0, 252, 512, 4],
    ] as Array<[number, number, number, number]>) {
      const wb = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, 3, cz));
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(wx * 0.5, 4, wz * 0.5), wb);
    }

    this.buildStaticBuildingColliders(geo);

    const spawnBodyY = spawnGroundY + this.capsuleHalfHeight + this.capsuleRadius + 0.04;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawnX, spawnBodyY, spawnZ),
    );
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.capsuleHalfHeight, this.capsuleRadius),
      this.body,
    );
    this.controller = this.world.createCharacterController(0.03);
    this.controller.enableSnapToGround(0.35);
    this.controller.enableAutostep(0.34, 0.22, true);
    this.ready = true;
  }

  private clearStaticBuildingColliders(): void {
    if (!this.world) return;
    for (const rb of this.staticBodies) {
      try {
        this.world.removeRigidBody(rb);
      } catch {
        // ignore if already removed
      }
    }
    this.staticBodies = [];
  }

  private createRotatedBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    yawRad: number,
  ): void {
    if (!this.world) return;
    const rbDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(yawRad * 0.5), z: 0, w: Math.cos(yawRad * 0.5) });
    const rb = this.world.createRigidBody(rbDesc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(Math.max(0.02, hx), Math.max(0.02, hy), Math.max(0.02, hz)),
      rb,
    );
    this.staticBodies.push(rb);
  }

  private buildStaticBuildingColliders(geo: WorldGeometrySnapshot): void {
    if (!this.world) return;
    this.clearStaticBuildingColliders();

    for (const b of geo.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (
        def.id === 'park_small' ||
        def.id === 'plaza_fountain' ||
        def.id === 'decor_tree' ||
        def.id === 'plaza_paver' ||
        def.id === 'garden_bed' ||
        def.id === 'waterfront_deck' ||
        def.id === 'courtyard_hedge' ||
        def.id === 'civic_sports' ||
        def.id === 'transit_stop'
      ) {
        continue;
      }

      if (isWalkableHouse(b)) {
        const design = getWalkableHouseDesign(b);
        if (design) {
          const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
          const slabH = HOUSE_LIMITS.floorSlabHeightM;

          // Raised interior floor slabs matching the exact orthogonal polygon (zero floor over concave courtyards!)
          const floorRects = decomposeOrthogonalPolygonToRects(getHouseFootprint(design));
          for (const fr of floorRects) {
            const fcx = (fr.x0 + fr.x1) * 0.5;
            const fcz = (fr.z0 + fr.z1) * 0.5;
            const wPos = houseLocalToWorld(fcx, fcz, cx, cz, yawRad);
            this.createRotatedBox(
              wPos.x,
              slabH * 0.5,
              wPos.z,
              (fr.x1 - fr.x0) * 0.5 + 0.08,
              slabH * 0.5,
              (fr.z1 - fr.z0) * 0.5 + 0.08,
              yawRad,
            );
          }

          // Hollow exterior walls (front door gap left open) + interior partitions (room doors open)
          const wallSegs = buildHouseWallSegments(design);
          for (const seg of wallSegs) {
            const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
            if (len < 0.06) continue;
            const lcx = (seg.x1 + seg.x2) * 0.5;
            const lcz = (seg.z1 + seg.z2) * 0.5;
            const wPos = houseLocalToWorld(lcx, lcz, cx, cz, yawRad);
            // Local segment angle in Three.js Y-up (`rotation.y = -atan2(dz, dx)` + house yaw)
            const segLocalYaw = -Math.atan2(seg.z2 - seg.z1, seg.x2 - seg.x1);
            this.createRotatedBox(
              wPos.x,
              slabH + seg.height * 0.5,
              wPos.z,
              len * 0.5,
              seg.height * 0.5,
              seg.thickness * 0.5,
              yawRad + segLocalYaw,
            );
          }

          // Solid furniture OBB colliders (walkable rugs and wall-mounted paintings skipped)
          for (const item of design.furniture) {
            const fDef = FURNITURE_DEFS[item.defId];
            if (fDef.walkable || fDef.wallMounted) continue;
            const wPos = houseLocalToWorld(item.x, item.z, cx, cz, yawRad);
            const itemYaw = (item.rotDeg * Math.PI) / 180;
            const colH = Math.max(0.38, Math.min(2.2, fDef.heightM));
            this.createRotatedBox(
              wPos.x,
              slabH + colH * 0.5,
              wPos.z,
              fDef.widthM * 0.5,
              colH * 0.5,
              fDef.depthM * 0.5,
              yawRad + itemYaw,
            );
          }
          continue;
        }
      }

      // Solid outer collider for non-enterable buildings (shops, towers, unedited prefabs, cathedral shell)
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
      const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
      const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
      const pad = def.id === 'landmark_cathedral' ? 1.0 : 0.86;
      const yawRad = b.yawDeg !== undefined ? (b.yawDeg * Math.PI) / 180 : b.rotation * (Math.PI * 0.5);
      this.createRotatedBox(cx, 6, cz, w * MAP_CONFIG.cellSize * 0.5 * pad, 6, d * MAP_CONFIG.cellSize * 0.5 * pad, yawRad);
    }
  }

  /** Rebuild building & interior colliders in-place after moving, editing, or loading a save. */
  syncGeometry(geo: WorldGeometrySnapshot): void {
    if (!this.ready || !this.world) return;
    this.buildStaticBuildingColliders(geo);
    this.world.step();
  }

  /** Teleport the walking capsule cleanly (e.g. stepping through doorway or relocating after house move). */
  teleport(x: number, z: number, groundY = 0): void {
    if (!this.ready || !this.body || !this.world) return;
    const bodyY = groundY + this.capsuleHalfHeight + this.capsuleRadius + 0.03;
    this.body.setTranslation({ x, y: bodyY, z }, true);
    this.body.setNextKinematicTranslation({ x, y: bodyY, z });
    this.vy = 0;
    this.grounded = true;
    this.controller?.enableSnapToGround(0.35);
    this.world.step();
  }

  getStaticColliderCount(): number {
    return this.staticBodies.length;
  }

  jump(): void {
    if (this.grounded) {
      this.vy = 6.2;
      this.grounded = false;
      this.controller?.disableSnapToGround();
    }
  }

  move(dx: number, dz: number, dt: number): { x: number; y: number; z: number } {
    if (!this.ready || !this.world || !this.controller || !this.body || !this.collider) {
      return { x: -72, y: 1.85, z: -4 };
    }
    const stepDt = Math.min(dt, 0.05);
    if (!this.grounded) {
      this.vy = Math.max(-20, this.vy - 18.0 * stepDt);
    } else {
      this.vy = -1.5;
    }
    this.controller.computeColliderMovement(this.collider, { x: dx, y: this.vy * stepDt, z: dz });
    const corr = this.controller.computedMovement();
    const t = this.body.translation();
    const nx = t.x + corr.x;
    const ny = Math.max(0.77, t.y + corr.y);
    const nz = t.z + corr.z;
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.world.step();

    this.grounded = this.controller.computedGrounded() && this.vy <= 0.1;
    if (this.grounded) {
      this.vy = 0;
      this.controller.enableSnapToGround(0.35);
    }
    return { x: nx, y: ny + this.eyeOffset, z: nz };
  }

  dispose(): void {
    this.staticBodies = [];
    if (this.world) {
      try {
        this.world.free();
      } catch {
        // ignore
      }
    }
    this.world = null;
    this.controller = null;
    this.body = null;
    this.collider = null;
    this.ready = false;
  }
}
