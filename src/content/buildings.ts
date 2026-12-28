export type BuildingCategory =
  | 'road'
  | 'residential'
  | 'commercial'
  | 'employment'
  | 'civic'
  | 'landscape';

export type BuildingDefId =
  | 'road'
  | 'transit_stop'
  | 'lodging_hostel'
  | 'lodging_hotel'
  | 'house_detached'
  | 'house_custom'
  | 'house_townhouse'
  | 'apartment_small'
  | 'house_luxury'
  | 'apartment_highrise'
  | 'shop_convenience'
  | 'shop_cafe'
  | 'shop_bookstore'
  | 'shop_restaurant'
  | 'shop_supermarket'
  | 'mixed_shophouse'
  | 'work_workshop'
  | 'work_service'
  | 'work_office'
  | 'work_tech'
  | 'park_small'
  | 'plaza_fountain'
  | 'civic_school'
  | 'civic_library'
  | 'civic_hospital'
  | 'civic_sports'
  | 'project_university'
  | 'project_museum'
  | 'project_concert_hall'
  | 'landmark_cathedral'
  | 'decor_tree'
  | 'plaza_paver'
  | 'garden_bed'
  | 'waterfront_deck'
  | 'courtyard_hedge';

export interface BuildingDef {
  id: BuildingDefId;
  name: string;
  shortDesc: string;
  category: BuildingCategory;
  width: number;
  depth: number;
  cost: number;
  dailyUpkeep: number;
  requiresRoad: boolean;
  unlockMilestone: number; // 0 = start, 1..6 = milestone id
  // Residential
  housingCapacity: number;
  comfort: number; // 0..100
  // Employment & Commercial
  jobCapacity: number;
  wagePerDay: number;
  seedBusinessFund: number;
  exportRevenuePerWorkerHour: number;
  // Commercial goods/service
  itemPrice: number;
  restockCostRatio: number;
  dailyCustomerCap: number;
  hungerRestore: number;
  funRestore: number;
  // Civic / Environment / Life bonuses
  happinessRadiusCells: number;
  happinessBonus: number;
  socialBonus: number;
  healthBonus: number;       // restores health on visit + aura
  educationBonus: number;    // accelerates resident education on visit
  transitBoost: number;      // speeds up commuting inside aura
  touristRevenuePerDay: number;
  // Visual metadata
  modelKey: string;
  swatchColor: string;
  accentColor: string;
}

const baseDef = {
  housingCapacity: 0,
  comfort: 0,
  jobCapacity: 0,
  wagePerDay: 0,
  seedBusinessFund: 0,
  exportRevenuePerWorkerHour: 0,
  itemPrice: 0,
  restockCostRatio: 0,
  dailyCustomerCap: 0,
  hungerRestore: 0,
  funRestore: 0,
  happinessRadiusCells: 0,
  happinessBonus: 0,
  socialBonus: 0,
  healthBonus: 0,
  educationBonus: 0,
  transitBoost: 0,
  touristRevenuePerDay: 0,
};

export const BUILDING_DEFS: Record<BuildingDefId, BuildingDef> = {
  road: {
    ...baseDef,
    id: 'road', name: '街道', shortDesc: '连接外部公路与街区，自动形成转角、路口与人行道',
    category: 'road', width: 1, depth: 1, cost: 20, dailyUpkeep: 0.4, requiresRoad: false, unlockMilestone: 0,
    modelKey: 'road', swatchColor: '#8d969d', accentColor: '#d9d2c5',
  },
  transit_stop: {
    ...baseDef,
    id: 'transit_stop', name: '公交站', shortDesc: '提升周边通勤速度与可达性，减少居民奔波耗能',
    category: 'road', width: 1, depth: 1, cost: 220, dailyUpkeep: 4, requiresRoad: true, unlockMilestone: 2,
    happinessRadiusCells: 9, happinessBonus: 6, transitBoost: 0.45,
    modelKey: 'transit_stop', swatchColor: '#dfe5ea', accentColor: '#4d9988',
  },
  // === Residential (5) ===
  house_detached: {
    ...baseDef,
    id: 'house_detached', name: '独栋住宅', shortDesc: '阳光陶土瓦小院（正面 3 窗），容 3 人；仅接待经你审批长居的旅人或新生家庭。',
    category: 'residential', width: 1, depth: 1, cost: 220, dailyUpkeep: 2, requiresRoad: true, unlockMilestone: 0,
    housingCapacity: 3, comfort: 82, modelKey: 'house_detached', swatchColor: '#f0d8be', accentColor: '#c96b4b',
  },
  house_custom: {
    ...baseDef,
    id: 'house_custom', name: '自建住宅', shortDesc: '可自由拉墙、换屋顶、分隔卧室并布置室内家具（按床位计容），仅入住获批居民或新生家庭。',
    category: 'residential', width: 2, depth: 2, cost: 360, dailyUpkeep: 3, requiresRoad: true, unlockMilestone: 0,
    housingCapacity: 2, comfort: 86, modelKey: 'house_custom', swatchColor: '#f1e8d6', accentColor: '#be6446',
  },
  house_townhouse: {
    ...baseDef,
    id: 'house_townhouse', name: '联排住宅', shortDesc: '温馨 3 户错层街屋，容 6 人；仅入住获批居民或新生家庭。',
    category: 'residential', width: 2, depth: 1, cost: 460, dailyUpkeep: 4, requiresRoad: true, unlockMilestone: 0,
    housingCapacity: 6, comfort: 68, modelKey: 'house_townhouse', swatchColor: '#e5c3ba', accentColor: '#5e738c',
  },
  apartment_small: {
    ...baseDef,
    id: 'apartment_small', name: '小型公寓', shortDesc: '4 层露台绿植公寓（正面 12 窗），容 12 人，支撑街区生活',
    category: 'residential', width: 2, depth: 2, cost: 960, dailyUpkeep: 9, requiresRoad: true, unlockMilestone: 1,
    housingCapacity: 12, comfort: 72, modelKey: 'apartment_small', swatchColor: '#dfe5ea', accentColor: '#63a393',
  },
  house_luxury: {
    ...baseDef,
    id: 'house_luxury', name: '高级住宅', shortDesc: '地中海泳池庭院别墅（正面 5 窗），容 5 人，极高舒适与幸福感',
    category: 'residential', width: 2, depth: 2, cost: 1380, dailyUpkeep: 10, requiresRoad: true, unlockMilestone: 3,
    housingCapacity: 5, comfort: 96, happinessRadiusCells: 4, happinessBonus: 6,
    modelKey: 'house_luxury', swatchColor: '#f5efe2', accentColor: '#4d9988',
  },
  apartment_highrise: {
    ...baseDef,
    id: 'apartment_highrise', name: '高层住宅', shortDesc: '现代古典退台住宅塔楼（正面 16 窗），容 16 人，塑造社区天际线',
    category: 'residential', width: 2, depth: 2, cost: 2100, dailyUpkeep: 18, requiresRoad: true, unlockMilestone: 4,
    housingCapacity: 16, comfort: 78, modelKey: 'apartment_highrise', swatchColor: '#e8dfd0', accentColor: '#4c9684',
  },
  lodging_hostel: {
    ...baseDef,
    id: 'lodging_hostel', name: '青年旅社', shortDesc: '4 个床位，每晚 $8。配「街心公园」（第 1 天可用）或营业中的书店/咖啡馆即可迎来旅人。',
    category: 'residential', width: 2, depth: 1, cost: 480, dailyUpkeep: 4, requiresRoad: true, unlockMilestone: 0,
    modelKey: 'house_townhouse', swatchColor: '#ead7ae', accentColor: '#528876',
  },
  lodging_hotel: {
    ...baseDef,
    id: 'lodging_hotel', name: '精品旅馆', shortDesc: '3 间客房，每晚 $32。配公园、教堂、音乐厅或美术馆即可吸引高预算旅人。',
    category: 'residential', width: 2, depth: 2, cost: 1480, dailyUpkeep: 12, requiresRoad: true, unlockMilestone: 2,
    modelKey: 'house_luxury', swatchColor: '#f5efe2', accentColor: '#4d9988',
  },
  // === Commercial (5) ===
  shop_convenience: {
    ...baseDef,
    id: 'shop_convenience', name: '便利店', shortDesc: '1 岗位，日常补给与零售税收；缺客时会真实亏损停业',
    category: 'commercial', width: 1, depth: 1, cost: 340, dailyUpkeep: 3.5, requiresRoad: true, unlockMilestone: 0,
    jobCapacity: 1, wagePerDay: 22, seedBusinessFund: 220, itemPrice: 20, restockCostRatio: 0.42, dailyCustomerCap: 16,
    hungerRestore: 48, funRestore: 10, happinessRadiusCells: 3, happinessBonus: 4, socialBonus: 6,
    modelKey: 'shop_convenience', swatchColor: '#c7d8e2', accentColor: '#d99a54',
  },
  shop_cafe: {
    ...baseDef,
    id: 'shop_cafe', name: '街角咖啡馆', shortDesc: '2 岗位，轻食、娱乐与露天社交',
    category: 'commercial', width: 2, depth: 1, cost: 640, dailyUpkeep: 6, requiresRoad: true, unlockMilestone: 1,
    jobCapacity: 2, wagePerDay: 28, seedBusinessFund: 380, itemPrice: 28, restockCostRatio: 0.36, dailyCustomerCap: 20,
    hungerRestore: 38, funRestore: 36, happinessRadiusCells: 5, happinessBonus: 9, socialBonus: 22,
    modelKey: 'shop_cafe', swatchColor: '#f2ead9', accentColor: '#2c7a6b',
  },
  shop_bookstore: {
    ...baseDef,
    id: 'shop_bookstore', name: '书店', shortDesc: '1 岗位，提升阅读娱乐与学历积累，静谧雅致',
    category: 'commercial', width: 1, depth: 1, cost: 480, dailyUpkeep: 4.5, requiresRoad: true, unlockMilestone: 2,
    jobCapacity: 1, wagePerDay: 25, seedBusinessFund: 280, itemPrice: 26, restockCostRatio: 0.34, dailyCustomerCap: 14,
    hungerRestore: 6, funRestore: 44, happinessRadiusCells: 5, happinessBonus: 8, socialBonus: 12, educationBonus: 14,
    modelKey: 'shop_bookstore', swatchColor: '#cfdbc8', accentColor: '#5e738c',
  },
  shop_restaurant: {
    ...baseDef,
    id: 'shop_restaurant', name: '精致餐厅', shortDesc: '3 岗位，高客单价餐饮与聚会空间',
    category: 'commercial', width: 2, depth: 1, cost: 880, dailyUpkeep: 8, requiresRoad: true, unlockMilestone: 3,
    jobCapacity: 3, wagePerDay: 32, seedBusinessFund: 540, itemPrice: 38, restockCostRatio: 0.35, dailyCustomerCap: 22,
    hungerRestore: 68, funRestore: 30, happinessRadiusCells: 5, happinessBonus: 10, socialBonus: 26,
    modelKey: 'shop_restaurant', swatchColor: '#f0d8be', accentColor: '#c9574a',
  },
  shop_supermarket: {
    ...baseDef,
    id: 'shop_supermarket', name: '城市超市', shortDesc: '4 岗位，社区日常消费与稳定税收',
    category: 'commercial', width: 2, depth: 2, cost: 1320, dailyUpkeep: 11, requiresRoad: true, unlockMilestone: 4,
    jobCapacity: 4, wagePerDay: 30, seedBusinessFund: 780, itemPrice: 24, restockCostRatio: 0.38, dailyCustomerCap: 32,
    hungerRestore: 60, funRestore: 14, happinessRadiusCells: 7, happinessBonus: 8, socialBonus: 10,
    modelKey: 'shop_supermarket', swatchColor: '#c7d8e2', accentColor: '#4d9988',
  },
  mixed_shophouse: {
    ...baseDef,
    id: 'mixed_shophouse', name: '街角混合楼', shortDesc: '一楼沿街商铺（2 岗位/露台座位）+ 楼上公寓（容 6 人），早晚客流错峰共生',
    category: 'commercial', width: 2, depth: 1, cost: 780, dailyUpkeep: 7, requiresRoad: true, unlockMilestone: 0,
    housingCapacity: 6, comfort: 76,
    jobCapacity: 2, wagePerDay: 26, seedBusinessFund: 320, itemPrice: 26, restockCostRatio: 0.36, dailyCustomerCap: 18,
    hungerRestore: 34, funRestore: 30, happinessRadiusCells: 5, happinessBonus: 8, socialBonus: 18,
    modelKey: 'mixed_shophouse', swatchColor: '#f3ead9', accentColor: '#2c7a6b',
  },
  // === Employment (4) ===
  work_workshop: {
    ...baseDef,
    id: 'work_workshop', name: '创意工坊', shortDesc: '4 岗位，手工艺对外贸易创造核心收入',
    category: 'employment', width: 2, depth: 1, cost: 520, dailyUpkeep: 5, requiresRoad: true, unlockMilestone: 0,
    jobCapacity: 4, wagePerDay: 28, seedBusinessFund: 340, exportRevenuePerWorkerHour: 6.2,
    modelKey: 'work_workshop', swatchColor: '#e0c6aa', accentColor: '#b56c47',
  },
  work_service: {
    ...baseDef,
    id: 'work_service', name: '服务中心', shortDesc: '2 岗位，紧凑型便民服务办公点，稳定税收',
    category: 'employment', width: 1, depth: 1, cost: 480, dailyUpkeep: 4.5, requiresRoad: true, unlockMilestone: 1,
    jobCapacity: 2, wagePerDay: 30, seedBusinessFund: 280, exportRevenuePerWorkerHour: 6.8,
    modelKey: 'work_service', swatchColor: '#f2ead9', accentColor: '#4d9988',
  },
  work_office: {
    ...baseDef,
    id: 'work_office', name: '小型办公室', shortDesc: '5 个高薪岗位，专业服务输出拉动社区税收',
    category: 'employment', width: 2, depth: 2, cost: 1120, dailyUpkeep: 11, requiresRoad: true, unlockMilestone: 2,
    jobCapacity: 5, wagePerDay: 38, seedBusinessFund: 760, exportRevenuePerWorkerHour: 8.6,
    modelKey: 'work_office', swatchColor: '#d7e0e6', accentColor: '#4c718c',
  },
  work_tech: {
    ...baseDef,
    id: 'work_tech', name: '科技企业', shortDesc: '6 个高薪研发岗位，偏好高等教育人才',
    category: 'employment', width: 2, depth: 2, cost: 1960, dailyUpkeep: 16, requiresRoad: true, unlockMilestone: 4,
    jobCapacity: 6, wagePerDay: 52, seedBusinessFund: 1200, exportRevenuePerWorkerHour: 11.4,
    happinessRadiusCells: 5, happinessBonus: 6,
    modelKey: 'work_tech', swatchColor: '#e5edf2', accentColor: '#3a7da8',
  },
  // === Civic & Landmark (7) ===
  park_small: {
    ...baseDef,
    id: 'park_small', name: '街心公园', shortDesc: '树荫池塘，提升幸福与健康并提供社交空间',
    category: 'civic', width: 2, depth: 2, cost: 260, dailyUpkeep: 3, requiresRoad: true, unlockMilestone: 0,
    funRestore: 28, happinessRadiusCells: 6, happinessBonus: 16, socialBonus: 26, healthBonus: 10,
    modelKey: 'park_small', swatchColor: '#8eb872', accentColor: '#5c93a8',
  },
  plaza_fountain: {
    ...baseDef,
    id: 'plaza_fountain', name: '喷泉广场', shortDesc: '石砌喷泉与长椅，强力吸引居民相聚交友',
    category: 'civic', width: 2, depth: 2, cost: 540, dailyUpkeep: 5.5, requiresRoad: true, unlockMilestone: 1,
    funRestore: 38, happinessRadiusCells: 8, happinessBonus: 22, socialBonus: 38,
    modelKey: 'plaza_fountain', swatchColor: '#e9e1d2', accentColor: '#67a9c2',
  },
  civic_school: {
    ...baseDef,
    id: 'civic_school', name: '学校', shortDesc: '培养少年与居民学业，显著提升教育等级与职业薪资',
    category: 'civic', width: 2, depth: 2, cost: 920, dailyUpkeep: 12, requiresRoad: true, unlockMilestone: 2,
    jobCapacity: 2, wagePerDay: 30, seedBusinessFund: 420, exportRevenuePerWorkerHour: 4.0,
    funRestore: 14, happinessRadiusCells: 10, happinessBonus: 12, socialBonus: 20, educationBonus: 36,
    modelKey: 'civic_school', swatchColor: '#c97b5f', accentColor: '#4d9988',
  },
  civic_library: {
    ...baseDef,
    id: 'civic_library', name: '图书馆', shortDesc: '古典圆顶阅览室，促进居民进修与文化交流',
    category: 'civic', width: 2, depth: 2, cost: 1080, dailyUpkeep: 10, requiresRoad: true, unlockMilestone: 3,
    funRestore: 30, happinessRadiusCells: 11, happinessBonus: 16, socialBonus: 18, educationBonus: 28,
    modelKey: 'civic_library', swatchColor: '#f2ead9', accentColor: '#4d9988',
  },
  civic_hospital: {
    ...baseDef,
    id: 'civic_hospital', name: '医院', shortDesc: '全城医疗保障，持续恢复居民健康并延长寿命',
    category: 'civic', width: 2, depth: 2, cost: 1420, dailyUpkeep: 18, requiresRoad: true, unlockMilestone: 3,
    jobCapacity: 3, wagePerDay: 40, seedBusinessFund: 700, exportRevenuePerWorkerHour: 4.5,
    happinessRadiusCells: 14, happinessBonus: 14, healthBonus: 48,
    modelKey: 'civic_hospital', swatchColor: '#f6f5f2', accentColor: '#c9574a',
  },
  civic_sports: {
    ...baseDef,
    id: 'civic_sports', name: '体育场', shortDesc: '陶土跑道与草坪看台，大幅提升健康、娱乐与社交',
    category: 'civic', width: 3, depth: 2, cost: 1580, dailyUpkeep: 14, requiresRoad: true, unlockMilestone: 4,
    funRestore: 48, happinessRadiusCells: 14, happinessBonus: 20, socialBonus: 36, healthBonus: 26,
    modelKey: 'civic_sports', swatchColor: '#c96b4b', accentColor: '#7eb063',
  },
  project_university: {
    ...baseDef,
    id: 'project_university', name: '晴岚大学堂', shortDesc: '大型项目：钟楼学苑与庭院喷泉，显著加速学历进修、提升周边房价并带来学者访客',
    category: 'civic', width: 3, depth: 2, cost: 1650, dailyUpkeep: 18, requiresRoad: true, unlockMilestone: 2,
    jobCapacity: 4, wagePerDay: 38, seedBusinessFund: 580, exportRevenuePerWorkerHour: 5.4,
    funRestore: 24, happinessRadiusCells: 16, happinessBonus: 18, socialBonus: 28, educationBonus: 46, touristRevenuePerDay: 28,
    modelKey: 'project_university', swatchColor: '#e9dcc5', accentColor: '#b85b3f',
  },
  project_museum: {
    ...baseDef,
    id: 'project_museum', name: '湖畔美术馆', shortDesc: '大型项目：古典列柱与采光穹顶展厅，大幅提升艺术氛围、秋展客流与旅游收入',
    category: 'civic', width: 3, depth: 2, cost: 1480, dailyUpkeep: 16, requiresRoad: true, unlockMilestone: 2,
    jobCapacity: 2, wagePerDay: 34, seedBusinessFund: 480, exportRevenuePerWorkerHour: 4.8,
    funRestore: 42, happinessRadiusCells: 15, happinessBonus: 22, socialBonus: 24, educationBonus: 24, touristRevenuePerDay: 48,
    modelKey: 'project_museum', swatchColor: '#f1ebe0', accentColor: '#4c8e82',
  },
  project_concert_hall: {
    ...baseDef,
    id: 'project_concert_hall', name: '星河音乐厅', shortDesc: '大型项目：铜绿肋拱穹顶与金光门厅，成为夏日音乐会与全城社交地标',
    category: 'civic', width: 3, depth: 2, cost: 1780, dailyUpkeep: 20, requiresRoad: true, unlockMilestone: 3,
    jobCapacity: 3, wagePerDay: 36, seedBusinessFund: 540, exportRevenuePerWorkerHour: 5.0,
    funRestore: 56, happinessRadiusCells: 18, happinessBonus: 28, socialBonus: 40, touristRevenuePerDay: 56,
    modelKey: 'project_concert_hall', swatchColor: '#ede4d2', accentColor: '#459084',
  },
  landmark_cathedral: {
    ...baseDef,
    id: 'landmark_cathedral', name: '圣光大教堂', shortDesc: '完整继承自 EmberCity 的可步入地标（支持第一人称进入、长椅静坐、点烛与管风琴圣咏）',
    category: 'civic', width: 4, depth: 7, cost: 2800, dailyUpkeep: 24, requiresRoad: true, unlockMilestone: 3,
    funRestore: 52, happinessRadiusCells: 22, happinessBonus: 32, socialBonus: 44, healthBonus: 16, touristRevenuePerDay: 85,
    modelKey: 'landmark_cathedral', swatchColor: '#e3d5be', accentColor: '#c9a35d',
  },
  decor_tree: {
    ...baseDef,
    id: 'decor_tree', name: '景观树丛', shortDesc: '无需接路，美化空白地块并微幅提升邻近环境与健康',
    category: 'landscape', width: 1, depth: 1, cost: 35, dailyUpkeep: 0, requiresRoad: false, unlockMilestone: 0,
    happinessRadiusCells: 3, happinessBonus: 4, healthBonus: 2,
    modelKey: 'decor_tree', swatchColor: '#7eb063', accentColor: '#f0c4cc',
  },
  plaza_paver: {
    ...baseDef,
    id: 'plaza_paver', name: '广场石板', shortDesc: '可步行的暖米石砖庭院与街前铺装，让相邻商铺和住宅自然衔接',
    category: 'landscape', width: 1, depth: 1, cost: 18, dailyUpkeep: 0, requiresRoad: false, unlockMilestone: 0,
    happinessRadiusCells: 2, happinessBonus: 2, socialBonus: 4,
    modelKey: 'plaza_paver', swatchColor: '#e2d7c3', accentColor: '#b9aa92',
  },
  garden_bed: {
    ...baseDef,
    id: 'garden_bed', name: '花坛长椅', shortDesc: '繁花石砌花箱配木长椅，为住宅庭院与商业街增添停留空间',
    category: 'landscape', width: 1, depth: 1, cost: 48, dailyUpkeep: 0, requiresRoad: false, unlockMilestone: 0,
    happinessRadiusCells: 4, happinessBonus: 6, healthBonus: 3, socialBonus: 6,
    modelKey: 'garden_bed', swatchColor: '#90b66b', accentColor: '#f09c82',
  },
  waterfront_deck: {
    ...baseDef,
    id: 'waterfront_deck', name: '滨水平台', shortDesc: '暖木露台与柔光系缆柱，适合沿着晴岚河延伸观景步道与咖啡露台',
    category: 'landscape', width: 1, depth: 1, cost: 55, dailyUpkeep: 0, requiresRoad: false, unlockMilestone: 0,
    happinessRadiusCells: 4, happinessBonus: 7, socialBonus: 8,
    modelKey: 'waterfront_deck', swatchColor: '#b88c60', accentColor: '#6fa7b8',
  },
  courtyard_hedge: {
    ...baseDef,
    id: 'courtyard_hedge', name: '庭院花篱', shortDesc: '修剪整齐的拱门绿篱与小草坪，勾勒精致前院而不阻挡通行',
    category: 'landscape', width: 1, depth: 1, cost: 42, dailyUpkeep: 0, requiresRoad: false, unlockMilestone: 0,
    happinessRadiusCells: 3, happinessBonus: 5, healthBonus: 2,
    modelKey: 'courtyard_hedge', swatchColor: '#6f9c5d', accentColor: '#e8d9bd',
  },
};

export const BUILDING_LIST: BuildingDef[] = Object.values(BUILDING_DEFS);

export const CATEGORY_META: Array<{ id: BuildingCategory | 'demolish'; label: string; hotkey: string }> = [
  { id: 'road', label: '交通', hotkey: '1' },
  { id: 'residential', label: '住宅', hotkey: '2' },
  { id: 'commercial', label: '商业', hotkey: '3' },
  { id: 'employment', label: '就业', hotkey: '4' },
  { id: 'civic', label: '公共', hotkey: '5' },
  { id: 'landscape', label: '景观', hotkey: '6' },
  { id: 'demolish', label: '拆除', hotkey: 'B' },
];

export const ECONOMY_CONFIG = {
  startingTreasury: 3800,
  startingPlayerCash: 1200,
  incomeTaxRate: 0.16,
  salesTaxRate: 0.12,
  propertyTransferTaxRate: 0.05,
  rentalTaxRate: 0.1,
  dailyPropertyTaxPerResident: 4,
  startingResidentWealthMin: 160,
  startingResidentWealthMax: 320,
  upgradeWealthThreshold: 480,
  buildingUpgradeAvgWealth: 520,
  emigrationUnhappyHours: 48,
  daysPerResidentYear: 10, // players can visibly watch residents grow, marry, raise kids & age!
  workStartHour: 8,
  workEndHour: 17,
  payrollHour: 18,
  dayHours: 24,
  simStepHours: 0.25,
  realSecondsPerGameHourAt1x: 36,
  // Micro-community soft cap: existing legacy saves with >48 residents are never evicted.
  maxResidentsPhase1: 48,
} as const;
