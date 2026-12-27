export type PersonalityId = 'diligent' | 'social' | 'foodie' | 'thrifty' | 'scholar' | 'romantic';

export type EducationLevel = 'basic' | 'college' | 'graduate';
export type LifeStage = 'child' | 'youth' | 'adult' | 'senior';
export type RelationshipType = 'acquaintance' | 'friend' | 'partner' | 'spouse' | 'family';

export interface PersonalityDef {
  id: PersonalityId;
  label: string;
  desc: string;
  workWeight: number;
  socialWeight: number;
  funWeight: number;
  spendThrift: number;
  minHappinessComfort: number;
  eduGainMult: number;
  romanceBonus: number;
}

export const PERSONALITIES: Record<PersonalityId, PersonalityDef> = {
  diligent: {
    id: 'diligent', label: '勤奋', desc: '看重稳定收入与通勤效率，愿优先储蓄晋升',
    workWeight: 1.32, socialWeight: 0.85, funWeight: 0.85, spendThrift: 1.15, minHappinessComfort: 60, eduGainMult: 1.15, romanceBonus: 0,
  },
  social: {
    id: 'social', label: '外向', desc: '热爱公园、广场与咖啡馆社交，极易结交挚友',
    workWeight: 0.95, socialWeight: 1.42, funWeight: 1.15, spendThrift: 0.9, minHappinessComfort: 64, eduGainMult: 1.0, romanceBonus: 6,
  },
  foodie: {
    id: 'foodie', label: '享乐', desc: '偏爱餐厅与惬意街区氛围，带动商业活力',
    workWeight: 0.9, socialWeight: 1.1, funWeight: 1.38, spendThrift: 0.72, minHappinessComfort: 68, eduGainMult: 0.95, romanceBonus: 4,
  },
  thrifty: {
    id: 'thrifty', label: '节俭', desc: '精打细算攒钱升级住所，推动住宅品质跃升',
    workWeight: 1.22, socialWeight: 0.9, funWeight: 0.8, spendThrift: 1.35, minHappinessComfort: 58, eduGainMult: 1.0, romanceBonus: 0,
  },
  scholar: {
    id: 'scholar', label: '求知', desc: '钟情书店、学校与图书馆，晋升速度更快',
    workWeight: 1.18, socialWeight: 0.92, funWeight: 1.05, spendThrift: 1.05, minHappinessComfort: 62, eduGainMult: 1.55, romanceBonus: 0,
  },
  romantic: {
    id: 'romantic', label: '浪漫', desc: '渴望温暖家庭与圣光大教堂的静谧时光',
    workWeight: 0.95, socialWeight: 1.35, funWeight: 1.2, spendThrift: 0.88, minHappinessComfort: 64, eduGainMult: 1.05, romanceBonus: 12,
  },
};

export const PERSONALITY_IDS: PersonalityId[] = ['diligent', 'social', 'foodie', 'thrifty', 'scholar', 'romantic'];

export const EDUCATION_LABELS: Record<EducationLevel, string> = {
  basic: '基础教育',
  college: '高等教育',
  graduate: '研究学者',
};

export const LIFE_STAGE_LABELS: Record<LifeStage, string> = {
  child: '少年',
  youth: '青年',
  adult: '成年',
  senior: '长者',
};

export const RELATION_LABELS: Record<RelationshipType, string> = {
  acquaintance: '熟人',
  friend: '挚友',
  partner: '恋人',
  spouse: '伴侣',
  family: '家人',
};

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
  0x3b6e8c, 0xc96b4b, 0x4f8064, 0xd4a14c, 0x7c628a,
  0x6b8899, 0xb55d69, 0x5e6e58, 0x4a5568, 0xc28f68,
];

export const HAIR_COLORS = [0x352b26, 0x5c4230, 0x2a2625, 0x805a3a, 0x473832];
