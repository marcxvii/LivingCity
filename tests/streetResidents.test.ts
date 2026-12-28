import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { StreetResidents } from '../src/renderer/StreetResidents';

const camera = new THREE.Vector3(0, 1, 5);
function person(id: number, x: number, activity = 1, scale = 1) {
  return [id, x, 0, 0x3482bb, activity, Math.PI / 2, 80, 0x34231a, scale, 0, -1, -1, 1];
}

function pick(group: StreetResidents, x: number, y: number) {
  return group.pick(new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1)));
}

it('keeps picking aligned with visible residents across LOD, growth and removal', () => {
  const group = new StreetResidents(new THREE.Texture());
  const people = Array.from({ length: 50 }, (_, i) => person(i + 1, i * 2)).flat();
  group.sync(new Float32Array(people));
  group.update(1, camera, null);
  expect(pick(group, 0, 1.55)).toBe(1);
  expect(pick(group, 2, 0.45)).toBe(2);
  expect(pick(group, 98, 1)).toBe(50);
  const parts = group.children[0] as THREE.InstancedMesh;
  const closeCount = parts.count;
  group.update(1, new THREE.Vector3(0, 100, 0), null);
  expect(parts.count).toBeLessThan(closeCount);
  expect(pick(group, 2, 1)).toBe(2);
  group.sync(new Float32Array([...person(2, 2, 0), ...person(3, 4, 6, 0.68)]));
  group.update(1, camera, null);
  expect(pick(group, 0, 1)).toBeUndefined();
  expect(pick(group, 2, 1)).toBeUndefined();
  expect(pick(group, 4, 1)).toBe(3);
  expect(pick(group, 4, 1.55)).toBeUndefined();
  group.update(1, camera, 2);
  expect(pick(group, 2, 1)).toBe(2);
  group.dispose();
  expect(group.children).toHaveLength(0);
});

it('advances gait with displacement and settles after snapshots stop', () => {
  const group = new StreetResidents(new THREE.Texture());
  group.sync(new Float32Array(person(5, 0)));
  group.update(0.1, camera, null);
  const walker = group.getWalker(5)!;
  const initial = walker.phase;
  group.update(0.1, camera, null);
  expect(walker.phase).toBe(initial);
  group.sync(new Float32Array(person(5, 0.25)));
  group.update(0.1, camera, null);
  expect(walker.phase).toBeGreaterThan(initial);
  expect(walker.stride).toBeGreaterThan(0);
  for (let i = 0; i < 30; i++) group.update(0.1, camera, null);
  expect(walker.stride).toBeCloseTo(0);
  group.dispose();
});
