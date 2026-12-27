import { describe, expect, it } from 'vitest';
import { ECONOMY_CONFIG } from '../src/content/buildings';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { createBlueprintFromDesign } from '../src/house/houseTransforms';
import type { HouseDesign } from '../src/house/houseTypes';
import { CitySimulation } from '../src/simulation/cityEngine';
import { evaluateHouseForProfile, getRepresentativeArchetypes } from '../src/simulation/realEstate';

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
    expect(bAfterExpensive.property!.lastDecisionNote).toContain('高于预算');

    // Lower rent to affordable $8/day -> real tenant moves in and pays rent with 10% tax!
    expect(sim.updatePropertyPrice(hId, { askingRentDaily: 8 }).ok).toBe(true);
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
});
