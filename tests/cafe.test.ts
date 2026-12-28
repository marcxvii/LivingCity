import { expect, it } from 'vitest';
import { CitySimulation } from '../src/simulation/cityEngine';
import { cafeApproach, cafePoint, shopSeats } from '../src/simulation/cafe';
import { admitResidents } from './helpers/admitResidents';

function street() {
  const sim = CitySimulation.createNew('咖啡街',20261227,'creative');
  sim.placeRoadLine(19,31,34,31);
  sim.placeBuilding('apartment_small',21,32,2);
  sim.placeBuilding('shop_cafe',25,30,0);
  sim.placeBuilding('work_workshop',28,32,2);
  sim.placeBuilding('work_workshop',30,34,0,{ autoRoad: true });
  sim.placeBuilding('work_workshop',33,34,0,{ autoRoad: true });
  admitResidents(sim, 12);
  sim.advanceHours(36);
  const state = sim.getState();
  const shop = state.buildings.find(b => b.defId === 'shop_cafe')!;
  expect(shop.workerIds.length).toBeGreaterThan(0);
  return {sim,state,shop,order:{id:shop.id,x:0,z:0,token:1}};
}

it('charges one conserved sale, releases only the player on load and retains receipts',()=>{
  const {sim,state,shop,order} = street();
  const old = structuredClone(state);
  const cash = state.playerCash!;
  const before = shop.todayCustomers;
  expect(sim.orderCoffee(order)).toBe('');
  expect(sim.orderCoffee(order)).toContain('已经');
  expect(state.playerCash).toBe(cash-28);
  expect(shop.todayCustomers).toBe(before+1);
  expect(shop.receipts?.at(-1)).toMatchObject({buyer:'玩家',price:28,tax:3.36,cost:10.08,net:14.56});
  expect(sim.checkMoneyConservation().diff).toBeLessThan(0.02);
  const restored = CitySimulation.fromState(state);
  expect(restored.cafeSeat).toBeNull();
  expect(restored.getBuildingById(shop.id)?.receipts).toEqual(shop.receipts);
  for (const b of old.buildings) { delete b.receipts; delete b.reopening; }
  for (const r of old.residents) delete r.shopSeat;
  const legacy = CitySimulation.fromState(old);
  expect(legacy.getState().playerCash).toBe(cash);
  expect(legacy.getBuildingById(shop.id)?.receipts).toBeUndefined();
  legacy.advanceHours(24);
  expect(legacy.checkMoneyConservation().diff).toBeLessThan(0.02);
  expect(old.playerCash).toBe(cash);
});

it('shares indoor and patio chairs with residents and refuses a full house without charging',()=>{
  const {sim,state,shop,order} = street();
  const seats = shopSeats(shop);
  expect(seats.filter(s=>s.z<0)).toHaveLength(4);
  expect(state.residents.length).toBeGreaterThanOrEqual(seats.length);
  state.residents.forEach((r,i)=>{
    r.activity='shopping';
    r.targetBuildingId=shop.id;
    r.shopSeat=i;
  });
  const cash = state.playerCash;
  expect(sim.orderCoffee(order)).toContain('坐满');
  expect(state.playerCash).toBe(cash);
  state.residents[4]!.activity='commuting_home';
  expect(sim.orderCoffee(order)).toBe('');
  expect(sim.cafeSeat?.index).toBe(4);
  sim.orderCoffee(null);
  expect(sim.cafeSeat).toBeNull();
});

it('rejects remote, closed and unaffordable orders without adding sales',()=>{
  const {sim,state,shop,order} = street();
  const before = shop.todayRevenue;
  expect(sim.orderCoffee({...order,z:3})).toContain('柜台');
  state.playerCash=27;
  expect(sim.orderCoffee(order)).toContain('余额');
  shop.businessStatus='suspended';
  expect(sim.orderCoffee(order)).toContain('接单');
  expect(shop.todayRevenue).toBe(before);
  expect(state.playerCash).toBe(27);
});

it('never manufactures a franchise grant after a week without a buyer',()=>{
  const {sim,state,shop} = street();
  sim.placeBuilding('work_workshop',30,32,2);
  sim.placeBuilding('work_workshop',32,32,2);
  sim.placeBuilding('shop_convenience',21,30,0);
  sim.placeBuilding('park_small',19,30,0);
  admitResidents(sim, 12);
  expect(state.residents.length).toBeGreaterThanOrEqual(12);
  sim.advanceHours(24);
  sim.setEntrepreneurshipEnabled(false);
  shop.ownerResidentId=null;
  shop.businessFund=0;
  shop.businessStatus='suspended';
  const capital=state.totals.startupCapital;
  sim.advanceHours(24*8);
  expect(shop.businessStatus).toBe('suspended');
  expect(state.totals.startupCapital).toBe(capital);
  const cash=state.playerCash!;
  expect(sim.playerInjectShopCapital(shop.id,160).ok).toBe(true);
  expect(state.playerCash).toBe(cash-160);
  expect(shop.businessFund).toBe(160);
  expect(shop.reopening).toContain('个人账户');
  expect(shop.reopening).toContain('位居民');
});

it('takes a rotated rear approach around the wall and through the same doorway',()=>{
  const {shop} = street();
  shop.yawDeg=90;
  const route=cafeApproach(shop,cafePoint(shop,-2,-8));
  expect(route).toEqual([cafePoint(shop,-7.65,-4),cafePoint(shop,-7.65,4),cafePoint(shop,0,4)]);
});

it('keeps the player chair exclusive as new customers arrive and leave',()=>{
  const {sim,shop,order,state}=street();
  expect(sim.orderCoffee(order)).toBe('');
  const before = shop.receipts!.length;
  const seen = new Set<number>();
  let left = false;
  for (let i=0;i<96;i++) {
    sim.advanceHours(0.25);
    const customers = state.residents.filter(r=>r.activity==='shopping' && r.targetBuildingId===shop.id);
    const occupied = customers.map(r=>r.shopSeat!).filter(n=>n>=0);
    expect(new Set(occupied).size).toBe(occupied.length);
    expect(occupied).not.toContain(sim.cafeSeat!.index);
    for(const id of seen) if(!customers.some(r=>r.id===id)) left=true;
    for(const r of customers) if(r.pathIndex>=r.path.length && r.shopSeat!>=0) seen.add(r.id);
  }
  expect(left).toBe(true);
  expect(shop.receipts!.length).toBeGreaterThan(before);
  expect(sim.checkMoneyConservation().diff).toBeLessThan(0.02);
});
