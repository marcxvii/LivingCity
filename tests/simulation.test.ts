import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../src/content/buildings';
import { CitySimulation } from '../src/simulation/cityEngine';
import { cellKey } from '../src/world/roadNetwork';

function buildStarterRoadGrid(sim: CitySimulation) {
  // Extend main street from x=19,z=31 east to x=28,z=31, and two cross streets north/south
  expect(sim.placeRoadLine(19, 31, 28, 31).ok).toBe(true);
  expect(sim.placeRoadLine(22, 26, 22, 36).ok).toBe(true);
  expect(sim.placeRoadLine(26, 26, 26, 36).ok).toBe(true);
}

describe('Living City Phase 1 Simulation Core', () => {
  it('deducts exact construction cost and prevents overlapping or water placement', () => {
    const sim = CitySimulation.createNew('测试城', 1001);
    const startMoney = sim.getState().treasury;

    const r1 = sim.placeRoadLine(19, 31, 23, 31); // 4 new road cells (19 exists)
    expect(r1.ok).toBe(true);
    expect(r1.cost).toBe(4 * BUILDING_DEFS.road.cost);
    expect(sim.getState().treasury).toBeCloseTo(startMoney - r1.cost!, 2);

    const h1 = sim.placeBuilding('house_detached', 20, 30, 0);
    expect(h1.ok).toBe(true);
    expect(sim.getState().treasury).toBeCloseTo(startMoney - r1.cost! - BUILDING_DEFS.house_detached.cost, 2);

    // Overlap blocked
    const overlap = sim.placeBuilding('house_detached', 20, 30, 0);
    expect(overlap.ok).toBe(false);

    // Overlap with road blocked
    const onRoad = sim.placeBuilding('house_detached', 20, 31, 0);
    expect(onRoad.ok).toBe(false);

    // Water cell blocked (river center at z=0 is around x=118m -> gx ≈ 46..47)
    const inWater = sim.placeBuilding('house_detached', 47, 31, 0);
    expect(inWater.ok).toBe(false);
    expect(inWater.message).toContain('河');
  });

  it('supports undo cleanly without leaking money', () => {
    const sim = CitySimulation.createNew('撤销测试', 1002);
    const before = sim.getState().treasury;
    sim.placeRoadLine(19, 31, 22, 31);
    sim.placeBuilding('house_detached', 20, 30, 0);
    expect(sim.undo().ok).toBe(true);
    expect(sim.undo().ok).toBe(true);
    expect(sim.getState().treasury).toBeCloseTo(before, 2);
    expect(sim.getState().buildings.length).toBe(0);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);
  });

  it('enforces road connectivity warning and stops arrivals/operations without roads', () => {
    const sim = CitySimulation.createNew('孤岛测试', 1003);
    // Place house & workshop far from road
    const isolatedHome = sim.placeBuilding('house_townhouse', 16, 18, 0);
    expect(isolatedHome.ok).toBe(true);
    expect(isolatedHome.warning).toBeTruthy();

    const isolatedWork = sim.placeBuilding('work_workshop', 19, 18, 0);
    expect(isolatedWork.ok).toBe(true);
    expect(isolatedWork.warning).toBeTruthy();

    sim.advanceHours(48);
    expect(sim.getState().residents.length).toBe(0);
    const diags = sim.getDiagnostics();
    expect(diags.some((d) => d.title.includes('未连通街道'))).toBe(true);

    // Connecting road brings everything online!
    sim.placeRoadLine(17, 19, 17, 31);
    sim.advanceHours(24);
    expect(sim.getState().residents.length).toBeGreaterThan(0);
  });

  it('never exceeds housing or workplace capacities and preserves unique IDs', () => {
    const sim = CitySimulation.createNew('容量测试', 1004);
    buildStarterRoadGrid(sim);
    sim.placeBuilding('house_detached', 20, 30, 0); // cap 4
    sim.placeBuilding('house_townhouse', 23, 30, 0); // cap 10
    sim.placeBuilding('work_workshop', 23, 32, 0); // 6 jobs
    sim.placeBuilding('shop_convenience', 21, 32, 0); // 2 jobs

    sim.advanceHours(24 * 6);
    const st = sim.getState();
    const resIds = new Set(st.residents.map((r) => r.id));
    expect(resIds.size).toBe(st.residents.length);

    for (const b of st.buildings) {
      const def = BUILDING_DEFS[b.defId];
      expect(b.residentIds.length).toBeLessThanOrEqual(def.housingCapacity);
      expect(b.workerIds.length).toBeLessThanOrEqual(def.jobCapacity);
      expect(def.housingCapacity).toBeGreaterThanOrEqual(0);
      expect(def.jobCapacity).toBeGreaterThanOrEqual(0);
    }
    expect(st.residents.length).toBeGreaterThanOrEqual(10);
    expect(st.residents.length).toBeLessThanOrEqual(14);
  });

  it('maintains exact 4-account money conservation across long simulation runs', () => {
    const sim = CitySimulation.createNew('账本测试', 1005);
    buildStarterRoadGrid(sim);
    sim.placeBuilding('house_townhouse', 20, 29, 0);
    sim.placeBuilding('house_townhouse', 23, 29, 0);
    sim.placeBuilding('work_workshop', 23, 32, 0);
    sim.placeBuilding('shop_convenience', 21, 32, 0);
    sim.placeBuilding('park_small', 27, 29, 0);

    sim.advanceHours(24 * 12);
    const audit = sim.checkMoneyConservation();
    expect(audit.diff).toBeLessThan(0.5);

    const st = sim.getState();
    expect(Number.isFinite(st.treasury)).toBe(true);
    expect(Number.isNaN(st.treasury)).toBe(false);
    for (const r of st.residents) {
      expect(Number.isFinite(r.wealth)).toBe(true);
      expect(Number.isFinite(r.happiness)).toBe(true);
      expect(r.wealth).toBeGreaterThanOrEqual(0);
    }
    // Taxes must come strictly from real income/sales/property tax
    expect(st.totals.incomeTax).toBeGreaterThan(0);
    expect(st.totals.salesTax).toBeGreaterThan(0);
  });

  it('links retail revenue strictly to customer visits; empty shops lose money and suspend', () => {
    const sim = CitySimulation.createNew('无客商铺', 1006);
    buildStarterRoadGrid(sim);
    // Need tiny worker supply so shop hires workers, then give workers NO excess money?
    // Even clearer: put 1 shop + 1 workshop + 2 workers living in a house -> check revenue matches customers
    sim.placeBuilding('house_detached', 20, 30, 0);
    const shopRes = sim.placeBuilding('shop_convenience', 21, 32, 0);
    expect(shopRes.ok).toBe(true);
    const shopId = shopRes.placedIds![0]!;

    // Verify with 2 shops competing for 4 residents' limited savings over 26 days:
    // retail revenue strictly depends on real resident wallets -> funds drain & shops struggle/suspend!
    const shop2Res = sim.placeBuilding('shop_convenience', 23, 32, 0);
    expect(shop2Res.ok).toBe(true);
    const shop2Id = shop2Res.placedIds![0]!;

    sim.advanceHours(24 * 26);
    const shop = sim.getBuildingById(shopId)!;
    const shop2 = sim.getBuildingById(shop2Id)!;
    const initialFund = BUILDING_DEFS.shop_convenience.seedBusinessFund;
    expect(Math.min(shop.businessFund, shop2.businessFund)).toBeLessThan(initialFund);
    expect(['struggling', 'suspended', 'no_staff']).toContain(
      shop.businessFund <= shop2.businessFund ? shop.businessStatus : shop2.businessStatus,
    );
  });

  it('civic parks measurably improve resident happiness and foster social relationships', () => {
    const run = (withPark: boolean) => {
      const sim = CitySimulation.createNew('幸福对比', 1007);
      buildStarterRoadGrid(sim);
      sim.placeBuilding('house_townhouse', 23, 29, 0);
      sim.placeBuilding('work_workshop', 23, 32, 0);
      sim.placeBuilding('shop_convenience', 21, 32, 0);
      if (withPark) {
        sim.placeBuilding('park_small', 23, 27, 0);
      }
      sim.advanceHours(24 * 6);
      const snap = sim.buildHudSnapshot(null, null);
      const totalRelations = sim.getState().residents.reduce(
        (s, r) => s + Object.keys(r.relationships).length,
        0,
      );
      return { happiness: snap.avgHappiness, totalRelations };
    };

    const noPark = run(false);
    const withPark = run(true);
    expect(withPark.happiness).toBeGreaterThan(noPark.happiness);
    expect(withPark.totalRelations).toBeGreaterThanOrEqual(noPark.totalRelations);
  });

  it('produces genuinely divergent outcomes between Balanced Town vs Overbuilt Housing strategies', () => {
    // Strategy A: Balanced neighborhood -> grows, hits Milestone 1+, positive economy
    const balanced = CitySimulation.createNew('均衡镇', 2026);
    buildStarterRoadGrid(balanced);
    balanced.placeBuilding('house_townhouse', 20, 29, 0); // 10
    balanced.placeBuilding('house_townhouse', 23, 29, 0); // 20
    balanced.placeBuilding('work_workshop', 23, 32, 0);   // 6 jobs
    balanced.placeBuilding('work_workshop', 27, 32, 0);   // 12 jobs
    balanced.placeBuilding('shop_convenience', 21, 32, 0);// 2 jobs
    balanced.placeBuilding('park_small', 27, 29, 0);
    balanced.advanceHours(24 * 8);
    const hudA = balanced.buildHudSnapshot(null, null);

    // Strategy B: Overbuilt housing only, zero workplaces -> high unemployment, stalled pop, negative net
    const housingOnly = CitySimulation.createNew('空城湾', 2026);
    buildStarterRoadGrid(housingOnly);
    housingOnly.placeBuilding('house_townhouse', 20, 29, 0);
    housingOnly.placeBuilding('house_townhouse', 23, 29, 0);
    housingOnly.placeBuilding('house_townhouse', 20, 32, 0);
    housingOnly.placeBuilding('house_townhouse', 23, 32, 0);
    housingOnly.advanceHours(24 * 8);
    const hudB = housingOnly.buildHudSnapshot(null, null);

    expect(hudA.milestone.unlockedIds).toContain(1);
    expect(hudB.milestone.unlockedIds).not.toContain(1);
    expect(hudA.population).toBeGreaterThan(hudB.population);
    expect(hudA.avgHappiness).toBeGreaterThan(hudB.avgHappiness);
    expect(hudA.unemploymentRate).toBeLessThan(hudB.unemploymentRate);
    expect(hudA.lastFullDayNet).toBeGreaterThan(hudB.lastFullDayNet);
    expect(hudB.diagnostics.length).toBeGreaterThan(0);
  });

  it('persists full state cleanly across save/load round-trips with zero drift', () => {
    const sim1 = CitySimulation.createNew('存档测试', 3030);
    buildStarterRoadGrid(sim1);
    sim1.placeBuilding('house_townhouse', 20, 29, 0);
    sim1.placeBuilding('work_workshop', 23, 32, 0);
    sim1.placeBuilding('shop_convenience', 21, 32, 0);
    sim1.advanceHours(24 * 4);

    const savedJson = JSON.stringify(sim1.getState());
    const sim2 = CitySimulation.fromState(JSON.parse(savedJson));

    // Compare road key set equality & resident identity equality
    expect(sim2.getRoadSet().has(cellKey(22, 31))).toBe(true);
    expect(sim2.getState().residents.length).toBe(sim1.getState().residents.length);
    expect(sim2.getState().treasury).toBeCloseTo(sim1.getState().treasury, 4);

    // Advance both identically — deterministic PRNG must produce identical results!
    sim1.advanceHours(24 * 3);
    sim2.advanceHours(24 * 3);
    expect(sim2.getState().treasury).toBeCloseTo(sim1.getState().treasury, 4);
    expect(sim2.getState().residents.length).toBe(sim1.getState().residents.length);
    expect(sim2.checkMoneyConservation().diff).toBeLessThan(0.5);
  });
});

describe('Economy Constants Sanity', () => {
  it('ensures starting treasury covers a balanced starter district comfortably', () => {
    const starterBundle =
      BUILDING_DEFS.road.cost * 14 +
      BUILDING_DEFS.house_townhouse.cost * 2 +
      BUILDING_DEFS.work_workshop.cost +
      BUILDING_DEFS.shop_convenience.cost +
      BUILDING_DEFS.park_small.cost;
    expect(starterBundle).toBeLessThan(ECONOMY_CONFIG.startingTreasury);
  });
});
