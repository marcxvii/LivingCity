/**
 * Pure content definitions for Four Seasons, Public Festivals,
 * City Specialties, and Major Civic Projects (`02-10`).
 * Zero DOM / Three.js dependencies.
 */
import type { BuildingDefId } from './buildings';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export type FestivalKind =
  | 'spring_market'
  | 'summer_concert'
  | 'autumn_art_fair'
  | 'winter_lantern';

export type CitySpecialtyId =
  | 'garden_city'
  | 'university_town'
  | 'heritage_arts'
  | 'slow_tourism';

export const SEASON_DAYS = 6; // 24 game days = 1 full year (compact & responsive experience)
export const SEASONS_ORDER: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];
export const MAX_ACTIVE_SPECIALTIES = 2;
export const FESTIVAL_AUTO_TRIGGER_DAY = 5; // Days 5–6 of each season automatically celebrate
export const FESTIVAL_DURATION_DAYS = 2;
export const FESTIVAL_LAUNCH_FEE = 80;

export interface SeasonPalette {
  zenith: [number, number, number];
  midSky: [number, number, number];
  horizon: [number, number, number];
  sunColor: number;
  terrainTint: [number, number, number];
  snowCoverage: number; // 0..1 gentle winter frost/snow blend
  foliageOlive: number;
  foliageBlossom: number;
  foliageGold: number;
  hillTint: [number, number, number];
  particleMode: 'petals' | 'fireflies' | 'leaves' | 'snow';
  particleColor: number;
  particleSecondary: number;
}

export interface SeasonDef {
  id: SeasonId;
  name: string;
  shortName: string;
  tagline: string;
  accentColor: string;
  tourismMultiplier: number;
  healthRegenBonus: number;
  festivalKind: FestivalKind;
  palette: SeasonPalette;
}

export const SEASON_DEFS: Record<SeasonId, SeasonDef> = {
  spring: {
    id: 'spring',
    name: '春 · 樱风',
    shortName: '春',
    tagline: '柔风拂柳，花市初开，适合踏青与乔迁新居',
    accentColor: '#d46a88',
    tourismMultiplier: 1.15,
    healthRegenBonus: 0.08,
    festivalKind: 'spring_market',
    palette: {
      zenith: [0.30, 0.59, 0.89],
      midSky: [0.64, 0.83, 0.95],
      horizon: [0.96, 0.91, 0.86],
      sunColor: 0xffe4b8,
      terrainTint: [1.02, 1.05, 0.96],
      snowCoverage: 0,
      foliageOlive: 0x8fb36b,
      foliageBlossom: 0xf4b6c8,
      foliageGold: 0xbfd074,
      hillTint: [0.88, 1.04, 0.86],
      particleMode: 'petals',
      particleColor: 0xffd1de,
      particleSecondary: 0xfff5f7,
    },
  },
  summer: {
    id: 'summer',
    name: '夏 · 晴浪',
    shortName: '夏',
    tagline: '晴空澄澈，晚风送爽，滨水露台与夏日音乐会热闹非凡',
    accentColor: '#2c8a7b',
    tourismMultiplier: 1.25,
    healthRegenBonus: 0.05,
    festivalKind: 'summer_concert',
    palette: {
      zenith: [0.22, 0.52, 0.85],
      midSky: [0.54, 0.78, 0.94],
      horizon: [0.93, 0.91, 0.80],
      sunColor: 0xffdca0,
      terrainTint: [0.96, 1.02, 0.90],
      snowCoverage: 0,
      foliageOlive: 0x739c58,
      foliageBlossom: 0xe6a6b8,
      foliageGold: 0xa0bd5d,
      hillTint: [0.76, 0.98, 0.72],
      particleMode: 'fireflies',
      particleColor: 0xffe785,
      particleSecondary: 0xffb961,
    },
  },
  autumn: {
    id: 'autumn',
    name: '秋 · 金枫',
    shortName: '秋',
    tagline: '金风染林，画展启幕，最宜漫步古街与赏秋日斜阳',
    accentColor: '#c97834',
    tourismMultiplier: 1.12,
    healthRegenBonus: 0.04,
    festivalKind: 'autumn_art_fair',
    palette: {
      zenith: [0.31, 0.54, 0.80],
      midSky: [0.69, 0.77, 0.86],
      horizon: [0.96, 0.83, 0.67],
      sunColor: 0xffc684,
      terrainTint: [1.12, 0.98, 0.78],
      snowCoverage: 0,
      foliageOlive: 0xb5914a,
      foliageBlossom: 0xd4784d,
      foliageGold: 0xdf9f42,
      hillTint: [1.22, 0.88, 0.56],
      particleMode: 'leaves',
      particleColor: 0xd97b38,
      particleSecondary: 0xeab84c,
    },
  },
  winter: {
    id: 'winter',
    name: '冬 · 霜灯',
    shortName: '冬',
    tagline: '薄霜覆檐，微雪轻扬，温暖提灯照亮街角与教堂钟楼',
    accentColor: '#5684b5',
    tourismMultiplier: 1.10,
    healthRegenBonus: 0.0,
    festivalKind: 'winter_lantern',
    palette: {
      zenith: [0.32, 0.49, 0.74],
      midSky: [0.68, 0.79, 0.90],
      horizon: [0.92, 0.94, 0.97],
      sunColor: 0xeaf0ff,
      terrainTint: [0.98, 1.02, 1.08],
      snowCoverage: 0.72,
      foliageOlive: 0x8ea4a2,
      foliageBlossom: 0xd8dce4,
      foliageGold: 0xc2c9cf,
      hillTint: [1.18, 1.24, 1.32],
      particleMode: 'snow',
      particleColor: 0xffffff,
      particleSecondary: 0xdceeff,
    },
  },
};

export interface FestivalDef {
  id: FestivalKind;
  season: SeasonId;
  name: string;
  shortDesc: string;
  accentColor: string;
  preferredVenues: readonly BuildingDefId[];
  attendeeSpend: number; // Real resident wealth -> city treasury/venue when attending
  tourismPerAttendee: number; // Outside visitor inflow triggered by a lively festival
  happinessBonus: number;
  socialBonus: number;
  eduBonus: number;
  launchFee: number;
}

export const FESTIVAL_DEFS: Record<FestivalKind, FestivalDef> = {
  spring_market: {
    id: 'spring_market',
    season: 'spring',
    name: '春季集市',
    shortDesc: '手作花束、烘焙与街坊摊位齐聚广场，带动邻里社交与集市消费',
    accentColor: '#d46a88',
    preferredVenues: ['plaza_fountain', 'park_small', 'plaza_paver', 'mixed_shophouse', 'shop_cafe'],
    attendeeSpend: 8,
    tourismPerAttendee: 5,
    happinessBonus: 14,
    socialBonus: 26,
    eduBonus: 0,
    launchFee: FESTIVAL_LAUNCH_FEE,
  },
  summer_concert: {
    id: 'summer_concert',
    season: 'summer',
    name: '夏日音乐会',
    shortDesc: '露天木台与暖串灯下的傍晚演出，吸引全城居民与乐迷游客到场',
    accentColor: '#2c8a7b',
    preferredVenues: ['project_concert_hall', 'civic_sports', 'plaza_fountain', 'park_small', 'waterfront_deck'],
    attendeeSpend: 10,
    tourismPerAttendee: 7,
    happinessBonus: 18,
    socialBonus: 28,
    eduBonus: 4,
    launchFee: FESTIVAL_LAUNCH_FEE,
  },
  autumn_art_fair: {
    id: 'autumn_art_fair',
    season: 'autumn',
    name: '秋季艺术展',
    shortDesc: '画架长廊与雕塑小品点缀秋色，提升居民文化进修与旅游吸引力',
    accentColor: '#c97834',
    preferredVenues: ['project_museum', 'civic_library', 'project_university', 'shop_bookstore', 'plaza_fountain'],
    attendeeSpend: 9,
    tourismPerAttendee: 8,
    happinessBonus: 14,
    socialBonus: 20,
    eduBonus: 18,
    launchFee: FESTIVAL_LAUNCH_FEE,
  },
  winter_lantern: {
    id: 'winter_lantern',
    season: 'winter',
    name: '冬季灯节',
    shortDesc: '微雪中点亮暖金提灯拱廊与祈愿树，温暖全城并吸引冬日访客',
    accentColor: '#c8922f',
    preferredVenues: ['landmark_cathedral', 'plaza_fountain', 'park_small', 'waterfront_deck', 'project_concert_hall'],
    attendeeSpend: 7,
    tourismPerAttendee: 7,
    happinessBonus: 20,
    socialBonus: 24,
    eduBonus: 0,
    launchFee: FESTIVAL_LAUNCH_FEE,
  },
};

export interface CitySpecialtyDef {
  id: CitySpecialtyId;
  name: string;
  tagline: string;
  dailyUpkeep: number;
  accentColor: string;
  effects: string[];
  tradeoff: string;
  healthRegenMultiplier: number;
  educationMultiplier: number;
  tourismMultiplier: number;
  propertyValueBonus: number;
  heritageValueBonus: number;
  shopSeatBonus: number;
}

export const CITY_SPECIALTIES: CitySpecialtyDef[] = [
  {
    id: 'garden_city',
    name: '花园城市',
    tagline: '以林荫、花坛与滨水步道塑造宜居生态慢城',
    dailyUpkeep: 18,
    accentColor: '#4c9462',
    effects: ['居民健康恢复 +25%', '全城住宅环境估值 +$28', '四季自然游客 +12%'],
    tradeoff: '每日园林养护支出 $18',
    healthRegenMultiplier: 1.25,
    educationMultiplier: 1.0,
    tourismMultiplier: 1.12,
    propertyValueBonus: 28,
    heritageValueBonus: 0,
    shopSeatBonus: 0,
  },
  {
    id: 'university_town',
    name: '大学城',
    tagline: '聚集青年学者、书店与创新研发人才，拉动长期成长',
    dailyUpkeep: 24,
    accentColor: '#3f73a8',
    effects: ['居民学历进修速度 +50%', '全城住宅估值 +$32', '青年/学者选房偏好提升'],
    tradeoff: '每日学术补贴支出 $24',
    healthRegenMultiplier: 1.0,
    educationMultiplier: 1.5,
    tourismMultiplier: 1.06,
    propertyValueBonus: 32,
    heritageValueBonus: 0,
    shopSeatBonus: 0,
  },
  {
    id: 'heritage_arts',
    name: '历史与艺术',
    tagline: '保护老建筑风貌、扶持美术馆与文化活动，沉淀城市记忆',
    dailyUpkeep: 20,
    accentColor: '#b57435',
    effects: ['历史保留建筑额外估值 +$50', '四季文化/教堂游客 +30%', '文艺学者入住率提升'],
    tradeoff: '每日修缮与策展基金 $20',
    healthRegenMultiplier: 1.0,
    educationMultiplier: 1.18,
    tourismMultiplier: 1.3,
    propertyValueBonus: 12,
    heritageValueBonus: 50,
    shopSeatBonus: 0,
  },
  {
    id: 'slow_tourism',
    name: '慢生活文旅',
    tagline: '围绕咖啡露台、滨水栈道与节庆活动打造热门度假小镇',
    dailyUpkeep: 22,
    accentColor: '#c96b4b',
    effects: ['四季与节庆游客收入 +40%', '商铺日客流上限 +3', '热门地段估值 +$22'],
    tradeoff: '每日文旅推广费 $22',
    healthRegenMultiplier: 1.04,
    educationMultiplier: 1.0,
    tourismMultiplier: 1.4,
    propertyValueBonus: 22,
    heritageValueBonus: 0,
    shopSeatBonus: 3,
  },
];

export const CITY_SPECIALTY_MAP: Record<CitySpecialtyId, CitySpecialtyDef> = CITY_SPECIALTIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CitySpecialtyId, CitySpecialtyDef>,
);

export const MAJOR_PROJECT_DEFS: readonly BuildingDefId[] = [
  'project_university',
  'project_museum',
  'project_concert_hall',
  'landmark_cathedral',
];
