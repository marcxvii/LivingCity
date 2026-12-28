import { describe, expect, it } from 'vitest';
import { buildFamilySummaries, deriveHouseholdWish, planResidentFurniturePurchase } from '../src/simulation/familyMemory';
import { ECONOMY_CONFIG } from '../src/content/buildings';
import { SEASON_DAYS, SEASONS_ORDER } from '../src/content/seasonsAndCivic';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { createBlueprintFromDesign } from '../src/house/houseTransforms';
import type { HouseDesign } from '../src/house/houseTypes';
import { CitySimulation } from '../src/simulation/cityEngine';
import { classifyResidentHousehold, evaluateHouseForProfile, getRepresentativeArchetypes } from '../src/simulation/realEstate';
import { getSeasonForDay } from '../src/simulation/seasonsAndCivic';
import { admitResidents } from './helpers/admitResidents';

function createTwoBedroomFamilyDesign(): HouseDesign {
  const base = createDefaultCustomHouseDesign();
  return {
    ...base,
    widthM: 10.5,
    depthM: 9.0,
    roofStyle: 'mansard',
    interiorWalls: [
      { id: 'w1', x1: -5.0, z1: -0.6, x2: 5.0, z2: -0.6, hasDoor: true, doorOffsetRatio: 0.5, doorWidthM: 1.0 },
      { id: 'w2', x1: 0, z1: -4.25, x2: 0, z2: -0.6, hasDoor: true, doorOffsetRatio: 0.45, doorWidthM: 0.9 },
    ],
    furniture: [
      { id: 'bed1', defId: 'bed_double', x: -3.0, z: -2.6, rotDeg: 0 },
      { id: 'bed2', defId: 'bed_single', x: 3.1, z: -2.6, rotDeg: 0 },
      { id: 'ward1', defId: 'wardrobe', x: -4.4, z: -2.6, rotDeg: 90 },
      { id: 'ns1', defId: 'nightstand', x: -1.6, z: -3.3, rotDeg: 0 },
      { id: 'sofa1', defId: 'sofa', x: -3.0, z: 2.2, rotDeg: 0 },
      { id: 'tbl1', defId: 'coffee_table', x: -3.0, z: 3.4, rotDeg: 0 },
      { id: 'kit1', defId: 'kitchen_counter', x: 3.2, z: 2.2, rotDeg: 180 },
      { id: 'dtbl1', defId: 'dining_table', x: 3.1, z: 0.6, rotDeg: 0 },
      { id: 'desk1', defId: 'desk', x: 4.1, z: -2.4, rotDeg: 90 },
      { id: 'bs1', defId: 'bookshelf', x: -4.6, z: 0.8, rotDeg: 90 },
      { id: 'plant1', defId: 'plant', x: 4.3, z: 3.6, rotDeg: 0 },
      { id: 'lamp1', defId: 'floor_lamp', x: -4.4, z: 3.4, rotDeg: 0 },
    ],
  };
}

describe('Real Estate, Ownership & Household Selection (02-04)', () => {
  it('compares same blueprint in two distinct locations (river/school vs inland)', () => {
    const sim = CitySimulation.createNew('同图两地', 4001);
    sim.placeRoadLine(19, 31, 40, 31);
    sim.placeBuilding('park_small', 37, 29, 0);
    sim.placeBuilding('work_workshop', 20, 29, 0);
    sim.placeBuilding('shop_convenience', 23, 32, 0);

    // Place identical blueprint design at two locations: near park/river vs inland near workshop
    const design = createTwoBedroomFamilyDesign();
    const bp = createBlueprintFromDesign({
      name: '晴岚双卧样板',
      baseDefId: 'house_custom',
      design,
    });

    const inlandId = sim.placeBuilding('house_custom', 20, 32, 0, {
      autoRoad: true,
      customDesign: structuredClone(bp.design),
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    }).placedIds![0]!;

    const riverId = sim.placeBuilding('house_custom', 39, 29, 0, {
      autoRoad: true,
      customDesign: structuredClone(bp.design),
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    }).placedIds![0]!;

    const valInland = sim.getPropertyValuation(inlandId)!;
    const valRiver = sim.getPropertyValuation(riverId)!;

    expect(valInland.buildCost).toBe(valRiver.buildCost);
    expect(valRiver.riverViewBonus).toBeGreaterThan(valInland.riverViewBonus);
    expect(valRiver.quietBonus).toBeGreaterThan(valInland.quietBonus);
    expect(valRiver.estimatedValue).toBeGreaterThan(valInland.estimatedValue);
    // Blueprint never leaks ownership or rent history
    expect(sim.getBuildingById(riverId)!.property).toBeUndefined();
  });

  it('compares two layouts on similar lots and explains why family-with-kids chooses 2BR over 1BR', () => {
    const sim = CitySimulation.createNew('同地两户型', 4002);
    sim.placeRoadLine(19, 31, 32, 31);

    // 1-bedroom compact layout
    const oneBr = createDefaultCustomHouseDesign();
    // Ensure only 1 bedroom / 2 beds max
    const id1BR = sim.placeBuilding('house_custom', 22, 29, 0, {
      autoRoad: true,
      customDesign: oneBr,
    }).placedIds![0]!;

    // 2-bedroom / 3-bed family layout right next to it
    const twoBr = createTwoBedroomFamilyDesign();
    const id2BR = sim.placeBuilding('house_custom', 25, 29, 0, {
      autoRoad: true,
      customDesign: twoBr,
    }).placedIds![0]!;

    const v1 = sim.getPropertyValuation(id1BR)!;
    const v2 = sim.getPropertyValuation(id2BR)!;
    expect(v2.bedroomCount).toBeGreaterThanOrEqual(2);
    expect(v2.bedCapacity).toBeGreaterThanOrEqual(3);
    expect(v2.estimatedValue).toBeGreaterThan(v1.estimatedValue);

    const familyProfile = getRepresentativeArchetypes().find((p) => p.archetype === 'family_with_kids')!;
    const r1 = evaluateHouseForProfile(sim.getBuildingById(id1BR)!, v1, familyProfile, sim.getState().buildings, { checkMode: 'rent' });
    const r2 = evaluateHouseForProfile(sim.getBuildingById(id2BR)!, v2, familyProfile, sim.getState().buildings, { checkMode: 'rent' });

    expect(r1.eligibleRent).toBe(false);
    expect(r1.blockers.some((m) => m.includes('卧室') || m.includes('床位'))).toBe(true);
    expect(r2.eligibleRent).toBe(true);
    expect(r2.reasons.some((m) => m.includes('卧室') || m.includes('床位'))).toBe(true);
    expect(r2.score).toBeGreaterThan(r1.score);
  });

  it('earns $0 while vacant, rejects overpriced rent with explainable reason, and collects rent when occupied', () => {
    const sim = CitySimulation.createNew('出租测试', 4003);
    sim.placeRoadLine(19, 31, 28, 31);
    sim.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });

    const hId = sim.placeBuilding('house_detached', 21, 30, 0, { autoRoad: true }).placedIds![0]!;
    const startPlayerCash = sim.getState().playerCash!;
    const startTreasury = sim.getState().treasury;

    // Acquire deed into player personal account (playerCash -> treasury)
    const acq = sim.acquirePropertyForPlayer(hId);
    expect(acq.ok).toBe(true);
    expect(sim.getState().playerCash).toBeCloseTo(startPlayerCash - acq.cost!, 2);
    expect(sim.getState().treasury).toBeCloseTo(startTreasury + acq.cost!, 2);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);

    // List at absurdly high rent ($99/day) -> must stay vacant and earn $0!
    expect(sim.setPropertyMode(hId, 'rent', { askingRentDaily: 99 }).ok).toBe(true);
    const cashAfterAcquire = sim.getState().playerCash!;
    sim.advanceHours(24 * 3);

    const bAfterExpensive = sim.getBuildingById(hId)!;
    expect(bAfterExpensive.residentIds.length).toBe(0);
    expect(bAfterExpensive.property!.totalRentCollected).toBe(0);
    expect(sim.getState().playerCash).toBeCloseTo(cashAfterAcquire, 2);

    // Lower rent to affordable $8/day -> a real approved traveler moves in and pays rent with 10% tax!
    expect(sim.updatePropertyPrice(hId, { askingRentDaily: 8 }).ok).toBe(true);
    admitResidents(sim, 1);
    sim.advanceHours(24 * 3);

    const bAfterAffordable = sim.getBuildingById(hId)!;
    expect(bAfterAffordable.residentIds.length).toBeGreaterThan(0);
    expect(bAfterAffordable.property!.totalRentCollected).toBeGreaterThan(0);
    expect(sim.getState().playerCash!).toBeGreaterThan(cashAfterAcquire);
    expect(sim.getState().totals.rentalTax ?? 0).toBeGreaterThan(0);
    expect(sim.getState().propertyTransactions!.some((t) => t.kind === 'rent')).toBe(true);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.1);
  });

  it('supports self_use exclusion, real private sale with transfer tax, and ownership protection', () => {
    const sim = CitySimulation.createNew('自住与出售', 4004);
    sim.placeRoadLine(19, 31, 30, 31);
    sim.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });

    // Self-use house: no arrivals, $0 rent
    const selfId = sim.placeBuilding('house_detached', 20, 30, 0, { autoRoad: true }).placedIds![0]!;
    expect(sim.setPropertyMode(selfId, 'self_use').ok).toBe(true);
    expect(sim.getState().playerHomeBuildingId).toBe(selfId);

    // Public house to bring in residents who earn & accumulate wealth
    sim.placeBuilding('house_townhouse', 23, 30, 0, { autoRoad: true });

    // Player-owned house listed for sale at affordable $140
    const saleId = sim.placeBuilding('house_detached', 27, 30, 0, { autoRoad: true }).placedIds![0]!;
    expect(sim.acquirePropertyForPlayer(saleId).ok).toBe(true);
    expect(sim.setPropertyMode(saleId, 'sale', { askingSalePrice: 140 }).ok).toBe(true);
    const cashBeforeSale = sim.getState().playerCash!;

    admitResidents(sim, 4);
    sim.advanceHours(24 * 6);

    // Self-use must stay completely private & empty
    expect(sim.getBuildingById(selfId)!.residentIds.length).toBe(0);
    expect(sim.getBuildingById(selfId)!.property!.totalRentCollected).toBe(0);

    // Sale listing must have executed honestly with 5% transfer tax
    const sold = sim.getBuildingById(saleId)!;
    expect(sold.property!.ownerKind).toBe('resident');
    expect(sold.property!.ownerResidentId).toBeDefined();
    expect(sold.property!.lastSalePrice).toBe(140);
    const expectedTax = Math.round(140 * ECONOMY_CONFIG.propertyTransferTaxRate * 100) / 100;
    expect(sim.getState().playerCash).toBeCloseTo(cashBeforeSale + (140 - expectedTax), 2);
    expect(sim.getState().totals.transferTax).toBeCloseTo(expectedTax, 2);
    expect(sim.getState().propertyTransactions!.some((t) => t.kind === 'sale' && t.grossAmount === 140)).toBe(true);

    // Private resident-owned deed cannot be forcibly reclaimed
    expect(sim.acquirePropertyForPlayer(saleId).ok).toBe(false);
    expect(sim.setPropertyMode(saleId, 'self_use').ok).toBe(false);
    expect(sim.checkMoneyConservation().diff).toBeLessThan(0.1);
  });

  it('preserves property deed across move & save/load and migrates legacy saves with zero conservation diff', () => {
    const sim = CitySimulation.createNew('迁移与移动', 4005);
    sim.placeRoadLine(19, 31, 30, 31);
    const hId = sim.placeBuilding('house_detached', 20, 30, 0, { autoRoad: true }).placedIds![0]!;
    expect(sim.acquirePropertyForPlayer(hId).ok).toBe(true);
    expect(sim.setPropertyMode(hId, 'rent', { askingRentDaily: 9 }).ok).toBe(true);
    sim.advanceHours(24 * 2);

    const moved = sim.moveBuilding(hId, 24, 30, 0, true);
    expect(moved.ok).toBe(true);
    const bAfterMove = sim.getBuildingById(hId)!;
    expect(bAfterMove.property!.ownerKind).toBe('player');
    expect(bAfterMove.property!.mode).toBe('rent');

    const saved = structuredClone(sim.getState());
    const reloaded = CitySimulation.fromState(saved);
    expect(reloaded.getBuildingById(hId)!.property!.ownerKind).toBe('player');
    expect(reloaded.getState().playerCash).toBeCloseTo(sim.getState().playerCash!, 2);
    expect(reloaded.checkMoneyConservation().diff).toBeLessThan(0.05);

    // Simulate a true legacy save that never had 02-04 real estate accounts or deeds
    const legSim = CitySimulation.createNew('旧档迁移', 4006);
    legSim.placeRoadLine(19, 31, 25, 31);
    legSim.placeBuilding('house_detached', 20, 30, 0, { autoRoad: true });
    legSim.advanceHours(24 * 2);
    const legacy = structuredClone(legSim.getState());
    delete legacy.playerCash;
    delete legacy.startingPlayerCash;
    delete legacy.playerHomeBuildingId;
    delete legacy.propertyTransactions;
    const migrated = CitySimulation.fromState(legacy);
    expect(migrated.getState().playerCash).toBe(ECONOMY_CONFIG.startingPlayerCash);
    expect(migrated.checkMoneyConservation().diff).toBeLessThan(0.05);
  });

  it('keeps independent adult children untouched during parent relocation and clears old lease (02-11)', () => {
    const sim = CitySimulation.createNew('家庭迁居回归', 1101, 'creative');
    sim.placeRoadLine(19, 31, 40, 31);
    expect(sim.placeBuilding('park_small', 33, 29, 0, { autoRoad: true }).ok).toBe(true);
    expect(sim.placeBuilding('civic_school', 35, 29, 0, { autoRoad: true }).ok).toBe(true);
    expect(sim.placeBuilding('work_workshop', 22, 32, 0, { autoRoad: true }).ok).toBe(true);
    sim.setGameMode('life_economy');

    // Old parent rental home (2+ beds) + adult child's separate rental home + tiny 1-bed house + suitable 2BR house
    const parentOldRes = sim.placeBuilding('house_townhouse', 20, 29, 0, { autoRoad: true });
    expect(parentOldRes.ok).toBe(true);
    const parentOldId = parentOldRes.placedIds![0]!;
    const childHomeRes = sim.placeBuilding('house_detached', 24, 29, 0, { autoRoad: true });
    expect(childHomeRes.ok).toBe(true);
    const childHomeId = childHomeRes.placedIds![0]!;
    const smallDesign = createDefaultCustomHouseDesign();
    // Convert bed_double -> bed_single in place so it stays strictly clear of walls/furniture (1 bed total)
    smallDesign.furniture = smallDesign.furniture.map((f) =>
      f.defId === 'bed_double' ? { ...f, defId: 'bed_single' as const } : f,
    );
    const tinyHouseRes = sim.placeBuilding('house_custom', 27, 29, 0, {
      autoRoad: true,
      customDesign: smallDesign,
    });
    expect(tinyHouseRes.ok, tinyHouseRes.message).toBe(true);
    const tinyHouseId = tinyHouseRes.placedIds![0]!;
    const bigHouseRes = sim.placeBuilding('house_custom', 30, 29, 0, {
      autoRoad: true,
      customDesign: createTwoBedroomFamilyDesign(),
    });
    expect(bigHouseRes.ok, bigHouseRes.message).toBe(true);
    const bigHouseId = bigHouseRes.placedIds![0]!;

    // Seed an exact co-resident family (dad, mom, minor child) + independent adult child in another rental
    sim.advanceHours(24);
    const st = sim.getState();
    st.day = 7;
    const parentOld = st.buildings.find((b) => b.id === parentOldId)!;
    const childHome = st.buildings.find((b) => b.id === childHomeId)!;
    const tinyHouse = st.buildings.find((b) => b.id === tinyHouseId)!;
    const bigHouse = st.buildings.find((b) => b.id === bigHouseId)!;

    // Clear auto-spawned occupants in our 4 controlled homes to construct deterministic scenario
    const clearHome = (b: typeof parentOld) => {
      st.residents = st.residents.filter((r) => !b.residentIds.includes(r.id));
      b.residentIds = [];
    };
    clearHome(parentOld);
    clearHome(childHome);
    clearHome(tinyHouse);
    clearHome(bigHouse);

    const dadId = st.nextResidentId++;
    const momId = st.nextResidentId++;
    const minorId = st.nextResidentId++;
    const adultKidId = st.nextResidentId++;
    const famId = st.nextFamilyId++;
    const makeRes = (
      id: number,
      name: string,
      age: number,
      lifeStage: 'child' | 'youth' | 'adult',
      homeId: number,
      movedInDay: number,
      wealth: number,
      income: number,
    ) => ({
      id,
      name,
      gender: id % 2 === 0 ? ('female' as const) : ('male' as const),
      age,
      ageDaysAccum: 2,
      lifeStage,
      personality: 'diligent' as const,
      outfitColor: 0x4f7fb8,
      hairColor: 0x3b2f28,
      familyId: famId,
      spouseId: id === dadId ? momId : id === momId ? dadId : null,
      parentIds: id === minorId || id === adultKidId ? [dadId, momId] : [],
      childrenIds: id === dadId || id === momId ? [minorId, adultKidId] : [],
      homeBuildingId: homeId,
      homeMovedInDay: movedInDay,
      workplaceId: null,
      jobLevel: 1 as const,
      education: 'basic' as const,
      educationProgress: 0,
      wealth,
      income,
      health: 90,
      happiness: 75,
      aspiration: '照顾家人并改善居住条件',
      needs: { energy: 80, hunger: 80, social: 75, fun: 75 },
      activity: 'home_rest' as const,
      targetBuildingId: homeId,
      x: 0,
      z: 0,
      path: [],
      pathIndex: 0,
      moveSpeed: 48,
      activityTimerHours: 1,
      unhappyHours: 0,
      workHoursToday: 0,
      lastWagePaid: 0,
      relationships: {},
      relationshipTypes: {},
      events: [],
    });

    const dad = makeRes(dadId, '林建国', 46, 'adult', parentOldId, 3, 280, 42);
    const mom = makeRes(momId, '陈芳', 44, 'adult', parentOldId, 3, 260, 38);
    const minor = makeRes(minorId, '林小安', 10, 'child', parentOldId, 3, 0, 0);
    const adultKid = makeRes(adultKidId, '林远航', 23, 'youth', childHomeId, 5, 190, 28);
    st.residents.push(dad, mom, minor, adultKid);
    parentOld.residentIds = [dadId, momId, minorId];
    childHome.residentIds = [adultKidId];

    // Configure real rental leases on old parent home (moved in day 3) and adult child's home (moved in day 5)
    parentOld.property = {
      ownerKind: 'city',
      mode: 'rent',
      askingRentDaily: 30,
      askingSalePrice: 300,
      totalRentCollected: 60,
      leaseRentDaily: 30,
      tenantResidentId: dadId,
      tenantFamilyId: famId,
      tenantSinceDay: 3,
      unpaidRentDays: 0,
    };
    childHome.property = {
      ownerKind: 'city',
      mode: 'rent',
      askingRentDaily: 5,
      askingSalePrice: 180,
      totalRentCollected: 10,
      leaseRentDaily: 5,
      tenantResidentId: adultKidId,
      tenantFamilyId: famId,
      tenantSinceDay: 5,
      unpaidRentDays: 0,
    };

    // Pause immigration only during the deterministic household-relocation check
    st.arrivalCooldownHours = 9999;
    const reSim = CitySimulation.fromState(st);
    const adultWealthBefore = reSim.getResidentById(adultKidId)!.wealth;
    const totalPopBefore = reSim.getState().residents.length;

    // 1. Household classification must distinguish kinship (4 kin) from co-residence (3 co-residents)
    const dadProfile = classifyResidentHousehold(
      reSim.getResidentById(dadId)!,
      reSim.getState().residents,
      reSim.getState().buildings,
    );
    expect(dadProfile.householdSize).toBe(3);
    expect(dadProfile.requiredBeds).toBe(3);

    // 2. Over-small rental (1 bed, $12/day) must NOT accept the 3-person household; adult child's $5 lease is better so everyone stays put
    expect(reSim.acquirePropertyForPlayer(tinyHouseId).ok).toBe(true);
    expect(reSim.setPropertyMode(tinyHouseId, 'rent', { askingRentDaily: 12 }).ok).toBe(true);
    reSim.advanceHours(6);
    expect(reSim.getBuildingById(tinyHouseId)!.residentIds).toEqual([]);
    expect(reSim.getBuildingById(parentOldId)!.residentIds.sort()).toEqual([dadId, momId, minorId].sort());
    expect(reSim.getBuildingById(parentOldId)!.property!.tenantResidentId).toBe(dadId);
    expect(reSim.getBuildingById(childHomeId)!.residentIds).toEqual([adultKidId]);
    expect(reSim.getState().residents.length).toBe(totalPopBefore);

    // 3. Suitable 2BR rental ($16/day: affordable for dual-income parents ~$40/day budget,
    // strictly above single adult child ~$14/day budget) attracts ONLY the 3 co-resident members!
    expect(reSim.acquirePropertyForPlayer(bigHouseId).ok).toBe(true);
    expect(reSim.setPropertyMode(bigHouseId, 'rent', { askingRentDaily: 16 }).ok).toBe(true);
    const moveDay = reSim.getState().day;
    reSim.advanceHours(8);

    const oldAfter = reSim.getBuildingById(parentOldId)!;
    const newAfter = reSim.getBuildingById(bigHouseId)!;
    const childHomeAfter = reSim.getBuildingById(childHomeId)!;
    const adultAfter = reSim.getResidentById(adultKidId)!;

    // Bidirectional residency strictly matches
    expect(newAfter.residentIds.sort(), newAfter.property?.lastDecisionNote ?? 'no note').toEqual([dadId, momId, minorId].sort());
    for (const id of [dadId, momId, minorId]) {
      expect(reSim.getResidentById(id)!.homeBuildingId).toBe(bigHouseId);
      expect(reSim.getResidentById(id)!.homeMovedInDay).toBeGreaterThanOrEqual(moveDay);
    }
    expect(newAfter.property!.tenantResidentId).toBe(dadId);
    expect(newAfter.property!.tenantSinceDay).toBeGreaterThanOrEqual(moveDay);

    // Old parent lease is cleanly vacated and records actual move-in day (3), NOT building builtDay (1)!
    expect(oldAfter.residentIds).toEqual([]);
    expect(oldAfter.property!.tenantResidentId).toBeUndefined();
    expect(oldAfter.property!.leaseRentDaily).toBeUndefined();
    expect(oldAfter.property!.tenantSinceDay).toBeUndefined();
    expect(oldAfter.formerFamilies?.some((f) => f.familyId === famId && f.fromDay === 3)).toBe(true);

    // Independent adult child is NOT dragged back, keeps own lease & own funds untouched (modulo normal tick)
    expect(childHomeAfter.residentIds).toEqual([adultKidId]);
    expect(adultAfter.homeBuildingId).toBe(childHomeId);
    expect(adultAfter.homeMovedInDay).toBe(5);
    expect(childHomeAfter.property!.tenantResidentId).toBe(adultKidId);
    expect(childHomeAfter.property!.tenantSinceDay).toBe(5);
    expect(adultAfter.wealth).toBeLessThanOrEqual(adultWealthBefore + 50);
    expect(reSim.getState().residents.length).toBe(totalPopBefore);
  });

  it('tracks city calendar (24 days/year) and resident aging (10 days/year) consistently across save/load at days 10, 24, 25 (02-11)', () => {
    const cityYearDays = SEASON_DAYS * SEASONS_ORDER.length;
    expect(cityYearDays).toBe(24);
    expect(ECONOMY_CONFIG.daysPerResidentYear).toBe(10);

    const sim = CitySimulation.createNew('日历与成长回归', 1102);
    sim.placeRoadLine(19, 31, 30, 31);
    sim.placeBuilding('house_detached', 20, 29, 0, { autoRoad: true });
    sim.placeBuilding('work_workshop', 23, 32, 0, { autoRoad: true });
    sim.placeBuilding('shop_convenience', 23, 29, 0, { autoRoad: true });
    sim.placeBuilding('park_small', 26, 29, 0, { autoRoad: true });
    admitResidents(sim, 1);
    sim.advanceHours(24 * 2);

    const st = sim.getState();
    const res = st.residents[0]!;
    res.age = 28; // ensure resident isn't near mortality age during the 25-day calendar regression
    res.health = 95;
    res.wealth = 500;
    const initialAge = res.age;
    res.ageDaysAccum = 0;
    res.happiness = 85;
    res.unhappyHours = 0;
    const resetDay = st.day;
    const savedFamId = res.familyId;

    // Advance to day 10 -> still city Year 1; exact elapsed days since resetDay
    sim.advanceHours(24 * (10 - resetDay));
    const snap10 = structuredClone(sim.getState());
    const reloaded10 = CitySimulation.fromState(snap10);
    expect(reloaded10.getState().day).toBe(10);
    expect(getSeasonForDay(10).year).toBe(1);
    const elapsed10 = 10 - resetDay;
    expect(reloaded10.getResidentById(res.id)!.age).toBe(initialAge + Math.floor(elapsed10 / ECONOMY_CONFIG.daysPerResidentYear));
    expect(reloaded10.getResidentById(res.id)!.ageDaysAccum).toBe(elapsed10 % ECONOMY_CONFIG.daysPerResidentYear);
    expect(reloaded10.getResidentById(res.id)!.familyId).toBe(savedFamId);

    // Advance through day 24 (last day of Year 1) and save/load
    reloaded10.advanceHours(24 * 14);
    const reloaded24 = CitySimulation.fromState(structuredClone(reloaded10.getState()));
    expect(reloaded24.getState().day).toBe(24);
    expect(getSeasonForDay(24).year).toBe(1);
    expect(getSeasonForDay(24).season).toBe('winter');
    const elapsed24 = 24 - resetDay;
    const ageAt24 = reloaded24.getResidentById(res.id)!.age;
    const accumAt24 = reloaded24.getResidentById(res.id)!.ageDaysAccum;
    expect(ageAt24).toBe(initialAge + Math.floor(elapsed24 / ECONOMY_CONFIG.daysPerResidentYear));
    expect(accumAt24).toBe(elapsed24 % ECONOMY_CONFIG.daysPerResidentYear);

    // Advance 1 day into day 25 -> Year 2 Spring, age progress increments cleanly by 1 (no jump/reset!)
    reloaded24.getResidentById(res.id)!.health = 95;
    reloaded24.getResidentById(res.id)!.happiness = 85;
    reloaded24.getResidentById(res.id)!.unhappyHours = 0;
    reloaded24.advanceHours(24);
    const reloaded25 = CitySimulation.fromState(structuredClone(reloaded24.getState()));
    expect(reloaded25.getState().day).toBe(25);
    expect(getSeasonForDay(25).year).toBe(2);
    expect(getSeasonForDay(25).season).toBe('spring');
    const r25 = reloaded25.getResidentById(res.id)!;
    expect(r25.age).toBe(ageAt24);
    expect(r25.ageDaysAccum).toBe(accumAt24 + 1);
    if (r25.spouseId === null) {
      expect(r25.familyId).toBe(savedFamId);
    } else {
      // Marriage legitimately merges the couple into one shared familyId.
      expect(r25.familyId).toBe(reloaded25.getResidentById(r25.spouseId)!.familyId);
    }
  });
});


describe('02-15 同图两户', () => {
  function twins() {
    const sim = CitySimulation.createNew('两家人的选择', 20261227, 'life_economy');
    const design = createDefaultCustomHouseDesign();
    design.interiorWalls = [];
    const place = (x: number) => sim.placeBuilding('house_custom', x, 29, 0, {
      autoRoad: true, customDesign: structuredClone(design), sourceBlueprintId: 'twins',
    }).placedIds![0]!;
    const a = place(3), b = place(7);
    const near = sim.placeBuilding('work_workshop', 10, 30, 0, { autoRoad: true }).placedIds![0]!;
    const far = sim.placeBuilding('work_workshop', 20, 32, 0, { autoRoad: true }).placedIds![0]!;
    sim.setBuildingDecorLock(a, true);
    admitResidents(sim, 3);
    sim.advanceHours(20);
    const offer = sim.placeBuilding('house_custom', 18, 29, 0, {
      autoRoad: true, customDesign: createTwoBedroomFamilyDesign(),
    }).placedIds![0]!;
    const state = sim.getState();
    const [worker, parent, child] = state.residents;
    expect(child).toBeDefined();
    // Reconcile the fixture's opening balances with the three controlled arrivals.
    state.totals.residentArrivals += 360 - state.residents.reduce((sum, r) => sum + r.wealth, 0);
    state.residents = [worker!, parent!, child!];
    for (const h of state.buildings) {
      h.workerIds = [];
      h.residentIds = [];
    }
    for (const r of state.residents) {
      Object.assign(r, {
        homeBuildingId: r === worker ? a : b, homeMovedInDay: 1,
        familyId: r === worker ? 1 : 2, personality: 'diligent', spouseId: null,
        lifeStage: r === child ? 'child' : 'adult', age: r === child ? 9 : 35,
        parentIds: r === child ? [parent!.id] : [], childrenIds: r === parent ? [child!.id] : [],
        workplaceId: r === worker ? far : null, income: r === child ? 0 : 40, wealth: r === child ? 0 : 180,
      });
      sim.getBuildingById(r.homeBuildingId)!.residentIds.push(r.id);
    }
    sim.getBuildingById(far)!.workerIds = [worker!.id];
    for (const id of [a, b, offer]) {
      const home = sim.getBuildingById(id)!;
      home.property = { mode: 'rent', ownerKind: 'city', askingRentDaily: 12, askingSalePrice: 500,
        totalRentCollected: 0, leaseRentDaily: id === offer ? undefined : 12, tenantResidentId: home.residentIds[0] };
    }
    state.arrivalCooldownHours = 999;
    state.hour = 9.75;
    state.pendingHours = 0;
    return { state, a, b, near, far, offer };
  }

  it('same budget, high rent keeps both households, lower rent rewards a shorter commute', () => {
    const { state, a, b, near, far, offer } = twins();
    const run = (rent: number) => {
      const sim = CitySimulation.fromState(structuredClone(state));
      sim.getBuildingById(offer)!.property!.askingRentDaily = rent;
      const before = sim.checkMoneyConservation().diff;
      sim.advanceHours(0.25);
      expect(sim.checkMoneyConservation().diff).toBeCloseTo(before);
      return sim;
    };
    const expensive = run(99);
    for (const id of [a, b]) expect(expensive.getBuildingById(id)!.houseHistory![0]!.summary).toContain('$99');
    const cheap = run(12);
    expect(cheap.getBuildingById(offer)!.residentIds).toEqual([state.residents[0]!.id]);
    expect(cheap.getBuildingById(a)!.houseHistory![0]!.summary).toContain('上班直线距离');
    expect(cheap.getBuildingById(b)!.residentIds).toHaveLength(2);
    state.residents[0]!.workplaceId = near;
    state.buildings.find(h => h.id === near)!.workerIds = [state.residents[0]!.id];
    state.buildings.find(h => h.id === far)!.workerIds = [];
    expect(run(12).getBuildingById(offer)!.residentIds).toEqual(state.residents.slice(1).map(r => r.id));
  });

  it('moving the job closer leaves the two bedrooms for the child, replay keeps kinship and purchases', () => {
    const { state, a, b, near, far, offer } = twins();
    const [worker, parent, child] = state.residents;
    worker!.workplaceId = near;
    state.buildings.find(h => h.id === near)!.workerIds = [worker!.id];
    state.buildings.find(h => h.id === far)!.workerIds = [];
    state.hour = 23.75;
    state.day = b % 2 === 0 ? 2 : 3;
    const original = CitySimulation.fromState(state);
    const imports = state.totals.imports;
    original.advanceHours(0.25);
    const item = original.getBuildingById(b)!.customDesign!.furniture.find(f => f.addedByResidentId === parent!.id)!;
    expect(item.defId).toBe('bed_single');
    expect(original.getState().totals.imports - imports).toBeCloseTo(70);
    expect(original.getResidentById(parent!.id)!.wealth).toBeCloseTo(180 - 12 - 70 - ECONOMY_CONFIG.dailyPropertyTaxPerResident);
    const replay = CitySimulation.fromState(JSON.parse(JSON.stringify(original.getState())));
    for (const sim of [original, replay]) {
      sim.advanceHours(10);
      expect(sim.checkMoneyConservation().diff).toBeLessThan(0.05);
      expect(sim.getBuildingById(a)!.residentIds).toEqual([worker!.id]);
      expect(sim.getBuildingById(offer)!.residentIds).toEqual([parent!.id, child!.id]);
      expect(sim.getBuildingById(b)!.formerFamilies![0]!.familyId).toBe(2);
      expect(sim.getBuildingById(b)!.customDesign!.furniture).toContainEqual(item);
      expect(sim.getBuildingById(offer)!.customDesign!.furniture).not.toContainEqual(item);
      expect(buildFamilySummaries(sim.getState()).find(f => f.familyId === 2)!.members).toHaveLength(2);
    }
    expect(replay.getBuildingById(b)!.houseHistory).toEqual(original.getBuildingById(b)!.houseHistory);
  });

  it('removing the bedroom partition alone keeps the family at home', () => {
    const { state, near, far, b, offer } = twins();
    state.residents[0]!.workplaceId = near;
    state.buildings.find(h => h.id === near)!.workerIds = [state.residents[0]!.id];
    state.buildings.find(h => h.id === far)!.workerIds = [];
    const run = (open: boolean) => {
      const sim = CitySimulation.fromState(state);
      if (open) sim.getBuildingById(offer)!.customDesign!.interiorWalls = [];
      sim.advanceHours(0.25);
      return sim.getBuildingById(b)!;
    };
    expect(run(false).residentIds).toHaveLength(0);
    expect(run(true).houseHistory![0]!.summary).toContain('给孩子单独一间');
  });

  it('keeps a family together when the only free home lacks beds after missed rent', () => {
    const { state, b, offer } = twins();
    state.hour = 23.75;
    state.residents[1]!.wealth = 0;
    state.buildings.find(h => h.id === b)!.property!.unpaidRentDays = 1;
    const run = (beds: number) => {
      const sim = CitySimulation.fromState(state);
      const free = sim.getBuildingById(offer)!;
      free.property!.mode = 'public';
      if (beds === 1) free.customDesign!.furniture = free.customDesign!.furniture.filter(f => f.defId !== 'bed_double');
      sim.advanceHours(0.25);
      return sim.getBuildingById(b)!;
    };
    expect(run(1).residentIds).toHaveLength(2);
    expect(run(3).residentIds).toHaveLength(0);
  });

  it('keeps two days of rent before buying a child bed and respects locked furniture', () => {
    const { state, a, b } = twins();
    const [, parent, child] = state.residents;
    const home = state.buildings.find(h => h.id === b)!;
    const occupants = [parent!, child!];
    const wish = deriveHouseholdWish(home, occupants)!;
    parent!.wealth = wish.estimatedCost! + 45;
    expect(deriveHouseholdWish(home, occupants)!.detail).toContain('两天房租');
    expect(planResidentFurniturePurchase(home, occupants, 2, 10)).toBeNull();
    parent!.wealth += 24;
    expect(planResidentFurniturePurchase(home, occupants, 2, 10)?.buyerId).toBe(parent!.id);
    expect(planResidentFurniturePurchase(state.buildings.find(h => h.id === a)!, occupants, 2, 10)).toBeNull();
  });
});
