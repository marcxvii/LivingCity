import { describe, it, expect } from 'vitest';
import { selectRoadTextureAndRot } from '../src/renderer/roadTile';
import { CitySimulation } from '../src/simulation/cityEngine';
import { cellKey, computeConnectedRoads, getRoadBitmask, RoadPathCache } from '../src/world/roadNetwork';
import { resolveAllRoadStyles } from '../src/world/roadStyles';
import {
  landscapes,
  isTerrainBlocked,
  isWaterCell,
  getTerrainHeight,
  gridToWorldCenter,
} from '../src/world/mapConfig';

it('matches every rotated canvas edge to its actual neighboring tile', () => {
  const ports = {
    isolated: [],
    deadEnd: [2],
    straight: [0, 2],
    corner: [0, 1],
    tJunction: [0, 1, 2],
    cross: [0, 1, 2, 3],
  };
  for (let mask = 0; mask < 16; mask++) {
    const roads = new Set<number>();
    [cellKey(8, 7), cellKey(9, 8), cellKey(8, 9), cellKey(7, 8)].forEach((k, i) => {
      if (mask & (1 << i)) roads.add(k);
    });
    const { key, rotY } = selectRoadTextureAndRot(getRoadBitmask(roads, 8, 8));
    const visible = ports[key].reduce((m, d) => m | (1 << (d + 4 - Math.round((rotY * 2) / Math.PI)) % 4), 0);
    expect(visible).toBe(mask);
  }
});

describe('avenue frontage', () => {
  for (const z of [29, 30, 32, 33])
    for (const reverse of [false, true])
      for (const rotation of [0, 1, 2, 3]) {
        it(`z=${z} reverse=${reverse} rotation=${rotation}`, () => {
          const sim = CitySimulation.createNew('沿街', 123, 'creative');
          const row = [19, 20, 21, 22, 23, 24];
          if (reverse) row.reverse();
          for (const x of row) {
            const preview = sim.validatePlacement('house_detached', x, z, rotation, { autoRoad: true });
            const placed = sim.placeBuilding('house_detached', x, z, rotation, { autoRoad: true });
            expect(placed.ok, `lot ${x},${z}`).toBe(true);
            expect(placed.autoRoad?.added).toEqual(preview.autoRoad?.added);
            expect(placed.autoRoad?.connected).toBe(true);
          }
          const roads = sim.getRoadSet();
          expect(computeConnectedRoads(roads)).toEqual(roads);
          const state = sim.getState();
          const styles = resolveAllRoadStyles(
            roads,
            new Map([...roads].map((k) => [k, sim.getRoadSource(k)])),
            {},
            state.buildings,
          );
          for (const x of row) {
            const k = cellKey(x, z + Math.sign(31 - z));
            expect(roads.has(k), `missing frontage ${x}`).toBe(true);
            expect(styles.get(k)).not.toBe('driveway');
            expect(roads.has(cellKey(x, z))).toBe(false);
          }
          expect(roads.size).toBe(Math.abs(z - 31) === 1 ? 25 : 26);
          const before = [...state.roads];
          expect(sim.moveBuilding(state.buildings[2]!.id, 14, 26, 1, true).ok).toBe(true);
          expect(sim.getState().buildings.every((b) => b.roadConnected)).toBe(true);
          expect(sim.undo().ok).toBe(true);
          expect(sim.getState().roads.sort()).toEqual(before.sort());
        });
      }
});

for (const [id] of landscapes.filter(([key]) => key !== 'valley' && key !== 'lake')) {
  it(`${id} reserves relief, preserves all starter roads and restores a playable copy`, () => {
    const sim = CitySimulation.createNew(id, 123, 'creative', id);
    for (const k of sim.getState().roads) expect(isTerrainBlocked(k % 64, k >> 6, id)).toBe(false);
    for (const x of [16, 18, 20, 22, 24])
      expect(sim.placeBuilding('house_detached', x, 29, 0, { autoRoad: true }).ok).toBe(true);
    const copy = CitySimulation.fromState(structuredClone(sim.getState()));
    expect(copy.getState().landscape).toBe(id);
    expect(copy.getState().roads).toEqual(sim.getState().roads);
    let rejected = 0;
    for (let z = 0; z < 64; z++)
      for (let x = 0; x < 64; x++) {
        const h = getTerrainHeight(...gridToWorldCenter(x, z), id);
        if (!isTerrainBlocked(x, z, id)) {
          expect(Math.abs(h)).toBeLessThan(0.18);
          continue;
        }
        if (id === 'sky' || h > 0.5) expect(isWaterCell(x, z, id)).toBe(false);
        if (rejected++ % 37 === 0) {
          expect(copy.validatePlacement('house_detached', x, z, 0, { autoRoad: true }).valid).toBe(false);
          expect(copy.placeRoadLine(x, z, x, z).ok).toBe(false);
        }
      }
    expect(rejected).toBeGreaterThan(100);
    for (const k of copy.getState().roads) expect(isTerrainBlocked(k % 64, k >> 6, id)).toBe(false);
  });
}

it('keeps four-lot infill connected in every construction order, including rotated homes', () => {
  function permutations(row: number[]): number[][] {
    if (!row.length) return [[]];
    return row.flatMap((x) => permutations(row.filter((v) => v !== x)).map((tail) => [x, ...tail]));
  }
  for (const z of [29, 30, 32, 33])
    for (const order of permutations([19, 20, 21, 22])) {
      const sim = CitySimulation.createNew('补建', 73, 'creative');
      for (const x of order) {
        const placed = sim.placeBuilding('house_detached', x, z, x % 4, { autoRoad: true });
        expect(placed.ok, JSON.stringify({ z, order, x })).toBe(true);
        expect(placed.autoRoad?.connected).toBe(true);
      }
      const roads = sim.getRoadSet();
      expect(computeConnectedRoads(roads)).toEqual(roads);
      for (const x of order) {
        expect(roads.has(cellKey(x, z + Math.sign(31 - z)))).toBe(true);
        expect(roads.has(cellKey(x, z))).toBe(false);
      }
      expect(roads.size, JSON.stringify({ z, order, roads: [...roads].filter((k) => k < 1984 || k > 2003) })).toBe(
        Math.abs(z - 31) === 1 ? 23 : 24,
      );
    }
});

it('routes between parallel streets at the ends and keeps cross streets open', () => {
  const roads = new Set<number>();
  for (const z of [30, 31]) for (let x = 0; x < 8; x++) roads.add(cellKey(x, z));
  const cache = new RoadPathCache();
  expect(getRoadBitmask(roads, 3, 31)).toBe(10);
  expect(getRoadBitmask(roads, 3, 30)).toBe(10);
  const path = cache.findPath(roads, { x: 3, z: 31 }, { x: 3, z: 30 });
  expect(path).toHaveLength(8);
  expect(path).toContainEqual({ x: 0, z: 30 });
  roads.add(cellKey(3, 29));
  cache.invalidate();
  expect(getRoadBitmask(roads, 3, 31)).toBe(11);
  expect(getRoadBitmask(roads, 3, 30)).toBe(15);
  expect(cache.findPath(roads, { x: 3, z: 31 }, { x: 3, z: 30 })).toHaveLength(2);
});

it('preserves reachability for all 4096 arrangements in a 4 by 3 entrance block', () => {
  const keys = Array.from({ length: 12 }, (_, i) => cellKey(i % 4, 30 + Math.floor(i / 4)));
  for (let bits = 0; bits < 4096; bits++) {
    const roads = new Set(keys.filter((_, i) => bits & (1 << i)));
    const expected = new Set<number>();
    if (roads.has(cellKey(0, 31))) expected.add(cellKey(0, 31));
    for (const k of expected) for (const d of [1, -1, 64, -64]) if (roads.has(k + d)) expected.add(k + d);
    expect(computeConnectedRoads(roads)).toEqual(expected);
  }
});
