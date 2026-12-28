import * as THREE from 'three/webgpu';
import { MAP_CONFIG } from '../world/mapConfig';
import { RESIDENT_SYNC_STRIDE } from '../simulation/cityEngine';

interface Walker {
  id: number;
  curX: number;
  curZ: number;
  heading: number;
  targetX: number;
  targetZ: number;
  targetHeading: number;
  activity: number;
  outfit: number;
  hair: number;
  scale: number;
  phase: number;
  stride: number;
}

// Upper bound includes close-up features, both articulated limbs and accessories.
const PARTS_PER_PERSON = 52;
const sides = [-1, 1];
const skin = [0xf5c298, 0xd99a72, 0xffd4ab, 0x995e44];
const trousers = [0x324660, 0x665147, 0x394c49];
const leather = 0x492e29;
const cream = 0xffe9bd;

// Each visible joint is a coloured instance. Keep the picking index in draw
// order because the number of parts changes with the camera distance.
export class StreetResidents extends THREE.Group {
  private walkers = new Map<number, Walker>();
  private owners: number[] = [];
  private rootPose = new THREE.Object3D();
  private joint = new THREE.Object3D();
  private color = new THREE.Color();
  private parts!: THREE.InstancedMesh;
  private shadows!: THREE.InstancedMesh;
  private capacity = 0;
  private indoorOverrides: Map<number, { x: number; y: number; z: number; heading: number; seated: boolean; walking: boolean }> | null = null;
  private patioOverrides: Map<number, { x: number; y: number; z: number; heading: number; seated: boolean }> | null = null;

  constructor(private shadowMap: THREE.Texture) {
    super();
    this.reserve(32);
  }

  private reserve(count: number) {
    if (count <= this.capacity) return;
    this.dispose();
    this.capacity = THREE.MathUtils.ceilPowerOfTwo(count);
    this.parts = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 10, 7),
      new THREE.MeshStandardNodeMaterial({ roughness: 0.82 }),
      this.capacity * PARTS_PER_PERSON,
    );
    this.parts.castShadow = true;
    this.parts.setColorAt(0, this.color);
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2),
      new THREE.MeshBasicNodeMaterial({ map: this.shadowMap, transparent: true, depthWrite: false }),
      this.capacity,
    );
    this.parts.count = this.shadows.count = 0;
    this.add(this.parts, this.shadows);
  }

  dispose() {
    for (const mesh of [this.parts, this.shadows]) {
      if (!mesh) continue;
      this.remove(mesh);
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }

  getWalker(id: number) {
    return this.walkers.get(id);
  }

  /**
   * Show real `home_rest` residents inside a walkable house the player is visiting/peeking into.
   * Residents who are actually commuting/working/shopping stay on the street buffers as usual.
   */
  setIndoorOverrides(poses: Map<number, { x: number; y: number; z: number; heading: number; seated: boolean; walking: boolean }> | null): void {
    this.indoorOverrides = poses && poses.size > 0 ? poses : null;
  }

  getActiveIndoorCount(): number {
    if (!this.indoorOverrides) return 0;
    let count = 0;
    for (const id of this.indoorOverrides.keys()) {
      const w = this.walkers.get(id);
      if (w && w.activity === 0) count++;
    }
    return count;
  }

  /**
   * Show real `shopping` (`activity === 4`) customers seated at outdoor café/bookstore/mixed-use
   * bistro tables. Residents automatically stand up and walk when their activity switches.
   */
  setPatioOverrides(poses: Map<number, { x: number; y: number; z: number; heading: number; seated: boolean }> | null): void {
    this.patioOverrides = poses && poses.size > 0 ? poses : null;
  }

  getActiveSeatedCount(): number {
    if (!this.patioOverrides) return 0;
    let count = 0;
    for (const id of this.patioOverrides.keys()) {
      const w = this.walkers.get(id);
      if (w && w.activity === 4) count++;
    }
    return count;
  }

  pick(ray: THREE.Raycaster) {
    const index = ray.intersectObject(this.parts, false)[0]?.instanceId;
    return index === undefined ? undefined : this.owners[index];
  }

  sync(buf: Float32Array, reset = false) {
    const seen = new Set<number>();
    for (let o = 0; o + RESIDENT_SYNC_STRIDE <= buf.length; o += RESIDENT_SYNC_STRIDE) {
      const id = buf[o]!;
      const targetX = buf[o + 1]!;
      const targetZ = buf[o + 2]!;
      const targetHeading = buf[o + 5]!;
      const snapshot = {
        id, targetX, targetZ, targetHeading, outfit: buf[o + 3]!,
        activity: buf[o + 4]!, hair: buf[o + 7]!, scale: buf[o + 8] || 1,
      };
      seen.add(id);
      const walker = this.walkers.get(id);
      if (walker) {
        Object.assign(walker, snapshot);
        if (reset) Object.assign(walker, { curX: targetX, curZ: targetZ, heading: targetHeading, stride: 0 });
      } else this.walkers.set(id, {
        ...snapshot, curX: targetX, curZ: targetZ, heading: targetHeading,
        phase: id * 1.7, stride: 0,
      });
    }
    for (const id of this.walkers.keys()) if (!seen.has(id)) this.walkers.delete(id);
  }

  update(dt: number, camera: THREE.Vector3, follow: number | null) {
    let visible = 0;
    for (const w of this.walkers.values()) {
      const showIndoor = w.activity === 0 && Boolean(this.indoorOverrides?.has(w.id));
      const showPatio = w.activity === 2 && Boolean(this.patioOverrides?.has(w.id));
      if (w.activity % 2 || w.activity === 6 || w.activity === 4 || w.id === follow || showIndoor || showPatio) visible++;
    }
    this.reserve(visible);
    this.parts.count = this.shadows.count = 0;
    const blend = 1 - Math.exp(-dt * 7.5);
    for (const w of this.walkers.values()) {
      const indoorPose = w.activity === 0 ? this.indoorOverrides?.get(w.id) : undefined;
      if (indoorPose) {
        this.rootPose.position.set(indoorPose.x, indoorPose.y + (indoorPose.seated ? -0.16 : 0.02), indoorPose.z);
        this.rootPose.rotation.y = indoorPose.heading;
        if (indoorPose.seated) {
          // Keep knees beyond the cushion edge, even on the deeper sofa.
          const forward = 0.54 - 0.3 * w.scale;
          this.rootPose.position.x += Math.sin(indoorPose.heading) * forward;
          this.rootPose.position.z += Math.cos(indoorPose.heading) * forward;
          this.rootPose.position.y = indoorPose.y + 0.41 - 0.5 * w.scale;
        }
        this.rootPose.scale.setScalar(w.scale);
        this.rootPose.updateMatrix();
        this.shadows.setMatrixAt(this.shadows.count++, this.rootPose.matrix);
        w.phase += indoorPose.walking ? dt * 7 : 0;
        w.stride = indoorPose.walking ? 0.8 : 0;
        this.draw(w, true, indoorPose.seated);
        continue;
      }

      const patioPose = w.activity === 4 || w.activity === 2 ? this.patioOverrides?.get(w.id) : undefined;
      if (patioPose) {
        w.curX = patioPose.x;
        w.curZ = patioPose.z;
        w.stride = 0;
        // Seated pose lowers root slightly so pelvis rests naturally on the 0.44m chair seat
        this.rootPose.position.set(patioPose.x, patioPose.y + (patioPose.seated ? -0.14 : 0.02), patioPose.z);
        this.rootPose.rotation.y = patioPose.heading;
        this.rootPose.scale.setScalar(w.scale);
        this.rootPose.updateMatrix();
        this.shadows.setMatrixAt(this.shadows.count++, this.rootPose.matrix);
        this.draw(w, true, patioPose.seated);
        continue;
      }

      const dx = (w.targetX - w.curX) * blend;
      const dz = (w.targetZ - w.curZ) * blend;
      w.curX += dx;
      w.curZ += dz;
      const walking = w.activity % 2 === 1 || w.activity === 4;
      if (!walking && w.activity !== 6 && w.id !== follow) continue;

      const turn = w.targetHeading - w.heading;
      if (walking) w.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
      // A full cycle covers about 1.4 m. Limit cadence in fast-forward,
      // and ease to a planted stance when snapshots stop moving.
      const travel = walking ? Math.hypot(dx, dz) / w.scale : 0;
      w.phase += Math.min(travel * 4.5, dt * 11);
      w.stride += (Math.min(1, travel / Math.max(dt, 0.001)) - w.stride) * blend;
      this.rootPose.position.set(w.curX, 0.17, w.curZ);
      if (walking) {
        this.rootPose.position.x += this.sidewalkOffset(w.curX, w.id) * Math.abs(Math.cos(w.heading));
        this.rootPose.position.z += this.sidewalkOffset(w.curZ, w.id) * Math.abs(Math.sin(w.heading));
      }
      this.rootPose.rotation.y = w.heading;
      this.rootPose.scale.setScalar(w.scale);
      this.rootPose.updateMatrix();
      this.shadows.setMatrixAt(this.shadows.count++, this.rootPose.matrix);
      this.draw(w, camera.distanceToSquared(this.rootPose.position) < 55 ** 2 || w.id === follow);
    }
    for (const mesh of [this.parts, this.shadows]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    this.parts.instanceColor!.needsUpdate = true;
  }

  private part(id: number, color: number, x: number, y: number, z: number,
               width: number, height: number, depth: number, tilt = 0, roll = 0) {
    const p = this.joint;
    p.position.set(x, y, z);
    p.scale.set(width, height, depth);
    p.rotation.set(tilt, 0, roll);
    p.updateMatrix();
    p.matrix.premultiply(this.rootPose.matrix);
    const index = this.parts.count++;
    this.parts.setMatrixAt(index, p.matrix);
    this.parts.setColorAt(index, this.color.setHex(color));
    this.owners[index] = id;
  }

  // Split the visible sidewalk into two files. Fade the small lateral offset
  // toward entrances without changing authoritative route lengths or arrival times.
  private sidewalkOffset(position: number, id: number) {
    const size = MAP_CONFIG.cellSize;
    const local = position - (Math.floor(position / size) + 0.5) * size;
    const weight = 1 - THREE.MathUtils.smoothstep(Math.abs(Math.abs(local) - 3.06), 0.09, 0.63);
    return Math.sign(local) * weight * (id % 2 ? 0.39 : -0.32);
  }

  private draw(w: Walker, near: boolean, seated = false) {
    const { id, outfit, hair } = w;
    const phase = seated ? 0 : w.phase;
    const stride = seated ? 0 : w.stride;
    const face = skin[(id * 7 + (id >> 2)) % skin.length]!;
    const pants = trousers[id % trousers.length]!;
    const style = id % 5;
    const rise = seated ? 0 : 0.032 * Math.cos(phase) ** 2 * stride;
    const swing = seated ? 0 : Math.sin(phase) * stride;
    const head = 1.42 + rise;
    const width = style === 0 ? 0.27 : 0.235;
    this.part(id, outfit, 0, 0.974 + rise, 0, width, 0.315, 0.19);
    this.part(id, face, 0, head, 0, 0.216, 0.25, 0.217);
    this.part(id, hair, 0, head + 0.116, -0.038, 0.232, 0.175, 0.226);
    if (style === 1) this.part(id, hair, 0, head + 0.22, -0.18, 0.13, 0.14, 0.13);
    if (style === 2) {
      this.part(id, cream, 0, head + 0.19, 0, 0.34, 0.036, 0.34);
      this.part(id, cream, 0, head + 0.26, 0, 0.232, 0.124, 0.228);
    }
    if (style === 3) this.part(id, hair, 0, head - 0.018, -0.145, 0.235, 0.31, 0.15);
    if (style === 4) this.part(id, outfit, 0, 0.72 + rise, 0, 0.29, 0.22, 0.235);
    if (near) {
      this.part(id, outfit, 0, 1.14 + rise, 0, width * 1.2, 0.101, 0.136);
      this.part(id, style === 4 ? outfit : pants, 0, 0.703 + rise, 0, width * 0.95, 0.141, 0.17);
      this.part(id, cream, 0, head - 0.222, 0, 0.154, 0.066, 0.154);
      this.part(id, cream, 0, 1.058 + rise, 0.18, 0.023, 0.023, 0.018);
      this.part(id, hair, -0.088, head + 0.14, 0.165, 0.132, 0.071, 0.062, 0, 0.28);
      const accent = [0xe48c47, 0x456785, 0x9d4839, 0x37746b, 0xe1a449][style]!;
      this.part(id, face, 0, head - 0.054, 0.21, 0.027, 0.034, 0.025);
      this.part(id, 0x953f36, 0, head - 0.105, 0.196, 0.041, 0.009, 0.009);
      this.part(id, accent, 0, 0.798 + rise, 0, width * 0.985, 0.046, 0.187);
      if (style === 2) this.part(id, accent, 0, head + 0.236, 0, 0.24, 0.039, 0.236);
      if (style === 3) this.part(id, accent, 0, 1.184 + rise, 0, 0.198, 0.079, 0.18);
      for (const side of sides) {
        const x = side * 0.081;
        this.part(id, face, side * 0.209, head - 0.022, 0, 0.036, 0.055, 0.041);
        this.part(id, hair, side * 0.186, head + 0.067, 0.05, 0.042, 0.112, 0.091);
        this.part(id, hair, x, head + 0.047, 0.199, 0.045, 0.011, 0.012, 0, -side * 0.16);
        this.part(id, 0xfff9ed, x, head - 0.01, 0.195, 0.038, 0.033, 0.022);
        this.part(id, 0x362525, x, head - 0.01, 0.213, 0.024, 0.027, 0.014);
        this.part(id, 0xffffff, x - 0.007, head + 0.005, 0.225, 0.009, 0.009, 0.006);
        this.part(id, 0x953f36, side * 0.035, head - 0.099, 0.193, 0.018, 0.007, 0.008, 0, side * 0.48);
        this.part(id, style === 3 ? accent : cream, side * 0.067, 1.135 + rise, 0.147, 0.034, 0.087, 0.025, -0.42, -side * 0.58);
        if (style === 4) this.part(id, hair, side * 0.198, head + 0.164, -0.08, 0.095, 0.098, 0.098);
      }
      if (style === 0 || style === 2) {
        this.part(id, leather, 0, 0.96 + rise, -0.19, 0.185, 0.226, 0.105);
        this.part(id, 0xbe7942, 0, 1.02 + rise, -0.245, 0.176, 0.115, 0.068);
      }
    }
    for (const side of sides) {
      if (seated) {
        const x = side * 0.105;
        // Relaxed arms reaching toward bistro table cup
        this.part(id, outfit, side * width, 0.96, 0.14, 0.094, 0.24, 0.103, -0.95);
        this.part(id, face, side * width * 0.9, 0.9, 0.28, 0.081, 0.09, 0.086);
        // Horizontal thighs forward over chair edge + vertical shins resting on terrace
        this.part(id, pants, x, 0.62, 0.17, 0.112, 0.22, 0.12, Math.PI * 0.5);
        this.part(id, pants, x, 0.36, 0.3, 0.095, 0.22, 0.098, 0);
        this.part(id, leather, x, 0.2, 0.36, 0.104, 0.08, 0.16);
        continue;
      }
      const step = side * swing;
      const lift = Math.max(0, side * Math.cos(phase)) * stride * 0.105;
      const foot = step * 0.225;
      const x = side * 0.105;
      const arm = step * 0.46;
      this.part(id, outfit, side * width, 0.986 + rise, -0.21 * Math.sin(arm), 0.094, 0.252, 0.103, arm);
      if (!near) {
        this.part(id, pants, x, 0.37, foot / 2, 0.107, 0.37, 0.115, -step * 0.32);
        continue;
      }
      this.part(id, cream, side * width, 1.196 + rise - 0.378 * Math.cos(arm), -0.378 * Math.sin(arm), 0.085, 0.041, 0.09, arm);
      const knee = foot / 2 + lift * 0.95;
      this.part(id, pants, x, 0.56 + rise, knee / 2, 0.112, 0.238, 0.119, -Math.atan2(knee, 0.34));
      this.part(id, pants, x, 0.26 + lift, (knee + foot) / 2, 0.092, 0.208, 0.096, Math.atan2(knee - foot, 0.32));
      this.part(id, leather, x, 0.081 + lift, foot + 0.047, 0.104, 0.085, 0.163);
      if (style === 0 || style === 2) {
        this.part(id, 0x895230, side * width * 0.66, 1.03 + rise, 0.118, 0.032, 0.19, 0.032, -0.27);
      }
      this.part(id, face, side * width, 1.196 + rise - 0.449 * Math.cos(arm), -0.449 * Math.sin(arm), 0.081, 0.099, 0.086);
    }
  }
}
