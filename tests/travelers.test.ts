import { describe, expect, it } from 'vitest';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';

function city() {
  const sim = CitySimulation.createNew('旅人', 909, 'creative');
  sim.placeRoadLine(18,31,34,31);
  expect(sim.placeBuilding('lodging_hostel',19,32,0).ok).toBe(true);
  return sim;
}

describe('短住旅人', () => {
  it('旧城副本没有目的地时不预订，也没有房费', () => {
    const raw = city().getState();
    const sim = CitySimulation.fromState(raw);
    sim.advanceHours(48);
    expect(sim.getState().travelers).toHaveLength(0);
    expect(sim.getState().totals.tourism).toBe(0);
    expect(raw.travelers).toBeUndefined();
  });
  it('入住前不收费，游玩后退房离城，旅馆不增加常住人口', () => {
    const sim = city();
    expect(sim.placeBuilding('park_small',22,32,0).ok).toBe(true);
    expect(sim.placeBuilding('lodging_hotel',25,32,0).ok).toBe(true);
    sim.advanceHours(1);
    const guest = sim.getState().travelers![0]!;
    expect(guest.stage).toBe('arriving');
    expect(guest.path.length).toBeGreaterThan(10);
    expect(guest.budget).toBe(guest.initialBudget);
    sim.advanceHours(32);
    expect(guest.visited).toEqual(['park_small']);
    expect(guest.initialBudget - guest.budget).toBe(16);
    expect(sim.getState().travelers!.some(t => t.lodgingId === 3 && t.budget < t.initialBudget)).toBe(true);
    sim.advanceHours(60);
    expect(sim.getState().travelers!.some(t => t.id === guest.id)).toBe(false);
    expect(sim.getState().residents).toHaveLength(0);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });
  it('移房后按新入口入住，暂停接单后可正常退房拆除', () => {
    const sim = city();
    sim.placeBuilding('park_small',22,32,0);
    sim.advanceHours(1);
    const t = sim.getState().travelers![0]!;
    const oldEnd = t.path.at(-1)!.x;
    expect(sim.moveBuilding(1,25,32).ok).toBe(true);
    expect(t.path.at(-1)!.x).toBeGreaterThan(oldEnd);
    expect(sim.demolishAtCell(25,32).ok).toBe(false);
    sim.setBookingsPaused(1,true);
    sim.advanceHours(12);
    expect(t.initialBudget - t.budget).toBe(16);
    sim.advanceHours(60);
    expect(sim.demolishAtCell(25,32).ok).toBe(true);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });
  it('民宿独占一栋空房，不能把已经预订的房子出售', () => {
    const sim = city();
    sim.placeBuilding('house_detached',22,32,0);
    sim.placeBuilding('park_small',25,32,0);
    expect(sim.setPropertyMode(2,'short_stay').ok).toBe(true);
    expect(getEffectiveHousingCap(sim.getBuildingById(2)!)).toBe(0);
    expect(sim.setPropertyMode(2,'public').ok).toBe(true);
    expect(getEffectiveHousingCap(sim.getBuildingById(2)!)).toBe(3);
    sim.setPropertyMode(2,'short_stay');
    sim.advanceHours(12);
    expect(sim.setPropertyMode(2,'sale').ok).toBe(false);
    expect(sim.getState().travelers!.filter(t => t.lodgingId === 2)).toHaveLength(1);
    expect(sim.setBookingsPaused(2, true).ok).toBe(true);
    sim.advanceHours(60);
    expect(sim.setPropertyMode(2, 'public').ok).toBe(true);
  });
  it('从旅人预算扣除房费与咖啡，读档不重复扣款', () => {
    const sim = city();
    sim.placeBuilding('house_townhouse',22,32,0);
    sim.placeBuilding('shop_cafe',25,32,0);
    sim.advanceHours(32);
    const t = sim.getState().travelers!.find(g => g.visited.includes('shop_cafe'))!;
    expect(t).toBeDefined();
    expect(t.initialBudget - t.budget).toBe(16 + 28);
    expect(sim.getBuildingById(3)!.receipts?.some(r => r.buyer === t.name && r.price === 28)).toBe(true);
    const copy = CitySimulation.fromState(JSON.parse(JSON.stringify(sim.getState())));
    expect(copy.getState().travelers).toEqual(sim.getState().travelers);
    copy.advanceHours(2);
    expect(copy.getState().travelers!.find(g => g.id === t.id)!.budget).toBe(t.budget);
    expect(copy.checkMoneyConservation().diff).toBe(0);
  });
});
