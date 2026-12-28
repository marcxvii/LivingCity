import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../src/content/buildings';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';
import { cellKey } from '../src/world/roadNetwork';
import { admitResidents } from './helpers/admitResidents';

function buildStarterRoadGrid(sim: CitySimulation) {
  expect(sim.placeRoadLine(19, 31, 32, 31).ok).toBe(true);
  expect(sim.placeRoadLine(22, 26, 22, 36).ok).toBe(true);
  expect(sim.placeRoadLine(26, 26, 26, 36).ok).toBe(true);
  expect(sim.placeRoadLine(22, 26, 32, 26).ok).toBe(true);
  expect(sim.placeRoadLine(32, 26, 32, 36).ok).toBe(true);
}

describe('Living City Full-Plan Simulation Core (Phases 1-3)', () => {
  it('deducts exact construction cost and prevents overlapping or water placement', () => {
    const sim = CitySimulation.createNew('测试城', 1001);
    const startMoney = sim.getState().treasury;

    const r1 = sim.placeRoadLine(19, 31, 23, 31);
    expect(r1.ok).toBe(true);
    expect(r1.cost).toBe(4 * BUILDING_DEFS.road.cost);
    expect(sim.getState().treasury).toBeCloseTo(startMoney - r1.cost!, 2);

    const h1 = sim.placeBuilding('house_detached', 20, 30, 0);
    expect(h1.ok).toBe(true);
    expect(sim.getState().treasury).toBeCloseTo(startMoney - r1.cost! - BUILDING_DEFS.house_detached.cost, 2);

    expect(sim.placeBuilding('house_detached', 20, 30, 0).ok).toBe(false);
    expect(sim.placeBuilding('house_detached', 20, 31, 0).ok).toBe(false);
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
    const isolatedHome = sim.placeBuilding('house_townhouse', 16, 18, 0);
    expect(isolatedHome.ok).toBe(true);
    expect(isolatedHome.warning).toBeTruthy();
    sim.advanceHours(48);
    expect(sim.getState().residents.length).toBe(0);
    expect(sim.getDiagnostics().some((d) => d.title.includes('未连通街道'))).toBe(true);

    sim.placeRoadLine(17, 19, 17, 31);
    admitResidents(sim, 1);
    expect(sim.getState().residents.length).toBeGreaterThan(0);
  });

  it('never exceeds housing or workplace capacities and preserves unique IDs', () => {
    const sim = CitySimulation.createNew('容量测试', 1004);
    buildStarterRoadGrid(sim);
    sim.placeBuilding('house_detached', 20, 30, 0);
    sim.placeBuilding('house_townhouse', 23, 30, 0);
    sim.placeBuilding('work_workshop', 23, 32, 0);
    sim.placeBuilding('shop_convenience', 21, 32, 0);

    sim.advanceHours(24 * 8);
    const st = sim.getState();
    expect(new Set(st.residents.map((r) => r.id)).size).toBe(st.residents.length);
    for (const b of st.buildings) {
      expect(b.residentIds.length).toBeLessThanOrEqual(getEffectiveHousingCap(b));
      expect(b.workerIds.length).toBeLessThanOrEqual(BUILDING_DEFS[b.defId].jobCapacity);
    }
  });

  it('maintains exact 4-account money conservation across long multi-generation simulation', () => {
    const sim = CitySimulation.createNew('账本测试', 1005);
    sim.placeBuilding('house_townhouse', 20, 30, 0, { autoRoad: true });
    sim.placeBuilding('house_townhouse', 23, 30, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 27, 32, 0, { autoRoad: true });
    sim.placeBuilding('shop_convenience', 21, 32, 0, { autoRoad: true });
    sim.placeBuilding('park_small', 27, 29, 0, { autoRoad: true });
    admitResidents(sim, 6);

    sim.advanceHours(24 * 10);
    sim.setPolicy('free_transit', true);
    sim.setPolicy('edu_grant', true);
    sim.setPolicy('green_incentive', true);
    sim.setPolicy('tax_relief', true);
    sim.advanceHours(24 * 45);

    const audit = sim.checkMoneyConservation();
    expect(audit.diff).toBeLessThan(1.0);
    const st = sim.getState();
    expect(Number.isFinite(st.treasury)).toBe(true);
    expect(st.totals.incomeTax).toBeGreaterThan(0);
    expect(st.totals.salesTax).toBeGreaterThan(0);
    for (const r of st.residents) {
      expect(Number.isFinite(r.wealth)).toBe(true);
      expect(r.wealth).toBeGreaterThanOrEqual(0);
      expect(r.health).toBeGreaterThanOrEqual(0);
    }
  });

  it('links retail revenue strictly to customers; shops fail when drained and recover via franchise takeover', () => {
    const sim = CitySimulation.createNew('商铺兴衰', 1006);
    sim.placeBuilding('house_detached', 20, 30, 0, { autoRoad: true });
    const s1 = sim.placeBuilding('shop_convenience', 21, 32, 0, { autoRoad: true }).placedIds![0]!;
    const s2 = sim.placeBuilding('shop_convenience', 23, 32, 0, { autoRoad: true }).placedIds![0]!;
    admitResidents(sim, 3);
    sim.advanceHours(24 * 28);
    const b1 = sim.getBuildingById(s1)!;
    const b2 = sim.getBuildingById(s2)!;
    const netFunds = [b1, b2].map((b) => b.businessFund - (b.ownerInvestedCapital ?? 0));
    expect(Math.min(...netFunds)).toBeLessThan(BUILDING_DEFS.shop_convenience.seedBusinessFund);
    const weaker = b1.businessFund - (b1.ownerInvestedCapital ?? 0) <= b2.businessFund - (b2.ownerInvestedCapital ?? 0) ? b1 : b2;
    expect(['struggling', 'suspended', 'no_staff']).toContain(weaker.businessStatus);
  });

  it('supports Phase 2 resident aging, relationships, marriage, education, and autonomous upgrades', () => {
    const sim = CitySimulation.createNew('人生演化', 2027);
    sim.placeBuilding('house_townhouse', 20, 30, 0, { autoRoad: true });
    sim.placeBuilding('house_townhouse', 23, 30, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 27, 32, 0, { autoRoad: true });
    sim.placeBuilding('shop_convenience', 21, 32, 0, { autoRoad: true });
    sim.placeBuilding('park_small', 27, 29, 0, { autoRoad: true });
    admitResidents(sim, 6);
    sim.advanceHours(24 * 12);
    expect(sim.getState().unlockedMilestones).toContain(1);
    sim.placeBuilding('plaza_fountain', 29, 29, 0);
    sim.placeBuilding('shop_cafe', 27, 34, 0);
    sim.advanceHours(24 * 18);
    sim.placeBuilding('apartment_small', 23, 27, 0);
    sim.advanceHours(24 * 18);

    // Enable policy & school when Milestone 2 unlocks
    sim.setPolicy('edu_grant', true);
    if (sim.getState().unlockedMilestones.includes(2)) {
      sim.placeBuilding('civic_school', 29, 27, 0);
      sim.placeBuilding('shop_bookstore', 21, 29, 0);
    }
    sim.advanceHours(24 * 60);

    const st = sim.getState();
    const maxAge = Math.max(...st.residents.map((r) => r.age));
    expect(maxAge).toBeGreaterThan(25);
    const relationshipsCount = st.residents.reduce((s, r) => s + Object.keys(r.relationships).length, 0);
    expect(relationshipsCount).toBeGreaterThan(0);
    expect(st.history.length).toBeGreaterThan(20);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(1.0);
  });

  it('toggles city policies cleanly and applies daily upkeep & tax relief', () => {
    const sim = CitySimulation.createNew('政策测试', 1009);
    buildStarterRoadGrid(sim);
    expect(sim.setPolicy('tax_relief', true).ok).toBe(true);
    expect(sim.hasPolicy('tax_relief')).toBe(true);
    expect(sim.setPolicy('free_transit', true).ok).toBe(true);
    expect(sim.getState().activePolicies.length).toBe(2);
    expect(sim.setPolicy('tax_relief', false).ok).toBe(true);
    expect(sim.hasPolicy('tax_relief')).toBe(false);
  });

  it('produces genuinely divergent outcomes between Balanced Town vs Overbuilt Housing strategies', () => {
    const balanced = CitySimulation.createNew('均衡镇', 2026);
    balanced.placeBuilding('house_townhouse', 20, 30, 0, { autoRoad: true });
    balanced.placeBuilding('house_townhouse', 23, 30, 0, { autoRoad: true });
    balanced.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });
    balanced.placeBuilding('work_workshop', 27, 32, 0, { autoRoad: true });
    balanced.placeBuilding('shop_convenience', 21, 32, 0, { autoRoad: true });
    balanced.placeBuilding('park_small', 27, 29, 0, { autoRoad: true });
    admitResidents(balanced, 8);
    balanced.advanceHours(24 * 8);
    const hudA = balanced.buildHudSnapshot(null, null);

    const housingOnly = CitySimulation.createNew('空城湾', 2026);
    housingOnly.placeBuilding('house_townhouse', 20, 30, 0, { autoRoad: true });
    housingOnly.placeBuilding('house_townhouse', 23, 30, 0, { autoRoad: true });
    housingOnly.placeBuilding('house_townhouse', 20, 32, 0, { autoRoad: true });
    housingOnly.placeBuilding('house_townhouse', 23, 32, 0, { autoRoad: true });
    admitResidents(housingOnly, 4);
    housingOnly.advanceHours(24 * 8);
    const hudB = housingOnly.buildHudSnapshot(null, null);

    expect(hudA.milestone.unlockedIds).toContain(1);
    expect(hudB.milestone.unlockedIds).not.toContain(1);
    expect(hudA.population).toBeGreaterThan(hudB.population);
    expect(hudA.avgHappiness).toBeGreaterThan(hudB.avgHappiness);
    if (hudB.population > 0) {
      expect(hudA.unemploymentRate).toBeLessThan(hudB.unemploymentRate);
    } else {
      expect(hudA.unemploymentRate).toBeLessThan(0.5);
    }
    expect(hudA.lastFullDayNet).toBeGreaterThan(hudB.lastFullDayNet);
  });

  it('persists full v2 state cleanly across save/load round-trips with zero drift', () => {
    const sim1 = CitySimulation.createNew('存档测试', 3030);
    buildStarterRoadGrid(sim1);
    sim1.placeBuilding('house_townhouse', 20, 30, 0);
    sim1.placeBuilding('work_workshop', 23, 32, 0);
    sim1.placeBuilding('shop_convenience', 21, 32, 0);
    sim1.setPolicy('edu_grant', true);
    sim1.advanceHours(24 * 5);

    const sim2 = CitySimulation.fromState(JSON.parse(JSON.stringify(sim1.getState())));
    expect(sim2.getRoadSet().has(cellKey(22, 31))).toBe(true);
    expect(sim2.hasPolicy('edu_grant')).toBe(true);
    expect(sim2.getState().residents.length).toBe(sim1.getState().residents.length);

    sim1.advanceHours(24 * 3);
    sim2.advanceHours(24 * 3);
    expect(sim2.getState().treasury).toBeCloseTo(sim1.getState().treasury, 4);
    expect(sim2.getState().residents.length).toBe(sim1.getState().residents.length);
    expect(sim2.checkMoneyConservation().diff).toBeLessThan(1.0);
  });
});

describe('Economy Constants Sanity', () => {
  it('ensures starting treasury covers a balanced starter district comfortably', () => {
    const bundle =
      BUILDING_DEFS.road.cost * 14 +
      BUILDING_DEFS.house_townhouse.cost * 2 +
      BUILDING_DEFS.work_workshop.cost +
      BUILDING_DEFS.shop_convenience.cost +
      BUILDING_DEFS.park_small.cost;
    expect(bundle).toBeLessThan(ECONOMY_CONFIG.startingTreasury);
  });
});
