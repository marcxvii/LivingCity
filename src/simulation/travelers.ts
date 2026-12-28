import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import {
  HAIR_COLORS,
  OUTFIT_PALETTES,
  PERSONALITY_IDS,
  pickMultinationalIdentity,
  type PersonalityId,
} from '../content/residents';
import type { BuildingInstance, Traveler } from './types';

export function lodging(b: BuildingInstance) {
  if (b.defId === 'lodging_hostel') return { beds: 4, rate: 8 };
  if (b.defId === 'lodging_hotel') return { beds: 3, rate: 32 };
  if (b.property?.mode === 'short_stay') return { beds: 1, rate: 16 };
  return null;
}

export const TRAVELER_DESTINATIONS: BuildingDefId[] = [
  'shop_bookstore', 'shop_cafe', 'park_small', 'landmark_cathedral',
  'project_concert_hall', 'shop_restaurant', 'plaza_fountain',
  'civic_library', 'project_museum',
];

export interface TravelerArrivalDiagnosis {
  lodgingCount: number;
  connectedLodgingCount: number;
  pausedLodgingCount: number;
  openBeds: number;
  visitableAttractions: string[];
  unstaffedShops: string[];
  isDaytimeWindow: boolean;
  nextArrivalInHours: number;
  ready: boolean;
  blockers: string[];
}

export function diagnoseTravelerArrival(input: {
  buildings: BuildingInstance[];
  travelers: Traveler[];
  hour: number;
  totalHours: number;
  nextArrivalAt?: number;
  canVisit: (b: BuildingInstance) => boolean;
}): TravelerArrivalDiagnosis {
  const { buildings, travelers, hour, totalHours, nextArrivalAt, canVisit } = input;
  const lodgings = buildings.filter((b) => lodging(b) !== null);
  const connectedLodgings = lodgings.filter((b) => b.roadConnected && b.accessCell);
  const pausedLodgingCount = connectedLodgings.filter((b) => b.bookingsPaused).length;
  const activeGuests = travelers.filter((t) => t.stage !== 'leaving');
  let openBeds = 0;
  for (const b of connectedLodgings) {
    if (b.bookingsPaused) continue;
    const room = lodging(b)!;
    const occupied = activeGuests.filter((t) => t.lodgingId === b.id).length;
    openBeds += Math.max(0, room.beds - occupied);
  }

  const isDestination = (defId: BuildingDefId) => TRAVELER_DESTINATIONS.includes(defId);
  const visitableAttractions = [
    ...new Set(
      buildings
        .filter((b) => isDestination(b.defId) && isNetworked(b) && canVisit(b))
        .map((b) => BUILDING_DEFS[b.defId].name),
    ),
  ];
  const shopDefIds: BuildingDefId[] = ['shop_cafe', 'shop_bookstore', 'shop_restaurant'];
  const unstaffedShops = buildings
    .filter((b) =>
      shopDefIds.includes(b.defId) && isNetworked(b) && b.workerIds.length === 0 && !canVisit(b))
    .map((b) => BUILDING_DEFS[b.defId].name);

  const isDaytimeWindow = hour >= 8 && hour < 17;
  const nextArrivalInHours = Math.max(0, (nextArrivalAt ?? 0) - totalHours);

  const blockers: string[] = [];
  if (lodgings.length === 0) {
    blockers.push('尚未建造旅社、精品旅馆或短租民宿');
  } else if (connectedLodgings.length === 0) {
    blockers.push('旅宿尚未接通进城道路');
  } else if (pausedLodgingCount === connectedLodgings.length) {
    blockers.push('全部旅宿已暂停接单');
  } else if (openBeds === 0) {
    blockers.push('当前客房已全部住满，等待退房或增建客房');
  }
  if (visitableAttractions.length === 0) {
    blockers.push(
      unstaffedShops.length > 0
        ? `「${unstaffedShops.join('、')}」暂无员工未营业，暂时无法吸引旅人；第 1 天可直接建「街心公园」($260)`
        : '缺少可到访景点（第 1 天可先建「街心公园」$260，解锁后也可配营业中的咖啡馆/书店/教堂/音乐厅）',
    );
  }
  const ready = blockers.length === 0;
  if (!ready && !isDaytimeWindow) {
    blockers.push('当前非发客时段（旅人仅在每日 08:00–17:00 从城外出发，稍候或加速即可）');
  }

  return {
    lodgingCount: lodgings.length,
    connectedLodgingCount: connectedLodgings.length,
    pausedLodgingCount,
    openBeds,
    visitableAttractions,
    unstaffedShops,
    isDaytimeWindow,
    nextArrivalInHours,
    ready,
    blockers,
  };
}

function isNetworked(b: BuildingInstance): boolean {
  return b.roadConnected && b.accessCell !== null;
}

export const stages = {
  arriving: '前往住处', resting: '在住处休息', outbound: '出门游玩',
  visiting: '正在游玩', returning: '返回住处', leaving: '已退房，正在离城',
};

type Destination =
  | 'shop_bookstore' | 'shop_cafe' | 'park_small' | 'landmark_cathedral'
  | 'project_concert_hall' | 'shop_restaurant' | 'plaza_fountain'
  | 'civic_library' | 'project_museum';

const interestLabels: Record<Destination, string> = {
  shop_bookstore: '阅读', shop_cafe: '咖啡', park_small: '散步',
  landmark_cathedral: '建筑', project_concert_hall: '音乐',
  shop_restaurant: '美食', plaza_fountain: '广场', civic_library: '阅读',
  project_museum: '艺术',
};

const PERSONALITY_PREFERENCES: Record<PersonalityId, Destination[]> = {
  diligent: ['civic_library', 'shop_bookstore', 'project_museum', 'landmark_cathedral'],
  social: ['shop_cafe', 'shop_restaurant', 'plaza_fountain', 'project_concert_hall', 'park_small'],
  foodie: ['shop_restaurant', 'shop_cafe', 'plaza_fountain'],
  thrifty: ['park_small', 'plaza_fountain', 'civic_library'],
  scholar: ['shop_bookstore', 'civic_library', 'project_museum', 'landmark_cathedral'],
  romantic: ['park_small', 'plaza_fountain', 'landmark_cathedral', 'project_concert_hall', 'project_museum'],
};

const PERSONALITY_HOBBIES: Record<PersonalityId, string> = {
  diligent: '晨跑',
  social: '桌游',
  foodie: '烘焙',
  thrifty: '手作',
  scholar: '速写',
  romantic: '摄影',
};

const VOCATIONS = [
  '学生', '插画师', '建筑师', '策展人', '摄影师',
  '面包师', '提琴手', '图书编辑', '景观设计师', '旅行作家',
] as const;

export function destinationMatchesPersonality(
  personality: PersonalityId,
  destination: BuildingDefId,
): boolean {
  return (PERSONALITY_PREFERENCES[personality] as BuildingDefId[]).includes(destination);
}

export function planTrip(b: BuildingInstance, available: Set<BuildingDefId>, id: number, seed: number,
  [x, z]: [number, number]): Traveler | null {
  const luxury = b.defId === 'lodging_hotel';
  const youth = b.defId === 'lodging_hostel';
  const choices: Destination[] = luxury
    ? ['landmark_cathedral', 'project_concert_hall', 'project_museum', 'shop_restaurant', 'park_small', 'plaza_fountain']
    : youth
      ? ['shop_bookstore', 'civic_library', 'shop_cafe', 'shop_restaurant', 'park_small', 'plaza_fountain', 'project_concert_hall', 'landmark_cathedral', 'project_museum']
      : ['park_small', 'shop_cafe', 'shop_bookstore', 'civic_library', 'landmark_cathedral', 'project_concert_hall', 'shop_restaurant', 'plaza_fountain', 'project_museum'];
  const options = choices.filter(d => available.has(d));
  if (!options.length) return null;
  if (id % 2) options.push(options.shift()!);
  const expectations = options.slice(0, 2) as BuildingDefId[];
  const identity = pickMultinationalIdentity({ seed }, id % 2 ? 'female' : 'male');
  const budget = (luxury ? 220 : youth ? 78 : 110) + id % 19;
  const seedMix = seed >>> 0;
  const personality = PERSONALITY_IDS[(id + seedMix) % PERSONALITY_IDS.length]!;
  const satisfaction = 34 + ((id * 7 + (luxury ? 5 : youth ? 0 : 2)) % 13);
  const hobbies = [...new Set([
    ...expectations.map(d => interestLabels[d as Destination]!),
    PERSONALITY_HOBBIES[personality],
  ])];
  return {
    id, x, z, path: [], pathIndex: 0, activity: 'commuting_home', moveSpeed: 48,
    name: identity.fullName, nationality: identity.nationality, familyName: identity.familyName,
    outfitColor: OUTFIT_PALETTES[(id * 3 + seedMix) % OUTFIT_PALETTES.length]!,
    hairColor: HAIR_COLORS[(id + seedMix) % HAIR_COLORS.length]!,
    personality,
    vocation: VOCATIONS[(id + (luxury ? 2 : youth ? 0 : 5) + (seedMix % 3)) % VOCATIONS.length]!,
    hobbies,
    expectations, visited: [], budget, initialBudget: budget, lodgingId: b.id, targetBuildingId: null,
    stage: 'arriving', stayDaysLeft: luxury ? 3 : 2, satisfaction, checkoutAt: 0, nextActionAt: 0,
  };
}
