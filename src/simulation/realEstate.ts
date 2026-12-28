import type { Landscape } from '../world/mapConfig';
/**
 * Pure real estate valuation, household archetype profiling, explainable viewing,
 * and property comparison module (`02-04`).
 * Zero DOM/Three.js dependencies — deterministic and shared by simulation & UI.
 */
import { BUILDING_DEFS, ECONOMY_CONFIG } from '../content/buildings';
import type { CitySpecialtyId } from '../content/seasonsAndCivic';
import { computeSpecialtyModifiers } from './seasonsAndCivic';
import { computeBlueprintPlacementCost } from '../house/houseTransforms';
import { validateHouseDesign } from '../house/houseValidation';
import {
  getFootprintSize,
  gridToWorldCenter,
  isInsideGrid,
  isWaterCell,
  MAP_CONFIG,
} from '../world/mapConfig';
import type {
  BuildingInstance,
  HouseholdArchetypeId,
  PropertyState,
  PropertyValuation,
  PropertyViewingReport,
  Resident,
} from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const PROPERTY_MODE_LABELS: Record<PropertyState['mode'], string> = {
  short_stay: '短租民宿',
  public: '公有开放',
  self_use: '玩家自住',
  rent: '挂牌出租',
  sale: '挂牌出售',
};

export const ARCHETYPE_LABELS: Record<HouseholdArchetypeId, string> = {
  graduate: '应届青年',
  family_with_kids: '有孩家庭',
  senior: '退休长者',
  artist: '文艺学者',
  worker: '职场家庭',
};

export function getBuildingCenterWorld(b: BuildingInstance): [number, number] {
  const def = BUILDING_DEFS[b.defId];
  const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
  const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
  return [x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5, z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5];
}

export function getBuildingEffectiveCap(b: BuildingInstance): number {
  if (b.customDesign) return validateHouseDesign(b.customDesign).bedCapacity;
  const base = BUILDING_DEFS[b.defId].housingCapacity;
  if (base <= 0) return 0;
  if (b.level === 3) return Math.round(base * 1.5);
  if (b.level === 2) return Math.round(base * 1.25);
  return base;
}

export function getBuildingEffectiveComfort(b: BuildingInstance): number {
  if (b.customDesign) return validateHouseDesign(b.customDesign).comfortScore;
  const base = BUILDING_DEFS[b.defId].comfort;
  if (base <= 0) return 0;
  return Math.min(100, base + (b.level - 1) * 8);
}

export function getBuildingBuildCost(b: BuildingInstance): number {
  if (b.customDesign && (b.defId === 'house_custom' || b.defId === 'house_detached')) {
    return computeBlueprintPlacementCost(b.defId, b.customDesign);
  }
  return BUILDING_DEFS[b.defId].cost;
}

export function getDefaultPropertyState(_b: BuildingInstance, valuation: PropertyValuation): PropertyState {
  return {
    ownerKind: 'city',
    mode: 'public',
    askingRentDaily: valuation.suggestedDailyRent,
    askingSalePrice: valuation.estimatedValue,
    totalRentCollected: 0,
  };
}

/** Distance in grid cells to the nearest Qinglan River water cell (capped at searchRadius + 1). */
export function distanceToRiverCells(gx: number, gz: number, searchRadius = 8, landscape?: Landscape): number {
  let best = searchRadius + 1;
  for (let dz = -searchRadius; dz <= searchRadius; dz++) {
    for (let dx = -searchRadius; dx <= searchRadius; dx++) {
      const cx = gx + dx;
      const cz = gz + dz;
      if (!isInsideGrid(cx, cz)) continue;
      if (!isWaterCell(cx, cz, landscape)) continue;
      const d = Math.hypot(dx, dz);
      if (d < best) best = d;
    }
  }
  return best;
}

export interface ValuationContext {
  landscape?: Landscape;
  buildings: readonly BuildingInstance[];
  day: number;
  totalPopulation: number;
  totalHousingCapacity: number;
  activeSpecialties?: readonly CitySpecialtyId[];
}

/**
 * Transparent multi-factor market valuation.
 * Explicitly separates construction cost (`buildCost`) from market value (`estimatedValue`).
 */
export function evaluatePropertyValuation(b: BuildingInstance, ctx: ValuationContext): PropertyValuation {
  const def = BUILDING_DEFS[b.defId];
  const [bx, bz] = getBuildingCenterWorld(b);
  const buildCost = getBuildingBuildCost(b);

  const designEval = b.customDesign ? validateHouseDesign(b.customDesign) : null;
  const areaM2 = designEval
    ? designEval.floorAreaM2
    : def.width * def.depth * 22 * (b.level === 3 ? 1.3 : b.level === 2 ? 1.15 : 1);
  const bedroomCount = designEval
    ? designEval.bedroomCount
    : Math.max(1, Math.round(getBuildingEffectiveCap(b) / 2));
  const bedCapacity = getBuildingEffectiveCap(b);
  const windowCount = b.customDesign ? b.customDesign.windows.length : 4;
  const comfortScore = getBuildingEffectiveComfort(b);

  // 1. Land value (base lot + proximity to center/river)
  const riverDist = distanceToRiverCells(b.gx, b.gz, 8, ctx.landscape);
  const riverViewBonus = riverDist <= 7 ? Math.round((8 - riverDist) * 14) : 0;
  const landValue = Math.round(def.width * def.depth * 28 + 30);

  // 2. Structure value (size, beds, bedrooms, roof)
  const roofBonus = b.customDesign
    ? b.customDesign.roofStyle === 'mansard'
      ? 55
      : b.customDesign.roofStyle === 'hip'
        ? 38
        : b.customDesign.roofStyle === 'asymmetric'
          ? 48
          : b.customDesign.roofStyle === 'gable'
            ? 24
            : 15
    : 20;
  const structureValue = designEval
    ? Math.round(areaM2 * 2.2 + bedroomCount * 48 + bedCapacity * 24 + roofBonus)
    : Math.round(def.cost * 0.42 * (1 + (b.level - 1) * 0.18));

  // 3. Decor & daylight value
  const decorValue = designEval
    ? Math.round(designEval.furnitureCost * 0.55 + Math.min(12, windowCount) * 8)
    : Math.round(comfortScore * 0.9);

  // 4. Location bonuses (strictly from real nearby buildings)
  let schoolBonus = 0;
  let healthBonus = 0;
  let quietBonus = 0;
  let commerceBonus = 0;
  let commercialNoisePenalty = 0;

  for (const other of ctx.buildings) {
    if (other.id === b.id || !other.roadConnected) continue;
    const od = BUILDING_DEFS[other.defId];
    const [ox, oz] = getBuildingCenterWorld(other);
    const distCells = Math.hypot(bx - ox, bz - oz) / MAP_CONFIG.cellSize;

    if ((other.defId === 'civic_school' || other.defId === 'project_university') && distCells <= Math.max(14, od.happinessRadiusCells)) {
      schoolBonus += Math.round((1 - distCells / (Math.max(16, od.happinessRadiusCells + 2))) * (other.defId === 'project_university' ? 84 : 68));
    } else if ((other.defId === 'civic_library' || other.defId === 'project_museum') && distCells <= Math.max(14, od.happinessRadiusCells)) {
      schoolBonus += Math.round((1 - distCells / (Math.max(16, od.happinessRadiusCells + 2))) * (other.defId === 'project_museum' ? 54 : 42));
    } else if (other.defId === 'civic_hospital' && distCells <= 16) {
      healthBonus += Math.round((1 - distCells / 18) * 56);
    } else if (
      (other.defId === 'park_small' || other.defId === 'plaza_fountain' || other.defId === 'landmark_cathedral' || other.defId === 'project_concert_hall' || other.defId === 'project_museum') &&
      distCells <= Math.max(8, od.happinessRadiusCells)
    ) {
      const peak = other.defId === 'landmark_cathedral' ? 75 : other.defId === 'project_concert_hall' ? 66 : other.defId === 'project_museum' ? 58 : 42;
      quietBonus += Math.round((1 - distCells / (Math.max(8, od.happinessRadiusCells) + 2)) * peak);
    } else if (other.defId === 'decor_tree' && distCells <= 5) {
      quietBonus += 8;
    } else if (od.category === 'commercial' && distCells <= 10) {
      commerceBonus += Math.round((1 - distCells / 12) * 28);
      if (distCells <= 2.5) commercialNoisePenalty += 12;
    } else if (od.category === 'employment' && distCells <= 2.5) {
      commercialNoisePenalty += 8;
    }
  }

  schoolBonus = Math.min(95, schoolBonus);
  healthBonus = Math.min(72, healthBonus);
  quietBonus = Math.max(-24, Math.min(110, quietBonus - commercialNoisePenalty));
  commerceBonus = Math.min(60, commerceBonus);
  const locationBonus = schoolBonus + healthBonus + quietBonus + commerceBonus;

  // 5. Building age adjustment + heritage preservation + city specialty identity bonus (`02-10`)
  const specMods = computeSpecialtyModifiers(ctx.activeSpecialties);
  const specialtyBonus = specMods.propertyValueBonus + (b.isPreserved ? specMods.heritageValueBonus : 0);
  const ageDays = Math.max(0, ctx.day - b.builtDay);
  const rawDep = Math.min(48, Math.floor(ageDays / 6) * 6);
  const maintenanceShield = comfortScore >= 82 ? 0.5 : 1.0;
  const ageAdjustment = b.isPreserved ? 45 : -Math.round(rawDep * maintenanceShield);

  // 6. Supply / demand adjustment based on citywide occupancy ratio
  const occRatio = ctx.totalHousingCapacity > 0 ? ctx.totalPopulation / ctx.totalHousingCapacity : 0.6;
  const baseSubtotal = Math.max(120, landValue + riverViewBonus + structureValue + decorValue + locationBonus + ageAdjustment + specialtyBonus);
  const sdFactor = occRatio >= 0.88 ? 0.14 : occRatio >= 0.72 ? 0.06 : occRatio <= 0.35 ? -0.1 : 0;
  const supplyDemandAdjustment = Math.round(baseSubtotal * sdFactor);

  const estimatedValue = Math.max(110, Math.round(baseSubtotal + supplyDemandAdjustment));
  // Calibrated to actual resident wages ($23-$67 net/day) so 1BR fits singles/artists, 2BR fits dual-income families,
  // and overpriced listings are honestly rejected.
  const suggestedDailyRent = Math.max(6, Math.min(65, Math.round(estimatedValue * 0.022)));

  const breakdown: PropertyValuation['breakdown'] = [
    { key: 'land', label: '地块基准地价', value: landValue },
    { key: 'river', label: riverDist <= 7 ? `水景 (${riverDist.toFixed(1)}格)` : '水景（距离较远）', value: riverViewBonus },
    { key: 'structure', label: `建筑与户型 (${areaM2}㎡ / ${bedroomCount}室 / ${bedCapacity}床)`, value: structureValue },
    { key: 'decor', label: `装修与采光 (${windowCount}窗 / 舒适${comfortScore})`, value: decorValue },
    { key: 'school', label: '学校与书香区位', value: schoolBonus },
    { key: 'health', label: '医疗可达性', value: healthBonus },
    { key: 'quiet', label: '安静与景观环境', value: quietBonus },
    { key: 'commerce', label: '商业便利度', value: commerceBonus },
    { key: 'age', label: b.isPreserved ? `历史保留老建筑 (${ageDays}天)` : `房龄折旧 (${ageDays}天)`, value: ageAdjustment },
    ...(specialtyBonus !== 0 ? [{ key: 'specialty', label: '城市特色加成', value: specialtyBonus }] : []),
    { key: 'demand', label: `供需修正 (入住率${Math.round(occRatio * 100)}%)`, value: supplyDemandAdjustment },
  ];

  return {
    buildingId: b.id,
    buildCost,
    landValue,
    riverViewBonus,
    structureValue,
    decorValue,
    locationBonus,
    schoolBonus,
    healthBonus,
    quietBonus,
    commerceBonus,
    ageAdjustment,
    supplyDemandAdjustment,
    estimatedValue,
    suggestedDailyRent,
    areaM2,
    bedroomCount,
    bedCapacity,
    windowCount,
    comfortScore,
    breakdown,
  };
}

export interface HouseholdProfile {
  archetype: HouseholdArchetypeId;
  label: string;
  householdSize: number;
  requiredBeds: number;
  dailyRentBudget: number;
  purchaseBudget: number;
  workplacePos?: [number, number];
  workplaces?: [number, number][];
  residentName?: string;
}

export function classifyResidentHousehold(
  r: Resident,
  allResidents: readonly Resident[],
  buildings: readonly BuildingInstance[],
): HouseholdProfile {
  // Distinguish kinship from actual co-residence: adult children or spouses living elsewhere
  // are NOT counted in the moving household's size or bed requirements (`02-11`).
  const spouse =
    r.spouseId !== null
      ? allResidents.find((x) => x.id === r.spouseId && x.homeBuildingId === r.homeBuildingId)
      : undefined;
  const kids = r.childrenIds.filter((cid) =>
    allResidents.some((x) => x.id === cid && x.homeBuildingId === r.homeBuildingId),
  );
  const members = [r, ...(spouse ? [spouse] : [])];
  const combinedIncome = members.reduce(
    (s, m) => s + (m.income > 0 ? m.income * (1 - ECONOMY_CONFIG.incomeTaxRate) : 14),
    0,
  );
  const combinedWealth = members.reduce((s, m) => s + m.wealth, 0);

  let archetype: HouseholdArchetypeId = 'worker';
  if (kids.some(id => allResidents.some(c => c.id === id && c.lifeStage === 'child'))) archetype = 'family_with_kids';
  else if (members.some(m => m.lifeStage === 'senior')) archetype = 'senior';
  else if (r.lifeStage === 'youth' && !spouse) archetype = 'graduate';
  else if (r.personality === 'romantic' || r.personality === 'scholar') archetype = 'artist';

  const jobs = members.flatMap(m => {
    const job = buildings.find(b => b.id === m.workplaceId);
    return job ? [getBuildingCenterWorld(job)] : [];
  });
  const householdSize = 1 + (spouse ? 1 : 0) + kids.length;
  const requiredBeds = householdSize;
  const dailyRentBudget = Math.max(5, round2(combinedIncome * 0.48 + combinedWealth * 0.015));
  const purchaseBudget = Math.max(0, round2(combinedWealth * 0.85));

  return {
    archetype,
    label: ARCHETYPE_LABELS[archetype],
    householdSize,
    requiredBeds,
    dailyRentBudget,
    purchaseBudget,
    workplacePos: jobs[0],
    workplaces: jobs,
    residentName: r.name,
  };
}

/** Deterministic representative archetypes for side-by-side property comparison. */
export function getRepresentativeArchetypes(): HouseholdProfile[] {
  return [
    {
      archetype: 'graduate',
      label: '应届青年（单身）',
      householdSize: 1,
      requiredBeds: 1,
      dailyRentBudget: 13,
      purchaseBudget: 240,
    },
    {
      archetype: 'family_with_kids',
      label: '有孩家庭（一家三口）',
      householdSize: 3,
      requiredBeds: 3,
      dailyRentBudget: 26,
      purchaseBudget: 760,
    },
    {
      archetype: 'senior',
      label: '退休长者（双人）',
      householdSize: 2,
      requiredBeds: 2,
      dailyRentBudget: 16,
      purchaseBudget: 480,
    },
    {
      archetype: 'artist',
      label: '文艺学者（单身）',
      householdSize: 1,
      requiredBeds: 1,
      dailyRentBudget: 19,
      purchaseBudget: 420,
    },
  ];
}

function commuteCells(home: BuildingInstance, profile: HouseholdProfile) {
  const jobs = profile.workplaces ?? (profile.workplacePos ? [profile.workplacePos] : []);
  if (!jobs.length) return null;
  const [x, z] = getBuildingCenterWorld(home);
  return jobs.reduce((sum, [wx, wz]) => sum + Math.hypot(x - wx, z - wz), 0) / jobs.length / MAP_CONFIG.cellSize;
}

export function evaluateHouseForProfile(
  b: BuildingInstance,
  val: PropertyValuation,
  profile: HouseholdProfile,
  allBuildings: readonly BuildingInstance[],
  opts?: { askingRentDaily?: number; askingSalePrice?: number; checkMode?: 'rent' | 'sale' },
): PropertyViewingReport {
  const reasons: string[] = [];
  const blockers: string[] = [];
  const askRent = opts?.askingRentDaily ?? b.property?.askingRentDaily ?? val.suggestedDailyRent;
  const askSale = opts?.askingSalePrice ?? b.property?.askingSalePrice ?? val.estimatedValue;

  // 1. Road connectivity gate
  if (!b.roadConnected) {
    blockers.push('未连通街道，无法通行入住');
  }

  // 2. Bed & bedroom capacity gate
  const cap = val.bedCapacity;
  if (cap < profile.requiredBeds) {
    blockers.push(`床位不足（需 ${profile.requiredBeds} 床，当前 ${cap} 床）`);
  } else {
    reasons.push(`床位充足（${cap} 床满足 ${profile.householdSize} 人）`);
  }

  if (profile.archetype === 'family_with_kids' && val.bedroomCount < 2) {
    blockers.push('仅 1 间卧室，难以兼顾父母与孩子起居');
  } else if (profile.archetype === 'family_with_kids' && val.bedroomCount >= 2) {
    reasons.push(`${val.bedroomCount} 间卧室适合家庭居住`);
  }

  // 3. Affordability gates (strictly separate rent & sale)
  const eligibleRent =
    b.roadConnected &&
    cap >= profile.requiredBeds &&
    (profile.archetype !== 'family_with_kids' || val.bedroomCount >= 2) &&
    askRent <= profile.dailyRentBudget;

  if (askRent > profile.dailyRentBudget) {
    if (!opts?.checkMode || opts.checkMode === 'rent') {
      blockers.push(`租金超预算（挂牌 $${Math.round(askRent)}/日 > 可承受 $${Math.round(profile.dailyRentBudget)}/日）`);
    }
  } else if (askRent <= val.suggestedDailyRent * 0.95) {
    reasons.push(`租金实惠（低于建议价 $${val.suggestedDailyRent}/日）`);
  }

  const eligibleSale =
    b.roadConnected &&
    cap >= profile.requiredBeds &&
    (profile.archetype !== 'family_with_kids' || val.bedroomCount >= 2) &&
    askSale <= profile.purchaseBudget;

  if (opts?.checkMode === 'sale' && askSale > profile.purchaseBudget) {
    blockers.push(`售价超预算（挂牌 $${Math.round(askSale)} > 可用积蓄 $${Math.round(profile.purchaseBudget)}）`);
  }

  // 4. Weighted preference scoring (honest, archetype-driven)
  let score = 50;
  const distCells = commuteCells(b, profile);
  if (distCells !== null) {
    const commuteWeight = profile.archetype === 'family_with_kids' ? 1 : 1.8;
    const commuteDelta = Math.round((10 - distCells) * commuteWeight);
    score += commuteDelta;
    if (distCells <= 7) reasons.push(`通勤便捷（距工作地 ${distCells.toFixed(0)} 格）`);
    else if (distCells >= 16) blockers.push(`通勤偏远（距工作地 ${distCells.toFixed(0)} 格）`);
  }

  if (profile.archetype === 'family_with_kids') {
    score += Math.round(val.schoolBonus * 0.55 + val.healthBonus * 0.25);
    if (val.schoolBonus >= 25) reasons.push(`靠近学校/书香（+${val.schoolBonus} 估值）`);
    else blockers.push('周边缺少学校或图书馆配套');
  } else if (profile.archetype === 'senior') {
    score += Math.round(val.healthBonus * 0.6 + val.quietBonus * 0.65);
    if (val.healthBonus >= 20) reasons.push('临近医院，就医便利');
    else blockers.push('距医院偏远，对长者不够便利');
    if (val.quietBonus >= 20) reasons.push('环境安静宜居');
    else if (val.quietBonus < 0) blockers.push('紧邻商业/办公区，略显喧闹');
  } else if (profile.archetype === 'artist') {
    score += Math.round(val.riverViewBonus * 0.55 + val.windowCount * 2.5 + val.decorValue * 0.15);
    if (val.riverViewBonus >= 24) reasons.push('水景开阔，灵感充沛');
    if (val.windowCount >= 5) reasons.push(`采光优良（${val.windowCount} 扇窗）`);
    else if (val.windowCount <= 2) blockers.push('窗户偏少，采光一般');
  } else if (profile.archetype === 'graduate') {
    const rentRatio = askRent / Math.max(1, val.suggestedDailyRent);
    score += Math.round((1.15 - rentRatio) * 30 + val.commerceBonus * 0.35);
    if (val.commerceBonus >= 15) reasons.push('靠近商铺，日常采购方便');
  } else {
    score += Math.round(val.comfortScore * 0.2 + val.commerceBonus * 0.3 + val.quietBonus * 0.2);
  }

  // Value-for-money check
  const hasAnyPark = allBuildings.some((x) => x.defId === 'park_small' || x.defId === 'plaza_fountain');
  if (hasAnyPark && val.quietBonus >= 18 && !reasons.some((r) => r.includes('安静'))) {
    reasons.push('附近有公园或广场绿地');
  }

  if (blockers.length > 0 && opts?.checkMode === 'rent' && !eligibleRent) {
    score -= 22;
  } else if (blockers.length > 0 && opts?.checkMode === 'sale' && !eligibleSale) {
    score -= 22;
  }

  return {
    archetype: profile.archetype,
    label: profile.label,
    householdSize: profile.householdSize,
    requiredBeds: profile.requiredBeds,
    dailyRentBudget: Math.round(profile.dailyRentBudget),
    purchaseBudget: Math.round(profile.purchaseBudget),
    eligibleRent,
    eligibleSale,
    score: Math.max(5, Math.min(100, Math.round(score))),
    reasons: reasons.slice(0, 4),
    blockers: blockers.slice(0, 4),
    residentName: profile.residentName,
  };
}

// Compare the signed lease (public housing is free) with the actual listing.
// Keep the explanation frozen at viewing time, even if jobs or prices change later.
export function compareRental(
  current: BuildingInstance, currentVal: PropertyValuation,
  offer: BuildingInstance, offerVal: PropertyValuation,
  profile: HouseholdProfile, buildings: readonly BuildingInstance[],
) {
  const lease = current.property;
  const rent = lease?.mode === 'rent' ? lease.leaseRentDaily ?? lease.askingRentDaily : 0;
  const ask = offer.property!.askingRentDaily;
  const before = evaluateHouseForProfile(current, currentVal, profile, buildings, { checkMode: 'rent', askingRentDaily: rent });
  const after = evaluateHouseForProfile(offer, offerVal, profile, buildings, { checkMode: 'rent' });
  const from = commuteCells(current, profile);
  const to = commuteCells(offer, profile);
  const kids = profile.archetype === 'family_with_kids';
  const blocked = ask > profile.dailyRentBudget ? '租金超预算'
    : offerVal.bedCapacity < profile.requiredBeds ? `需要 ${profile.requiredBeds} 张床，只有 ${offerVal.bedCapacity} 张`
    : kids && offerVal.bedroomCount < 2 ? '想给孩子单独一间卧室' : after.blockers[0];
  if (!after.eligibleRent) {
    return { obstacle: blocked, gain: -Infinity, score: after.score,
      detail: `日租 $${ask}，每天最多能付 $${profile.dailyRentBudget}` };
  }
  const facts = [`日租从 $${rent} 到 $${ask}，预算 $${profile.dailyRentBudget}`];
  if (kids && currentVal.bedroomCount !== offerVal.bedroomCount) facts.push(`孩子需要分房，卧室从 ${currentVal.bedroomCount} 间到 ${offerVal.bedroomCount} 间`);
  if (from !== null && to !== null) facts.push(`上班直线距离从 ${from.toFixed(1)} 格到 ${to.toFixed(1)} 格`);
  if (kids && currentVal.schoolBonus !== offerVal.schoolBonus)
    facts.push(offerVal.schoolBonus > currentVal.schoolBonus ? '附近的学校和图书馆更方便' : '原住处的文教设施更方便');
  if (profile.archetype === 'senior' && currentVal.healthBonus !== offerVal.healthBonus)
    facts.push(offerVal.healthBonus > currentVal.healthBonus ? '就医更方便' : '原住处就医更方便');
  if (currentVal.comfortScore !== offerVal.comfortScore)
    facts.push(`舒适度从 ${currentVal.comfortScore} 到 ${offerVal.comfortScore}`);
  const gain = after.score - before.score + Math.min(25, Math.max(-25, rent - ask));
  const obstacle = gain < 6 ? '换房不划算' : undefined;
  return { obstacle, gain, score: after.score, detail: facts.join('，') };
}
