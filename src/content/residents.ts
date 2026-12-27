export type PersonalityId = 'diligent' | 'social' | 'foodie' | 'thrifty';

export interface PersonalityDef {
  id: PersonalityId;
  label: string;
  desc: string;
  workWeight: number;
  socialWeight: number;
  funWeight: number;
  spendThrift: number; // higher = more reluctant to spend when poor
  minHappinessComfort: number;
}

export const PERSONALITIES: Record<PersonalityId, PersonalityDef> = {
  diligent: {
    id: 'diligent',
    label: '勤奋',
    desc: '看重稳定收入与通勤效率，愿优先储蓄',
    workWeight: 1.3,
    socialWeight: 0.85,
    funWeight: 0.85,
    spendThrift: 1.15,
    minHappinessComfort: 60,
  },
  social: {
    id: 'social',
    label: '外向',
    desc: '热爱公园、广场与咖啡馆社交，容易结交新朋友',
    workWeight: 0.95,
    socialWeight: 1.4,
    funWeight: 1.15,
    spendThrift: 0.9,
    minHappinessComfort: 64,
  },
  foodie: {
    id: 'foodie',
    label: '享乐',
    desc: '偏爱消费与惬意街区氛围，带动商业活力',
    workWeight: 0.9,
    socialWeight: 1.1,
    funWeight: 1.35,
    spendThrift: 0.72,
    minHappinessComfort: 68,
  },
  thrifty: {
    id: 'thrifty',
    label: '节俭',
    desc: '精打细算攒钱升级住所，非必要不乱消费',
    workWeight: 1.2,
    socialWeight: 0.9,
    funWeight: 0.8,
    spendThrift: 1.35,
    minHappinessComfort: 58,
  },
};

export const PERSONALITY_IDS: PersonalityId[] = ['diligent', 'social', 'foodie', 'thrifty'];

export const FAMILY_NAMES = [
  '林', '陈', '周', '苏', '沈', '温', '陆', '顾', '许', '宋',
  '唐', '叶', '江', '夏', '白', '程', '傅', '方', '安', '乔',
  '梁', '孟', '阮', '何', '钟', '姜',
];

export const GIVEN_NAMES = [
  '知微', '晚风', '澄明', '予安', '嘉树', '星遥', '清和', '景行',
  '云舒', '映雪', '若溪', '致远', '书宁', '朗月', '可盈', '明澈',
  '思齐', '嘉禾', '言蹊', '初晴', '乐遥', '怀瑾', '南音', '泽宇',
  '牧川', '青岚', '羽白', '语茉', '见山', '闻笛',
];

export const OUTFIT_PALETTES = [
  0x3b6e8c, // harbor blue
  0xc96b4b, // terracotta coat
  0x4f8064, // botanical green
  0xd4a14c, // mustard cardigan
  0x7c628a, // soft plum
  0x6b8899, // mist slate
  0xb55d69, // dusty rose
  0x5e6e58, // sage olive
  0x4a5568, // tailored charcoal
  0xc28f68, // camel wool
];

export const HAIR_COLORS = [0x352b26, 0x5c4230, 0x2a2625, 0x805a3a, 0x473832];
