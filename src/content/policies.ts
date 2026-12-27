export type PolicyId =
  | 'free_transit'
  | 'edu_grant'
  | 'green_incentive'
  | 'tax_relief';

export interface PolicyDef {
  id: PolicyId;
  name: string;
  desc: string;
  dailyCost: number;
  effectLabel: string;
}

export const POLICIES: PolicyDef[] = [
  {
    id: 'free_transit',
    name: '免费公交补贴',
    desc: '补贴街区通勤，全城居民步行与通勤速度显著提升，减少疲劳',
    dailyCost: 18,
    effectLabel: '通勤速度 +35%',
  },
  {
    id: 'edu_grant',
    name: '文化教育拨款',
    desc: '资助学校、图书馆与书店活动，加速居民学历进修与薪资晋升',
    dailyCost: 22,
    effectLabel: '进修速度 +60% · 幸福 +3',
  },
  {
    id: 'green_incentive',
    name: '绿色街区激励',
    desc: '维护公园绿化与街景，强化环境舒适度与居民健康恢复',
    dailyCost: 16,
    effectLabel: '健康恢复 +40% · 环境 +20%',
  },
  {
    id: 'tax_relief',
    name: '小微商铺减税',
    desc: '临时降低零售销售税（12% → 7%），帮助新开或吃紧商铺度过培育期',
    dailyCost: 0,
    effectLabel: '销售税 7% · 商户留存提升',
  },
];
