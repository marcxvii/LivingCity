import { createActiveFestival } from '../src/simulation/seasonsAndCivic';
import { describe, expect, it } from 'vitest';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';
import { admitResidents } from './helpers/admitResidents';

function city() {
  const sim = CitySimulation.createNew('旅人', 909, 'creative');
  sim.placeRoadLine(18,31,34,31);
  expect(sim.placeBuilding('lodging_hostel',19,32,0).ok).toBe(true);
  return sim;
}

describe('短住旅人', () => {
  it('缺房保留申请，重载后手动签约，预警后仍无工作才搬回家乡', () => {
    const sim = city();
    sim.placeBuilding('park_small',22,32,0);
    sim.advanceHours(32);
    const t = sim.getState().travelers![0]!;
    expect(t.application).toBeDefined();
    expect(sim.decideStay(t.id,true).code).toBe('no_home');
    sim.placeBuilding('house_detached',25,32,0);
    sim.setPropertyMode(3,'rent',{ askingRentDaily: 100 });
    expect(sim.decideStay(t.id,true).code).toBe('no_home');
    sim.setPropertyMode(3,'rent',{ askingRentDaily: 3 });
    const copy = CitySimulation.fromState(structuredClone(sim.getState()));
    expect(copy.decideStay(t.id,true).ok).toBe(true);
    expect(copy.decideStay(t.id,true).ok).toBe(false);
    const resident = copy.getState().residents[0]!;
    const reputation = () => copy.buildHudSnapshot(null, null).milestone.reputation;
    expect(reputation().settled).toBe(1);
    expect(copy.buildResidentSyncBuffer()[12]).toBe(resident.homeBuildingId);
    expect(resident).toMatchObject({ name: t.name, wealth: t.budget, familyName: t.familyName, personality: t.personality });
    expect(copy.getBuildingById(3)?.property?.tenantResidentId).toBe(resident.id);
    copy.advanceHours(26);
    expect(resident.settlement?.hours).toBeGreaterThanOrEqual(24);
    expect(copy.getState().residents).toContain(resident);
    copy.advanceHours(48);
    expect(copy.getState().residents).not.toContain(resident);
    expect(reputation().settled).toBe(0);
    expect(JSON.stringify(copy.getBuildingById(3)?.formerFamilies)).toContain('搬回了家乡');
    expect(copy.checkMoneyConservation().diff).toBe(0);
  });

  it('最后一个床位只给一位申请人，补上工作后解除搬走预警', () => {
    const sim = city();
    sim.placeBuilding('park_small',22,32,0);
    sim.advanceHours(36);
    sim.placeBuilding('house_detached',25,32,0);
    const applicants = sim.getState().travelers!.filter(t => t.application);
    expect(applicants.length).toBe(4);
    for (const t of applicants.slice(0,3)) expect(sim.decideStay(t.id,true).ok).toBe(true);
    expect(sim.decideStay(applicants[3]!.id,true).code).toBe('no_home');
    sim.advanceHours(26);
    const r = sim.getState().residents[0]!;
    expect(r.settlement?.hours).toBeGreaterThanOrEqual(24);
    expect(sim.placeBuilding('work_workshop',28,32,0).ok).toBe(true);
    sim.advanceHours(50);
    expect(sim.getState().residents).toContain(r);
    expect(r.settlement?.hours).toBe(0);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('两项心愿带来多次付费续住，婉拒后不会转居民', () => {
    const sim = city();
    sim.placeBuilding('house_townhouse',22,32,0);
    sim.placeBuilding('shop_cafe',25,32,0);
    admitResidents(sim, 3);
    sim.advanceHours(12);
    sim.placeBuilding('park_small',28,32,0);
    sim.advanceHours(90);
    const guest = sim.getState().travelers!.find(t => (t.application?.renewals ?? 0) >= 2)!;
    expect(guest.application?.persistent).toBe(true);
    expect(guest.initialBudget - guest.budget).toBe(44 + guest.application!.renewals * 8);
    expect(sim.decideStay(guest.id,false).ok).toBe(true);
    expect(sim.decideStay(guest.id,true).ok).toBe(false);
    sim.advanceHours(12);
    expect(sim.getState().travelers!.some(t => t.id === guest.id)).toBe(false);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('庆典只有旅人抵达后才扣款，同一人只付一次', () => {
    const sim = city();
    sim.placeBuilding('park_small',22,32,0);
    const s = sim.getState();
    const fest = s.activeFestival = createActiveFestival(s,'spring_market',sim.getBuildingById(2)!,true);
    sim.advanceHours(1);
    sim.setBookingsPaused(1,true);
    expect(fest.tourismCollected).toBe(0);
    sim.advanceHours(32);
    const guest = s.travelers![0]!;
    expect(fest.travelerIds).toEqual([guest.id]);
    expect(fest.tourismCollected).toBe(5);
    expect(guest.initialBudget - guest.budget).toBe(21);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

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
    sim.advanceHours(90);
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
    sim.advanceHours(90);
    expect(sim.setPropertyMode(2, 'public').ok).toBe(true);
  });
  it('从旅人预算扣除房费与咖啡，读档不重复扣款', () => {
    const sim = city();
    sim.placeBuilding('house_townhouse',22,32,0);
    sim.placeBuilding('shop_cafe',25,32,0);
    admitResidents(sim, 3);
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

  it('仅建住宅且无旅社与审批时，推进 72 小时仍不会凭空出现常住居民', () => {
    const sim = CitySimulation.createNew('无自动迁入', 8888, 'creative');
    sim.placeRoadLine(18, 31, 34, 31);
    expect(sim.placeBuilding('house_detached', 19, 32, 0).ok).toBe(true);
    sim.advanceHours(72);
    expect(sim.getState().residents).toHaveLength(0);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('仅建青年旅社而缺景点时，诊断明确提示应先建街心公园', () => {
    const sim = CitySimulation.createNew('仅旅社', 7777, 'creative');
    sim.placeRoadLine(18, 31, 34, 31);
    expect(sim.placeBuilding('lodging_hostel', 19, 32, 0).ok).toBe(true);
    const diag = sim.buildHudSnapshot(null, null).travelerDiagnosis;
    expect(diag.lodgingCount).toBe(1);
    expect(diag.connectedLodgingCount).toBe(1);
    expect(diag.openBeds).toBe(4);
    expect(diag.ready).toBe(false);
    expect(diag.blockers.join(' ')).toContain('街心公园');
  });

  it('建有旅社与无员工的咖啡馆时，诊断列出暂无员工未营业的咖啡馆', () => {
    const sim = CitySimulation.createNew('无员工咖啡', 6666, 'creative');
    sim.placeRoadLine(18, 31, 34, 31);
    expect(sim.placeBuilding('lodging_hostel', 19, 32, 0).ok).toBe(true);
    expect(sim.placeBuilding('shop_cafe', 22, 32, 0).ok).toBe(true);
    const diag = sim.buildHudSnapshot(null, null).travelerDiagnosis;
    expect(diag.unstaffedShops).toContain('街角咖啡馆');
    expect(diag.visitableAttractions).toHaveLength(0);
    expect(diag.ready).toBe(false);
  });

  it('新局引导先建旅社与街心公园，08:00 立即发客，经手动审批成为首位居民且守恒为零', () => {
    const sim = CitySimulation.createNew('开城体验', 5555, 'creative');
    const steps = sim.getOnboardingSteps();
    expect(steps[0]!.id).toBe('lodging');
    expect(steps[0]!.title).toContain('建造青年旅社与街心公园');
    sim.placeRoadLine(18, 31, 34, 31);
    expect(sim.placeBuilding('lodging_hostel', 19, 32, 0).ok).toBe(true);
    expect(sim.buildHudSnapshot(null, null).travelerDiagnosis.ready).toBe(false);
    expect(sim.placeBuilding('park_small', 22, 32, 0).ok).toBe(true);
    expect(sim.placeBuilding('house_detached', 25, 32, 0).ok).toBe(true);
    const diag = sim.buildHudSnapshot(null, null).travelerDiagnosis;
    expect(diag.ready).toBe(true);
    expect(diag.blockers).toEqual([]);
    sim.advanceHours(1); // 07:30 -> 08:30
    const guest = sim.getState().travelers![0]!;
    expect(guest).toBeDefined();
    expect(guest.name.length).toBeGreaterThan(0);
    expect(guest.lodgingId).toBe(1);
    expect(guest.stage).toBe('arriving');
    let approved = false;
    for (let i = 0; i < 24 * 6 && !approved; i++) {
      sim.advanceHours(0.5);
      const applicant = sim.getState().travelers?.find((t) => t.application);
      if (applicant && sim.decideStay(applicant.id, true).ok) approved = true;
    }
    expect(approved).toBe(true);
    expect(sim.getState().residents).toHaveLength(1);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });
});
