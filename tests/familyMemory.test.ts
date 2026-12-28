import { describe, expect, it } from 'vitest';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { validateHouseDesign } from '../src/house/houseValidation';
import { CitySimulation } from '../src/simulation/cityEngine';
import {
  buildBlueprintTwinPairs,
  buildBlueprintTwinSide,
  buildFamilySummaries,
  deriveHouseholdWish,
  planResidentFurniturePurchase,
} from '../src/simulation/familyMemory';
import { admitResidents } from './helpers/admitResidents';

function setupTwoTwinHouses() {
  const sim = CitySimulation.createNew('记忆测试城', 20261229, 'life_economy');
  // Starter road runs along z=31 (x=0..20); place two identical twin custom houses cleanly north of it!
  const design = createDefaultCustomHouseDesign();
  const h1 = sim.placeBuilding('house_custom', 8, 29, 0, {
    autoRoad: true,
    customDesign: structuredClone(design),
    sourceBlueprintId: 'bp_twin_01',
    sourceBlueprintName: '晴岚双卧样板',
  });
  const h2 = sim.placeBuilding('house_custom', 12, 29, 0, {
    autoRoad: true,
    customDesign: structuredClone(design),
    sourceBlueprintId: 'bp_twin_01',
    sourceBlueprintName: '晴岚双卧样板',
  });
  const w1 = sim.placeBuilding('work_workshop', 16, 30, 0, { autoRoad: true });
  const c1 = sim.placeBuilding('mixed_shophouse', 10, 32, 0, { autoRoad: true });
  expect({ ok: h1.ok && h2.ok && w1.ok && c1.ok, c1Msg: c1.message }).toMatchObject({ ok: true });
  admitResidents(sim, 3);
  return { sim, id1: h1.placedIds![0]!, id2: h2.placedIds![0]! };
}

describe('02-09 family choices, resident self-decorating, heritage & city memory', () => {
  it('derives grounded household wishes from real family members and furniture', () => {
    const { sim, id1 } = setupTwoTwinHouses();
    sim.advanceHours(24 * 3);
    const b1 = sim.getBuildingById(id1)!;
    const occ = b1.residentIds.map((id) => sim.getResidentById(id)!).filter(Boolean);
    expect(occ.length).toBeGreaterThan(0);

    // Strip rug & desk to verify wish reflects missing furniture accurately
    b1.customDesign!.furniture = b1.customDesign!.furniture.filter((f) => f.defId !== 'rug' && f.defId !== 'desk' && f.defId !== 'bookshelf');
    occ[0]!.personality = 'scholar';
    const scholarWish = deriveHouseholdWish(b1, occ);
    expect(scholarWish?.kind).toBe('study_corner');
    expect(scholarWish?.desiredFurniture).toBe('bookshelf');

    // Add a child -> wish switches to kids_room single bed
    occ[0]!.lifeStage = 'child';
    b1.customDesign!.furniture = b1.customDesign!.furniture.filter((f) => f.defId !== 'bed_single');
    const childWish = deriveHouseholdWish(b1, occ);
    expect(childWish?.kind).toBe('kids_room');
    expect(childWish?.desiredFurniture).toBe('bed_single');
  });

  it('lets residents autonomously buy furniture with real conserved savings while honoring decorLocked', () => {
    const { sim, id1, id2 } = setupTwoTwinHouses();
    // Lock house 2 so player's handcrafted design is strictly protected
    expect(sim.setBuildingDecorLock(id2, true).ok).toBe(true);
    sim.advanceHours(24 * 2);

    const b1 = sim.getBuildingById(id1)!;
    const b2 = sim.getBuildingById(id2)!;
    // Strip optional decor from both houses so wishes become concrete purchasable items
    b1.customDesign!.furniture = b1.customDesign!.furniture.filter((f) => f.defId === 'bed_double' || f.defId === 'sofa');
    b2.customDesign!.furniture = b2.customDesign!.furniture.filter((f) => f.defId === 'bed_double' || f.defId === 'sofa');

    // Verify planner strictly rejects locked house 2 (keep conservation accounting exact in the test setup!)
    const occ2 = b2.residentIds.map((id) => sim.getResidentById(id)!).filter(Boolean);
    if (occ2[0]) {
      const delta2 = 400 - occ2[0].wealth;
      occ2[0].wealth = 400;
      sim.getState().totals.residentArrivals += delta2;
    }
    expect(planResidentFurniturePurchase(b2, occ2, sim.getState().day, 1)).toBeNull();

    // Ensure house 1 has a wealthy occupant to verify real conserved purchase
    const occ1 = b1.residentIds.map((id) => sim.getResidentById(id)!).filter(Boolean);
    expect(occ1.length).toBeGreaterThan(0);
    const giftWealth = 260;
    occ1[0]!.wealth += giftWealth;
    sim.getState().totals.residentArrivals += giftWealth;

    const beforeImports = sim.getState().totals.imports;
    const beforeItems = b1.customDesign!.furniture.length;
    const beforeItems2 = b2.customDesign!.furniture.length;

    sim.advanceHours(24 * 5);

    // House 1 gained valid non-blocking resident-purchased furniture; House 2 stayed strictly untouched
    expect(b1.customDesign!.furniture.length).toBeGreaterThan(beforeItems);
    expect(b2.customDesign!.furniture.length).toBe(beforeItems2);
    const added = b1.customDesign!.furniture.filter((f) => f.addedByResidentId !== undefined);
    expect(added.length).toBeGreaterThan(0);
    expect(validateHouseDesign(b1.customDesign!).valid).toBe(true);
    expect(sim.getState().totals.imports).toBeGreaterThan(beforeImports);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('protects preserved heritage buildings from accidental demolition and adds valuation bonus', () => {
    const { sim, id1 } = setupTwoTwinHouses();
    const beforeVal = sim.getPropertyValuation(id1)!.estimatedValue;

    const pRes = sim.setBuildingPreserved(id1, true);
    expect(pRes.ok).toBe(true);
    const b1 = sim.getBuildingById(id1)!;
    expect(b1.isPreserved).toBe(true);

    const afterVal = sim.getPropertyValuation(id1)!.estimatedValue;
    expect(afterVal).toBeGreaterThan(beforeVal);

    // Attempt demolish must fail while preserved
    const failDemo = sim.demolishAtCell(b1.gx, b1.gz);
    expect(failDemo.ok).toBe(false);
    expect(failDemo.code).toBe('building_preserved');
    expect(sim.getBuildingById(id1)).not.toBeNull();

    // After unpreserving, demolish works cleanly
    expect(sim.setBuildingPreserved(id1, false).ok).toBe(true);
    expect(sim.demolishAtCell(b1.gx, b1.gz).ok).toBe(true);
  });

  it('builds blueprint twin comparisons, multi-generation family trees & pins surviving save/reload', () => {
    const { sim, id1, id2 } = setupTwoTwinHouses();
    sim.advanceHours(24 * 6);

    const state = sim.getState();
    const pairs = buildBlueprintTwinPairs(state);
    expect(pairs.length).toBe(1);
    expect(pairs[0]!.blueprintName).toBe('晴岚双卧样板');
    expect(pairs[0]!.buildingIds).toContain(id1);
    expect(pairs[0]!.buildingIds).toContain(id2);

    const side1 = buildBlueprintTwinSide(sim.getBuildingById(id1)!, state);
    const side2 = buildBlueprintTwinSide(sim.getBuildingById(id2)!, state);
    expect(side1.sourceBlueprintName).toBe('晴岚双卧样板');
    expect(side2.sourceBlueprintName).toBe('晴岚双卧样板');
    expect(side1.history.length).toBeGreaterThan(0);

    const families = buildFamilySummaries(state);
    expect(families.length).toBeGreaterThan(0);
    const firstFam = families[0]!;
    expect(sim.togglePinFamily(firstFam.familyId).ok).toBe(true);
    expect(sim.togglePinResident(firstFam.members[0]!.id).ok).toBe(true);
    expect(sim.setBuildingPreserved(id1, true).ok).toBe(true);

    // Reload round-trip preserves pins, heritage flag, house history & chronicle
    const reloaded = CitySimulation.fromState(structuredClone(sim.getState()));
    const rHud = reloaded.buildHudSnapshot(id1, firstFam.members[0]!.id);
    expect(rHud.pinnedFamilyIds).toContain(firstFam.familyId);
    expect(rHud.pinnedResidentIds).toContain(firstFam.members[0]!.id);
    expect(reloaded.getBuildingById(id1)?.isPreserved).toBe(true);
    expect(rHud.familySummaries[0]?.pinned).toBe(true);
    expect(reloaded.checkMoneyConservation().diff).toBe(0);
  });

  it('migrates legacy saves lacking 02-09 fields with zero errors and exact conservation', () => {
    const { sim } = setupTwoTwinHouses();
    sim.advanceHours(24 * 3);
    const legacy = structuredClone(sim.getState()) as Partial<ReturnType<CitySimulation['getState']>>;
    delete legacy.pinnedFamilyIds;
    delete legacy.pinnedResidentIds;
    delete legacy.cityChronicle;
    delete legacy.nextMemoryId;
    for (const b of legacy.buildings!) {
      delete b.allowResidentDecor;
      delete b.decorLocked;
      delete b.isPreserved;
      delete b.houseHistory;
      delete b.formerFamilies;
    }

    const migrated = CitySimulation.fromState(legacy as ReturnType<CitySimulation['getState']>);
    const hud = migrated.buildHudSnapshot(null, null);
    expect(hud.pinnedFamilyIds).toEqual([]);
    expect(hud.pinnedResidentIds).toEqual([]);
    expect(hud.cityChronicle).toEqual([]);
    expect(migrated.checkMoneyConservation().diff).toBe(0);
  });
});
