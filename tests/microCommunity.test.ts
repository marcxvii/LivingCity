import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../src/content/buildings';
import { MILESTONES } from '../src/content/milestones';
import {
  extractFamilyName,
  formatFamilyLabel,
  inferNationalityFromName,
  pickMultinationalIdentity,
} from '../src/content/residents';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';
import { getFamilySurname } from '../src/simulation/familyMemory';
import { admitResidents } from './helpers/admitResidents';

describe('Micro-community Step 1: facade-matched capacities, milestones & multinational names', () => {
  it('matches residential capacities to visible front windows/units and uses micro-community soft cap', () => {
    expect(BUILDING_DEFS.house_detached.housingCapacity).toBe(3);
    expect(BUILDING_DEFS.house_custom.housingCapacity).toBe(2);
    expect(BUILDING_DEFS.house_townhouse.housingCapacity).toBe(6);
    expect(BUILDING_DEFS.house_luxury.housingCapacity).toBe(5);
    expect(BUILDING_DEFS.mixed_shophouse.housingCapacity).toBe(6);
    expect(BUILDING_DEFS.apartment_small.housingCapacity).toBe(12);
    expect(BUILDING_DEFS.apartment_highrise.housingCapacity).toBe(16);
    expect(ECONOMY_CONFIG.maxResidentsPhase1).toBe(48);

    // Small-community milestones stay comfortably below the 48-person soft ceiling
    expect(MILESTONES.find((m) => m.id === 1)?.evaluate({
      happyNeighbors: 0, settledNeighbors: 0, specialtyCount: 0, festivalSeasons: 0,
      population: 6,
      employedCount: 4,
      employmentRate: 0.7,
      connectedRoadCells: 6,
      activeWorkplaces: 1,
      activeShops: 1,
      avgHappiness: 70,
      lastFullDayNetIncome: 10,
      fullDaysCompleted: 1,
      hasSchoolOrLibrary: false,
      hasHospital: false,
      hasTechOrOffice: false,
      hasCathedral: false,
      distinctShopTypes: 1,
    }).every((r) => r.met)).toBe(true);
    expect(MILESTONES.find((m) => m.id === 6)?.evaluate({
      happyNeighbors: 0, settledNeighbors: 0, specialtyCount: 0, festivalSeasons: 0,
      population: 42,
      employedCount: 30,
      employmentRate: 0.85,
      connectedRoadCells: 20,
      activeWorkplaces: 3,
      activeShops: 3,
      avgHappiness: 75,
      lastFullDayNetIncome: 50,
      fullDaysCompleted: 5,
      hasSchoolOrLibrary: true,
      hasHospital: true,
      hasTechOrOffice: true,
      hasCathedral: true,
      distinctShopTypes: 3,
    }).every((r) => r.met)).toBe(true);
  });

  it('counts attended seasons once and lets a small community meet the population requirement', () => {
    const sim = CitySimulation.createNew('四季', 123, 'life_economy');
    const state = sim.getState();
    state.unlockedMilestones = [1, 2];
    state.activeSpecialties = ['garden_city', 'slow_tourism'];
    const festival = {
      id: 1, day: 5, name: '春日市集', venueLabel: '公园', kind: 'spring_market' as const,
      attendeeCount: 2, residentSpendCollected: 0, tourismCollected: 0,
    };
    state.festivalHistory = [
      { ...festival, season: 'spring' }, { ...festival, season: 'spring' },
      { ...festival, season: 'summer' }, { ...festival, season: 'autumn' },
      { ...festival, season: 'winter', attendeeCount: 0 },
    ];
    const before = sim.buildHudSnapshot(null, null).milestone;
    expect(before.reputation).toMatchObject({ score: 13, seasons: 3 });
    expect(before.requirements[0]?.met).toBe(false);
    state.festivalHistory[4]!.attendeeCount = 1;
    const after = CitySimulation.fromState(structuredClone(state)).buildHudSnapshot(null, null).milestone;
    expect(after.reputation.score).toBe(16);
    expect(after.requirements.map(r => r.met)).toEqual([true, false, false]);
    expect(after.unlockedIds).toEqual([1, 2]);
  });

  it('generates realistic Chinese, English, and Japanese names and inherits nationality & surname', () => {
    const rng = { seed: 42 };
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const id = pickMultinationalIdentity(rng, i % 2 === 0 ? 'male' : 'female');
      seen.add(id.nationality);
      expect(id.fullName.length).toBeGreaterThanOrEqual(2);
      expect(inferNationalityFromName(id.fullName)).toBe(id.nationality);
      expect(extractFamilyName({ name: id.fullName })).toBe(id.familyName);
    }
    expect(seen.has('cn')).toBe(true);
    expect(seen.has('en')).toBe(true);
    expect(seen.has('jp')).toBe(true);

    // Child inherits English surname (last token), Japanese surname (first token), and Chinese surname
    const enChild = pickMultinationalIdentity(rng, 'male', { name: 'Claire Bennett', nationality: 'en', familyName: 'Bennett' });
    expect(enChild.nationality).toBe('en');
    expect(enChild.fullName.endsWith(' Bennett')).toBe(true);
    expect(formatFamilyLabel({ name: 'Claire Bennett' })).toBe('Bennett家');

    const jpChild = pickMultinationalIdentity(rng, 'female', { name: '佐藤 結衣', nationality: 'jp', familyName: '佐藤' });
    expect(jpChild.nationality).toBe('jp');
    expect(jpChild.fullName.startsWith('佐藤 ')).toBe(true);
    expect(formatFamilyLabel({ name: '佐藤 結衣' })).toBe('佐藤家');

    const cnChild = pickMultinationalIdentity(rng, 'female', { name: '陈明远', nationality: 'cn', familyName: '陈' });
    expect(cnChild.nationality).toBe('cn');
    expect(cnChild.fullName.startsWith('陈')).toBe(true);
    expect(formatFamilyLabel({ name: '陈明远' })).toBe('陈家');
  });

  it('formats family surnames properly and preserves legacy saves exceeding the new soft cap without eviction', () => {
    const sim = CitySimulation.createNew('微缩社区测试', 909, 'creative');
    expect(sim.placeRoadLine(18, 31, 34, 31).ok).toBe(true);
    expect(sim.placeRoadLine(22, 24, 22, 34).ok).toBe(true);
    expect(sim.placeRoadLine(28, 24, 28, 34).ok).toBe(true);
    expect(sim.placeBuilding('apartment_small', 19, 29, 0).ok).toBe(true);
    expect(sim.placeBuilding('apartment_small', 23, 29, 0).ok).toBe(true);
    expect(sim.placeBuilding('apartment_highrise', 29, 29, 0).ok).toBe(true);
    expect(sim.placeBuilding('apartment_highrise', 19, 25, 0).ok).toBe(true);
    expect(sim.placeBuilding('work_office', 25, 25, 0, { autoRoad: true }).ok).toBe(true);
    admitResidents(sim, 3);

    sim.advanceHours(24 * 12);
    const st = sim.getState();
    expect(st.residents.length).toBeLessThanOrEqual(ECONOMY_CONFIG.maxResidentsPhase1);
    for (const b of st.buildings) {
      expect(b.residentIds.length).toBeLessThanOrEqual(getEffectiveHousingCap(b));
    }
    const label = getFamilySurname(st.residents.slice(0, 2));
    expect(label).toContain('家');

    // Simulate a legacy save with 55 residents exceeding the new 48 soft cap -> zero eviction on reload
    const clone = structuredClone(st);
    const apt = clone.buildings.find((b) => b.defId === 'apartment_highrise')!;
    const baseRes = clone.residents[0]!;
    while (clone.residents.length < 55) {
      const nextId = clone.nextResidentId++;
      const legacyR = structuredClone(baseRes);
      legacyR.id = nextId;
      legacyR.familyId = clone.nextFamilyId++;
      legacyR.name = 'Claire Bennett';
      delete legacyR.nationality;
      delete legacyR.familyName;
      legacyR.homeBuildingId = apt.id;
      legacyR.spouseId = null;
      legacyR.parentIds = [];
      legacyR.childrenIds = [];
      legacyR.workplaceId = null;
      apt.residentIds.push(nextId);
      clone.residents.push(legacyR);
    }
    const reloaded = CitySimulation.fromState(clone);
    expect(reloaded.getState().residents.length).toBe(55);
    const hydrated = reloaded.getState().residents.find((r) => r.name === 'Claire Bennett')!;
    expect(hydrated.nationality).toBe('en');
    expect(hydrated.familyName).toBe('Bennett');
  });

  it('balances micro-community jobs so shops can be staffed without megacity headcount', () => {
    expect(BUILDING_DEFS.shop_convenience.jobCapacity).toBe(1);
    expect(BUILDING_DEFS.shop_cafe.jobCapacity).toBe(2);
    expect(BUILDING_DEFS.shop_bookstore.jobCapacity).toBe(1);
    expect(BUILDING_DEFS.shop_restaurant.jobCapacity).toBe(3);
    expect(BUILDING_DEFS.shop_supermarket.jobCapacity).toBe(4);
    expect(BUILDING_DEFS.mixed_shophouse.jobCapacity).toBe(2);
    expect(BUILDING_DEFS.work_workshop.jobCapacity).toBe(4);
    expect(BUILDING_DEFS.work_office.jobCapacity).toBe(5);
    expect(BUILDING_DEFS.work_tech.jobCapacity).toBe(6);
  });
});
