import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createHomeWindowMaterial, ensurePaneBoxUvs } from './windowGlassEnhancer';

interface Pane {
  light: THREE.BufferAttribute;
  start: number;
  center: THREE.Vector3;
  front: boolean;
}

// The housing GLBs export each pane as a box (six independent quads).
// Keep merged meshes batched and change only the per-vertex emission mask.
export function bindHomeWindows(root: THREE.Group, capacity: number) {
  const panes: Pane[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const strength = uniform(0.6);
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const candidates: THREE.Mesh[] = [];
  root.traverse(obj => {
    if (!(obj instanceof THREE.Mesh)) return;
    const procedural = obj.userData.homePane;
    if (!procedural && !obj.material.name?.includes('LC_Glass_')) return;
    candidates.push(obj);
  });
  let transparent = false;
  let opacity = 1;
  for (const obj of candidates) {
    const source = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (source?.transparent) {
      transparent = true;
      opacity = source.opacity;
      break;
    }
  }
  const material = createHomeWindowMaterial(
    strength,
    transparent ? { transparent: true, opacity } : undefined,
  );
  for (const obj of candidates) {
    const geometry: THREE.BufferGeometry = obj.geometry.clone();
    const positions = geometry.getAttribute('position');
    if (positions.count % 24 !== 0) {
      geometry.dispose();
      continue;
    }
    obj.geometry = geometry;
    obj.material = material;
    geometries.push(geometry);
    const light = new THREE.BufferAttribute(new Float32Array(positions.count), 1);
    geometry.setAttribute('homeLight', light);
    const local = inverse.clone().multiply(obj.matrixWorld);
    for (let start = 0; start < positions.count; start += 24) {
      const box = new THREE.Box3();
      for (let i = start; i < start + 24; i++) {
        box.expandByPoint(new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(local));
      }
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      ensurePaneBoxUvs(geometry, start);
      panes.push({ light, start, center, front: center.z > 0 && size.x > size.z });
    }
  }
  panes.sort((a, b) => Number(b.front) - Number(a.front)
    || Math.round(a.center.y * 10) - Math.round(b.center.y * 10) || a.center.x - b.center.x);
  const frontCount = panes.filter(p => p.front).length;
  let previous = '';
  return {
    strength,
    update(occupants: boolean[]) {
      const key = occupants.join(',');
      if (previous === key) return;
      previous = key;
      // Extra windows share a resident. Upgrades use side windows before sharing a pane.
      const slots = Math.min(panes.length, Math.max(capacity, occupants.length));
      const lit = new Set<number>();
      occupants.forEach((home, i) => { if (home && slots) lit.add(i % slots); });
      panes.forEach(({ light, start }, i) => {
        const on = i < Math.max(frontCount, slots) && lit.has(i % slots);
        if (light.getX(start) === Number(on)) return;
        light.array.fill(Number(on), start, start + 24);
        light.needsUpdate = true;
      });
    },
    dispose() {
      geometries.forEach(g => g.dispose());
      material.dispose();
    },
  };
}
