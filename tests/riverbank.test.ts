import { expect, it } from 'vitest';
import { landmarks } from '../src/renderer/Landmarks';
import * as THREE from 'three/webgpu';
import { BRIDGE_Z, riverbankScenery, valleyGeometry } from '../src/renderer/Riverbank';
import { getRiverCenterX, getTerrainHeight, isWaterCell, MAP_CONFIG, worldToGrid } from '../src/world/mapConfig';

it('keeps the river open throughout the playable valley and closes both distant ends', () => {
  for (let z = -MAP_CONFIG.halfWorld; z <= MAP_CONFIG.halfWorld; z++) {
    expect(getTerrainHeight(getRiverCenterX(z), z)).toBeLessThan(MAP_CONFIG.waterLevelY);
  }
  const geometry = valleyGeometry(1480);
  const positions = geometry.attributes.position!;
  const stride = geometry.parameters.widthSegments + 1;
  for (const row of [0, positions.count - stride]) {
    for (let i = row; i < row + stride; i++) {
      expect(positions.getY(i)).toBeGreaterThan(MAP_CONFIG.waterLevelY);
    }
  }
});

it('keeps all riverbank instances clear of the bridge and buildable land', () => {
  let seed = 42;
  const scenery = riverbankScenery(() => (seed = seed * 16807 % 2147483647) / 2147483647);
  const matrix = new THREE.Matrix4();
  const center = new THREE.Vector3();
  expect(scenery.children).toHaveLength(3);
  for (const mesh of scenery.children as THREE.InstancedMesh[]) {
    expect(mesh.count).toBeGreaterThan(0);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      center.setFromMatrixPosition(matrix);
      const r = matrix.getMaxScaleOnAxis();
      expect(Math.abs(center.z - BRIDGE_Z) - r).toBeGreaterThan(3.4);
      for (const x of [center.x - r, center.x + r]) {
        for (const z of [center.z - r, center.z + r]) {
          const cell = worldToGrid(x, z);
          expect(isWaterCell(cell.x, cell.z)).toBe(true);
        }
      }
    }
  }
});

it.each(['coast', 'desert'] as const)('keeps the pyramid base independent of palms in %s', (id) => {
  let seed = 24937;
  const sites = landmarks(id, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  sites.update(new Set());
  expect(sites.meshes.some(m => m.geometry.type === 'OctahedronGeometry' && m.count > 0)).toBe(true);
  const matrix = new THREE.Matrix4();
  const layers: THREE.Box3[] = [];
  for (const mesh of sites.meshes) {
    const bounds = new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      if (matrix.elements[12] === -113 && matrix.elements[14] === -160) {
        layers.push(bounds.clone().applyMatrix4(matrix));
      }
    }
  }
  if (id === 'coast') expect(layers).toHaveLength(0);
  else {
    const bases = layers.filter(b => b.min.y < 0);
    expect(bases).toHaveLength(1);
    const firstStep = Math.min(...layers.filter(b => b.min.y >= 0).map(b => b.min.y));
    expect(bases[0]!.max.y).toBeCloseTo(firstStep, 5);
  }
});
