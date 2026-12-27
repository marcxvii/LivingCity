import { expect, it } from 'vitest';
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
