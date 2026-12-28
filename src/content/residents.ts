import { nextRandom, pickOne } from '../simulation/rng';

export type PersonalityId = 'diligent' | 'social' | 'foodie' | 'thrifty' | 'scholar' | 'romantic';
export type ResidentNationality = 'cn' | 'en' | 'jp';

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

export const NATIONALITY_LABELS: Record<ResidentNationality, string> = {
  cn: '中国',
  en: '欧美',
  jp: '日本',
};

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

// Realistic everyday multinational name pools (Chinese, Western English, Japanese).
export const FAMILY_NAMES = [
  '张', '王', '李', '刘', '陈', '杨', '赵', '黄', '周', '吴',
  '徐', '孙', '胡', '郭', '何', '林', '罗', '郑', '梁', '宋',
  '谢', '唐', '韩', '冯', '程',
];

export const GIVEN_NAMES_CN_MALE = [
  '明远', '建宇', '俊杰', '浩然', '志强', '子豪', '宇航', '博文',
  '启航', '晨曦', '铭泽', '致远', '文博', '思远', '嘉辉', '正阳',
];

export const GIVEN_NAMES_CN_FEMALE = [
  '嘉敏', '晓琳', '诗涵', '雅婷', '婉清', '可欣', '静怡', '雨晴',
  '佳琪', '文静', '舒雅', '语彤', '欣悦', '若楠', '思琪', '安然',
];

/** Legacy flat Chinese given-name export kept for compatibility. */
export const GIVEN_NAMES = [...GIVEN_NAMES_CN_MALE, ...GIVEN_NAMES_CN_FEMALE];

export const FAMILY_NAMES_EN = [
  'Miller', 'Bennett', 'Brooks', 'Carter', 'Foster', 'Parker', 'Hayes', 'Reed',
  'Morgan', 'Collins', 'Cooper', 'Turner', 'Sullivan', 'Ward', 'Gray', 'Walker',
  'Price', 'Hughes', 'Bailey', 'Russell',
];

export const GIVEN_NAMES_EN_MALE = [
  'Daniel', 'Thomas', 'Oliver', 'Lucas', 'Nathan', 'Henry', 'Owen', 'Noah',
  'Liam', 'Jack', 'Leo', 'Sam', 'Ethan', 'Arthur', 'David', 'Peter',
];

export const GIVEN_NAMES_EN_FEMALE = [
  'Claire', 'Hannah', 'Emma', 'Nora', 'Sophie', 'Maya', 'Alice', 'Grace',
  'Emily', 'Chloe', 'Lucy', 'Ella', 'Sarah', 'Clara', 'Rachel', 'Olivia',
];

export const FAMILY_NAMES_JP = [
  '佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村',
  '小林', '加藤', '吉田', '山田', '佐々木', '山口', '松本', '井上',
];

export const GIVEN_NAMES_JP_MALE = [
  '蓮', '陽翔', '悠真', '湊', '蒼', '健太', '拓海', '大輝',
  '翔太', '陸', '樹', '誠', '駿', '航平', '優太', '直樹',
];

export const GIVEN_NAMES_JP_FEMALE = [
  '結衣', '陽菜', '葵', '凛', '美咲', 'さくら', '芽依', '結菜',
  '七海', '真央', '莉子', '琴音', '杏奈', '楓', '遥', '千尋',
];

export function inferNationalityFromName(name: string): ResidentNationality {
  const trimmed = name.trim();
  if (/^[A-Za-z][A-Za-z'’.\-\s]*$/.test(trimmed)) return 'en';
  if (/[\u3040-\u30ff]/.test(trimmed)) return 'jp';
  if (trimmed.includes(' ')) {
    const parts = trimmed.split(/\s+/);
    if (parts[0] && FAMILY_NAMES_JP.includes(parts[0])) return 'jp';
  }
  return 'cn';
}

export function extractFamilyName(resident: {
  name: string;
  nationality?: ResidentNationality;
  familyName?: string;
}): string {
  if (resident.familyName) return resident.familyName;
  const trimmed = resident.name.trim();
  const nat = resident.nationality ?? inferNationalityFromName(trimmed);
  if (nat === 'en') {
    const parts = trimmed.split(/\s+/);
    return parts[parts.length - 1] || trimmed;
  }
  if (nat === 'jp') {
    const parts = trimmed.split(/\s+/);
    return parts[0] || trimmed;
  }
  return trimmed.slice(0, 1);
}

export function formatFamilyLabel(resident: {
  name: string;
  nationality?: ResidentNationality;
  familyName?: string;
}): string {
  return `${extractFamilyName(resident)}家`;
}

export function pickMultinationalIdentity(
  rng: { seed: number },
  gender: 'male' | 'female',
  parent?: { name: string; nationality?: ResidentNationality; familyName?: string },
): { nationality: ResidentNationality; familyName: string; fullName: string } {
  const nationality: ResidentNationality = parent
    ? (parent.nationality ?? inferNationalityFromName(parent.name))
    : (() => {
        const roll = nextRandom(rng);
        if (roll < 0.45) return 'cn';
        if (roll < 0.75) return 'en';
        return 'jp';
      })();

  if (nationality === 'en') {
    const familyName = parent ? extractFamilyName(parent) : pickOne(rng, FAMILY_NAMES_EN);
    const given = pickOne(rng, gender === 'female' ? GIVEN_NAMES_EN_FEMALE : GIVEN_NAMES_EN_MALE);
    return { nationality, familyName, fullName: `${given} ${familyName}` };
  }
  if (nationality === 'jp') {
    const familyName = parent ? extractFamilyName(parent) : pickOne(rng, FAMILY_NAMES_JP);
    const given = pickOne(rng, gender === 'female' ? GIVEN_NAMES_JP_FEMALE : GIVEN_NAMES_JP_MALE);
    return { nationality, familyName, fullName: `${familyName} ${given}` };
  }
  const familyName = parent ? extractFamilyName(parent) : pickOne(rng, FAMILY_NAMES);
  const given = pickOne(rng, gender === 'female' ? GIVEN_NAMES_CN_FEMALE : GIVEN_NAMES_CN_MALE);
  return { nationality, familyName, fullName: `${familyName}${given}` };
}

export const OUTFIT_PALETTES = [
  0x3b6e8c, 0xc96b4b, 0x4f8064, 0xd4a14c, 0x7c628a,
  0x6b8899, 0xb55d69, 0x5e6e58, 0x4a5568, 0xc28f68,
];

export const HAIR_COLORS = [0x352b26, 0x5c4230, 0x2a2625, 0x805a3a, 0x473832];
