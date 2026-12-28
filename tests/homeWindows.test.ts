import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BUILDING_DEFS } from '../src/content/buildings';
import { bindHomeWindows } from '../src/renderer/homeWindows';

for (const id of ['house_detached', 'house_luxury', 'house_townhouse', 'apartment_small', 'apartment_highrise'] as const) {
  it(id + ' binds independent windows without touching the shared template', async () => {
    const bytes = await readFile('public/models/' + id + '.glb');
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '');
    const root = scene.clone();
    const capacity = BUILDING_DEFS[id].housingCapacity;
    const windows = bindHomeWindows(root, capacity);
    const mask = (group: THREE.Group) => {
      const values: number[] = [];
      group.traverse(obj => {
        if (!(obj instanceof THREE.Mesh)) return;
        const lights = obj.geometry.getAttribute('homeLight');
        if (lights) values.push(...lights.array);
      });
      return values;
    };
    const occupied = Array<boolean>(capacity).fill(true);
    windows.update(occupied);
    expect(mask(root).filter(Boolean).length).toBeGreaterThanOrEqual(capacity * 24);
    expect(mask(scene)).toEqual([]);
    const slots = new Set<string>();
    for (let i = 0; i < capacity; i++) {
      windows.update(occupied.map((_, j) => j === i));
      const lit = mask(root);
      expect(lit.some(Boolean)).toBe(true);
      slots.add(lit.join(''));
    }
    expect(slots.size).toBe(capacity);
    windows.update([]);
    expect(mask(root).some(Boolean)).toBe(false);
    windows.dispose();
  });
}
