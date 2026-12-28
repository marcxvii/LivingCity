export interface MilestoneStats {
  population: number;
  happyNeighbors: number;
  settledNeighbors: number;
  specialtyCount: number;
  festivalSeasons: number;
  employedCount: number;
  employmentRate: number;
  connectedRoadCells: number;
  activeWorkplaces: number;
  activeShops: number;
  avgHappiness: number;
  lastFullDayNetIncome: number;
  fullDaysCompleted: number;
  hasSchoolOrLibrary: boolean;
  hasHospital: boolean;
  hasTechOrOffice: boolean;
  hasCathedral: boolean;
  distinctShopTypes: number;
}

export interface MilestoneRequirement {
  label: string;
  currentText: string;
  met: boolean;
}

export interface MilestoneDef {
  id: number;
  name: string;
  subtitle: string;
  rewardTreasury: number;
  unlockNames: string[];
  evaluate(stats: MilestoneStats): MilestoneRequirement[];
}

export function communityReputation(s: MilestoneStats) {
  return s.happyNeighbors + 2 * s.specialtyCount + 3 * s.settledNeighbors + 3 * s.festivalSeasons;
}

// The original population route stays open, including for towns without lodging.
function community(s: MilestoneStats, population: number, target: number): MilestoneRequirement {
  const reputation = communityReputation(s);
  return {
    label: '常住人口或社区口碑',
    currentText: `${s.population}/${population} 人 或 ${reputation}/${target} 分`,
    met: s.population >= population || reputation >= target,
  };
}

export const MILESTONES: MilestoneDef[] = [
  {
    id: 1,
    name: '初建社区',
    subtitle: '铺开第一条街区并让首批熟人安家就业',
    rewardTreasury: 1200,
    unlockNames: ['小型公寓', '街角咖啡馆', '服务中心', '喷泉广场'],
    evaluate: (s) => [
      { label: '常住居民', currentText: `${s.population} / 6`, met: s.population >= 6 },
      { label: '联网就业设施', currentText: `${s.activeWorkplaces} / 1`, met: s.activeWorkplaces >= 1 },
      { label: '连通街道格数', currentText: `${s.connectedRoadCells} / 6`, met: s.connectedRoadCells >= 6 },
    ],
  },
  {
    id: 2,
    name: '活力街区',
    subtitle: '形成就业与商业消费的温馨循环',
    rewardTreasury: 2200,
    unlockNames: ['小型办公室', '书店', '学校', '公交站'],
    evaluate: (s) => [
      { label: '常住居民', currentText: `${s.population} / 12`, met: s.population >= 12 },
      { label: '就业率', currentText: `${Math.round(s.employmentRate * 100)}% / 65%`, met: s.employmentRate >= 0.65 },
      { label: '正常营业商铺', currentText: `${s.activeShops} / 1`, met: s.activeShops >= 1 },
    ],
  },
  {
    id: 3,
    name: '温馨小镇',
    subtitle: '居民安居乐业、财政正向，迎来圣光大教堂与文化设施',
    rewardTreasury: 3500,
    unlockNames: ['圣光大教堂（可步入）', '高级住宅', '精致餐厅', '图书馆', '医院'],
    evaluate: (s) => [
      community(s, 18, 15),
      { label: '居民平均幸福度', currentText: `${Math.round(s.avgHappiness)}% / 66%`, met: s.avgHappiness >= 66 },
      {
        label: '上一结算日净收入 > 0',
        currentText: s.fullDaysCompleted < 1 ? '待日结' : `${s.lastFullDayNetIncome >= 0 ? '+' : ''}$${Math.round(s.lastFullDayNetIncome)}`,
        met: s.fullDaysCompleted >= 1 && s.lastFullDayNetIncome > 0,
      },
    ],
  },
  {
    id: 4,
    name: '特色社区',
    subtitle: '完善医疗、教育与多元邻里商业',
    rewardTreasury: 4800,
    unlockNames: ['高层住宅', '科技企业', '城市超市', '体育场'],
    evaluate: (s) => [
      community(s, 26, 22),
      { label: '学校或图书馆', currentText: s.hasSchoolOrLibrary ? '已建成' : '0 / 1', met: s.hasSchoolOrLibrary },
      { label: '医院', currentText: s.hasHospital ? '已建成' : '0 / 1', met: s.hasHospital },
      { label: '商铺种类', currentText: `${s.distinctShopTypes} / 2`, met: s.distinctShopTypes >= 2 },
    ],
  },
  {
    id: 5,
    name: '理想栖居地',
    subtitle: '文化与日常烟火交融的活力小城',
    rewardTreasury: 6800,
    unlockNames: ['理想栖居地荣誉徽章'],
    evaluate: (s) => [
      community(s, 34, 29),
      { label: '办公室或科技企业', currentText: s.hasTechOrOffice ? '已建成' : '0 / 1', met: s.hasTechOrOffice },
      { label: '居民平均幸福度', currentText: `${Math.round(s.avgHappiness)}% / 70%`, met: s.avgHappiness >= 70 },
    ],
  },
  {
    id: 6,
    name: '万象微城',
    subtitle: '圣光大教堂与熟人社区交相辉映的理想家园',
    rewardTreasury: 10000,
    unlockNames: ['万象微城金徽'],
    evaluate: (s) => [
      community(s, 42, 36),
      { label: '圣光大教堂落成', currentText: s.hasCathedral ? '已落成' : '未落成', met: s.hasCathedral },
      { label: '居民平均幸福度', currentText: `${Math.round(s.avgHappiness)}% / 72%`, met: s.avgHappiness >= 72 },
    ],
  },
];
