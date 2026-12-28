import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../src/content/buildings';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { createBlueprintFromDesign } from '../src/house/houseTransforms';
import { CitySimulation } from '../src/simulation/cityEngine';
import { admitResidents } from './helpers/admitResidents';

describe('Creative Mode & Life Economy Mode (02-06)', () => {
  it('creative mode unlocks all buildings from day 1 and waives construction cost without touching treasury', () => {
    const sim = CitySimulation.createNew('自由晴岚', 6001, 'creative');
    expect(sim.getGameMode()).toBe('creative');
    expect(sim.isBuildingUnlocked('landmark_cathedral')).toBe(true);
    expect(sim.isBuildingUnlocked('apartment_highrise')).toBe(true);
    expect(sim.isBuildingUnlocked('work_tech')).toBe(true);

    const startTreasury = sim.getState().treasury;
    const startPlayerCash = sim.getState().playerCash ?? 0;

    // Place a road line, cathedral, and custom house without spending treasury.
    const rRes = sim.placeRoadLine(19, 31, 30, 31);
    expect(rRes.ok).toBe(true);
    expect(rRes.cost).toBe(0);
    expect(sim.getState().treasury).toBe(startTreasury);

    const cathRes = sim.placeBuilding('landmark_cathedral', 22, 24, 0, { autoRoad: true });
    expect(cathRes.ok).toBe(true);
    expect(cathRes.cost).toBe(0);
    expect(sim.getState().treasury).toBe(startTreasury);

    const houseRes = sim.placeBuilding('house_custom', 20, 32, 0, { autoRoad: true });
    expect(houseRes.ok).toBe(true);
    expect(houseRes.cost).toBe(0);
    expect(sim.getState().treasury).toBe(startTreasury);
    expect(sim.getState().playerCash).toBe(startPlayerCash);

    const waivedExpected =
      (rRes.placedIds?.length ?? 0) * BUILDING_DEFS.road.cost +
      BUILDING_DEFS.landmark_cathedral.cost +
      BUILDING_DEFS.house_custom.cost;
    const hud = sim.buildHudSnapshot(null, null);
    expect(hud.gameMode).toBe('creative');
    expect(hud.creativeWaivedConstruction).toBe(waivedExpected);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('creative mode prevents money-printing exploits on demolish, undo, design shrink, and mode switch', () => {
    const sim = CitySimulation.createNew('防刷测试', 6002, 'creative');
    const startTreasury = sim.getState().treasury;

    // 1. Place free building & undo -> $0 treasury gain, waived reverted to 0.
    const p1 = sim.placeBuilding('house_luxury', 12, 28, 0, { autoRoad: false });
    expect(p1.ok).toBe(true);
    expect(sim.getState().totals.creativeWaivedConstruction).toBe(BUILDING_DEFS.house_luxury.cost);
    const u1 = sim.undo();
    expect(u1.ok).toBe(true);
    expect(sim.getState().treasury).toBe(startTreasury);
    expect(sim.getState().totals.creativeWaivedConstruction).toBe(0);
    expect(sim.checkMoneyConservation().diff).toBe(0);

    // 2. Place free building & free road, switch to life_economy, then demolish -> still $0 refund!
    const road = sim.placeRoadLine(19, 31, 21, 31);
    expect(road.ok).toBe(true);
    const p2 = sim.placeBuilding('house_custom', 19, 32, 0, { autoRoad: false });
    expect(p2.ok).toBe(true);
    const design = createDefaultCustomHouseDesign();
    // Shrink furniture in creative mode -> no cash refund into treasury.
    const smaller = { ...design, furniture: design.furniture.slice(0, 3) };
    const dRes = sim.updateHouseDesign(p2.placedIds![0]!, smaller);
    expect(dRes.ok).toBe(true);
    expect(sim.getState().treasury).toBe(startTreasury);

    // Switch to life_economy and demolish both free road & free building.
    expect(sim.setGameMode('life_economy').ok).toBe(true);
    const demRoad = sim.demolishAtCell(20, 31);
    expect(demRoad.ok).toBe(true);
    expect(sim.getState().treasury).toBe(startTreasury);

    const demHouse = sim.demolishAtCell(19, 32);
    expect(demHouse.ok).toBe(true);
    expect(sim.getState().treasury).toBe(startTreasury);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('creative mode still runs real resident economy without granting free cash to residents', () => {
    const sim = CitySimulation.createNew('真实经济', 6003, 'creative');
    sim.placeRoadLine(19, 31, 30, 31);
    sim.placeBuilding('house_townhouse', 20, 29, 0, { autoRoad: true });
    sim.placeBuilding('house_detached', 23, 29, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 20, 32, 0, { autoRoad: true });
    sim.placeBuilding('shop_convenience', 23, 32, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 26, 29, 0, { autoRoad: true });
    admitResidents(sim, 6);

    const startPlayerCash = sim.getState().playerCash ?? 0;
    const beforeWaived = sim.getState().totals.creativeWaivedConstruction ?? 0;
    expect(beforeWaived).toBeGreaterThan(0);

    // Run 6 full days of simulation.
    sim.advanceHours(24 * 6);

    const st = sim.getState();
    expect(st.residents.length).toBeGreaterThanOrEqual(6);
    expect(st.residents.some((r) => r.workplaceId !== null)).toBe(true);
    // Real taxes or upkeep occurred, and conservation error remains strictly 0.
    expect(st.totals.upkeep).toBeGreaterThan(0);
    expect(st.playerCash).toBe(startPlayerCash);
    expect(st.totals.creativeWaivedConstruction).toBe(beforeWaived);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('life_economy mode blocks locked buildings and over-budget blueprint copies', () => {
    const sim = CitySimulation.createNew('经营约束', 6004, 'life_economy');
    expect(sim.getGameMode()).toBe('life_economy');
    expect(sim.isBuildingUnlocked('landmark_cathedral')).toBe(false);

    // Locked landmark cannot be placed on day 1.
    const cath = sim.placeBuilding('landmark_cathedral', 22, 24, 0, { autoRoad: true });
    expect(cath.ok).toBe(false);

    // Spend treasury down so copying a blueprint is unaffordable.
    const design = createDefaultCustomHouseDesign();
    const bp = createBlueprintFromDesign({
      name: '标准双卧',
      baseDefId: 'house_custom',
      design,
      defaultYawDeg: 0,
    });
    sim.getState().treasury = 50; // simulate tight budget
    const bpPlace = sim.placeBuilding(bp.baseDefId, 16, 28, 0, {
      autoRoad: true,
      customDesign: bp.design,
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    });
    expect(bpPlace.ok).toBe(false);
    expect(bpPlace.code).toBe('invalid_placement');
    expect(sim.getState().buildings.length).toBe(0);
    expect(sim.getState().treasury).toBe(50);

    // Restore honest starting balance via fresh sim for road/house checks.
    const fresh = CitySimulation.createNew('预算校验', 6005, 'life_economy');
    expect(fresh.getState().treasury).toBe(ECONOMY_CONFIG.startingTreasury);
    const okPlace = fresh.placeBuilding(bp.baseDefId, 16, 28, 0, {
      autoRoad: true,
      customDesign: bp.design,
    });
    expect(okPlace.ok).toBe(true);
    expect(fresh.getState().treasury).toBeLessThan(ECONOMY_CONFIG.startingTreasury);
    expect(fresh.checkMoneyConservation().diff).toBe(0);
  });

  it('single self-use home runs unhindered in both modes and survives save/load roundtrip', () => {
    for (const mode of ['life_economy', 'creative'] as const) {
      const sim = CitySimulation.createNew(`独居_${mode}`, mode === 'creative' ? 6006 : 6007, mode);
      const placed = sim.placeBuilding('house_custom', 14, 28, 0, { autoRoad: true });
      expect(placed.ok).toBe(true);
      const hid = placed.placedIds![0]!;

      const selfRes = sim.setPropertyMode(hid, 'self_use');
      expect(selfRes.ok).toBe(true);
      expect(sim.getState().playerHomeBuildingId).toBe(hid);

      if (mode === 'creative') {
        // Creative self-use does not force spending personal cash.
        expect(sim.getState().playerCash).toBe(ECONOMY_CONFIG.startingPlayerCash);
      } else {
        // Life economy self-use legitimately transfers buildCost from playerCash -> treasury.
        expect(sim.getState().playerCash).toBeLessThan(ECONOMY_CONFIG.startingPlayerCash);
      }

      // Live alone for 5 days with zero shops/workplaces/parks.
      sim.advanceHours(24 * 5);
      expect(sim.getState().playerHomeBuildingId).toBe(hid);
      expect(sim.getBuildingById(hid)?.property?.mode).toBe('self_use');
      expect(sim.getBuildingById(hid)?.residentIds.length).toBe(0);
      expect(sim.checkMoneyConservation().diff).toBe(0);

      // Save/load roundtrip preserves gameMode, builtFree, waived totals, and home ownership.
      const saved = structuredClone(sim.getState());
      const loaded = CitySimulation.fromState(saved);
      expect(loaded.getGameMode()).toBe(mode);
      expect(loaded.getState().playerHomeBuildingId).toBe(hid);
      expect(loaded.getBuildingById(hid)?.builtFree).toBe(mode === 'creative' ? true : undefined);
      expect(loaded.getState().totals.creativeWaivedConstruction).toBe(
        saved.totals.creativeWaivedConstruction,
      );
      expect(loaded.checkMoneyConservation().diff).toBe(0);

      if (mode === 'creative') {
        // After reload, low treasury diagnostics are still suppressed.
        loaded.getState().treasury = -100;
        expect(loaded.getDiagnostics().some((d) => d.id === 'low_treasury')).toBe(false);
      }
    }
  });
});
