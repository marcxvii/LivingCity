import RAPIER from '@dimforge/rapier3d-compat';
import { BUILDING_DEFS } from '../../content/buildings';
import type { WorldGeometrySnapshot } from '../../workers/protocol';
import { getFootprintSize, gridToWorldCenter, MAP_CONFIG } from '../../world/mapConfig';

/**
 * Rapier 3D collision world generated dynamically from the player's actual Living City layout.
 * Used when entering street-level First-Person Exploration Mode!
 */
export class CityWalkPhysics {
  private world: RAPIER.World | null = null;
  private controller: RAPIER.KinematicCharacterController | null = null;
  private body: RAPIER.RigidBody | null = null;
  private collider: RAPIER.Collider | null = null;
  private ready = false;
  private vy = 0;
  private grounded = true;
  private readonly eyeOffset = 0.85; // ~1.7m eye height

  async init(geo: WorldGeometrySnapshot, spawnX: number, spawnZ: number): Promise<void> {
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

    // Solid colliders for every non-park/non-plaza/non-tree building!
    for (const b of geo.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.id === 'park_small' || def.id === 'plaza_fountain' || def.id === 'decor_tree' || def.id === 'civic_sports' || def.id === 'transit_stop') {
        continue;
      }
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
      const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
      const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
      const pad = def.id === 'landmark_cathedral' ? 1.0 : 0.86;
      const yawRad = b.yawDeg !== undefined ? (b.yawDeg * Math.PI) / 180 : b.rotation * (Math.PI * 0.5);
      const rbDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(cx, 6, cz)
        .setRotation({ x: 0, y: Math.sin(yawRad * 0.5), z: 0, w: Math.cos(yawRad * 0.5) });
      const rb = this.world.createRigidBody(rbDesc);
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(w * MAP_CONFIG.cellSize * 0.5 * pad, 6, d * MAP_CONFIG.cellSize * 0.5 * pad),
        rb,
      );
    }

    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawnX, 1.05, spawnZ),
    );
    this.collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.28), this.body);
    this.controller = this.world.createCharacterController(0.05);
    this.controller.enableSnapToGround(0.35);
    this.ready = true;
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
    const ny = Math.max(0.85, t.y + corr.y);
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
