/**
 * Pure domain module for `02-09`: Family Choices, Resident Self-Decorating,
 * Multi-Generation Family Trees, Blueprint Twin Comparisons & City Chronicle.
 * Zero DOM/Three.js dependencies — deterministic and shared across Worker, UI & Vitest.
 */
import { BUILDING_DEFS } from '../content/buildings';
import { FURNITURE_DEFS, type FurnitureDefId } from '../content/furniture';
import { formatFamilyLabel } from '../content/residents';
import type { FurnitureItem, HouseDesign } from '../house/houseTypes';
import { validateHouseDesign } from '../house/houseValidation';
import { getShopDisplayLabel, isCommercialLot } from './commerce';
import type {
  BlueprintTwinComparisonSide,
  BlueprintTwinPair,
  BuildingHistoryEntry,
  BuildingHistoryKind,
  BuildingInstance,
  CityChronicleCategory,
  CityChronicleEntry,
  CitySimState,
  FamilyMemberNode,
  FamilySummary,
  HouseholdWish,
  Resident,
} from './types';

export const RESIDENT_DECOR_BUFFER = 45;
const MAX_BUILDING_HISTORY = 40;
const MAX_CITY_CHRONICLE = 180;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function allocateMemoryId(state: CitySimState): number {
  const next = state.nextMemoryId ?? 1;
  state.nextMemoryId = next + 1;
  return next;
}

export function appendBuildingHistory(
  state: CitySimState,
  b: BuildingInstance,
  entry: {
    kind: BuildingHistoryKind;
    summary: string;
    actorId?: number;
    actorName?: string;
    cost?: number;
    furnitureDefId?: FurnitureDefId;
  },
): BuildingHistoryEntry {
  const item: BuildingHistoryEntry = {
    id: allocateMemoryId(state),
    day: state.day,
    hour: Math.round(state.hour * 10) / 10,
    kind: entry.kind,
    summary: entry.summary,
    actorId: entry.actorId,
    actorName: entry.actorName,
    cost: entry.cost,
    furnitureDefId: entry.furnitureDefId,
  };
  if (!b.houseHistory) b.houseHistory = [];
  b.houseHistory.unshift(item);
  if (b.houseHistory.length > MAX_BUILDING_HISTORY) {
    b.houseHistory.length = MAX_BUILDING_HISTORY;
  }
  return item;
}

export function appendCityChronicle(
  state: CitySimState,
  entry: {
    category: CityChronicleCategory;
    title: string;
    detail: string;
    buildingId?: number;
    familyId?: number;
    residentId?: number;
  },
): CityChronicleEntry {
  const item: CityChronicleEntry = {
    id: allocateMemoryId(state),
    day: state.day,
    hour: Math.round(state.hour * 10) / 10,
    category: entry.category,
    title: entry.title,
    detail: entry.detail,
    buildingId: entry.buildingId,
    familyId: entry.familyId,
    residentId: entry.residentId,
  };
  if (!state.cityChronicle) state.cityChronicle = [];
  state.cityChronicle.unshift(item);
  if (state.cityChronicle.length > MAX_CITY_CHRONICLE) {
    state.cityChronicle.length = MAX_CITY_CHRONICLE;
  }
  return item;
}

export function recordFormerFamily(
  b: BuildingInstance,
  familyId: number,
  familyName: string,
  fromDay: number,
  toDay: number,
  note: string,
): void {
  if (!b.formerFamilies) b.formerFamilies = [];
  const existing = b.formerFamilies.find((f) => f.familyId === familyId && f.toDay === toDay);
  if (existing) {
    existing.note = note;
    return;
  }
  b.formerFamilies.unshift({ familyId, familyName, fromDay, toDay, note });
  if (b.formerFamilies.length > 16) b.formerFamilies.length = 16;
}

export function getFamilySurname(members: readonly Resident[]): string {
  if (members.length === 0) return '空置';
  const sorted = [...members].sort((a, b) => b.age - a.age || a.id - b.id);
  const distinctFamilies = Array.from(new Set(sorted.map((m) => formatFamilyLabel(m))));
  if (distinctFamilies.length <= 2) return distinctFamilies.join(' · ');
  return `${distinctFamilies.slice(0, 2).join(' · ')}等`;
}

export function getHouseholdPooledWealth(occupants: readonly Resident[]): number {
  return round2(occupants.reduce((s, r) => s + r.wealth, 0));
}

function countFurniture(design: HouseDesign | undefined, defId: FurnitureDefId): number {
  if (!design) return 0;
  return design.furniture.filter((f) => f.defId === defId).length;
}

function decorReserve(home: BuildingInstance) {
  const lease = home.property;
  const rent = lease?.mode === 'rent' ? lease.leaseRentDaily ?? lease.askingRentDaily : 0;
  return RESIDENT_DECOR_BUFFER + rent * 2;
}

/** Derive a concrete, grounded wish from real occupants, personalities & current house furniture. */
export function deriveHouseholdWish(home: BuildingInstance, occupants: readonly Resident[]): HouseholdWish | null {
  const wish = chooseWish(home, occupants);
  if (wish?.desiredFurniture && !wish.canAfford && !home.decorLocked && home.allowResidentDecor !== false && home.property?.mode !== 'self_use') {
    const reserve = decorReserve(home);
    wish.detail += ` 先存钱，买完还要留 $${reserve}${reserve > RESIDENT_DECOR_BUFFER ? '（含两天房租）' : ' 备用'}。`;
  }
  return wish;
}

function chooseWish(
  home: BuildingInstance,
  occupants: readonly Resident[],
): HouseholdWish | null {
  if (occupants.length === 0) return null;
  const design = home.customDesign;
  const canSpend = (cost: number) => occupants.some(r =>
    r.lifeStage !== 'child' && r.wealth >= cost + decorReserve(home));

  const hasChild = occupants.some((r) => r.lifeStage === 'child');
  const hasScholar = occupants.some((r) => r.personality === 'scholar');
  const hasFoodie = occupants.some((r) => r.personality === 'foodie');
  const hasRomantic = occupants.some((r) => r.personality === 'romantic' || r.personality === 'social');
  const hasSenior = occupants.some((r) => r.lifeStage === 'senior');
  const hasSingleUnmarried = occupants.some(
    (r) => r.personality === 'romantic' && r.spouseId === null && r.lifeStage !== 'child',
  );

  // 1. Married family with child wants a kid's single bed / bedroom corner
  if (hasChild && design && countFurniture(design, 'bed_single') === 0) {
    const cost = FURNITURE_DEFS.bed_single.cost;
    return {
      kind: 'kids_room',
      title: '给孩子添置儿童床',
      detail: `家中有了少年成员，希望用积蓄购入一张单人床（$${cost}），留出独立成长角落`,
      desiredFurniture: 'bed_single',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }

  if (hasSenior && design && !countFurniture(design, 'chair')) {
    const cost = FURNITURE_DEFS.chair.cost;
    return {
      kind: 'cozy_living', title: '给长辈添把扶手椅',
      detail: `想让家里的长辈有个歇脚的地方。扶手椅要 $${cost}。`,
      desiredFurniture: 'chair', estimatedCost: cost, canAfford: canSpend(cost),
    };
  }

  // 2. Scholar wants bookshelf or desk corner
  if (hasScholar && design && countFurniture(design, 'bookshelf') === 0) {
    const cost = FURNITURE_DEFS.bookshelf.cost;
    return {
      kind: 'study_corner',
      title: '打造书香阅读角',
      detail: `家人喜爱阅读，计划添置满墙书架（$${cost}）收藏书籍`,
      desiredFurniture: 'bookshelf',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (hasScholar && design && countFurniture(design, 'desk') === 0) {
    const cost = FURNITURE_DEFS.desk.cost;
    return {
      kind: 'study_corner',
      title: '添置书桌与座椅',
      detail: `希望在窗边布置一张书桌（$${cost}），安静读写`,
      desiredFurniture: 'desk',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }

  // 3. Foodie or multi-person household wants a dining table
  if ((hasFoodie || occupants.length >= 2) && design && countFurniture(design, 'dining_table') === 0) {
    const cost = FURNITURE_DEFS.dining_table.cost;
    return {
      kind: 'dining_warmth',
      title: '添置四人餐桌椅',
      detail: `家人想围坐在一起吃饭，计划购入餐桌（$${cost}）`,
      desiredFurniture: 'dining_table',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }

  // 4. Romantic/social household wants art painting, rug or plant
  if (hasRomantic && design && countFurniture(design, 'plant') === 0) {
    const cost = FURNITURE_DEFS.plant.cost;
    return {
      kind: 'art_decor',
      title: '用绿植装点客厅',
      detail: `希望添置一盆琴叶榕盆栽（$${cost}），给阳光房添一点生机`,
      desiredFurniture: 'plant',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (design && countFurniture(design, 'rug') === 0) {
    const cost = FURNITURE_DEFS.rug.cost;
    return {
      kind: 'cozy_living',
      title: '铺一张编织地毯',
      detail: `想给客厅铺上暖色编织地毯（$${cost}），让回家更柔软`,
      desiredFurniture: 'rug',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (design && countFurniture(design, 'floor_lamp') === 0) {
    const cost = FURNITURE_DEFS.floor_lamp.cost;
    return {
      kind: 'cozy_living',
      title: '添置暖光落地灯',
      detail: `夜晚想留一盏暖灯（$${cost}），照亮读报与谈天时光`,
      desiredFurniture: 'floor_lamp',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (design && countFurniture(design, 'desk') === 0) {
    const cost = FURNITURE_DEFS.desk.cost;
    return {
      kind: 'study_corner',
      title: '添置一张书桌',
      detail: `希望增加学习与记账角落（$${cost}）`,
      desiredFurniture: 'desk',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (design && countFurniture(design, 'bookshelf') === 0) {
    const cost = FURNITURE_DEFS.bookshelf.cost;
    return {
      kind: 'study_corner',
      title: '添置满墙书架',
      detail: `希望在室内立起一座书架（$${cost}）`,
      desiredFurniture: 'bookshelf',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }
  if (design && countFurniture(design, 'coffee_table') === 0) {
    const cost = FURNITURE_DEFS.coffee_table.cost;
    return {
      kind: 'cozy_living',
      title: '添置原木茶几',
      detail: `希望在沙发前摆放原木茶几（$${cost}）招待邻里`,
      desiredFurniture: 'coffee_table',
      estimatedCost: cost,
      canAfford: canSpend(cost),
    };
  }

  // Non-furniture life wishes when house is already warmly furnished
  if (hasSingleUnmarried) {
    return {
      kind: 'marriage',
      title: '期待遇见契合伴侣',
      detail: '屋内布置已很温馨，希望在咖啡馆或教堂遇见心仪之人',
      canAfford: true,
    };
  }
  if (hasSenior) {
    return {
      kind: 'retirement',
      title: '安享阳光与庭院',
      detail: '家具齐备，愿在河畔漫步、守护这一栋老宅的记忆',
      canAfford: true,
    };
  }
  return {
    kind: 'content',
    title: '珍惜当下生活',
    detail: '屋里留下了家人日常生活的痕迹，正稳稳储蓄迎接下一阶段',
    canAfford: true,
  };
}

export interface ResidentFurniturePurchasePlan {
  nextDesign: HouseDesign;
  item: FurnitureItem;
  cost: number;
  buyerId: number;
  buyerName: string;
  wishTitle: string;
  reason: string;
}

/**
 * Deterministic placement planner for a resident buying one piece of furniture
 * with real personal savings inside an unlocked editable house (`02-09`).
 */
export function planResidentFurniturePurchase(
  home: BuildingInstance,
  occupants: readonly Resident[],
  day: number,
  nextSeq: number,
): ResidentFurniturePurchasePlan | null {
  if (!home.customDesign) return null;
  if (home.decorLocked || home.allowResidentDecor === false) return null;
  if (home.property?.mode === 'self_use') return null;
  if (occupants.length === 0) return null;

  // Limit autonomous additions per house so interiors stay curated and readable.
  const addedCount = home.customDesign.furniture.filter((f) => f.addedByResidentId !== undefined).length;
  if (addedCount >= 4) return null;

  const wish = deriveHouseholdWish(home, occupants);
  if (!wish?.canAfford || !wish.desiredFurniture) return null;

  // Prefer the richest adult occupant to pay from personal wealth (strict buffer kept!)
  const adults = occupants
    .filter((r) => r.lifeStage !== 'child')
    .sort((a, b) => b.wealth - a.wealth || a.id - b.id);
  const buyer = adults[0];
  if (!buyer) return null;

  const defId = wish.desiredFurniture;
  const def = FURNITURE_DEFS[defId];


  // Candidate grid search across the interior avoiding front door & collisions
  const base = home.customDesign;
  const margin = 0.55;
  const minX = -base.widthM * 0.5 + margin + def.widthM * 0.5;
  const maxX = base.widthM * 0.5 - margin - def.widthM * 0.5;
  const minZ = -base.depthM * 0.5 + margin + def.depthM * 0.5;
  const maxZ = base.depthM * 0.5 - margin - def.depthM * 0.5;
  if (minX > maxX || minZ > maxZ) return null;

  const candidates: Array<{ x: number; z: number; rotDeg: number }> = [];
  // Wall-friendly perimeter spots first, then central room spots
  const steps = 0.5;
  for (let z = minZ; z <= maxZ + 0.001; z += steps) {
    for (let x = minX; x <= maxX + 0.001; x += steps) {
      candidates.push({
        x: Math.round(x * 4) / 4,
        z: Math.round(z * 4) / 4,
        rotDeg: 0,
      });
    }
  }
  // Sort deterministically away from the south front door center so items tuck nicely into corners/walls
  candidates.sort((a, b) => {
    const score = (p: { x: number; z: number }) => {
      const wallAffinity =
        Math.min(Math.abs(p.x - minX), Math.abs(maxX - p.x)) * 0.8 +
        Math.min(Math.abs(p.z - minZ), Math.abs(maxZ - p.z)) * 0.8;
      const doorAvoid = Math.hypot(p.x, p.z - maxZ) < 1.3 ? 10 : 0;
      return wallAffinity + doorAvoid + (p.z > 0 ? 0.5 : 0);
    };
    return score(a) - score(b);
  });

  const rotations = def.widthM === def.depthM ? [0] : [0, 90];
  for (const rotDeg of rotations) {
    for (const c of candidates) {
      const item: FurnitureItem = {
        id: `res_${home.id}_${day}_${nextSeq}`,
        defId,
        x: c.x,
        z: c.z,
        rotDeg,
        addedByResidentId: buyer.id,
        addedByResidentName: buyer.name,
        addedDay: day,
        memoryNote: wish.title,
      };
      const testDesign: HouseDesign = {
        ...structuredClone(base),
        furniture: [...structuredClone(base.furniture), item],
      };
      const ev = validateHouseDesign(testDesign);
      if (ev.valid && ev.entranceClear) {
        return {
          nextDesign: testDesign,
          item,
          cost: def.cost,
          buyerId: buyer.id,
          buyerName: buyer.name,
          wishTitle: wish.title,
          reason: `${buyer.name} 用个人积蓄 $${def.cost} 添置「${def.name}」（${wish.title}）`,
        };
      }
    }
  }

  return null;
}

function computeMemberGeneration(r: Resident, byId: Map<number, Resident>, depth = 0): number {
  if (depth > 6 || r.parentIds.length === 0) return 1;
  let maxParentGen = 1;
  for (const pid of r.parentIds) {
    const p = byId.get(pid);
    if (p) {
      const pg = computeMemberGeneration(p, byId, depth + 1);
      if (pg + 1 > maxParentGen) maxParentGen = pg + 1;
    }
  }
  return maxParentGen;
}

export function buildFamilySummaries(state: CitySimState): FamilySummary[] {
  const byId = new Map<number, Resident>(state.residents.map((r) => [r.id, r]));
  const pinnedFamilies = new Set(state.pinnedFamilyIds ?? []);
  const pinnedResidents = new Set(state.pinnedResidentIds ?? []);
  const byFamily = new Map<number, Resident[]>();

  for (const r of state.residents) {
    const list = byFamily.get(r.familyId) ?? [];
    list.push(r);
    byFamily.set(r.familyId, list);
  }

  const summaries: FamilySummary[] = [];
  for (const [familyId, members] of byFamily) {
    members.sort((a, b) => b.age - a.age || a.id - b.id);
    const gens = members.map((m) => computeMemberGeneration(m, byId));
    const maxGen = Math.max(1, ...gens);
    const homeCounts = new Map<number, number>();
    for (const m of members) {
      homeCounts.set(m.homeBuildingId, (homeCounts.get(m.homeBuildingId) ?? 0) + 1);
    }
    let primaryHomeId: number | null = null;
    let bestCount = -1;
    for (const [hid, cnt] of homeCounts) {
      if (cnt > bestCount) {
        bestCount = cnt;
        primaryHomeId = hid;
      }
    }
    const home = primaryHomeId !== null ? state.buildings.find((b) => b.id === primaryHomeId) ?? null : null;
    const homeLabel = home ? `${BUILDING_DEFS[home.defId].name} #${home.id}` : '暂无固定住所';
    const memberIds = new Set(members.map((m) => m.id));
    const memberNames = new Set(members.map((m) => m.name));

    const ownedShops = state.buildings
      .filter((b) => isCommercialLot(b) && b.ownerResidentId !== null && b.ownerResidentId !== undefined && memberIds.has(b.ownerResidentId))
      .map((b) => ({ id: b.id, label: getShopDisplayLabel(b) }));
    const foundedShops = state.buildings
      .filter((b) => isCommercialLot(b) && b.founderName !== undefined && memberNames.has(b.founderName))
      .map((b) => ({ id: b.id, label: getShopDisplayLabel(b) }));

    const residentDecorItems: Array<{ name: string; addedBy: string; day: number }> = [];
    for (const b of state.buildings) {
      if (!b.customDesign) continue;
      for (const f of b.customDesign.furniture) {
        if (f.addedByResidentId !== undefined && memberIds.has(f.addedByResidentId)) {
          residentDecorItems.push({
            name: FURNITURE_DEFS[f.defId].name,
            addedBy: f.addedByResidentName ?? '家人',
            day: f.addedDay ?? b.builtDay,
          });
        }
      }
    }

    const memberNodes: FamilyMemberNode[] = members.map((m, i) => ({
      id: m.id,
      name: m.name,
      gender: m.gender,
      age: m.age,
      lifeStage: m.lifeStage,
      personality: m.personality,
      education: m.education,
      spouseId: m.spouseId,
      parentIds: [...m.parentIds],
      childrenIds: [...m.childrenIds],
      homeBuildingId: m.homeBuildingId,
      workplaceId: m.workplaceId,
      wealth: Math.round(m.wealth),
      happiness: Math.round(m.happiness),
      aspiration: m.aspiration,
      generation: gens[i]!,
      pinned: pinnedResidents.has(m.id),
    }));

    const recentMemories = (home?.houseHistory ?? []).slice(0, 6);
    summaries.push({
      familyId,
      familyName: getFamilySurname(members),
      memberCount: members.length,
      generations: maxGen,
      totalWealth: Math.round(members.reduce((s, m) => s + m.wealth, 0)),
      avgHappiness: Math.round(members.reduce((s, m) => s + m.happiness, 0) / members.length),
      homeBuildingId: primaryHomeId,
      homeLabel,
      sourceBlueprintName: home?.sourceBlueprintName,
      isPreservedHome: Boolean(home?.isPreserved),
      ownedShops,
      foundedShops,
      wish: home ? deriveHouseholdWish(home, members.filter((m) => m.homeBuildingId === home.id)) : null,
      residentDecorItems,
      members: memberNodes,
      recentMemories,
      pinned: pinnedFamilies.has(familyId),
    });
  }

  summaries.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.generations !== b.generations) return b.generations - a.generations;
    if (a.memberCount !== b.memberCount) return b.memberCount - a.memberCount;
    return b.totalWealth - a.totalWealth;
  });
  return summaries;
}

export function buildBlueprintTwinPairs(state: CitySimState): BlueprintTwinPair[] {
  const byBlueprint = new Map<string, { name: string; ids: number[] }>();
  const byDef = new Map<string, { name: string; ids: number[] }>();

  for (const b of state.buildings) {
    if (BUILDING_DEFS[b.defId].housingCapacity <= 0) continue;
    if (b.sourceBlueprintId) {
      const entry = byBlueprint.get(b.sourceBlueprintId) ?? {
        name: b.sourceBlueprintName ?? BUILDING_DEFS[b.defId].name,
        ids: [],
      };
      entry.ids.push(b.id);
      byBlueprint.set(b.sourceBlueprintId, entry);
    } else if (b.customDesign) {
      const entry = byDef.get(b.defId) ?? {
        name: `${BUILDING_DEFS[b.defId].name}（同款住宅）`,
        ids: [],
      };
      entry.ids.push(b.id);
      byDef.set(b.defId, entry);
    }
  }

  const pairs: BlueprintTwinPair[] = [];
  for (const [key, entry] of byBlueprint) {
    if (entry.ids.length >= 2) {
      pairs.push({ key: `bp:${key}`, blueprintName: entry.name, buildingIds: entry.ids });
    }
  }
  for (const [key, entry] of byDef) {
    if (entry.ids.length >= 2) {
      pairs.push({ key: `def:${key}`, blueprintName: entry.name, buildingIds: entry.ids });
    }
  }
  return pairs;
}

export function buildBlueprintTwinSide(b: BuildingInstance, state: CitySimState): BlueprintTwinComparisonSide {
  const occupants = b.residentIds
    .map((id) => state.residents.find((r) => r.id === id))
    .filter((x): x is Resident => x !== undefined);
  const ev = b.customDesign ? validateHouseDesign(b.customDesign) : null;
  const origCount = b.customDesign
    ? b.customDesign.furniture.filter((f) => f.addedByResidentId === undefined).length
    : 0;
  const resFurniture = b.customDesign
    ? b.customDesign.furniture
        .filter((f) => f.addedByResidentId !== undefined)
        .map((f) => ({
          id: f.id,
          name: FURNITURE_DEFS[f.defId].name,
          addedBy: f.addedByResidentName ?? '住户',
          day: f.addedDay ?? b.builtDay,
          note: f.memoryNote,
        }))
    : [];

  return {
    buildingId: b.id,
    label: `${BUILDING_DEFS[b.defId].name} #${b.id}${b.sourceBlueprintName ? ` (${b.sourceBlueprintName})` : ''}`,
    defId: b.defId,
    sourceBlueprintId: b.sourceBlueprintId,
    sourceBlueprintName: b.sourceBlueprintName,
    gx: b.gx,
    gz: b.gz,
    builtDay: b.builtDay,
    isPreserved: Boolean(b.isPreserved),
    decorLocked: Boolean(b.decorLocked),
    allowResidentDecor: b.allowResidentDecor !== false && !b.decorLocked && b.property?.mode !== 'self_use',
    familyId: occupants[0]?.familyId ?? null,
    familyName: getFamilySurname(occupants),
    occupants: occupants.map((r) => ({
      id: r.id,
      name: r.name,
      age: r.age,
      lifeStage: r.lifeStage,
      personality: r.personality,
      wealth: Math.round(r.wealth),
    })),
    wish: deriveHouseholdWish(b, occupants),
    bedCapacity: ev ? ev.bedCapacity : BUILDING_DEFS[b.defId].housingCapacity,
    comfortScore: ev ? ev.comfortScore : BUILDING_DEFS[b.defId].comfort,
    originalFurnitureCount: origCount,
    residentAddedFurniture: resFurniture,
    formerFamilies: [...(b.formerFamilies ?? [])],
    history: [...(b.houseHistory ?? [])],
  };
}
