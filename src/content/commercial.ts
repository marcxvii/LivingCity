/**
 * Pure data catalog & helpers for commercial blueprints, storefront themes,
 * and outdoor patio seating (`02-08`).
 * Zero DOM/Three.js dependencies so Worker, Renderer, UI, and Vitest share one source of truth.
 */
import type { BuildingDefId } from './buildings';

export type CommercialThemeId =
  | 'cafe_bistro'
  | 'book_nook'
  | 'bakery_warm'
  | 'florist_garden'
  | 'market_corner';

export type CommercialHoursMode = 'all_day' | 'morning_cafe' | 'evening_bistro';

export interface CommercialDesign {
  version: 1;
  theme: CommercialThemeId;
  signText: string;
  awningColor: string;
  facadeColor: string;
  accentColor: string;
  /** Number of visible outdoor patio seats (2, 4, 6, or 8). Drives real customer capacity bonus. */
  outdoorSeats: number;
  openHoursMode: CommercialHoursMode;
}

export interface CommercialBlueprint {
  id: string;
  name: string;
  version: number;
  schemaVersion: 1;
  baseDefId: CommercialCustomizableDefId;
  design: CommercialDesign;
  themeLabel: string;
  outdoorSeats: number;
  extraCapacity: number;
  materialCost: number;
  thumbnailDataUrl: string;
  createdAt: number;
  updatedAt: number;
}

export type CommercialCustomizableDefId =
  | 'shop_convenience'
  | 'shop_cafe'
  | 'shop_bookstore'
  | 'shop_restaurant'
  | 'shop_supermarket'
  | 'mixed_shophouse';

export const COMMERCIAL_CUSTOMIZABLE_IDS: ReadonlySet<BuildingDefId> = new Set<BuildingDefId>([
  'shop_convenience',
  'shop_cafe',
  'shop_bookstore',
  'shop_restaurant',
  'shop_supermarket',
  'mixed_shophouse',
]);

export function isCommercialCustomizable(defId: BuildingDefId): defId is CommercialCustomizableDefId {
  return COMMERCIAL_CUSTOMIZABLE_IDS.has(defId);
}

export interface CommercialThemePreset {
  id: CommercialThemeId;
  name: string;
  desc: string;
  defaultSign: string;
  awningColor: string;
  facadeColor: string;
  accentColor: string;
  openHoursMode: CommercialHoursMode;
  recommendedSeats: number;
}

export const COMMERCIAL_THEMES: ReadonlyArray<CommercialThemePreset> = [
  {
    id: 'cafe_bistro',
    name: '晨光咖啡',
    desc: '鼠尾草遮阳棚与原木圆桌，晨间与午后聚会人气高',
    defaultSign: '晴岚咖啡',
    awningColor: '#2c7a6b',
    facadeColor: '#f3ead9',
    accentColor: '#c98a55',
    openHoursMode: 'morning_cafe',
    recommendedSeats: 6,
  },
  {
    id: 'book_nook',
    name: '河畔书屋',
    desc: '静谧靛蓝雨棚与阅读长椅，吸引学者与周边住户',
    defaultSign: '河畔书屋',
    awningColor: '#48627a',
    facadeColor: '#e8e2d4',
    accentColor: '#b57b52',
    openHoursMode: 'all_day',
    recommendedSeats: 4,
  },
  {
    id: 'bakery_warm',
    name: '暖炉烘焙',
    desc: '赤陶条纹雨棚与麦香橱窗，早餐高峰稳定客流',
    defaultSign: '麦香烘焙',
    awningColor: '#c46448',
    facadeColor: '#f5e7d2',
    accentColor: '#d9a452',
    openHoursMode: 'morning_cafe',
    recommendedSeats: 4,
  },
  {
    id: 'florist_garden',
    name: '花艺小馆',
    desc: '柔绿花架与藤编小椅，提升街区幸福感与街景美感',
    defaultSign: '青苔花房',
    awningColor: '#5c8c5e',
    facadeColor: '#f2ece1',
    accentColor: '#e08b7a',
    openHoursMode: 'all_day',
    recommendedSeats: 4,
  },
  {
    id: 'market_corner',
    name: '晚风小馆',
    desc: '酒红暖灯露台与双人卡座，傍晚聚餐与社交升温',
    defaultSign: '晚风小馆',
    awningColor: '#994c4c',
    facadeColor: '#efe2ce',
    accentColor: '#d6a45b',
    openHoursMode: 'evening_bistro',
    recommendedSeats: 8,
  },
];

export const COMMERCIAL_HOURS_LABELS: Record<CommercialHoursMode, string> = {
  all_day: '全天均衡营业',
  morning_cafe: '晨午咖啡高峰 (7:00–16:00)',
  evening_bistro: '晚间聚餐高峰 (16:00–23:00)',
};

export const AWNING_SWATCHES: ReadonlyArray<{ name: string; hex: string }> = [
  { name: '松霜绿', hex: '#2c7a6b' },
  { name: '赤陶红', hex: '#c46448' },
  { name: '靛蓝灰', hex: '#48627a' },
  { name: '苔藓绿', hex: '#5c8c5e' },
  { name: '暖琥珀', hex: '#b88240' },
  { name: '酒红棕', hex: '#994c4c' },
];

export const FACADE_SWATCHES: ReadonlyArray<{ name: string; hex: string }> = [
  { name: '暖白灰泥', hex: '#f3ead9' },
  { name: '奶油麦黄', hex: '#f5e7d2' },
  { name: '浅砂岩', hex: '#e8e2d4' },
  { name: '淡鼠尾草', hex: '#dde4d5' },
  { name: '粉陶白', hex: '#f0dfd7' },
];

export const SEAT_OPTIONS = [2, 4, 6, 8] as const;

export function getThemePreset(theme: CommercialThemeId): CommercialThemePreset {
  return COMMERCIAL_THEMES.find((t) => t.id === theme) ?? COMMERCIAL_THEMES[0]!;
}

export function getDefaultCommercialDesign(defId: BuildingDefId): CommercialDesign {
  switch (defId) {
    case 'shop_bookstore':
      return {
        version: 1,
        theme: 'book_nook',
        signText: '河畔书屋',
        awningColor: '#48627a',
        facadeColor: '#e8e2d4',
        accentColor: '#b57b52',
        outdoorSeats: 4,
        openHoursMode: 'all_day',
      };
    case 'shop_restaurant':
      return {
        version: 1,
        theme: 'market_corner',
        signText: '晚风小馆',
        awningColor: '#994c4c',
        facadeColor: '#efe2ce',
        accentColor: '#d6a45b',
        outdoorSeats: 8,
        openHoursMode: 'evening_bistro',
      };
    case 'shop_convenience':
    case 'shop_supermarket':
      return {
        version: 1,
        theme: 'bakery_warm',
        signText: defId === 'shop_supermarket' ? '街区鲜市' : '晨光便利',
        awningColor: '#c46448',
        facadeColor: '#f5e7d2',
        accentColor: '#d9a452',
        outdoorSeats: 2,
        openHoursMode: 'all_day',
      };
    case 'mixed_shophouse':
      return {
        version: 1,
        theme: 'cafe_bistro',
        signText: '街角混合楼',
        awningColor: '#2c7a6b',
        facadeColor: '#f3ead9',
        accentColor: '#c98a55',
        outdoorSeats: 6,
        openHoursMode: 'all_day',
      };
    case 'shop_cafe':
    default:
      return {
        version: 1,
        theme: 'cafe_bistro',
        signText: '晴岚咖啡',
        awningColor: '#2c7a6b',
        facadeColor: '#f3ead9',
        accentColor: '#c98a55',
        outdoorSeats: 6,
        openHoursMode: 'morning_cafe',
      };
  }
}

export function normalizeCommercialDesign(input?: Partial<CommercialDesign>, defId: BuildingDefId = 'shop_cafe'): CommercialDesign {
  const base = getDefaultCommercialDesign(defId);
  if (!input) return base;
  const theme = COMMERCIAL_THEMES.some((t) => t.id === input.theme) ? (input.theme as CommercialThemeId) : base.theme;
  const rawSeats = Number(input.outdoorSeats ?? base.outdoorSeats);
  const clampedSeats = Number.isFinite(rawSeats)
    ? Math.max(2, Math.min(8, Math.round(rawSeats / 2) * 2))
    : base.outdoorSeats;
  const openHoursMode: CommercialHoursMode =
    input.openHoursMode === 'morning_cafe' ||
    input.openHoursMode === 'evening_bistro' ||
    input.openHoursMode === 'all_day'
      ? input.openHoursMode
      : base.openHoursMode;
  const signText = (typeof input.signText === 'string' && input.signText.trim().length > 0)
    ? input.signText.trim().slice(0, 14)
    : base.signText;
  return {
    version: 1,
    theme,
    signText,
    awningColor: typeof input.awningColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.awningColor) ? input.awningColor : base.awningColor,
    facadeColor: typeof input.facadeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.facadeColor) ? input.facadeColor : base.facadeColor,
    accentColor: typeof input.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.accentColor) ? input.accentColor : base.accentColor,
    outdoorSeats: clampedSeats,
    openHoursMode,
  };
}

/** Extra daily customer capacity earned from outdoor patio seating above the baseline 2 seats. */
export function getCommercialExtraCustomerCap(design?: CommercialDesign): number {
  if (!design) return 0;
  return Math.max(0, (design.outdoorSeats - 2) * 2);
}

/** Incremental decoration / patio seating cost relative to default 2-seat storefront. */
export function computeCommercialDecorCost(design?: CommercialDesign): number {
  if (!design) return 0;
  const seatDelta = Math.max(0, design.outdoorSeats - 2);
  return Math.round(seatDelta * 24);
}

/** Deterministic SVG storefront thumbnail for commercial blueprints (no DOM/Canvas needed). */
export function generateCommercialBlueprintSvg(design: CommercialDesign, isMixedUse: boolean): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tablesCount = Math.max(1, Math.min(4, Math.round(design.outdoorSeats / 2)));
  const tables: string[] = [];
  for (let i = 0; i < tablesCount; i++) {
    const x = 36 + i * (148 / Math.max(1, tablesCount - 1 || 1));
    const tx = tablesCount === 1 ? 110 : x;
    tables.push(`<circle cx="${tx.toFixed(1)}" cy="108" r="7" fill="${design.awningColor}" opacity="0.9"/><circle cx="${(tx - 9).toFixed(1)}" cy="108" r="2.6" fill="#6b503b"/><circle cx="${(tx + 9).toFixed(1)}" cy="108" r="2.6" fill="#6b503b"/>`);
  }
  const upperBlock = isMixedUse
    ? `<rect x="28" y="22" width="164" height="36" rx="2" fill="${design.facadeColor}" stroke="#c2b39b" stroke-width="1.5"/>
       <rect x="44" y="31" width="22" height="18" rx="2" fill="#89a8b8" stroke="#6c5846" stroke-width="1.2"/>
       <rect x="99" y="31" width="22" height="18" rx="2" fill="#89a8b8" stroke="#6c5846" stroke-width="1.2"/>
       <rect x="154" y="31" width="22" height="18" rx="2" fill="#89a8b8" stroke="#6c5846" stroke-width="1.2"/>
       <polygon points="18,24 34,11 186,11 202,24" fill="#bc6447" stroke="#8e4730" stroke-width="1.2"/>`
    : `<rect x="24" y="38" width="172" height="10" rx="2" fill="${design.accentColor}"/>`;
  const shopTop = isMixedUse ? 58 : 48;
  const shopH = 92 - shopTop;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 128">
    <rect width="220" height="128" fill="#f3eee3"/>
    <rect x="16" y="92" width="188" height="28" rx="4" fill="#dfd5c1"/>
    ${upperBlock}
    <rect x="28" y="${shopTop}" width="164" height="${shopH}" fill="${design.facadeColor}" stroke="#bfb097" stroke-width="1.5"/>
    <rect x="40" y="${shopTop + 14}" width="64" height="${Math.max(12, shopH - 16)}" rx="2" fill="#f9e3ad" stroke="#80654a" stroke-width="1.2"/>
    <rect x="118" y="${shopTop + 14}" width="62" height="${Math.max(12, shopH - 16)}" rx="2" fill="#f9e3ad" stroke="#80654a" stroke-width="1.2"/>
    <path d="M26 ${shopTop + 6} L194 ${shopTop + 6} L198 ${shopTop + 17} L22 ${shopTop + 17} Z" fill="${design.awningColor}"/>
    <rect x="64" y="${shopTop - 2}" width="92" height="11" rx="2" fill="#3a2f27"/>
    <text x="110" y="${shopTop + 6.5}" font-family="sans-serif" font-size="7.5" fill="#f8ecd4" text-anchor="middle">${esc(design.signText)}</text>
    ${tables.join('')}
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Multiplier for customer preference based on time-of-day and shop operating mode. */
export function getCommercialHoursAffinity(mode: CommercialHoursMode, hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (mode === 'morning_cafe') {
    if (h >= 7 && h < 15) return 1.35;
    if (h >= 19 || h < 6) return 0.72;
    return 1.0;
  }
  if (mode === 'evening_bistro') {
    if (h >= 16 && h < 23) return 1.45;
    if (h >= 6 && h < 11) return 0.7;
    return 1.0;
  }
  return 1.0;
}
