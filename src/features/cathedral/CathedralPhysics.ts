import RAPIER from '@dimforge/rapier3d-compat';

export interface CathedralMoveResult {
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  landed: boolean;
}

/**
 * Rapier 3D collision world for Cathedral of Sacred Light (Three.js Y-up coords).
 * Matches Blender build_cathedral_full.py dimensions exactly (Blender Y -> -Z, Blender Z -> +Y).
 */
export class CathedralPhysics {
  private world!: RAPIER.World;
  private controller!: RAPIER.KinematicCharacterController;
  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private ready = false;

  private readonly capsuleHalfH = 0.56;
  private readonly capsuleR = 0.24;
  private readonly eyeOffset = 0.80; // eye ~1.60m above feet
  private readonly gravity = 18.5;
  private readonly jumpSpeed = 6.4; // ~1.1m crisp jump arc
  private vy = 0;
  private wasGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;

  async init(spawnX: number, spawnEyeY: number, spawnZ: number): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    const zNave = 1.4;
    const zSanc = 2.8;

    // 1. Forecourt Plaza slab (Y top = 0.0)
    this.addBox(0, -0.35, 3.0, 108.0, 0.70, 172.0);
    // Plaza low outer walls (keep player inside scenic forecourt)
    this.addBox(-34.0, 0.8, 52.0, 0.9, 2.2, 62.0);
    this.addBox(34.0, 0.8, 52.0, 0.9, 2.2, 62.0);
    this.addBox(0.0, 0.8, 82.0, 72.0, 2.2, 1.0);
    // Plaza mirror reflecting pool curbs (Blender X=±13.5, Y=-50 -> Three Z=+50)
    this.addBox(-13.5, 0.25, 50.0, 10.4, 0.6, 22.2);
    this.addBox(13.5, 0.25, 50.0, 10.4, 0.6, 22.2);
    // Plaza plinth obelisks
    this.addCylinder(-25.0, 1.1, 42.0, 1.9, 2.2);
    this.addCylinder(25.0, 1.1, 42.0, 1.9, 2.2);

    // 2. Cathedral podium interior floor (Y top = 1.4m; Z: -48..+24)
    this.addBox(0, zNave * 0.5, -12.0, 48.0, zNave, 72.0);
    // Grand Entrance Steps (7 smooth slabs rising evenly from Z=+30.16, Y=0 to Z=+24.0, Y=1.4m)
    for (let st = 0; st < 7; st++) {
      const topY = (st + 1) * 0.2;
      const depth = 6.16 - st * 0.88;
      const zFront = 30.16 - st * 0.88;
      this.addBox(0, topY * 0.5, zFront - depth * 0.5, 34.0 - st * 0.2, topY, depth);
    }

    // 3. Raised Sanctuary Floor (Y top = 2.8m; Blender Y=46..65 -> Three Z=-65..-46)
    this.addBox(0, zSanc * 0.5, -55.5, 28.0, zSanc, 19.0);
    // Sweeping twin processional stairs (Blender X=±4.6, Y=41.8..46.84 -> Three Z=-46.84..-41.8)
    for (const s of [-1, 1]) {
      for (let st = 0; st < 7; st++) {
        const topY = zNave + (st + 1) * 0.2;
        const depth = 5.04 - st * 0.72;
        const zFront = -41.8 - st * 0.72;
        this.addBox(s * 4.6, topY * 0.5, zFront - depth * 0.5, 4.2, topY, depth);
      }
    }
    // Central altar railing ledge blocking between twin stairs
    this.addBox(0, zNave + 1.0, -44.2, 5.0, 2.0, 4.8);
    // Altar table + Angel sculpture plinth
    this.addBox(0, zSanc + 0.6, -50.8, 4.2, 1.4, 1.8);
    this.addCylinder(0, zSanc + 2.5, -55.2, 2.0, 5.0);

    // 4. Exterior West Facade Walls (Blender Y=-24 -> Three Z=+23.1..+24.2) with WIDE OPEN central portal!
    this.addBox(-11.2, zNave + 10.0, 23.1, 16.0, 22.0, 2.4); // left closed portal & tower pier
    this.addBox(11.2, zNave + 10.0, 23.1, 16.0, 22.0, 2.4);  // right closed portal & tower pier
    // Narthex side framing walls
    this.addBox(-8.2, zNave + 4.3, 19.5, 1.4, 10.0, 8.2);
    this.addBox(8.2, zNave + 4.3, 19.5, 1.4, 10.0, 8.2);
    // Side aisle outer walls (Blender X=±15.2, Y=-24..+32 -> Three Z=-32..+24)
    this.addBox(-15.2, zNave + 6.0, -4.0, 1.2, 14.0, 56.0);
    this.addBox(15.2, zNave + 6.0, -4.0, 1.2, 14.0, 56.0);
    // Transept end & side walls (Blender X=±24, Y=+32..+48 -> Three Z=-48..-32)
    this.addBox(-24.0, zNave + 6.0, -40.0, 1.4, 14.0, 17.0);
    this.addBox(24.0, zNave + 6.0, -40.0, 1.4, 14.0, 17.0);
    this.addBox(-16.0, zNave + 6.0, -32.0, 16.4, 14.0, 1.2);
    this.addBox(16.0, zNave + 6.0, -32.0, 16.4, 14.0, 1.2);
    this.addBox(-16.0, zNave + 6.0, -48.0, 16.4, 14.0, 1.2);
    this.addBox(16.0, zNave + 6.0, -48.0, 16.4, 14.0, 1.2);
    // Back polygonal apse rough enclosing curve wall
    for (let k = 0; k < 7; k++) {
      const a = ((k + 0.5) / 7) * Math.PI;
      const wx = Math.cos(a) * 13.6;
      const wz = -(50.0 + Math.sin(a) * 13.6);
      this.addBox(wx, zSanc + 4.0, wz, 7.0, 10.0, 1.4, -(a - Math.PI * 0.5));
    }

    // 5. Sagrada Tree Columns (6 bays * 2 sides + crossing piers!)
    for (let i = 0; i <= 6; i++) {
      const bz = -16.0 + i * 8.0; // Blender Y -> Three Z = -bz
      const tz = -bz;
      this.addCylinder(-8.0, zNave + 6.0, tz, 1.15, 12.0);
      this.addCylinder(8.0, zNave + 6.0, tz, 1.15, 12.0);
    }
    this.addCylinder(-8.0, zNave + 6.0, -48.0, 1.35, 12.0);
    this.addCylinder(8.0, zNave + 6.0, -48.0, 1.35, 12.0);

    // 6. Wrought-iron railings in middle nave bays (leaving bay 0 & bay 5 open to stroll into side aisles!)
    for (let i = 1; i <= 4; i++) {
      const tz = -(-16.0 + i * 8.0 + 4.0);
      this.addBox(-8.12, zNave + 0.6, tz, 0.25, 1.2, 5.4);
      this.addBox(8.12, zNave + 0.6, tz, 0.25, 1.2, 5.4);
    }

    // 7. Gothic Wooden Pews (exact match: bays 1..4, 2 rows per bay each side!)
    for (let i = 1; i <= 4; i++) {
      const by = -16.0 + i * 8.0;
      for (const subY of [by + 2.0, by + 5.8]) {
        const tz = -subY;
        for (const s of [-1, 1]) {
          this.addBox(s * 4.55, zNave + 0.65, tz, 4.3, 1.3, 0.72);
        }
      }
    }

    // 8. Votive Candle Stands
    for (const [bx, by] of [
      [-11.4, -8.5],
      [11.4, -8.5],
      [-11.4, 24.5],
      [11.4, 24.5],
    ] as Array<[number, number]>) {
      this.addBox(bx, zNave + 0.65, -by, 1.9, 1.3, 0.72);
    }

    const startCenterY = spawnEyeY - this.eyeOffset + 0.04;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawnX, startCenterY, spawnZ),
    );
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.capsuleHalfH, this.capsuleR),
      this.body,
    );
    this.controller = this.world.createCharacterController(0.05);
    this.controller.enableAutostep(0.38, 0.08, true); // glides smoothly up 0.20m grand & sanctuary steps from any angle!
    this.controller.enableSnapToGround(0.35);
    this.ready = true;
  }

  private addBox(cx: number, cy: number, cz: number, wx: number, wy: number, wz: number, rotY = 0): void {
    const rb = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(cx, cy, cz)
        .setRotation({ x: 0, y: Math.sin(rotY * 0.5), z: 0, w: Math.cos(rotY * 0.5) }),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(wx * 0.5, wy * 0.5, wz * 0.5), rb);
  }

  private addCylinder(cx: number, cy: number, cz: number, r: number, h: number): void {
    const rb = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz));
    this.world.createCollider(RAPIER.ColliderDesc.cylinder(h * 0.5, r), rb);
  }

  requestJump(): void {
    this.jumpBufferTimer = 0.12;
  }

  move(dx: number, dz: number, dt: number): CathedralMoveResult {
    if (!this.ready) return { x: 0, y: 1.72, z: 56.0, grounded: true, landed: false };
    const stepDt = Math.min(dt, 0.05);

    if (this.wasGrounded) {
      this.coyoteTimer = 0.12;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - stepDt);
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - stepDt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vy = this.jumpSpeed;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.wasGrounded = false;
      this.controller.disableSnapToGround();
    } else if (!this.wasGrounded) {
      this.vy = Math.max(-22.0, this.vy - this.gravity * stepDt);
    } else {
      this.vy = -2.0;
    }

    const desired = { x: dx, y: this.vy * stepDt, z: dz };
    this.controller.computeColliderMovement(this.collider, desired);
    const corr = this.controller.computedMovement();
    const t = this.body.translation();
    const nx = t.x + corr.x;
    const ny = Math.max(0.75, t.y + corr.y);
    const nz = t.z + corr.z;
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.world.step();

    const grounded = this.controller.computedGrounded() && this.vy <= 0.1;
    const landed = !this.wasGrounded && grounded && this.vy < -1.8;
    if (grounded) {
      this.vy = 0;
      this.controller.enableSnapToGround(0.35);
    } else if (this.vy > 0 && corr.y < desired.y * 0.4) {
      // Hit ceiling overhead
      this.vy = 0;
    }
    this.wasGrounded = grounded;

    return {
      x: nx,
      y: ny + this.eyeOffset,
      z: nz,
      grounded,
      landed,
    };
  }

  teleport(x: number, eyeY: number, z: number): void {
    if (!this.ready) return;
    this.vy = 0;
    this.wasGrounded = true;
    this.body.setTranslation({ x, y: eyeY - this.eyeOffset, z }, true);
    this.world.step();
  }

  dispose(): void {
    if (!this.ready) return;
    try {
      this.world.free();
    } catch {
      // ignore double-free
    }
    this.ready = false;
  }
}
