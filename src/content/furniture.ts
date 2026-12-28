/**
 * Pure data catalog for editable residential houses (`02-02`):
 * roof styles, exterior/interior wall & floor materials, and furniture items.
 * Zero DOM/Three.js dependencies so Worker, Renderer, and Vitest share one source of truth.
 */

export type RoofStyle = 'gable' | 'hip' | 'flat' | 'mansard' | 'asymmetric';

export type PorchStyle = 'awning' | 'gabled' | 'pergola' | 'stoop' | 'arched';
export type YardStyle = 'meadow' | 'courtyard_stone' | 'hedge_garden' | 'timber_terrace';

export type WallMaterialId = 'stucco_cream' | 'stucco_sage' | 'brick_warm' | 'stone_sand' | 'timber_white';
export type RoofMaterialId = 'terracotta' | 'slate_blue' | 'cedar_brown' | 'sage_metal';
export type FloorMaterialId = 'oak_wood' | 'warm_tile' | 'terracotta_tile' | 'marble_light' | 'soft_carpet';
export type InteriorWallMaterialId = 'plaster_warm' | 'wallpaper_sage' | 'wallpaper_cream' | 'wainscot_blue' | 'plaster_blush';

export interface MaterialSwatch<T extends string = string> {
  id: T;
  name: string;
  color: string;
  roughness: number;
  accentColor?: string;
}

export const ROOF_STYLES: ReadonlyArray<{ id: RoofStyle; name: string; desc: string }> = [
  { id: 'gable', name: '人字坡顶', desc: '双坡古典瓦顶' },
  { id: 'hip', name: '四坡屋顶', desc: '稳重四面坡顶' },
  { id: 'flat', name: '现代平顶', desc: '现代简洁平顶' },
  { id: 'mansard', name: '法式折坡', desc: '法式双折坡顶' },
  { id: 'asymmetric', name: '不对称斜顶', desc: '偏心脊线与采光高窗' },
];

export const PORCH_STYLES: ReadonlyArray<{ id: PorchStyle; name: string; desc: string }> = [
  { id: 'awning', name: '法式遮阳雨棚', desc: '条纹雨棚与暖光壁灯' },
  { id: 'gabled', name: '双坡山花门廊', desc: '陶瓦山花门廊与石柱' },
  { id: 'pergola', name: '花藤木廊架', desc: '花藤木梁与陶盆绿植' },
  { id: 'stoop', name: '古典石阶门廊', desc: '石阶平台与铁艺扶手' },
  { id: 'arched', name: '弧形门廊', desc: '拱券门楣与弧顶雨棚' },
];

export const YARD_STYLES: ReadonlyArray<{ id: YardStyle; name: string; desc: string }> = [
  { id: 'meadow', name: '花境草坪', desc: '花径、木栅栏与邮筒' },
  { id: 'courtyard_stone', name: '石砖前庭', desc: '石砖铺地与橄榄盆栽' },
  { id: 'hedge_garden', name: '黄杨花篱', desc: '花篱拱门与绣球长椅' },
  { id: 'timber_terrace', name: '防腐木露台', desc: '木平台、花箱与户外椅' },
];

export const EXTERIOR_WALL_MATERIALS: ReadonlyArray<MaterialSwatch<WallMaterialId>> = [
  { id: 'stucco_cream', name: '暖白灰泥', color: '#f1e8d6', roughness: 0.86 },
  { id: 'stucco_sage', name: '鼠尾草粉墙', color: '#cfd9c6', roughness: 0.86 },
  { id: 'brick_warm', name: '赤陶红砖', color: '#c48367', roughness: 0.9 },
  { id: 'stone_sand', name: '砂岩条石', color: '#d9cbb3', roughness: 0.88 },
  { id: 'timber_white', name: '雪白护墙板', color: '#f4f0e7', roughness: 0.78 },
];

export const ROOF_MATERIALS: ReadonlyArray<MaterialSwatch<RoofMaterialId>> = [
  { id: 'terracotta', name: '陶土红瓦', color: '#be6446', roughness: 0.72 },
  { id: 'slate_blue', name: '青灰石板', color: '#56697a', roughness: 0.68 },
  { id: 'cedar_brown', name: '雪松木瓦', color: '#876348', roughness: 0.8 },
  { id: 'sage_metal', name: '苔绿彩钢', color: '#4f7a6c', roughness: 0.45 },
];

export const FLOOR_MATERIALS: ReadonlyArray<MaterialSwatch<FloorMaterialId>> = [
  { id: 'oak_wood', name: '温润橡木', color: '#c9a47a', roughness: 0.52, accentColor: '#b38b5f' },
  { id: 'warm_tile', name: '米白地砖', color: '#e6dccb', roughness: 0.42, accentColor: '#d3c5ae' },
  { id: 'terracotta_tile', name: '赤陶方砖', color: '#c97c5b', roughness: 0.65, accentColor: '#ad6346' },
  { id: 'marble_light', name: '浅纹大理石', color: '#ece9e2', roughness: 0.25, accentColor: '#d3cfc7' },
  { id: 'soft_carpet', name: '柔绒地毯', color: '#d8d0c1', roughness: 0.95, accentColor: '#c4b9a6' },
];

export const INTERIOR_WALL_MATERIALS: ReadonlyArray<MaterialSwatch<InteriorWallMaterialId>> = [
  { id: 'plaster_warm', name: '奶油灰泥', color: '#f5efe4', roughness: 0.88 },
  { id: 'wallpaper_sage', name: '薄荷绿壁纸', color: '#d5e2d5', roughness: 0.9 },
  { id: 'wallpaper_cream', name: '条纹米黄纸', color: '#efe1c6', roughness: 0.9 },
  { id: 'wainscot_blue', name: '海雾蓝护墙', color: '#c8d6df', roughness: 0.82 },
  { id: 'plaster_blush', name: '柔粉灰泥', color: '#efd8d1', roughness: 0.88 },
];

export type FurnitureCategory = 'bedroom' | 'living' | 'dining' | 'study' | 'decor' | 'tabletop';

export type FurnitureDefId =
  | 'bed_double'
  | 'bed_single'
  | 'wardrobe'
  | 'nightstand'
  | 'chair'
  | 'sofa'
  | 'coffee_table'
  | 'tv_stand'
  | 'floor_lamp'
  | 'rug'
  | 'plant'
  | 'dining_table'
  | 'kitchen_counter'
  | 'desk'
  | 'bookshelf'
  | 'bathtub'
  | 'painting'
  | 'prop_vase'
  | 'prop_books'
  | 'prop_mug_set'
  | 'prop_table_lamp'
  | 'prop_candle'
  | 'prop_succulent'
  | 'prop_photo_frame'
  | 'prop_fruit_bowl';

export interface FurnitureDef {
  id: FurnitureDefId;
  name: string;
  category: FurnitureCategory;
  widthM: number;
  depthM: number;
  heightM: number;
  cost: number;
  comfortBonus: number;
  /** Number of resident beds this piece provides (drives real housing capacity!). */
  beds: number;
  /** Walkable items (rugs) do not block indoor navigation or doorway clearance. */
  walkable: boolean;
  /** Wall-mounted items (paintings) hang at eye height and do not block floor walking. */
  wallMounted: boolean;
  primaryColor: string;
  accentColor: string;
  /** Tabletop prop that mounts on a host surface (`02-21`). */
  surfaceProp?: boolean;
  /** Furniture that provides a tabletop surface for props (`02-21`). */
  surfaceHost?: boolean;
  /** Furniture that intelligently snaps and turns against walls (`02-21`). */
  wallAlign?: boolean;
}

export const FURNITURE_CATEGORIES: ReadonlyArray<{ id: FurnitureCategory; label: string }> = [
  { id: 'bedroom', label: '卧室' },
  { id: 'living', label: '客厅' },
  { id: 'dining', label: '餐厨' },
  { id: 'study', label: '书房/卫浴' },
  { id: 'decor', label: '软装装饰' },
  { id: 'tabletop', label: '桌面小物' },
];

export const FURNITURE_DEFS: Record<FurnitureDefId, FurnitureDef> = {
  bed_double: {
    id: 'bed_double', name: '双人床', category: 'bedroom',
    widthM: 1.8, depthM: 2.0, heightM: 0.85, cost: 120, comfortBonus: 8, beds: 2,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#f2ece1', accentColor: '#7c968d',
  },
  bed_single: {
    id: 'bed_single', name: '单人床', category: 'bedroom',
    widthM: 1.0, depthM: 1.9, heightM: 0.8, cost: 70, comfortBonus: 5, beds: 1,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#f2ece1', accentColor: '#d99a74',
  },
  wardrobe: {
    id: 'wardrobe', name: '实木衣柜', category: 'bedroom',
    widthM: 1.4, depthM: 0.6, heightM: 2.05, cost: 90, comfortBonus: 4, beds: 0,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#a87d56', accentColor: '#e2c99d',
  },
  nightstand: {
    id: 'nightstand', name: '床头柜台灯', category: 'bedroom',
    widthM: 0.5, depthM: 0.45, heightM: 0.65, cost: 30, comfortBonus: 2, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, wallAlign: true, primaryColor: '#b98d64', accentColor: '#f9e3a8',
  },
  chair: {
    id: 'chair', name: '窗边扶手椅', category: 'living',
    widthM: 0.78, depthM: 0.76, heightM: 0.88, cost: 55, comfortBonus: 3, beds: 0,
    walkable: false, wallMounted: false, primaryColor: '#94b4ae', accentColor: '#efdbb8',
  },
  sofa: {
    id: 'sofa', name: '三人布艺沙发', category: 'living',
    widthM: 2.1, depthM: 0.9, heightM: 0.82, cost: 110, comfortBonus: 7, beds: 0,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#d8ceb9', accentColor: '#c97c5b',
  },
  coffee_table: {
    id: 'coffee_table', name: '原木茶几', category: 'living',
    widthM: 1.1, depthM: 0.6, heightM: 0.42, cost: 45, comfortBonus: 3, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, primaryColor: '#b08458', accentColor: '#ede6d8',
  },
  tv_stand: {
    id: 'tv_stand', name: '电视柜', category: 'living',
    widthM: 1.6, depthM: 0.45, heightM: 1.05, cost: 85, comfortBonus: 5, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, wallAlign: true, primaryColor: '#9c7350', accentColor: '#2a3038',
  },
  floor_lamp: {
    id: 'floor_lamp', name: '暖光落地灯', category: 'living',
    widthM: 0.45, depthM: 0.45, heightM: 1.65, cost: 40, comfortBonus: 3, beds: 0,
    walkable: false, wallMounted: false, primaryColor: '#d8be89', accentColor: '#fff1cc',
  },
  rug: {
    id: 'rug', name: '编织地毯', category: 'decor',
    widthM: 2.4, depthM: 1.7, heightM: 0.04, cost: 35, comfortBonus: 3, beds: 0,
    walkable: true, wallMounted: false, primaryColor: '#e0d2ba', accentColor: '#b96d53',
  },
  plant: {
    id: 'plant', name: '琴叶榕盆栽', category: 'decor',
    widthM: 0.55, depthM: 0.55, heightM: 1.25, cost: 28, comfortBonus: 3, beds: 0,
    walkable: false, wallMounted: false, primaryColor: '#5d8b53', accentColor: '#c47b59',
  },
  dining_table: {
    id: 'dining_table', name: '四人餐桌椅', category: 'dining',
    widthM: 1.6, depthM: 1.1, heightM: 0.78, cost: 95, comfortBonus: 5, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, primaryColor: '#b2885c', accentColor: '#e9e1d2',
  },
  kitchen_counter: {
    id: 'kitchen_counter', name: '厨房橱柜台', category: 'dining',
    widthM: 2.0, depthM: 0.65, heightM: 0.92, cost: 130, comfortBonus: 6, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, wallAlign: true, primaryColor: '#e8e2d6', accentColor: '#6d8a7e',
  },
  desk: {
    id: 'desk', name: '书桌与座椅', category: 'study',
    widthM: 1.2, depthM: 0.65, heightM: 0.78, cost: 65, comfortBonus: 4, beds: 0,
    walkable: false, wallMounted: false, surfaceHost: true, wallAlign: true, primaryColor: '#a67f58', accentColor: '#5e738c',
  },
  bookshelf: {
    id: 'bookshelf', name: '满墙书架', category: 'study',
    widthM: 1.2, depthM: 0.38, heightM: 1.95, cost: 75, comfortBonus: 5, beds: 0,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#9b724b', accentColor: '#c96b4b',
  },
  bathtub: {
    id: 'bathtub', name: '独立浴缸', category: 'study',
    widthM: 1.6, depthM: 0.78, heightM: 0.62, cost: 115, comfortBonus: 6, beds: 0,
    walkable: false, wallMounted: false, wallAlign: true, primaryColor: '#f6f5f2', accentColor: '#c6d6de',
  },
  painting: {
    id: 'painting', name: '风景挂画', category: 'decor',
    widthM: 0.95, depthM: 0.1, heightM: 0.7, cost: 25, comfortBonus: 2, beds: 0,
    walkable: true, wallMounted: true, primaryColor: '#8d6e4c', accentColor: '#7da5b8',
  },
  prop_vase: {
    id: 'prop_vase', name: '青瓷花瓶', category: 'tabletop',
    widthM: 0.18, depthM: 0.18, heightM: 0.34, cost: 12, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#e6dccb', accentColor: '#6f9a72',
  },
  prop_books: {
    id: 'prop_books', name: '精装书堆', category: 'tabletop',
    widthM: 0.28, depthM: 0.22, heightM: 0.16, cost: 10, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#8c5a46', accentColor: '#e6dccb',
  },
  prop_mug_set: {
    id: 'prop_mug_set', name: '托盘咖啡杯', category: 'tabletop',
    widthM: 0.26, depthM: 0.2, heightM: 0.14, cost: 9, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#f2ece1', accentColor: '#b38458',
  },
  prop_table_lamp: {
    id: 'prop_table_lamp', name: '暖光小台灯', category: 'tabletop',
    widthM: 0.24, depthM: 0.24, heightM: 0.42, cost: 16, comfortBonus: 2, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#f6e3b4', accentColor: '#d6b468',
  },
  prop_candle: {
    id: 'prop_candle', name: '香氛玻璃烛', category: 'tabletop',
    widthM: 0.12, depthM: 0.12, heightM: 0.2, cost: 8, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#f0e6d2', accentColor: '#e8a252',
  },
  prop_succulent: {
    id: 'prop_succulent', name: '陶盆多肉', category: 'tabletop',
    widthM: 0.16, depthM: 0.16, heightM: 0.2, cost: 9, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#7fa886', accentColor: '#c47a5e',
  },
  prop_photo_frame: {
    id: 'prop_photo_frame', name: '胡桃木相框', category: 'tabletop',
    widthM: 0.2, depthM: 0.06, heightM: 0.24, cost: 8, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#8b6242', accentColor: '#d8cbb8',
  },
  prop_fruit_bowl: {
    id: 'prop_fruit_bowl', name: '陶瓷果盘', category: 'tabletop',
    widthM: 0.26, depthM: 0.26, heightM: 0.14, cost: 11, comfortBonus: 1, beds: 0,
    walkable: true, wallMounted: false, surfaceProp: true, primaryColor: '#f2ece1', accentColor: '#e89a4a',
  },
};export const FURNITURE_LIST: FurnitureDef[] = Object.values(FURNITURE_DEFS);

export function getSwatchById<T extends string>(
  list: ReadonlyArray<MaterialSwatch<T>>,
  id: T,
): MaterialSwatch<T> {
  return list.find((s) => s.id === id) ?? list[0]!;
}
