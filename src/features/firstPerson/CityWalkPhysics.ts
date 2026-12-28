import { cafeBoxes, shopSeats } from '../../simulation/cafe';
import RAPIER from '@dimforge/rapier3d-compat';
import { BUILDING_DEFS } from '../../content/buildings';
import { FURNITURE_DEFS } from '../../content/furniture';
import { decomposeOrthogonalPolygonToRects, getHouseFootprint } from '../../house/houseFootprint';
import {
  BALCONY_SLAB_THICKNESS_M,
  getBalconyGeometry,
  getStairGeometry,
  getUpperFloorElevationM,
  getUpperFloorSolidRects,
} from '../../house/houseLevels';
import { HOUSE_LIMITS } from '../../house/houseTypes';
import type { WorldGeometrySnapshot } from '../../workers/protocol';
import { getLandscapeWalkSurface } from '../../renderer/waterfrontEnhancements';
import { getFootprintSize, gridToWorldCenter, terrainClearance, MAP_CONFIG, type Landscape } from '../../world/mapConfig';
import {
  buildBalconyRailingSegments,
  buildHouseWallSegments,
  buildUpperFloorWallSegments,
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
  private landscape?: Landscape;
  private readonly capsuleHalfHeight = 0.52;
  private readonly capsuleRadius = 0.25;
  private readonly eyeOffset = 0.85; // ~1.62m standing eye height over ground / 1.80m over raised slab

  async init(geo: WorldGeometrySnapshot, spawnX: number, spawnZ: number, spawnGroundY = 0): Promise<void> {
    this.dispose();
    this.landscape = geo.landscape;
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
    // Allow smooth walking up/down residential staircases (~40-46°) without sliding backward!
    this.controller.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((54 * Math.PI) / 180);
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

  private createTiltedBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    yawRad: number,
    pitchZRad: number,
  ): void {
    if (!this.world) return;
    // Compose Ry(yawRad) * Rz(pitchZRad) quaternion so local +X inclines cleanly upward along climb direction!
    const hyaw = yawRad * 0.5;
    const hpitch = pitchZRad * 0.5;
    const cy1 = Math.cos(hyaw);
    const sy1 = Math.sin(hyaw);
    const cz2 = Math.cos(hpitch);
    const sz2 = Math.sin(hpitch);
    // q = (0, sy1, 0, cy1) * (0, 0, sz2, cz2)
    const q = {
      x: sy1 * sz2,
      y: sy1 * cz2,
      z: cy1 * sz2,
      w: cy1 * cz2,
    };
    const rbDesc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation(q);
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
      // Enhanced landscape tiles: walkable deck/paver top surface + solid obstacle boxes (SSOT with renderer!)
      const walkSurface = getLandscapeWalkSurface(b.defId, b.gx * 73 + b.gz * 31);
      if (walkSurface) {
        const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
        const surfaceY = walkSurface.surfaceY;
        this.createRotatedBox(cx, surfaceY * 0.5, cz, 4.0, surfaceY * 0.5, 4.0, yawRad);
        for (const ob of walkSurface.obstacles) {
          const pos = houseLocalToWorld(ob.cx, ob.cz, cx, cz, yawRad);
          const h = Math.max(0.12, ob.height);
          this.createRotatedBox(pos.x, surfaceY + h * 0.5, pos.z, ob.hx, h * 0.5, ob.hz, yawRad);
        }
        continue;
      }
      if (
        def.id === 'park_small' ||
        def.id === 'plaza_fountain' ||
        def.id === 'decor_tree' ||
        def.id === 'civic_sports' ||
        def.id === 'transit_stop'
      ) {
        continue;
      }

      if (b.defId === 'shop_cafe') {
        const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
        const block = (x:number,z:number,w:number,d:number,h:number) => {
          const pos = houseLocalToWorld(x,z,cx,cz,yawRad);
          this.createRotatedBox(pos.x,h/2,pos.z,w/2,h/2,d/2,yawRad);
        };
        for (const [x,z,w,d] of cafeBoxes) block(x,z,w,d,z === -1.9 ? 1.1 : 3.6);
        for (const seat of shopSeats(b)) {
          if (seat.x < seat.tableX) block(seat.tableX,seat.z,1.85,0.85,0.85);
        }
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

          // Optional 2nd story: holed slab, smooth inclined stair ramp, walls (with balcony door gap), balconies & railings (`02-13`)
          if (design.upperFloor) {
            const upperYLocal = getUpperFloorElevationM(design);
            const upperTopY = slabH + upperYLocal;
            const upperSlabT = HOUSE_LIMITS.upperFloorSlabThicknessM;

            // Holed upper-floor slab colliders (exact same disjoint rects as 3D mesh!)
            const upperRects = getUpperFloorSolidRects(design);
            for (const ur of upperRects) {
              const ucx = (ur.x0 + ur.x1) * 0.5;
              const ucz = (ur.z0 + ur.z1) * 0.5;
              const wPos = houseLocalToWorld(ucx, ucz, cx, cz, yawRad);
              this.createRotatedBox(
                wPos.x,
                upperTopY - upperSlabT * 0.5,
                wPos.z,
                Math.max(0.05, (ur.x1 - ur.x0) * 0.5),
                upperSlabT * 0.5,
                Math.max(0.05, (ur.z1 - ur.z0) * 0.5),
                yawRad,
              );
            }

            // Smooth inclined staircase ramps + low side guardrails (zero step-snagging!)
            for (const st of design.stairs ?? []) {
              const g = getStairGeometry(design, st);
              const rampLen = Math.hypot(st.runLengthM, g.totalRiseM);
              const rampThick = 0.16;
              // Offset center slightly downward along surface normal so ramp TOP matches exact stair line (0 -> totalRiseM)
              const nxSlope = -Math.sin(g.slopeAngleRad);
              const nySlope = Math.cos(g.slopeAngleRad);
              const lcx = g.centerX - g.ux * nxSlope * (rampThick * 0.5);
              const lcz = g.centerZ - g.uz * nxSlope * (rampThick * 0.5);
              const lcy = slabH + g.totalRiseM * 0.5 - nySlope * (rampThick * 0.5);
              const wPos = houseLocalToWorld(lcx, lcz, cx, cz, yawRad);
              // Yaw aligning local +X with climb direction `(g.ux, g.uz)` in world XZ
              const climbYaw = yawRad - Math.atan2(g.uz, g.ux);
              this.createTiltedBox(
                wPos.x,
                lcy,
                wPos.z,
                rampLen * 0.5 + 0.08,
                rampThick * 0.5,
                st.widthM * 0.5 + 0.04,
                climbYaw,
                g.slopeAngleRad,
              );
              // Low edge guide rails along both stair flanks so the player cannot step off sideways
              const railHalfW = st.widthM * 0.5 + 0.07;
              for (const side of [-1, 1]) {
                const rcx = g.centerX + g.rx * side * railHalfW;
                const rcz = g.centerZ + g.rz * side * railHalfW;
                const rPos = houseLocalToWorld(rcx, rcz, cx, cz, yawRad);
                this.createTiltedBox(
                  rPos.x,
                  slabH + g.totalRiseM * 0.5 + 0.45,
                  rPos.z,
                  rampLen * 0.5,
                  0.52,
                  0.06,
                  climbYaw,
                  g.slopeAngleRad,
                );
              }
            }

            // Upper-floor exterior walls (with balcony door gaps open) & interior partitions
            for (const seg of buildUpperFloorWallSegments(design)) {
              const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
              if (len < 0.06) continue;
              const lcx = (seg.x1 + seg.x2) * 0.5;
              const lcz = (seg.z1 + seg.z2) * 0.5;
              const wPos = houseLocalToWorld(lcx, lcz, cx, cz, yawRad);
              const segLocalYaw = -Math.atan2(seg.z2 - seg.z1, seg.x2 - seg.x1);
              this.createRotatedBox(
                wPos.x,
                upperTopY + seg.height * 0.5,
                wPos.z,
                len * 0.5,
                seg.height * 0.5,
                seg.thickness * 0.5,
                yawRad + segLocalYaw,
              );
            }

            // Upper-floor solid furniture
            for (const item of design.upperFloor.furniture) {
              const fDef = FURNITURE_DEFS[item.defId];
              if (fDef.walkable || fDef.wallMounted) continue;
              const wPos = houseLocalToWorld(item.x, item.z, cx, cz, yawRad);
              const itemYaw = (item.rotDeg * Math.PI) / 180;
              const colH = Math.max(0.38, Math.min(2.2, fDef.heightM));
              this.createRotatedBox(
                wPos.x,
                upperTopY + colH * 0.5,
                wPos.z,
                fDef.widthM * 0.5,
                colH * 0.5,
                fDef.depthM * 0.5,
                yawRad + itemYaw,
              );
            }

            // Balcony decks & continuous 3-sided railings (player cannot fall off!)
            for (const balc of design.balconies ?? []) {
              const bg = getBalconyGeometry(design, balc);
              if (!bg) continue;
              const dcx = (bg.deckRect.x0 + bg.deckRect.x1) * 0.5;
              const dcz = (bg.deckRect.z0 + bg.deckRect.z1) * 0.5;
              const wPos = houseLocalToWorld(dcx, dcz, cx, cz, yawRad);
              this.createRotatedBox(
                wPos.x,
                upperTopY - BALCONY_SLAB_THICKNESS_M * 0.5,
                wPos.z,
                (bg.deckRect.x1 - bg.deckRect.x0) * 0.5 + 0.04,
                BALCONY_SLAB_THICKNESS_M * 0.5,
                (bg.deckRect.z1 - bg.deckRect.z0) * 0.5 + 0.04,
                yawRad,
              );
            }
            for (const rseg of buildBalconyRailingSegments(design)) {
              const len = Math.hypot(rseg.x2 - rseg.x1, rseg.z2 - rseg.z1);
              if (len < 0.06) continue;
              const lcx = (rseg.x1 + rseg.x2) * 0.5;
              const lcz = (rseg.z1 + rseg.z2) * 0.5;
              const wPos = houseLocalToWorld(lcx, lcz, cx, cz, yawRad);
              const segLocalYaw = -Math.atan2(rseg.z2 - rseg.z1, rseg.x2 - rseg.x1);
              this.createRotatedBox(
                wPos.x,
                upperTopY + rseg.height * 0.5,
                wPos.z,
                len * 0.5 + 0.06,
                rseg.height * 0.5,
                rseg.thickness * 0.5,
                yawRad + segLocalYaw,
              );
            }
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
    // The valley floor collider extends below the lake. Stop at the sand,
    // sliding along the shore instead of letting a walker hover over water.
    const pos = this.body.translation();
    const shore = (x: number, z: number) => terrainClearance(x, z, this.landscape);
    if (shore(pos.x + dx, pos.z + dz) < 1.5) {
      if (shore(pos.x + dx, pos.z) < 1.5) dx = 0;
      if (shore(pos.x + dx, pos.z + dz) < 1.5) dz = 0;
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
