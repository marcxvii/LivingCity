import * as THREE from 'three/webgpu';
import { barren, getTerrainHeight, lakeDistance, worldToGrid, type Landscape } from '../world/mapConfig';
import { cellKey } from '../world/roadNetwork';

// Repack only when the city changes. Keep the same patch positions after undo and reload.
export function meadow(landscape: Landscape, random: () => number) {
  const samples: { key: number; matrix: THREE.Matrix4; tint: number }[] = [];
  const plant = new THREE.Object3D();
  function add(x: number, y: number, z: number, r: number, h: number, tint: number, lean = 0) {
    const cell = worldToGrid(x, z);
    plant.position.set(x, y, z);
    plant.rotation.set(lean, random() * 6.28, lean);
    plant.scale.set(r, h, r * 0.8);
    plant.updateMatrix();
    samples.push({ key: cellKey(cell.x, cell.z), matrix: plant.matrix.clone(), tint });
  }
  for (let i = 0; i < (barren(landscape) ? 0 : 3300); i++) {
    const central = i < 1200;
    const x = central ? random() * 168 - 156 : random() * 500 - 250;
    const z = (random() - 0.5) * (central ? 134 : 500);
    const flowers = [0xfff5cc, 0xffb938, 0xff9573, 0xa88ade][i % 4]!;
    const scrub = i % 7 === 0;
    for (let j = 0; j < 9; j++) {
      const u = x + (random() + random() - 1) * 5;
      const v = z + (random() + random() - 1) * 3;
      const y = getTerrainHeight(u, v, landscape);
      if (y < -0.7) continue;
      if (lakeDistance(u, v, landscape) < 5 && j % 3 === 0) {
        add(u, y, v, 0.4 + random(), random() * 0.62, j ? 0xb4a288 : 0x95897c);
      } else if (scrub) {
        const radius = 0.25 + random() * 0.65;
        add(u, y + radius * 0.25, v, radius, radius * 0.65, j % 2 ? 0x79a338 : 0x508842);
      } else {
        const h = 0.11 + random() * 0.2;
        add(u, y + h * 0.45, v, 0.078, h, j % 2 ? 0x85ae38 : 0xbcca57, i % 3 ? random() - 0.5 : 0);
        if (i % 3 === 0) add(u, y + h * 1.34, v, 0.105, 0.063, flowers);
      }
    }
  }
  // Rushes and lily pads follow the actual shore, including its small inlets.
  if (landscape === 'lake' || landscape === 'peaks') {
    for (let i = 0; i < 3100; i++) {
      const x = (landscape === 'lake' ? -53 : -128) + random() * 134 - 67;
      const z = (landscape === 'lake' ? -65 : 63) + random() * 90 - 45;
      const shore = lakeDistance(x, z, landscape);
      if (Math.sin(x * 0.41) + Math.sin(z * 0.32) < 0) continue;
      if (shore > 0 && shore < 2.5) {
        const y = getTerrainHeight(x, z, landscape);
        for (let n = 0; n < 6; n++) {
          add(x + random() * 0.5, y + 0.38, z + random() * 0.5, 0.078, 0.52 + random() * 0.45,
            n % 2 ? 0x618032 : 0x9bac41, random() * 0.48 - 0.24);
        }
      } else if (shore < -1 && shore > -5) {
        add(x, -0.626, z, 0.24 + random() * 0.22, 0.026, 0x589557);
        if (i % 4 === 0) add(x, -0.57, z, 0.134, 0.096, 0xffb6bb);
      }
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1),
    new THREE.MeshStandardNodeMaterial({ flatShading: true }), samples.length);
  mesh.receiveShadow = true;
  const color = new THREE.Color();
  function update(occupied: Set<number>) {
    mesh.count = 0;
    for (const sample of samples) {
      if (occupied.has(sample.key)) continue;
      mesh.setMatrixAt(mesh.count, sample.matrix);
      mesh.setColorAt(mesh.count++, color.setHex(sample.tint));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
  return { mesh, update };
}

export type Weather = 'auto' | 'clear' | 'mist' | 'rain';

export class Showers {
  readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.024, 0.82, 0.024),
    new THREE.MeshBasicNodeMaterial({ transparent: true, opacity: 0.46, depthWrite: false, color: 0xd5efff }), 2800);
  private drop = new THREE.Object3D();

  update(time: number, anchor: THREE.Vector3, street: boolean, raining: boolean) {
    this.mesh.visible = raining;
    if (!raining) return;
    const span = street ? 44 : 174;
    this.drop.rotation.z = 0.17;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.mesh.count; i++) {
      const y = 36 - (time * 18 + i * 3.3217) % 36;
      const x = (i * 83.172 % span) - span / 2 - y * 0.17;
      const z = (i * 43.313 % span) - span / 2;
      this.drop.position.set(anchor.x + x, y, anchor.z + z);
      this.drop.updateMatrix();
      this.mesh.setMatrixAt(i, this.drop.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
