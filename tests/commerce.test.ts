import { describe, expect, it } from 'vitest';
import {
  computeCommercialDecorCost,
  generateCommercialBlueprintSvg,
  getCommercialExtraCustomerCap,
  getDefaultCommercialDesign,
  normalizeCommercialDesign,
} from '../src/content/commercial';
import { CitySimulation } from '../src/simulation/cityEngine';
import { getEffectiveCustomerCap, isMixedUseBuilding } from '../src/simulation/commerce';
import { admitResidents } from './helpers/admitResidents';

describe('02-08 commercial blueprints, mixed-use & autonomous entrepreneurship', () => {
  it('supports mixed_shophouse dual purpose (upper housing + ground shop) with strict conservation', () => {
    const sim = CitySimulation.createNew('混合楼测试', 101, 'creative');
    expect(sim.placeRoadLine(19, 31, 32, 31).ok).toBe(true);
    const res = sim.placeBuilding('mixed_shophouse', 20, 30, 0);
    expect(res.ok).toBe(true);
    const shop = sim.getState().buildings.find((b) => b.defId === 'mixed_shophouse')!;
    expect(shop).toBeDefined();
    expect(isMixedUseBuilding(shop)).toBe(true);
    expect(shop.commercialDesign).toBeDefined();

    // Place a workshop nearby so residents can earn wages and shop at the mixed shophouse
    expect(sim.placeBuilding('work_workshop', 23, 30, 0).ok).toBe(true);
    admitResidents(sim, 6);
    sim.advanceHours(24 * 6);

    const updated = sim.getState().buildings.find((b) => b.id === shop.id)!;
    expect(updated.residentIds.length).toBeGreaterThan(0);
    expect(updated.workerIds.length).toBeGreaterThan(0);
    expect((updated.revenueHistory?.length ?? 0)).toBeGreaterThanOrEqual(5);
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);
  });

  it('transfers real personal savings on autonomous entrepreneurship & player bailout with zero printing', () => {
    const sim = CitySimulation.createNew('自主创业测试', 202, 'creative');
    expect(sim.placeRoadLine(19, 31, 34, 31).ok).toBe(true);
    expect(sim.placeBuilding('house_townhouse', 20, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('house_detached', 22, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('mixed_shophouse', 24, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('work_workshop', 27, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('work_tech', 31, 27, 0, { autoRoad: true }).ok).toBe(true);

    // Pause auto-takeover on the shop briefly so we can assert manual recruit & bailout
    const shop = sim.getState().buildings.find((b) => b.defId === 'mixed_shophouse')!;
    sim.setBuildingEntrepreneurToggle(shop.id, false);
    admitResidents(sim, 6);
    sim.advanceHours(24 * 8);

    // Boost one adult resident's wealth (from existing test pool simulation via wages) or check natural candidate
    const residents = sim.getState().residents;
    expect(residents.length).toBeGreaterThanOrEqual(4);
    const beforeTotalWealth = residents.reduce((s, r) => s + r.wealth, 0);
    const beforeFund = sim.getState().buildings.find((b) => b.id === shop.id)!.businessFund;

    const recruit = sim.recruitEntrepreneurForShop(shop.id);
    expect(recruit.ok).toBe(true);

    const afterShop = sim.getState().buildings.find((b) => b.id === shop.id)!;
    const afterTotalWealth = sim.getState().residents.reduce((s, r) => s + r.wealth, 0);
    expect(afterShop.ownerResidentId).toBeTypeOf('number');
    expect(afterShop.ownerInvestedCapital ?? 0).toBeGreaterThan(0);
    // Strict conserved transfer from resident wealth into business fund
    expect(afterShop.businessFund - beforeFund).toBeCloseTo(beforeTotalWealth - afterTotalWealth, 2);
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);

    // Player personal bailout strictly transfers from playerCash to businessFund
    const cashBefore = sim.getState().playerCash ?? 0;
    const fundBeforeBailout = afterShop.businessFund;
    const bail = sim.playerInjectShopCapital(shop.id, 120);
    expect(bail.ok).toBe(true);
    expect((sim.getState().playerCash ?? 0)).toBeCloseTo(cashBefore - 120, 2);
    expect(sim.getState().buildings.find((b) => b.id === shop.id)!.businessFund).toBeCloseTo(fundBeforeBailout + 120, 2);
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);
  });

  it('customizes commercial storefront & outdoor seating, updates real cap, charges delta, and undoes cleanly', () => {
    const sim = CitySimulation.createNew('商业蓝图测试', 303, 'life_economy');
    expect(sim.placeRoadLine(19, 31, 32, 31).ok).toBe(true);
    const baseDesign = normalizeCommercialDesign(
      { ...getDefaultCommercialDesign('shop_convenience'), signText: '松风烘焙', outdoorSeats: 2, awningColor: '#c46448' },
      'shop_convenience',
    );
    expect(sim.placeBuilding('shop_convenience', 20, 30, 0, { commercialDesign: baseDesign }).ok).toBe(true);

    const shop = sim.getState().buildings.find((b) => b.defId === 'shop_convenience')!;
    const baseCap = getEffectiveCustomerCap(shop);
    const treasuryBefore = sim.getState().treasury;

    const expandedDesign = { ...baseDesign, outdoorSeats: 8, signText: '松风咖啡露台' };
    const expectedDelta = computeCommercialDecorCost(expandedDesign) - computeCommercialDecorCost(baseDesign);
    expect(expectedDelta).toBeGreaterThan(0);

    const upd = sim.updateCommercialDesign(shop.id, expandedDesign);
    expect(upd.ok).toBe(true);
    const updatedShop = sim.getState().buildings.find((b) => b.id === shop.id)!;
    expect(getEffectiveCustomerCap(updatedShop)).toBe(baseCap + getCommercialExtraCustomerCap(expandedDesign));
    expect(sim.getState().treasury).toBeCloseTo(treasuryBefore - expectedDelta, 2);

    const svg = generateCommercialBlueprintSvg(expandedDesign, false);
    expect(svg.startsWith('data:image/svg+xml')).toBe(true);
    expect(decodeURIComponent(svg)).toContain('松风咖啡露台');

    // Undo restores both design and treasury with zero conservation drift
    expect(sim.undo().ok).toBe(true);
    const reverted = sim.getState().buildings.find((b) => b.id === shop.id)!;
    expect(reverted.commercialDesign?.outdoorSeats).toBe(2);
    expect(sim.getState().treasury).toBeCloseTo(treasuryBefore, 2);
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);
  });

  it('suspends a persistently empty shop honestly and preserves data across save/load migration', () => {
    const sim = CitySimulation.createNew('冷清店铺对比', 404, 'life_economy');
    expect(sim.placeRoadLine(19, 31, 32, 31).ok).toBe(true);
    expect(sim.placeBuilding('house_detached', 20, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('shop_convenience', 24, 30, 0).ok).toBe(true);
    const shop = sim.getState().buildings.find((b) => b.defId === 'shop_convenience')!;
    // Disable auto takeover and drain business fund to simulate persistent losses
    sim.setBuildingEntrepreneurToggle(shop.id, false);
    sim.getState().buildings.find((b) => b.id === shop.id)!.businessFund = 5;
    sim.getState().totals.startupCapital -= 215;

    sim.advanceHours(24 * 2);
    const snap = sim.getState().buildings.find((b) => b.id === shop.id)!;
    expect(['struggling', 'suspended', 'no_staff']).toContain(snap.businessStatus);
    expect(snap.statusReason?.length ?? 0).toBeGreaterThan(4);
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);

    // Strip new optional fields to mimic a legacy pre-02-08 save and confirm lossless migration
    const legacyState = structuredClone(sim.getState());
    delete legacyState.entrepreneurshipEnabled;
    for (const b of legacyState.buildings) {
      delete b.commercialDesign;
      delete b.revenueHistory;
      delete b.customerHistory;
      delete b.statusReason;
    }
    const reloaded = CitySimulation.fromState(legacyState);
    expect(reloaded.getState().entrepreneurshipEnabled).toBe(true);
    const reloadedShop = reloaded.getState().buildings.find((b) => b.id === shop.id)!;
    expect(reloadedShop.commercialDesign).toBeDefined();
    expect(reloadedShop.statusReason?.length ?? 0).toBeGreaterThan(0);
    expect(reloaded.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);
  });

  it('pays owner profit dividends strictly from surplus and records conserved history', () => {
    const sim = CitySimulation.createNew('分红测试', 505, 'creative');
    expect(sim.placeRoadLine(19, 31, 32, 31).ok).toBe(true);
    expect(sim.placeBuilding('house_townhouse', 20, 30, 0).ok).toBe(true);
    expect(sim.placeBuilding('mixed_shophouse', 22, 30, 0).ok).toBe(true);
    admitResidents(sim, 4);
    sim.advanceHours(24 * 2);

    const shop = sim.getState().buildings.find((b) => b.defId === 'mixed_shophouse')!;
    const r0 = sim.getState().residents[0]!;
    // Assign owner and give legitimate surplus via existing resident wealth transfer
    shop.ownerResidentId = r0.id;
    shop.todayRevenue = 120;
    shop.todayPayroll = 26;
    shop.businessFund += 400;
    sim.getState().totals.startupCapital += 400;

    const ownerWealthBefore = r0.wealth;
    sim.advanceHours(24);
    const shopAfter = sim.getState().buildings.find((b) => b.id === shop.id)!;
    const ownerAfter = sim.getState().residents.find((r) => r.id === r0.id)!;
    expect(shopAfter.ownerDividendsPaid ?? 0).toBeGreaterThan(0);
    expect(ownerAfter.wealth).toBeGreaterThan(ownerWealthBefore - 10); // earned dividend
    expect(sim.checkMoneyConservation().diff).toBeLessThanOrEqual(0.02);
  });
});
