/**
 * Pure helper rules for commercial entrepreneurship, family succession,
 * profit dividends, and plain-language shop status explanations (`02-08`).
 * Every money movement is a strict transfer between existing accounts
 * (resident.wealth <-> building.businessFund <-> playerCash) — zero printing!
 */
import { BUILDING_DEFS } from '../content/buildings';
import { getCommercialExtraCustomerCap, isCommercialCustomizable } from '../content/commercial';
import type { BuildingInstance, Resident } from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isCommercialLot(b: BuildingInstance): boolean {
  return BUILDING_DEFS[b.defId].category === 'commercial';
}

export function isMixedUseBuilding(b: BuildingInstance): boolean {
  const def = BUILDING_DEFS[b.defId];
  return def.housingCapacity > 0 && def.itemPrice > 0;
}

export function getEffectiveCustomerCap(b: BuildingInstance): number {
  const base = BUILDING_DEFS[b.defId].dailyCustomerCap;
  if (base <= 0) return 0;
  return base + getCommercialExtraCustomerCap(b.commercialDesign);
}

/** Minimum real personal savings a resident must hold to invest in opening/taking over a shop. */
export function getEntrepreneurMinCapital(b: BuildingInstance): number {
  const def = BUILDING_DEFS[b.defId];
  if (def.seedBusinessFund <= 0) return 99999;
  return Math.max(90, Math.round(def.seedBusinessFund * 0.45));
}

/** Score how eager and able a resident is to found/take over a shop using their own savings. */
export function scoreEntrepreneurCandidate(
  r: Resident,
  b: BuildingInstance,
  allBuildings: readonly BuildingInstance[],
  isHeir: boolean,
): number {
  if (r.lifeStage === 'child') return -1;
  const minCap = isHeir ? Math.max(60, Math.round(getEntrepreneurMinCapital(b) * 0.65)) : getEntrepreneurMinCapital(b);
  if (r.wealth < minCap) return -1;
  // Avoid letting one resident hoard multiple shops
  const alreadyOwns = allBuildings.some((o) => o.id !== b.id && o.ownerResidentId === r.id);
  if (alreadyOwns) return -1;

  let score = r.wealth * 0.22;
  if (isHeir) score += 120;
  if (r.personality === 'diligent') score += 26;
  if (r.personality === 'social') score += 22;
  if (r.personality === 'scholar' && b.defId === 'shop_bookstore') score += 32;
  if (r.personality === 'romantic' && (b.defId === 'shop_cafe' || b.defId === 'mixed_shophouse')) score += 24;
  if (r.education !== 'basic') score += 14;
  if (r.lifeStage === 'adult') score += 16;
  if (r.lifeStage === 'senior') score -= 8;
  // Prefer unemployed or local workers who actually want to run the shop
  if (r.workplaceId === null || r.workplaceId === b.id) score += 18;
  return score;
}

/** Pick the best family/friend heir to take over a shop from `previousOwnerId`. */
export function pickFamilyHeir(
  b: BuildingInstance,
  previousOwner: Resident,
  residents: readonly Resident[],
  allBuildings: readonly BuildingInstance[],
): Resident | null {
  const candidates = residents.filter((r) => {
    if (r.id === previousOwner.id || r.lifeStage === 'child') return false;
    const isSpouse = r.id === previousOwner.spouseId;
    const isChild = previousOwner.childrenIds.includes(r.id) || r.parentIds.includes(previousOwner.id);
    const isFamily = r.familyId === previousOwner.familyId;
    const isCloseFriend = (previousOwner.relationships[r.id] ?? 0) >= 55;
    return isSpouse || isChild || isFamily || isCloseFriend;
  });

  let best: Resident | null = null;
  let bestScore = -1;
  for (const c of candidates) {
    const s = scoreEntrepreneurCandidate(c, b, allBuildings, true);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}

/** Pick an autonomous resident entrepreneur to invest in an open or suspended commercial lot. */
export function pickAutonomousEntrepreneur(
  b: BuildingInstance,
  residents: readonly Resident[],
  allBuildings: readonly BuildingInstance[],
): Resident | null {
  let best: Resident | null = null;
  let bestScore = -1;
  for (const r of residents) {
    const s = scoreEntrepreneurCandidate(r, b, allBuildings, false);
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return best;
}

/** Compute the actual conserved investment a resident puts in (leaving at least a living buffer). */
export function computeResidentInvestment(r: Resident, b: BuildingInstance, isHeir: boolean): number {
  const def = BUILDING_DEFS[b.defId];
  const minKeep = isHeir ? 25 : 40;
  const target = isHeir ? Math.round(def.seedBusinessFund * 0.55) : Math.round(def.seedBusinessFund * 0.65);
  const affordable = Math.max(0, Math.floor(r.wealth - minKeep));
  const minRequired = isHeir ? Math.max(60, Math.round(getEntrepreneurMinCapital(b) * 0.65)) : getEntrepreneurMinCapital(b);
  if (affordable < Math.min(minRequired, 60)) return 0;
  return round2(Math.min(target, Math.max(affordable, minRequired <= r.wealth - 10 ? minRequired : affordable)));
}

/** Compute daily profit dividend strictly from excess business surplus above safety reserve. */
export function computeOwnerDividend(b: BuildingInstance): number {
  if (!b.ownerResidentId) return 0;
  const def = BUILDING_DEFS[b.defId];
  if (b.todayRevenue <= b.todayPayroll) return 0;
  const safetyReserve = Math.max(def.seedBusinessFund, def.wagePerDay * Math.max(1, b.workerIds.length) * 3.5);
  const surplus = b.businessFund - safetyReserve;
  if (surplus <= 20) return 0;
  return round2(Math.min(60, surplus * 0.25));
}

export function buildShopStatusReason(b: BuildingInstance): string {
  if (!isCommercialLot(b)) return '';
  if (!b.roadConnected) return '尚未连通外部道路，顾客与员工无法抵达';
  if (b.businessStatus === 'suspended') {
    if (b.suspendedDays >= 2) {
      return `连续缺客亏损已歇业 ${b.suspendedDays} 天，等待家人或新创业者注资重启`;
    }
    return '资金耗尽无法发薪，已暂停营业等待接手';
  }
  if (b.workerIds.length === 0) {
    return '暂无员工在岗，等待居民入职后恢复接待顾客';
  }
  const cap = getEffectiveCustomerCap(b);
  if (b.businessStatus === 'struggling') {
    if (b.lastDayCustomers === 0 && b.todayCustomers === 0) {
      return '近期无顾客到访，建议增设周边住宅、广场或调整营业时段';
    }
    if (b.daysUnprofitable >= 1) {
      return `客流偏低（昨日 ${b.lastDayCustomers}/${cap} 人），营收暂未覆盖薪资（连续 ${b.daysUnprofitable} 天亏损）`;
    }
    return `经营资金偏紧（剩余 $${Math.round(b.businessFund)}），建议观察客流变化`;
  }
  if (b.lastDayCustomers >= Math.max(4, Math.floor(cap * 0.5)) || b.todayCustomers >= 4) {
    return `客流旺盛（今日 ${b.todayCustomers} / 昨日 ${b.lastDayCustomers}，满载 ${cap}），营收健康`;
  }
  return `正常营业中（今日 ${b.todayCustomers}/${cap} 人，资金 $${Math.round(b.businessFund)}）`;
}

export function getShopDisplayLabel(b: BuildingInstance): string {
  if (b.commercialDesign?.signText && isCommercialCustomizable(b.defId)) {
    return b.commercialDesign.signText;
  }
  return BUILDING_DEFS[b.defId].name;
}

export function appendTrailingHistory(arr: number[] | undefined, value: number, maxLen = 7): number[] {
  const next = [...(arr ?? []), round2(value)];
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}
