import type { BuildingDefId } from '../content/buildings';
import { pickMultinationalIdentity } from '../content/residents';
import type { BuildingInstance, Traveler } from './types';

export function lodging(b: BuildingInstance) {
  if (b.defId === 'lodging_hostel') return { beds: 4, rate: 8 };
  if (b.defId === 'lodging_hotel') return { beds: 3, rate: 32 };
  if (b.property?.mode === 'short_stay') return { beds: 1, rate: 16 };
  return null;
}

export const stages = {
  arriving: '前往住处', resting: '在住处休息', outbound: '出门游玩',
  visiting: '正在游玩', returning: '返回住处', leaving: '已退房，正在离城',
};

const interests = {
  shop_bookstore: '阅读', shop_cafe: '咖啡', park_small: '散步',
  landmark_cathedral: '建筑', project_concert_hall: '音乐',
};
type Destination = keyof typeof interests;

export function planTrip(b: BuildingInstance, available: Set<BuildingDefId>, id: number, seed: number,
  [x, z]: [number, number]): Traveler | null {
  const luxury = b.defId === 'lodging_hotel';
  const youth = b.defId === 'lodging_hostel';
  const choices: Destination[] = luxury ? ['landmark_cathedral', 'project_concert_hall', 'park_small']
    : youth ? ['shop_bookstore', 'shop_cafe', 'park_small', 'project_concert_hall', 'landmark_cathedral']
    : ['park_small', 'shop_cafe', 'shop_bookstore', 'landmark_cathedral', 'project_concert_hall'];
  const options = choices.filter(d => available.has(d));
  if (!options.length) return null;
  if (id % 2) options.push(options.shift()!);
  const expectations = options.slice(0, 2);
  const identity = pickMultinationalIdentity({ seed }, id % 2 ? 'female' : 'male');
  const budget = (luxury ? 220 : youth ? 78 : 110) + id % 19;
  return {
    id, x, z, path: [], pathIndex: 0, activity: 'commuting_home', moveSpeed: 48,
    name: identity.fullName, nationality: identity.nationality, familyName: identity.familyName,
    personality: luxury ? 'romantic' : youth ? 'scholar' : 'social',
    vocation: luxury ? (id % 2 ? '建筑师' : '策展人') : youth ? (id % 2 ? '学生' : '插画师') : '摄影师',
    hobbies: [...expectations.map(d => interests[d]), luxury ? '摄影' : '速写'],
    expectations, visited: [], budget, initialBudget: budget, lodgingId: b.id, targetBuildingId: null,
    stage: 'arriving', stayDaysLeft: luxury ? 3 : 2, satisfaction: 40, checkoutAt: 0, nextActionAt: 0,
  };
}
