import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/content/buildings';
import { CitySimulation } from '../src/simulation/cityEngine';
import { cellKey } from '../src/world/roadNetwork';
import { admitResidents } from './helpers/admitResidents';

describe('02-01 Auto-Road Placement, Free Move & Road Protection', () => {
  it('places a house without selecting road tool, auto-connects for free, and allows residents to move in', () => {
    const sim = CitySimulation.createNew('自动接路测试', 202701);
    const startMoney = sim.getState().treasury;
    const startRoads = sim.getState().roads.length;

    const res = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    expect(res.ok).toBe(true);
    expect(res.cost).toBe(BUILDING_DEFS.house_detached.cost);
    expect(sim.getState().treasury).toBeCloseTo(startMoney - BUILDING_DEFS.house_detached.cost, 2);
    expect(res.autoRoad?.connected).toBe(true);
    expect(res.autoRoad!.added.length).toBeGreaterThanOrEqual(3);
    expect(sim.getState().roads.length).toBe(startRoads + res.autoRoad!.added.length);
    for (const rk of res.autoRoad!.added) {
      expect(sim.getRoadSource(rk)).toBe('auto');
    }

    const house = sim.getBuildingById(res.placedIds![0]!)!;
    expect(house.roadConnected).toBe(true);

    admitResidents(sim, 1);
    sim.advanceHours(24);
    expect(sim.getState().residents.length).toBeGreaterThan(0);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);
  });

  it('moves an existing house freely, preserves residents & state, cleans old auto spur, and reroutes home', () => {
    const sim = CitySimulation.createNew('移房测试', 202702);
    const placed = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    const houseId = placed.placedIds![0]!;
    const oldAutoKeys = [...placed.autoRoad!.added];

    // Also add a workplace near the main avenue so a resident commutes.
    sim.placeBuilding('work_workshop', 14, 32, 0, { autoRoad: true });
    admitResidents(sim, 1);
    sim.advanceHours(20);

    const beforeMoveHouse = sim.getBuildingById(houseId)!;
    const residentIdsBefore = [...beforeMoveHouse.residentIds];
    expect(residentIdsBefore.length).toBeGreaterThan(0);
    const firstResident = sim.getResidentById(residentIdsBefore[0]!)!;
    const wealthBefore = firstResident.wealth;
    const eventsBefore = firstResident.events.length;
    const treasuryBefore = sim.getState().treasury;

    const preview = sim.previewAutoRoadForMove(houseId, 8, 26, 1);
    expect(preview.valid).toBe(true);
    expect(preview.autoRoad!.removed.length).toBe(oldAutoKeys.length);
    expect(preview.autoRoad!.added.length).toBeGreaterThan(0);

    const moved = sim.moveBuilding(houseId, 8, 26, 1, true);
    expect(moved.ok).toBe(true);
    expect(moved.cost).toBe(0);
    expect(sim.getState().treasury).toBeCloseTo(treasuryBefore, 2);

    // Old auto spur is cleanly reclaimed back to grass.
    for (const rk of oldAutoKeys) {
      expect(sim.getRoadSet().has(rk)).toBe(false);
    }

    // Building identity, residents, and resident history are fully preserved.
    const afterHouse = sim.getBuildingById(houseId)!;
    expect(afterHouse.id).toBe(houseId);
    expect(afterHouse.gx).toBe(8);
    expect(afterHouse.gz).toBe(26);
    expect(afterHouse.rotation).toBe(1);
    expect(afterHouse.roadConnected).toBe(true);
    expect(afterHouse.residentIds).toEqual(residentIdsBefore);
    expect(sim.getResidentById(firstResident.id)!.wealth).toBeCloseTo(wealthBefore, 2);
    expect(sim.getResidentById(firstResident.id)!.events.length).toBe(eventsBefore);

    // Advance so commuting residents finish heading back to the new home address.
    sim.advanceHours(12);
    const backResident = sim.getResidentById(firstResident.id)!;
    expect(backResident.homeBuildingId).toBe(houseId);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);
  });

  it('preserves shared auto roads when only one of two houses moves away', () => {
    const sim = CitySimulation.createNew('共用路测试', 202703);
    // House A at (16, 26) builds auto spur straight south down x=16 to z=31.
    const resA = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    const houseA = resA.placedIds![0]!;
    // House B sits next to the lower half of that auto spur at (15, 29).
    const resB = sim.placeBuilding('house_detached', 15, 29, 0, { autoRoad: true });
    const houseB = resB.placedIds![0]!;

    const spurSharedCell = cellKey(16, 29);
    const spurUpperCell = cellKey(16, 27);
    expect(sim.getRoadSet().has(spurSharedCell)).toBe(true);
    expect(sim.getRoadSet().has(spurUpperCell)).toBe(true);

    const moved = sim.moveBuilding(houseA, 10, 26, 0, true);
    expect(moved.ok).toBe(true);

    // Upper unused tip is cleaned, shared segment serving House B is kept, House B stays connected.
    expect(sim.getRoadSet().has(spurUpperCell)).toBe(false);
    expect(sim.getRoadSet().has(spurSharedCell)).toBe(true);
    expect(sim.getBuildingById(houseB)!.roadConnected).toBe(true);
    expect(sim.getBuildingById(houseA)!.roadConnected).toBe(true);
  });

  it('protects manual roads, locked auto roads, and legacy unknown-source roads', () => {
    const sim = CitySimulation.createNew('锁路保护测试', 202704);
    const placed = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    const houseId = placed.placedIds![0]!;
    const spurTop = cellKey(16, 27);
    expect(sim.getRoadSet().has(spurTop)).toBe(true);

    // Lock the tip of the auto spur.
    expect(sim.toggleRoadLock(16, 27).ok).toBe(true);
    expect(sim.isRoadLocked(16, 27)).toBe(true);
    // Locked road cannot be demolished directly.
    expect(sim.demolishAtCell(16, 27).ok).toBe(false);

    // Move house away — locked auto spur MUST survive!
    expect(sim.moveBuilding(houseId, 11, 26, 0, true).ok).toBe(true);
    expect(sim.getRoadSet().has(spurTop)).toBe(true);

    // Simulate legacy save: strip roadSources completely; every existing road becomes 'manual' (protected).
    const legacyRaw = JSON.parse(JSON.stringify(sim.getState()));
    delete legacyRaw.roadSources;
    delete legacyRaw.lockedRoads;
    const legacySim = CitySimulation.fromState(legacyRaw);
    expect(legacySim.getRoadSource(spurTop)).toBe('manual');
    const house2 = legacySim.getBuildingById(houseId)!;
    const beforeRoadCount = legacySim.getState().roads.length;
    expect(legacySim.moveBuilding(house2.id, 8, 29, 0, true).ok).toBe(true);
    // No legacy road was deleted!
    expect(legacySim.getRoadSet().has(spurTop)).toBe(true);
    expect(legacySim.getState().roads.length).toBeGreaterThanOrEqual(beforeRoadCount);
  });

  it('blocks fake cross-river auto roads and reports a clear water blocker reason', () => {
    const sim = CitySimulation.createNew('河岸阻挡测试', 202705);
    // East bank across Azure River has no road bridge connected to external entry.
    const res = sim.placeBuilding('house_detached', 56, 31, 0, { autoRoad: true });
    expect(res.ok).toBe(true);
    expect(res.autoRoad?.connected).toBe(false);
    expect(res.autoRoad?.blocked).toBe(true);
    expect(res.autoRoad?.blockerReason).toContain('河');
    expect(res.autoRoad?.added.length).toBe(0);
    expect(sim.getBuildingById(res.placedIds![0]!)!.roadConnected).toBe(false);
  });

  it('undoes placement+auto-road and move+auto-reroute without rolling back later wages or events', () => {
    const sim = CitySimulation.createNew('撤销测试', 202706);
    const startMoney = sim.getState().treasury;
    const startRoads = sim.getState().roads.length;

    // 1. Place with auto road, then undo cleanly.
    const p1 = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    expect(p1.ok).toBe(true);
    expect(sim.undo().ok).toBe(true);
    expect(sim.getState().buildings.length).toBe(0);
    expect(sim.getState().roads.length).toBe(startRoads);
    expect(sim.getState().treasury).toBeCloseTo(startMoney, 2);

    // 2. Place house + workshop, move house, advance simulation to earn wages, then undo ONLY the move.
    const p2 = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    const hId = p2.placedIds![0]!;
    const oldSpur = [...p2.autoRoad!.added];
    sim.placeBuilding('work_workshop', 14, 32, 0, { autoRoad: true });
    sim.advanceHours(12);

    const moved = sim.moveBuilding(hId, 20, 26, 1, true);
    expect(moved.ok).toBe(true);
    const newSpur = [...moved.autoRoad!.added];

    sim.advanceHours(24);
    const treasuryAfterWages = sim.getState().treasury;
    const residentsAfterWages = sim.getState().residents.length;

    expect(sim.undo().ok).toBe(true);
    const restoredHouse = sim.getBuildingById(hId)!;
    expect(restoredHouse.gx).toBe(16);
    expect(restoredHouse.gz).toBe(26);
    expect(restoredHouse.rotation).toBe(0);
    expect(restoredHouse.roadConnected).toBe(true);
    for (const rk of oldSpur) expect(sim.getRoadSet().has(rk)).toBe(true);
    for (const rk of newSpur) expect(sim.getRoadSet().has(rk)).toBe(false);
    // Wages/population after the move MUST NOT be rolled back!
    expect(sim.getState().treasury).toBeCloseTo(treasuryAfterWages, 2);
    expect(sim.getState().residents.length).toBe(residentsAfterWages);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);
  });

  it('prevents free auto-road demolish refund exploits and round-trips road provenance in saves', () => {
    const sim = CitySimulation.createNew('防刷钱测试', 202707);
    const placed = sim.placeBuilding('house_detached', 16, 26, 0, { autoRoad: true });
    const autoKey = placed.autoRoad!.added[0]!;
    const ax = autoKey % 64;
    const az = Math.floor(autoKey / 64);
    const beforeDemo = sim.getState().treasury;

    const demo = sim.demolishAtCell(ax, az);
    expect(demo.ok).toBe(true);
    expect(sim.getState().treasury).toBeCloseTo(beforeDemo, 2); // $0 refund!

    // Undo restores it as 'auto', NOT 'manual'.
    expect(sim.undo().ok).toBe(true);
    expect(sim.getRoadSource(autoKey)).toBe('auto');

    // Lock + save/load round-trip preserves provenance and lock state.
    expect(sim.toggleRoadLock(ax, az).ok).toBe(true);
    const loaded = CitySimulation.fromState(JSON.parse(JSON.stringify(sim.getState())));
    expect(loaded.getRoadSource(autoKey)).toBe('auto');
    expect(loaded.isRoadLocked(ax, az)).toBe(true);
    expect(loaded.checkMoneyConservation().diff).toBeLessThan(0.05);
  });
});
