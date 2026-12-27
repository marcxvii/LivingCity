export interface MilestoneStats {
  population: number;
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

export const MILESTONES: MilestoneDef[] = [
  {
    id: 1,
    name: '初建社区',
    subtitle: '铺开第一条街区并让居民安家就业',
    rewardTreasury: 1200,
    unlockNames: ['小型公寓', '街角咖啡馆', '服务中心', '喷泉广场'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 12`, met: s.population >= 12 },
      { label: '联网就业设施', currentText: `${s.activeWorkplaces} / 1`, met: s.activeWorkplaces >= 1 },
      { label: '连通街道格数', currentText: `${s.connectedRoadCells} / 8`, met: s.connectedRoadCells >= 8 },
    ],
  },
  {
    id: 2,
    name: '活力街区',
    subtitle: '形成就业与商业消费的良性循环',
    rewardTreasury: 2200,
    unlockNames: ['小型办公室', '书店', '学校', '公交站'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 28`, met: s.population >= 28 },
      { label: '就业率', currentText: `${Math.round(s.employmentRate * 100)}% / 70%`, met: s.employmentRate >= 0.7 },
      { label: '正常营业商铺', currentText: `${s.activeShops} / 1`, met: s.activeShops >= 1 },
    ],
  },
  {
    id: 3,
    name: '繁荣小镇',
    subtitle: '人口稳步成长、财政正向，迎来圣光大教堂与文化设施',
    rewardTreasury: 3500,
    unlockNames: ['圣光大教堂（可步入）', '高级住宅', '精致餐厅', '图书馆', '医院'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 48`, met: s.population >= 48 },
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
    name: '区域中心',
    subtitle: '完善医疗、教育与多元商业体系',
    rewardTreasury: 4800,
    unlockNames: ['高层住宅', '科技企业', '城市超市', '体育场'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 72`, met: s.population >= 72 },
      { label: '学校或图书馆', currentText: s.hasSchoolOrLibrary ? '已建成' : '0 / 1', met: s.hasSchoolOrLibrary },
      { label: '医院', currentText: s.hasHospital ? '已建成' : '0 / 1', met: s.hasHospital },
      { label: '商铺种类', currentText: `${s.distinctShopTypes} / 2`, met: s.distinctShopTypes >= 2 },
    ],
  },
  {
    id: 5,
    name: '现代都市',
    subtitle: '科技产业与高品质公共生活共荣',
    rewardTreasury: 6800,
    unlockNames: ['都市天际线荣誉徽章'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 105`, met: s.population >= 105 },
      { label: '办公室或科技企业', currentText: s.hasTechOrOffice ? '已建成' : '0 / 1', met: s.hasTechOrOffice },
      { label: '居民平均幸福度', currentText: `${Math.round(s.avgHappiness)}% / 70%`, met: s.avgHappiness >= 70 },
    ],
  },
  {
    id: 6,
    name: '国际化城市',
    subtitle: '圣光大教堂与繁荣现代都市交相辉映的理想之城',
    rewardTreasury: 10000,
    unlockNames: ['万象之城金徽'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 135`, met: s.population >= 135 },
      { label: '圣光大教堂落成', currentText: s.hasCathedral ? '已落成' : '未落成', met: s.hasCathedral },
      { label: '居民平均幸福度', currentText: `${Math.round(s.avgHappiness)}% / 72%`, met: s.avgHappiness >= 72 },
    ],
  },
];
