import { describe, expect, it } from 'vitest';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { CitySimulation } from '../src/simulation/cityEngine';
import { HomeVisit } from '../src/simulation/homeVisit';
import { clearance, nearestTarget } from '../src/simulation/homeActions';
import type { Resident } from '../src/simulation/types';

function fixture(count = 0) {
  const sim = CitySimulation.createNew('窗边', 20261227, 'creative');
  const d = createDefaultCustomHouseDesign();
  d.interiorWalls = [];
  d.furniture = [
    { id: 'a', defId: 'chair', x: -1.7, z: 0, rotDeg: 0 },
    { id: 'b', defId: 'sofa', x: 2, z: -2, rotDeg: 0 },
    { id: 'c', defId: 'floor_lamp', x: -3, z: -3, rotDeg: 0 },
  ];
  expect(sim.placeBuilding('house_custom', 21, 29, 0, { autoRoad: true, customDesign: d }).ok).toBe(true);
  const state = sim.getState(),
    b = state.buildings[0]!;
  state.hour = 6;
  for (let i = 1; i <= count; i++) {
    b.residentIds.push(i);
    state.residents.push({
      id: i,
      homeBuildingId: b.id,
      activity: 'home_rest',
      workplaceId: null,
      needs: { energy: 20 + i },
    } as Resident);
  }
  return { state, b, d: b.customDesign!, visit: new HomeVisit(), id: b.id };
}

describe('02-14 home interactions', () => {
  it('uses only reachable targets, including matching floor and wall openings', () => {
    const { d } = fixture();
    const p = { x: -1.7, z: 0.9 };
    expect(nearestTarget(d, p, 2, [])).toBeUndefined();
    expect(nearestTarget(d, p, 1, [])?.key).toBe('1:a');
    d.interiorWalls.push({
      id: 'wall',
      x1: -4,
      z1: 0.5,
      x2: 1,
      z2: 0.5,
      hasDoor: false,
      doorOffsetRatio: 0.46,
      doorWidthM: 1,
    });
    expect(nearestTarget(d, p, 1, [])).toBeUndefined();
    d.interiorWalls[0]!.hasDoor = true;
    expect(nearestTarget(d, p, 1, [])?.key).toBe('1:a');
  });
  it('allocates distinct seats and releases them on departure', () => {
    const { state, id, visit, d } = fixture(2);
    let view = visit.update(state, 0, { id })!;
    expect(view.people.map((p) => p.seat)).toEqual(['1:a', '1:b']);
    const clear = clearance(d);
    for (let i = 0; i < 250; i++) {
      view = visit.update(state, 0.05)!;
      for (const p of view.people) if (!p.seated) expect(clear(p)).toBe(true);
    }
    expect(view.people.every((p) => p.seated)).toBe(true);
    state.residents[0]!.workplaceId = 5;
    state.hour = 7.9;
    expect(visit.update(state, 0.05)!.people[0]!.seat).toBeUndefined();
    state.residents[0]!.activity = 'commuting_work';
    expect(visit.update(state, 0.05)!.people.map((p) => p.id)).toEqual([2]);
  });
  it('keeps player and resident reservations exclusive even during approach', () => {
    const { state, id, visit, d } = fixture(1);
    const use = { key: '1:a', point: { x: -1.7, z: 0.9 }, level: 1 };
    visit.update(state, 0, { id });
    expect(visit.update(state, 0.05, { id, use })!.player).toBeUndefined();
    d.furniture.shift();
    expect(visit.update(state, 0.05)!.people[0]?.seat).toBe('1:b');
  });
  it('releases a seat when the standing point is remodeled or view closes', () => {
    const { state, id, visit, d } = fixture();
    const use = { key: '1:a', point: { x: -1.7, z: 0.9 }, level: 1 };
    expect(visit.update(state, 0, { id, use })!.player?.kind).toBe('chair');
    d.furniture.push({ id: 'block', defId: 'plant', rotDeg: 0, ...use.point });
    expect(visit.update(state, 0)!.player).toBeUndefined();
    expect(visit.update(state, 0, { id: null })).toBeNull();
  });
  it('never books a seat across a sealed partition', () => {
    const { state, id, visit, d } = fixture(1);
    d.interiorWalls.push({
      id: 'solid',
      x1: -4.5,
      x2: 4.5,
      z1: 1.25,
      z2: 1.25,
      hasDoor: false,
      doorOffsetRatio: 0.5,
      doorWidthM: 1,
    });
    expect(visit.update(state, 0, { id })!.people[0]!.seat).toBeUndefined();
  });
  it('loads a legacy copy without modifying it and restores only manual controls', () => {
    const { state, id, visit } = fixture();
    const old = structuredClone(state);
    expect(visit.update(state, 0, { id })!.lightsOn).toBe(true);
    expect(state).toEqual(old);
    visit.update(state, 0, { id, use: { key: '1:c', level: 1, point: { x: -3, z: -2.2 } } });
    visit.update(state, 0, { id, use: { key: '1:win_s1', level: 1, point: { x: 2.35, z: 3 } } });
    const loaded = CitySimulation.fromState(structuredClone(state)).getState();
    const restored = new HomeVisit().update(loaded, 0, { id })!;
    expect(restored.openWindows).toEqual(['1:win_s1']);
    expect(restored.lightsOn).toBe(false);
    expect(old.buildings[0]?.homeControls).toBeUndefined();
  });
});
