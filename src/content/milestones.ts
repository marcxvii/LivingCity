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
    unlockNames: ['小型公寓', '街角咖啡馆', '喷泉广场'],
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
    unlockNames: ['小型办公室'],
    evaluate: (s) => [
      { label: '居住人口', currentText: `${s.population} / 28`, met: s.population >= 28 },
      { label: '就业率', currentText: `${Math.round(s.employmentRate * 100)}% / 70%`, met: s.employmentRate >= 0.7 },
      { label: '正常营业商铺', currentText: `${s.activeShops} / 1`, met: s.activeShops >= 1 },
    ],
  },
  {
    id: 3,
    name: '繁荣小镇',
    subtitle: '人口稳步成长、财政正向、居民安居乐业',
    rewardTreasury: 3500,
    unlockNames: ['圣光大教堂（地标）'],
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
];
