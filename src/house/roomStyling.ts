import {
  FLOOR_MATERIALS,
  FURNITURE_DEFS,
  FURNITURE_LIST,
  INTERIOR_WALL_MATERIALS,
  type FloorMaterialId,
  type FurnitureDef,
  type FurnitureDefId,
  type InteriorWallMaterialId,
} from '../content/furniture';
import { getHouseFootprint } from './houseFootprint';
import { getUpperFloorPolygon } from './houseLevels';
import {
  HOUSE_LIMITS,
  type FurnitureItem,
  type HouseDesign,
} from './houseTypes';

export type WallFaceKey = string;

export interface FurnitureColorSwatch {
  id: string;
  name: string;
  hex: string;
  accentHint?: string;
}

export interface RoomMoodPreset {
  id: string;
  name: string;
  desc: string;
  swatchHex: string;
  exteriorWallMat?: never;
  interiorWallMat: InteriorWallMaterialId;
  accentWallMat: InteriorWallMaterialId;
  floorMat: FloorMaterialId;
  furnitureTints: Partial<Record<FurnitureDefId, string>>;
}

export interface TabletopSurfaceDef {
  defId: FurnitureDefId;
  topY: number;
  widthM: number;
  depthM: number;
  insetM: number;
  maxSlots: number;
  preferredSlots: ReadonlyArray<{ x: number; z: number }>;
}

export interface ResolvedPropPose {
  x: number;
  y: number;
  z: number;
  rotDeg: number;
  hostId: string | null;
  clampedOffX: number;
  clampedOffZ: number;
}

export interface SmartSnapResult {
  x: number;
  z: number;
  rotDeg: number;
  snappedToWall: boolean;
  snappedToNeighbor: boolean;
  guideLabel?: string;
  wallFaceKey?: WallFaceKey;
}

export interface ParsedWallFaceKey {
  scope: 'ext' | 'int';
  floor: 1 | 2;
  edgeIndex?: number;
  wallId?: string;
  side?: 'pos' | 'neg';
}

export const FURNITURE_SWATCH_PALETTES: ReadonlyArray<FurnitureColorSwatch> = [
  { id: 'warm_ivory', name: '暖白米亚', hex: '#f2ece1', accentHint: '#d8cbb8' },
  { id: 'sage_mist', name: '鼠尾草绿', hex: '#9ab09e', accentHint: '#dfe8dc' },
  { id: 'terracotta_clay', name: '陶土赤褐', hex: '#c47a5e', accentHint: '#f0d8c9' },
  { id: 'sea_fog', name: '海雾蓝灰', hex: '#89a3b2', accentHint: '#e3edf1' },
  { id: 'honey_walnut', name: '浅胡桃木', hex: '#b38458', accentHint: '#ead7bd' },
  { id: 'charcoal_linen', name: '炭灰亚麻', hex: '#5c5f63', accentHint: '#c8c9c6' },
  { id: 'butter_cream', name: '奶油鹅黄', hex: '#e8d49c', accentHint: '#fbf5df' },
  { id: 'vintage_moss', name: '复古墨绿', hex: '#506b5c', accentHint: '#d7e0d4' },
];

interface MaterialLike {
  id: string;
  name?: string;
}

function chooseInteriorMaterial(
  preferredIds: ReadonlyArray<string>,
  keywords: ReadonlyArray<string>,
  fallbackIndex: number,
): InteriorWallMaterialId {
  const materials = INTERIOR_WALL_MATERIALS as ReadonlyArray<MaterialLike>;
  for (const id of preferredIds) {
    const found = materials.find((item) => item.id === id);
    if (found) return found.id as InteriorWallMaterialId;
  }
  const lowered = keywords.map((word) => word.toLowerCase());
  const byKeyword = materials.find((item) => {
    const haystack = `${item.id} ${item.name ?? ''}`.toLowerCase();
    return lowered.some((word) => haystack.includes(word));
  });
  if (byKeyword) return byKeyword.id as InteriorWallMaterialId;
  const fallback = materials[fallbackIndex] ?? materials[0];
  return (fallback?.id ?? 'warm_white') as InteriorWallMaterialId;
}

function chooseFloorMaterial(
  preferredIds: ReadonlyArray<string>,
  keywords: ReadonlyArray<string>,
  fallbackIndex: number,
): FloorMaterialId {
  const materials = FLOOR_MATERIALS as ReadonlyArray<MaterialLike>;
  for (const id of preferredIds) {
    const found = materials.find((item) => item.id === id);
    if (found) return found.id as FloorMaterialId;
  }
  const lowered = keywords.map((word) => word.toLowerCase());
  const byKeyword = materials.find((item) => {
    const haystack = `${item.id} ${item.name ?? ''}`.toLowerCase();
    return lowered.some((word) => haystack.includes(word));
  });
  if (byKeyword) return byKeyword.id as FloorMaterialId;
  const fallback = materials[fallbackIndex] ?? materials[0];
  return (fallback?.id ?? 'oak') as FloorMaterialId;
}

const warmInterior = chooseInteriorMaterial(
  ['plaster_warm', 'warm_white', 'cream_white', 'milk_white', 'warm_ivory'],
  ['暖白', '奶白', '米白', 'cream', 'ivory'],
  0,
);
const creamAccent = chooseInteriorMaterial(
  ['cream_beige', 'warm_beige', 'latte', 'oat'],
  ['米', '燕麦', '拿铁', 'beige', 'oat'],
  1,
);
const sageInterior = chooseInteriorMaterial(
  ['sage', 'sage_green', 'moss_green', 'moss'],
  ['鼠尾草', '苔绿', 'sage', 'moss'],
  1,
);
const forestAccent = chooseInteriorMaterial(
  ['forest_green', 'vintage_green', 'moss', 'sage_green'],
  ['墨绿', '森林', '苔绿', 'forest'],
  2,
);
const azureInterior = chooseInteriorMaterial(
  ['azure_white', 'white', 'warm_white', 'milk_white'],
  ['白', '白', 'white'],
  0,
);
const azureAccent = chooseInteriorMaterial(
  ['mediterranean_blue', 'sea_blue', 'azure', 'blue'],
  ['蔚蓝', '海蓝', '蓝', 'blue', 'azure'],
  3,
);
const linenInterior = chooseInteriorMaterial(
  ['linen', 'linen_beige', 'sand', 'warm_beige'],
  ['亚麻', '砂', '沙', 'linen', 'sand'],
  4,
);
const clayAccent = chooseInteriorMaterial(
  ['clay', 'terracotta', 'taupe', 'linen_beige'],
  ['陶', '褐', '灰泥', 'clay', 'taupe'],
  5,
);
const oakFloor = chooseFloorMaterial(
  ['oak', 'light_oak', 'natural_oak', 'wood_oak'],
  ['橡木', '原木', 'oak'],
  0,
);
const darkWoodFloor = chooseFloorMaterial(
  ['walnut', 'dark_oak', 'smoked_oak', 'oak'],
  ['胡桃', '深色', 'walnut'],
  1,
);
const terracottaFloor = chooseFloorMaterial(
  ['terracotta', 'tile_clay', 'clay_tile', 'oak'],
  ['陶土', '赤陶', 'terracotta'],
  2,
);
const linenFloor = chooseFloorMaterial(
  ['soft_carpet', 'light_wood', 'ash', 'light_oak', 'oak'],
  ['浅木', '白蜡', 'ash', 'oak'],
  3,
);

export const ROOM_MOOD_PRESETS: ReadonlyArray<RoomMoodPreset> = [
  {
    id: 'warm_cream_oak',
    name: '暖阳奶木',
    desc: '奶油色墙面、暖橡木地板与浅胡桃家具，明亮而松弛。',
    swatchHex: '#ead9bd',
    interiorWallMat: warmInterior,
    accentWallMat: creamAccent,
    floorMat: oakFloor,
    furnitureTints: {
      sofa: '#f2ece1',
      bed_double: '#f2ece1',
      bed_single: '#f2ece1',
      coffee_table: '#b38458',
      dining_table: '#b38458',
      desk: '#b38458',
      nightstand: '#b38458',
    },
  },
  {
    id: 'moss_forest',
    name: '苔绿森林',
    desc: '鼠尾草与复古墨绿叠搭，像把森林的安静带进房间。',
    swatchHex: '#506b5c',
    interiorWallMat: sageInterior,
    accentWallMat: forestAccent,
    floorMat: darkWoodFloor,
    furnitureTints: {
      sofa: '#9ab09e',
      bed_double: '#9ab09e',
      bed_single: '#9ab09e',
      wardrobe: '#5c5f63',
      coffee_table: '#506b5c',
      bookshelf: '#b38458',
      nightstand: '#b38458',
    },
  },
  {
    id: 'med_azure',
    name: '地中海蔚蓝',
    desc: '清爽白墙衬一抹海蓝，陶土与蓝灰布艺呼应海岸光线。',
    swatchHex: '#89a3b2',
    interiorWallMat: azureInterior,
    accentWallMat: azureAccent,
    floorMat: terracottaFloor,
    furnitureTints: {
      sofa: '#89a3b2',
      bed_double: '#89a3b2',
      bed_single: '#89a3b2',
      coffee_table: '#c47a5e',
      dining_table: '#b38458',
      nightstand: '#f2ece1',
    },
  },
  {
    id: 'wabi_linen',
    name: '侘寂亚麻',
    desc: '低饱和亚麻、灰泥与原木色，保留天然材质的肌理。',
    swatchHex: '#c8b9a4',
    interiorWallMat: linenInterior,
    accentWallMat: clayAccent,
    floorMat: linenFloor,
    furnitureTints: {
      sofa: '#e8d49c',
      bed_double: '#f2ece1',
      bed_single: '#f2ece1',
      wardrobe: '#b38458',
      coffee_table: '#b38458',
      desk: '#b38458',
      nightstand: '#b38458',
    },
  },
];

const SURFACE_HOST_FALLBACK: ReadonlySet<FurnitureDefId> = new Set<FurnitureDefId>([
  'coffee_table',
  'dining_table',
  'desk',
  'kitchen_counter',
  'tv_stand',
  'nightstand',
]);

const SURFACE_PROP_FALLBACK: ReadonlySet<FurnitureDefId> = new Set<FurnitureDefId>([
  'prop_vase',
  'prop_books',
  'prop_mug_set',
  'prop_table_lamp',
  'prop_candle',
  'prop_succulent',
  'prop_photo_frame',
  'prop_fruit_bowl',
]);

export const TABLETOP_PROP_IDS: ReadonlyArray<FurnitureDefId> = [
  'prop_vase',
  'prop_books',
  'prop_mug_set',
  'prop_table_lamp',
  'prop_candle',
  'prop_succulent',
  'prop_photo_frame',
  'prop_fruit_bowl',
];

export const TABLETOP_SURFACE_DEFS: Partial<Record<FurnitureDefId, TabletopSurfaceDef>> = {
  coffee_table: {
    defId: 'coffee_table',
    topY: 0.42,
    widthM: 1.0,
    depthM: 0.52,
    insetM: 0.1,
    maxSlots: 3,
    preferredSlots: [
      { x: -0.27, z: 0 },
      { x: 0.27, z: 0 },
      { x: 0, z: 0.1 },
    ],
  },
  dining_table: {
    defId: 'dining_table',
    topY: 0.78,
    widthM: 1.15,
    depthM: 0.68,
    insetM: 0.12,
    maxSlots: 4,
    preferredSlots: [
      { x: -0.25, z: -0.08 },
      { x: 0.25, z: -0.08 },
      { x: -0.25, z: 0.09 },
      { x: 0.25, z: 0.09 },
    ],
  },
  desk: {
    defId: 'desk',
    topY: 0.78,
    widthM: 1.12,
    depthM: 0.56,
    insetM: 0.1,
    maxSlots: 3,
    preferredSlots: [
      { x: -0.35, z: -0.04 },
      { x: 0.35, z: -0.04 },
      { x: -0.31, z: 0.11 },
    ],
  },
  kitchen_counter: {
    defId: 'kitchen_counter',
    topY: 0.92,
    widthM: 1.85,
    depthM: 0.55,
    insetM: 0.12,
    maxSlots: 4,
    preferredSlots: [
      { x: -0.65, z: 0 },
      { x: -0.25, z: 0.05 },
      { x: 0.25, z: -0.04 },
      { x: 0.65, z: 0 },
    ],
  },
  tv_stand: {
    defId: 'tv_stand',
    topY: 0.52,
    widthM: 1.5,
    depthM: 0.36,
    insetM: 0.08,
    maxSlots: 2,
    preferredSlots: [
      { x: -0.52, z: 0 },
      { x: 0.52, z: 0 },
    ],
  },
  nightstand: {
    defId: 'nightstand',
    topY: 0.45,
    widthM: 0.44,
    depthM: 0.38,
    insetM: 0.08,
    maxSlots: 2,
    preferredSlots: [
      { x: -0.09, z: -0.06 },
      { x: 0.09, z: 0.06 },
    ],
  },
};

type PlainRecord = Record<string, unknown>;

function asRecord(value: unknown): PlainRecord {
  return value !== null && typeof value === 'object' ? (value as PlainRecord) : {};
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeDeg(value: number): number {
  const result = value % 360;
  return result < 0 ? result + 360 : result;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getFurnitureDef(defId: FurnitureDefId): FurnitureDef | undefined {
  const byId = (FURNITURE_DEFS as unknown as Record<string, FurnitureDef | undefined>)[defId];
  return byId ?? FURNITURE_LIST.find((def) => def.id === defId);
}

function getFloorItems(design: HouseDesign, floor: 1 | 2): FurnitureItem[] {
  if (floor === 1) {
    const items = (design as unknown as PlainRecord).furniture;
    return Array.isArray(items) ? (items as FurnitureItem[]) : [];
  }
  const upper = asRecord((design as unknown as PlainRecord).upperFloor);
  const items = upper.furniture;
  return Array.isArray(items) ? (items as FurnitureItem[]) : [];
}

function withFloorItems(design: HouseDesign, floor: 1 | 2, items: FurnitureItem[]): HouseDesign {
  if (floor === 1) {
    return { ...design, furniture: items } as HouseDesign;
  }
  const upper = (design as unknown as PlainRecord).upperFloor;
  if (!upper || typeof upper !== 'object') return design;
  return {
    ...design,
    upperFloor: {
      ...(upper as object),
      furniture: items,
    },
  } as HouseDesign;
}

function getFloorWallMaterialMap(design: HouseDesign, floor: 1 | 2): Record<string, InteriorWallMaterialId> {
  if (floor === 1) {
    return design.wallFaceMaterials ?? {};
  }
  return design.upperFloor?.wallFaceMaterials ?? {};
}

function withFloorWallMaterialMap(
  design: HouseDesign,
  floor: 1 | 2,
  map: Record<string, InteriorWallMaterialId>,
): HouseDesign {
  if (floor === 1) {
    const next: HouseDesign = { ...design, wallFaceMaterials: map };
    if (Object.keys(map).length === 0) delete next.wallFaceMaterials;
    return next;
  }
  if (!design.upperFloor) return design;
  const upper = { ...design.upperFloor, wallFaceMaterials: map };
  if (Object.keys(map).length === 0) {
    delete (upper as { wallFaceMaterials?: Record<string, InteriorWallMaterialId> }).wallFaceMaterials;
  }
  return { ...design, upperFloor: upper } as HouseDesign;
}

interface PointXZ {
  x: number;
  z: number;
}

function extractPoint(value: unknown): PointXZ | null {
  const record = asRecord(value);
  if (typeof record.x === 'number' && typeof record.z === 'number') {
    return { x: record.x, z: record.z };
  }
  if (typeof record.x === 'number' && typeof record.y === 'number') {
    return { x: record.x, z: record.y };
  }
  return null;
}

function extractPolygon(value: unknown): PointXZ[] {
  if (Array.isArray(value)) {
    const points: PointXZ[] = [];
    for (const entry of value) {
      const point = extractPoint(entry);
      if (point) points.push(point);
    }
    return points;
  }
  const record = asRecord(value);
  if (Array.isArray(record.points)) return extractPolygon(record.points);
  if (Array.isArray(record.polygon)) return extractPolygon(record.polygon);
  return [];
}

function getPolygonForFloor(design: HouseDesign, floor: 1 | 2): PointXZ[] {
  try {
    if (floor === 2) {
      const polygon = (getUpperFloorPolygon as unknown as (d: HouseDesign) => unknown)(design);
      const extracted = extractPolygon(polygon);
      if (extracted.length >= 3) return extracted;
      const upper = asRecord((design as unknown as PlainRecord).upperFloor);
      return extractPolygon(upper.polygon ?? upper.footprint);
    }
    const polygon = (getHouseFootprint as unknown as (d: HouseDesign, f?: 1 | 2) => unknown)(
      design,
      floor,
    );
    const extracted = extractPolygon(polygon);
    if (extracted.length >= 3) return extracted;
  } catch {
    // Fall back to the serialized footprint below.
  }
  const root = design as unknown as PlainRecord;
  return extractPolygon(root.footprint ?? root.polygon ?? root.points);
}

interface WallLine {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

function getWallLines(design: HouseDesign, floor: 1 | 2): WallLine[] {
  const root = design as unknown as PlainRecord;
  const source =
    floor === 1
      ? root.interiorWalls
      : asRecord(root.upperFloor).interiorWalls ?? root.interiorWalls;
  if (!Array.isArray(source)) return [];
  const result: WallLine[] = [];
  source.forEach((entry, index) => {
    const wall = asRecord(entry);
    const start = extractPoint(wall.start ?? wall.a ?? wall.p1);
    const end = extractPoint(wall.end ?? wall.b ?? wall.p2);
    const x1 = start?.x ?? finiteNumber(wall.x1, Number.NaN);
    const z1 = start?.z ?? finiteNumber(wall.z1, Number.NaN);
    const x2 = end?.x ?? finiteNumber(wall.x2, Number.NaN);
    const z2 = end?.z ?? finiteNumber(wall.z2, Number.NaN);
    if (![x1, z1, x2, z2].every(Number.isFinite)) return;
    result.push({
      id: String(wall.id ?? `wall_${index}`),
      x1,
      z1,
      x2,
      z2,
    });
  });
  return result;
}

function directionName(nx: number, nz: number): string {
  if (Math.abs(nx) >= Math.abs(nz)) return nx >= 0 ? '东' : '西';
  return nz >= 0 ? '南' : '北';
}

export function makeExteriorWallFaceKey(edgeIndex: number, floor: 1 | 2 = 1): WallFaceKey {
  return `${floor === 2 ? 'uext' : 'ext'}:${edgeIndex}`;
}

export function makeInteriorWallFaceKey(
  wallId: string,
  side: 'pos' | 'neg',
  floor: 1 | 2 = 1,
): WallFaceKey {
  return `${floor === 2 ? 'uint' : 'int'}:${wallId}:${side}`;
}

export function parseWallFaceKey(key: WallFaceKey): ParsedWallFaceKey | null {
  if (typeof key !== 'string' || key.length === 0) return null;
  const ext = /^(uext|ext):(\d+)$/.exec(key);
  if (ext) {
    const edgeIndex = Number(ext[2]);
    if (!Number.isSafeInteger(edgeIndex) || edgeIndex < 0) return null;
    return {
      scope: 'ext',
      floor: ext[1] === 'uext' ? 2 : 1,
      edgeIndex,
    };
  }
  const int = /^(uint|int):([^:]+):(pos|neg)$/.exec(key);
  if (!int) return null;
  return {
    scope: 'int',
    floor: int[1] === 'uint' ? 2 : 1,
    wallId: int[2],
    side: int[3] as 'pos' | 'neg',
  };
}

export function getWallFaceMaterial(
  design: HouseDesign,
  faceKey: WallFaceKey,
  floor?: 1 | 2,
): InteriorWallMaterialId {
  const parsed = parseWallFaceKey(faceKey);
  const resolvedFloor: 1 | 2 = parsed?.floor ?? floor ?? 1;
  const override = getFloorWallMaterialMap(design, resolvedFloor)[faceKey];
  return override ?? design.interiorWallMat;
}

export function setWallFaceMaterial(
  design: HouseDesign,
  faceKey: WallFaceKey,
  matId: InteriorWallMaterialId,
  floor?: 1 | 2,
): HouseDesign {
  const parsed = parseWallFaceKey(faceKey);
  const resolvedFloor: 1 | 2 = parsed?.floor ?? floor ?? 1;
  if (resolvedFloor === 2 && !design.upperFloor) return design;
  if (!parsed) return design;
  const current = getFloorWallMaterialMap(design, resolvedFloor);
  const next: Record<string, InteriorWallMaterialId> = { ...current };
  if (matId === design.interiorWallMat) delete next[faceKey];
  else next[faceKey] = matId;
  return withFloorWallMaterialMap(design, resolvedFloor, next);
}

export function clearWallFaceOverride(
  design: HouseDesign,
  faceKey: WallFaceKey,
  floor?: 1 | 2,
): HouseDesign {
  const parsed = parseWallFaceKey(faceKey);
  const resolvedFloor: 1 | 2 = parsed?.floor ?? floor ?? 1;
  if (resolvedFloor === 2 && !design.upperFloor) return design;
  const current = getFloorWallMaterialMap(design, resolvedFloor);
  if (!Object.prototype.hasOwnProperty.call(current, faceKey)) return design;
  const next: Record<string, InteriorWallMaterialId> = { ...current };
  delete next[faceKey];
  return withFloorWallMaterialMap(design, resolvedFloor, next);
}

export function listEditableWallFaces(
  design: HouseDesign,
  floor: 1 | 2 = 1,
): Array<{
  faceKey: WallFaceKey;
  label: string;
  matId: InteriorWallMaterialId;
  isAccent: boolean;
  scope: 'ext' | 'int';
}> {
  const result: Array<{
    faceKey: WallFaceKey;
    label: string;
    matId: InteriorWallMaterialId;
    isAccent: boolean;
    scope: 'ext' | 'int';
  }> = [];
  const polygon = getPolygonForFloor(design, floor);
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const outNx = dz / length;
    const outNz = -dx / length;
    const faceKey = makeExteriorWallFaceKey(index, floor);
    const matId = getWallFaceMaterial(design, faceKey, floor);
    result.push({
      faceKey,
      label: `${directionName(outNx, outNz)}墙内面 #${index + 1}`,
      matId,
      isAccent: matId !== design.interiorWallMat,
      scope: 'ext',
    });
  }

  for (const wall of getWallLines(design, floor)) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const posNx = -dz / length;
    const posNz = dx / length;
    const sides: Array<{ side: 'pos' | 'neg'; nx: number; nz: number }> = [
      { side: 'pos', nx: posNx, nz: posNz },
      { side: 'neg', nx: -posNx, nz: -posNz },
    ];
    for (const entry of sides) {
      const faceKey = makeInteriorWallFaceKey(wall.id, entry.side, floor);
      const matId = getWallFaceMaterial(design, faceKey, floor);
      result.push({
        faceKey,
        label: `隔墙 · ${directionName(entry.nx, entry.nz)}侧面`,
        matId,
        isAccent: matId !== design.interiorWallMat,
        scope: 'int',
      });
    }
  }
  return result;
}

function findLongestEdgeIndex(polygon: ReadonlyArray<PointXZ>): number {
  let bestIndex = 0;
  let bestLength = -1;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length > bestLength) {
      bestLength = length;
      bestIndex = index;
    }
  }
  return bestIndex;
}

export function applyRoomMoodPreset(
  design: HouseDesign,
  presetId: string,
  floor: 1 | 2 = 1,
): HouseDesign {
  const preset = ROOM_MOOD_PRESETS.find((entry) => entry.id === presetId);
  if (!preset) return design;
  if (floor === 2 && !design.upperFloor) return design;

  const polygon = getPolygonForFloor(design, floor);
  const accentKey = makeExteriorWallFaceKey(findLongestEdgeIndex(polygon), floor);
  const nextMap: Record<string, InteriorWallMaterialId> = {
    [accentKey]: preset.accentWallMat,
  };
  const currentItems = getFloorItems(design, floor);
  const nextItems = currentItems.map((item) => {
    const tint = preset.furnitureTints[item.defId];
    if (!tint) return item;
    return { ...item, colorOverride: tint };
  });

  let nextDesign = withFloorWallMaterialMap(design, floor, nextMap);
  nextDesign = withFloorItems(nextDesign, floor, nextItems);

  if (floor === 1) {
    nextDesign = {
      ...nextDesign,
      interiorWallMat: preset.interiorWallMat,
      floorMat: preset.floorMat,
    };
  } else if (nextDesign.upperFloor) {
    nextDesign = {
      ...nextDesign,
      upperFloor: {
        ...nextDesign.upperFloor,
        interiorWallMat: preset.interiorWallMat,
        floorMat: preset.floorMat,
      },
    } as HouseDesign;
  }
  return nextDesign;
}

function remapWallMaterialMap(
  source: Record<string, InteriorWallMaterialId>,
  floor: 1 | 2,
  polygon: ReadonlyArray<PointXZ>,
  axis: 'x' | 'z',
): Record<string, InteriorWallMaterialId> {
  const mirroredPolygon = polygon.map((point) => ({
    x: axis === 'x' ? -point.x : point.x,
    z: axis === 'z' ? -point.z : point.z,
  }));
  const next: Record<string, InteriorWallMaterialId> = {};

  for (const [key, matId] of Object.entries(source)) {
    const parsed = parseWallFaceKey(key);
    if (!parsed || parsed.floor !== floor) {
      next[key] = matId;
      continue;
    }
    if (parsed.scope === 'int' && parsed.wallId && parsed.side) {
      const side: 'pos' | 'neg' = parsed.side === 'pos' ? 'neg' : 'pos';
      next[makeInteriorWallFaceKey(parsed.wallId, side, floor)] = matId;
      continue;
    }
    const edgeIndex = parsed.edgeIndex;
    if (edgeIndex === undefined || edgeIndex < 0 || edgeIndex >= polygon.length) {
      next[key] = matId;
      continue;
    }
    const a = polygon[edgeIndex]!;
    const b = polygon[(edgeIndex + 1) % polygon.length]!;
    const mirroredMidX = axis === 'x' ? -(a.x + b.x) * 0.5 : (a.x + b.x) * 0.5;
    const mirroredMidZ = axis === 'z' ? -(a.z + b.z) * 0.5 : (a.z + b.z) * 0.5;
    let bestTarget = edgeIndex;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let target = 0; target < mirroredPolygon.length; target += 1) {
      const ta = mirroredPolygon[target]!;
      const tb = mirroredPolygon[(target + 1) % mirroredPolygon.length]!;
      const targetMidX = (ta.x + tb.x) * 0.5;
      const targetMidZ = (ta.z + tb.z) * 0.5;
      const distance = Math.hypot(targetMidX - mirroredMidX, targetMidZ - mirroredMidZ);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestTarget = target;
      }
    }
    next[makeExteriorWallFaceKey(bestTarget, floor)] = matId;
  }
  return next;
}

export function mirrorWallFaceMaterials(
  design: HouseDesign,
  axis: 'x' | 'z',
): HouseDesign {
  let next = design;
  const floor1Polygon = getPolygonForFloor(design, 1);
  if (design.wallFaceMaterials) {
    next = withFloorWallMaterialMap(
      next,
      1,
      remapWallMaterialMap(design.wallFaceMaterials, 1, floor1Polygon, axis),
    );
  }
  if (next.upperFloor?.wallFaceMaterials) {
    const floor2Polygon = getPolygonForFloor(design, 2);
    next = withFloorWallMaterialMap(
      next,
      2,
      remapWallMaterialMap(next.upperFloor.wallFaceMaterials, 2, floor2Polygon, axis),
    );
  }
  return next;
}

export function setFurnitureColor(
  design: HouseDesign,
  floor: 1 | 2,
  itemId: string,
  hex: string | undefined,
): HouseDesign {
  const items = getFloorItems(design, floor);
  let found = false;
  const nextItems = items.map((item) => {
    if (item.id !== itemId) return item;
    found = true;
    const next = { ...item };
    if (hex) next.colorOverride = hex;
    else delete next.colorOverride;
    return next;
  });
  return found ? withFloorItems(design, floor, nextItems) : design;
}

export function syncFurnitureTintAcrossRoom(
  design: HouseDesign,
  floor: 1 | 2,
  sourceDefId: FurnitureDefId,
  hex: string | undefined,
): HouseDesign {
  const items = getFloorItems(design, floor);
  let changed = false;
  const nextItems = items.map((item) => {
    if (item.defId !== sourceDefId) return item;
    changed = true;
    const next = { ...item };
    if (hex) next.colorOverride = hex;
    else delete next.colorOverride;
    return next;
  });
  return changed ? withFloorItems(design, floor, nextItems) : design;
}

export function isSurfaceHost(defId: FurnitureDefId): boolean {
  const def = getFurnitureDef(defId);
  return Boolean(def?.surfaceHost) || SURFACE_HOST_FALLBACK.has(defId);
}

export function isSurfaceProp(defId: FurnitureDefId): boolean {
  const def = getFurnitureDef(defId);
  return Boolean(def?.surfaceProp) || def?.category === 'tabletop' || SURFACE_PROP_FALLBACK.has(defId);
}

export function getTabletopSurfaceDef(defId: FurnitureDefId): TabletopSurfaceDef | null {
  return TABLETOP_SURFACE_DEFS[defId] ?? null;
}

export function getPropsMountedOnHost(
  items: ReadonlyArray<FurnitureItem>,
  hostId: string,
): FurnitureItem[] {
  return items.filter((item) => item.parentId === hostId);
}

export function resolvePropWorldPose(
  prop: FurnitureItem,
  host: FurnitureItem | undefined,
): ResolvedPropPose {
  const surface = host ? getTabletopSurfaceDef(host.defId) : null;
  if (!host || !surface) {
    return {
      x: prop.x,
      y: 0,
      z: prop.z,
      rotDeg: prop.rotDeg,
      hostId: null,
      clampedOffX: prop.surfaceOffsetX ?? 0,
      clampedOffZ: prop.surfaceOffsetZ ?? 0,
    };
  }

  const halfWidth = Math.max(0, surface.widthM * 0.5 - surface.insetM);
  const halfDepth = Math.max(0, surface.depthM * 0.5 - surface.insetM);
  const clampedOffX = clamp(prop.surfaceOffsetX ?? 0, -halfWidth, halfWidth);
  const clampedOffZ = clamp(prop.surfaceOffsetZ ?? 0, -halfDepth, halfDepth);
  const rad = (host.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: host.x + clampedOffX * cos + clampedOffZ * sin,
    y: surface.topY,
    z: host.z - clampedOffX * sin + clampedOffZ * cos,
    rotDeg: normalizeDeg(host.rotDeg),
    hostId: host.id,
    clampedOffX,
    clampedOffZ,
  };
}

export function syncPropsWithHosts(items: FurnitureItem[]): FurnitureItem[] {
  const byId = new Map<string, FurnitureItem>();
  for (const item of items) byId.set(item.id, item);

  return items.map((item) => {
    if (!item.parentId) return item;
    const host = byId.get(item.parentId);
    const surface = host && host.id !== item.id ? getTabletopSurfaceDef(host.defId) : null;
    if (!host || !surface || host.id === item.id) {
      const detached = { ...item };
      delete detached.parentId;
      return detached;
    }
    const pose = resolvePropWorldPose(item, host);
    return {
      ...item,
      x: pose.x,
      z: pose.z,
      rotDeg: pose.rotDeg,
      surfaceOffsetX: pose.clampedOffX,
      surfaceOffsetZ: pose.clampedOffZ,
    };
  });
}

function clampLocalOffset(
  surface: TabletopSurfaceDef,
  offset: { x: number; z: number },
): { x: number; z: number } {
  const halfWidth = Math.max(0, surface.widthM * 0.5 - surface.insetM);
  const halfDepth = Math.max(0, surface.depthM * 0.5 - surface.insetM);
  return {
    x: clamp(offset.x, -halfWidth, halfDepth >= 0 ? halfWidth : 0),
    z: clamp(offset.z, -halfDepth, halfDepth),
  };
}

export function findBestTabletopSlot(
  design: HouseDesign,
  floor: 1 | 2,
  hostId: string,
  preferredLocal?: { x: number; z: number },
): { x: number; z: number } | null {
  const items = getFloorItems(design, floor);
  const host = items.find((item) => item.id === hostId);
  if (!host) return null;
  const surface = getTabletopSurfaceDef(host.defId);
  if (!surface || !isSurfaceHost(host.defId)) return null;
  const mounted = getPropsMountedOnHost(items, hostId);
  if (mounted.length >= surface.maxSlots) return null;

  const existing = mounted.map((prop) => ({
    x: prop.surfaceOffsetX ?? 0,
    z: prop.surfaceOffsetZ ?? 0,
  }));
  const halfWidth = Math.max(0, surface.widthM * 0.5 - surface.insetM);
  const halfDepth = Math.max(0, surface.depthM * 0.5 - surface.insetM);
  const candidates: Array<{ x: number; z: number; priority: number }> = [];
  const seen = new Set<string>();
  const addCandidate = (x: number, z: number, priority: number) => {
    const clamped = clampLocalOffset(surface, { x, z });
    const key = `${clamped.x.toFixed(3)}:${clamped.z.toFixed(3)}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ ...clamped, priority });
  };

  if (preferredLocal) addCandidate(preferredLocal.x, preferredLocal.z, 0);
  surface.preferredSlots.forEach((slot, index) => addCandidate(slot.x, slot.z, index + 1));
  for (let gx = 0; gx <= 8; gx += 1) {
    for (let gz = 0; gz <= 6; gz += 1) {
      const x = -halfWidth + (2 * halfWidth * gx) / 8;
      const z = -halfDepth + (2 * halfDepth * gz) / 6;
      addCandidate(x, z, 20 + gx + gz * 0.1);
    }
  }

  let best: { x: number; z: number } | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    let nearest = Number.POSITIVE_INFINITY;
    for (const point of existing) {
      nearest = Math.min(nearest, Math.hypot(candidate.x - point.x, candidate.z - point.z));
    }
    if (nearest < 0.16) continue;
    const distanceFromPreferred = preferredLocal
      ? Math.hypot(candidate.x - preferredLocal.x, candidate.z - preferredLocal.z)
      : candidate.priority * 0.05;
    const score = nearest * 2 - distanceFromPreferred * 0.8 - candidate.priority * 0.002;
    if (score > bestScore) {
      bestScore = score;
      best = { x: candidate.x, z: candidate.z };
    }
  }
  return best;
}

export function placePropOnHost(
  design: HouseDesign,
  floor: 1 | 2,
  propDefId: FurnitureDefId,
  hostId: string,
  propId: string,
  localOff?: { x: number; z: number },
): { ok: boolean; nextDesign: HouseDesign; prop?: FurnitureItem; reason?: string } {
  if (!isSurfaceProp(propDefId) || !TABLETOP_PROP_IDS.includes(propDefId)) {
    return { ok: false, nextDesign: design, reason: '该物品不是可摆放的桌面小物' };
  }
  if (floor === 2 && !design.upperFloor) {
    return { ok: false, nextDesign: design, reason: '二层尚未建造，无法摆放桌面小物' };
  }
  const items = getFloorItems(design, floor);
  const host = items.find((item) => item.id === hostId);
  if (!host) {
    return { ok: false, nextDesign: design, reason: '未找到要放置小物的宿主家具' };
  }
  const surface = getTabletopSurfaceDef(host.defId);
  if (!surface || !isSurfaceHost(host.defId)) {
    return { ok: false, nextDesign: design, reason: '这件家具的表面不能摆放桌面小物' };
  }
  const mounted = getPropsMountedOnHost(items, hostId);
  if (mounted.length >= surface.maxSlots) {
    return { ok: false, nextDesign: design, reason: `桌面最多摆放 ${surface.maxSlots} 件小物` };
  }
  const local =
    localOff !== undefined
      ? clampLocalOffset(surface, localOff)
      : findBestTabletopSlot(design, floor, hostId);
  if (!local) {
    return { ok: false, nextDesign: design, reason: '桌面暂时没有足够间距的空位' };
  }

  const draft = {
    id: propId,
    defId: propDefId,
    x: host.x,
    z: host.z,
    rotDeg: host.rotDeg,
    parentId: host.id,
    surfaceOffsetX: local.x,
    surfaceOffsetZ: local.z,
  } as FurnitureItem;
  const pose = resolvePropWorldPose(draft, host);
  const prop: FurnitureItem = {
    ...draft,
    x: pose.x,
    z: pose.z,
    rotDeg: pose.rotDeg,
    surfaceOffsetX: pose.clampedOffX,
    surfaceOffsetZ: pose.clampedOffZ,
  };
  const nextDesign = withFloorItems(design, floor, [...items, prop]);
  return { ok: true, nextDesign, prop };
}

export function removeHostAndHandleProps(
  design: HouseDesign,
  floor: 1 | 2,
  hostId: string,
  mode: 'cascade' | 'detach' = 'cascade',
): HouseDesign {
  const items = getFloorItems(design, floor);
  if (!items.some((item) => item.id === hostId || item.parentId === hostId)) return design;
  let nextItems: FurnitureItem[];
  if (mode === 'cascade') {
    nextItems = items.filter((item) => item.id !== hostId && item.parentId !== hostId);
  } else {
    nextItems = items
      .filter((item) => item.id !== hostId)
      .map((item) => {
        if (item.parentId !== hostId) return item;
        const next = { ...item };
        delete next.parentId;
        delete next.surfaceOffsetX;
        delete next.surfaceOffsetZ;
        return next;
      });
  }
  return withFloorItems(design, floor, nextItems);
}

export function moveFurnitureWithMountedProps(
  design: HouseDesign,
  floor: 1 | 2,
  itemId: string,
  nextX: number,
  nextZ: number,
  nextRotDeg?: number,
): HouseDesign {
  const items = getFloorItems(design, floor);
  const target = items.find((item) => item.id === itemId);
  if (!target) return design;
  const isMountedProp = Boolean(target.parentId && getTabletopSurfaceDef(target.defId));

  const movedItems = items.map((item) => {
    if (item.id !== itemId) return item;
    const next: FurnitureItem = {
      ...item,
      x: nextX,
      z: nextZ,
      rotDeg: nextRotDeg === undefined ? item.rotDeg : normalizeDeg(nextRotDeg),
    };
    if (isMountedProp) {
      delete next.parentId;
      delete next.surfaceOffsetX;
      delete next.surfaceOffsetZ;
    }
    return next;
  });
  const synced = syncPropsWithHosts(movedItems);
  return withFloorItems(design, floor, synced);
}

interface WallSnapCandidate {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
  halfThickness: number;
  faceKey: WallFaceKey;
  label: string;
}

function getWallThickness(kind: 'exterior' | 'interior'): number {
  const limits = HOUSE_LIMITS as unknown as PlainRecord;
  const fallback = kind === 'exterior' ? 0.24 : 0.12;
  const key = kind === 'exterior' ? 'exteriorWallThicknessM' : 'interiorWallThicknessM';
  return Math.max(0.01, finiteNumber(limits[key], fallback));
}

function buildWallSnapCandidates(design: HouseDesign, floor: 1 | 2): WallSnapCandidate[] {
  const result: WallSnapCandidate[] = [];
  const polygon = getPolygonForFloor(design, floor);
  const exteriorHalf = getWallThickness('exterior') * 0.5;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const outNx = dz / length;
    const outNz = -dx / length;
    result.push({
      ax: a.x,
      az: a.z,
      bx: b.x,
      bz: b.z,
      nx: -outNx,
      nz: -outNz,
      halfThickness: exteriorHalf,
      faceKey: makeExteriorWallFaceKey(index, floor),
      label: `${directionName(outNx, outNz)}墙`,
    });
  }

  const interiorHalf = getWallThickness('interior') * 0.5;
  for (const wall of getWallLines(design, floor)) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const posNx = -dz / length;
    const posNz = dx / length;
    const sides: Array<{ side: 'pos' | 'neg'; nx: number; nz: number }> = [
      { side: 'pos', nx: posNx, nz: posNz },
      { side: 'neg', nx: -posNx, nz: -posNz },
    ];
    for (const entry of sides) {
      result.push({
        ax: wall.x1,
        az: wall.z1,
        bx: wall.x2,
        bz: wall.z2,
        nx: entry.nx,
        nz: entry.nz,
        halfThickness: interiorHalf,
        faceKey: makeInteriorWallFaceKey(wall.id, entry.side, floor),
        label: `隔墙${entry.side === 'pos' ? '正' : '反'}面`,
      });
    }
  }
  return result;
}

export function computeSmartWallSnap(
  design: HouseDesign,
  floor: 1 | 2,
  defId: FurnitureDefId,
  rawX: number,
  rawZ: number,
  rotDeg: number,
  maxDistM = 0.78,
): SmartSnapResult {
  const def = getFurnitureDef(defId);
  const wantsWall = Boolean(def?.wallAlign || def?.wallMounted);
  const unsnapped: SmartSnapResult = {
    x: rawX,
    z: rawZ,
    rotDeg: normalizeDeg(rotDeg),
    snappedToWall: false,
    snappedToNeighbor: false,
  };
  if (!wantsWall || !def) return unsnapped;

  const maxDistance = Math.max(0.05, maxDistM);
  const candidates = buildWallSnapCandidates(design, floor);
  let bestCandidate: WallSnapCandidate | null = null;
  let bestAlong = 0;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const dx = candidate.bx - candidate.ax;
    const dz = candidate.bz - candidate.az;
    const length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const midX = (candidate.ax + candidate.bx) * 0.5;
    const midZ = (candidate.az + candidate.bz) * 0.5;
    const faceCenterX = midX + candidate.nx * candidate.halfThickness;
    const faceCenterZ = midZ + candidate.nz * candidate.halfThickness;
    const tangentX = candidate.nz;
    const tangentZ = -candidate.nx;
    const relX = rawX - faceCenterX;
    const relZ = rawZ - faceCenterZ;
    const along = relX * tangentX + relZ * tangentZ;
    const normalOffset = relX * candidate.nx + relZ * candidate.nz;
    if (normalOffset < -0.2) continue;
    const endExcess = Math.max(0, Math.abs(along) - length * 0.5);
    const distance = Math.hypot(normalOffset, endExcess);
    if (distance <= maxDistance && distance < bestDistance) {
      bestDistance = distance;
      bestCandidate = candidate;
      bestAlong = along;
    }
  }

  if (!bestCandidate) return unsnapped;

  const dx = bestCandidate.bx - bestCandidate.ax;
  const dz = bestCandidate.bz - bestCandidate.az;
  const wallLength = Math.hypot(dx, dz);
  const tangentX = bestCandidate.nz;
  const tangentZ = -bestCandidate.nx;
  const midX = (bestCandidate.ax + bestCandidate.bx) * 0.5;
  const midZ = (bestCandidate.az + bestCandidate.bz) * 0.5;
  const faceCenterX = midX + bestCandidate.nx * bestCandidate.halfThickness;
  const faceCenterZ = midZ + bestCandidate.nz * bestCandidate.halfThickness;
  const halfWidth = def.widthM * 0.5;
  const depthOffset = def.depthM * 0.5 + 0.02;
  const limit = Math.max(0, wallLength * 0.5 - halfWidth - 0.02);
  let along = clamp(bestAlong, -limit, limit);
  const rad = Math.atan2(bestCandidate.nx, bestCandidate.nz);
  const snappedRot = normalizeDeg((rad * 180) / Math.PI);

  let x = faceCenterX + tangentX * along + bestCandidate.nx * depthOffset;
  let z = faceCenterZ + tangentZ * along + bestCandidate.nz * depthOffset;
  let snappedToNeighbor = false;
  let neighborLabel = '';

  const items = getFloorItems(design, floor);
  let bestShift = Number.POSITIVE_INFINITY;
  for (const other of items) {
    if (other.defId !== defId && !getFurnitureDef(other.defId)?.wallAlign) continue;
    const otherDef = getFurnitureDef(other.defId);
    if (!otherDef) continue;
    const otherCenterX = faceCenterX + bestCandidate.nx * (otherDef.depthM * 0.5 + 0.02);
    const otherCenterZ = faceCenterZ + bestCandidate.nz * (otherDef.depthM * 0.5 + 0.02);
    void otherCenterX;
    void otherCenterZ;
    const relOtherX = other.x - faceCenterX;
    const relOtherZ = other.z - faceCenterZ;
    const otherNormalOffset = relOtherX * bestCandidate.nx + relOtherZ * bestCandidate.nz;
    const perpDiff = Math.abs(otherNormalOffset - depthOffset);
    if (perpDiff > 0.38) continue;
    const otherAlong = relOtherX * tangentX + relOtherZ * tangentZ;
    if (Math.abs(otherAlong - along) > def.widthM * 0.5 + otherDef.widthM + 0.6) continue;

    const currentLeft = along - halfWidth;
    const currentRight = along + halfWidth;
    const otherHalf = otherDef.widthM * 0.5;
    const otherLeft = otherAlong - otherHalf;
    const otherRight = otherAlong + otherHalf;
    let shift: number | null = null;
    if (currentRight <= otherLeft) {
      const gap = otherLeft - currentRight;
      if (gap >= -0.04 && gap <= 0.38) shift = gap - 0.01;
    } else if (otherRight <= currentLeft) {
      const gap = currentLeft - otherRight;
      if (gap >= -0.04 && gap <= 0.38) shift = -(gap - 0.01);
    }
    if (shift !== null && Math.abs(shift) < bestShift) {
      const nextAlong = clamp(along + shift, -limit, limit);
      if (Math.abs(nextAlong - along) > 1e-5) {
        bestShift = Math.abs(shift);
        along = nextAlong;
        x = faceCenterX + tangentX * along + bestCandidate.nx * depthOffset;
        z = faceCenterZ + tangentZ * along + bestCandidate.nz * depthOffset;
        snappedToNeighbor = true;
        neighborLabel = otherDef.name;
      }
    }
  }

  const guideLabel = snappedToNeighbor
    ? `已贴${bestCandidate.label}并对齐${neighborLabel}`
    : `已贴${bestCandidate.label}并转向室内`;

  return {
    x,
    z,
    rotDeg: snappedRot,
    snappedToWall: true,
    snappedToNeighbor,
    guideLabel,
    wallFaceKey: bestCandidate.faceKey,
  };
}

export function getFloorWallFaceOverrideCount(
  design: HouseDesign,
  floor: 1 | 2 = 1,
): number {
  const map = getFloorWallMaterialMap(design, floor);
  let count = 0;
  for (const key of Object.keys(map)) {
    const parsed = parseWallFaceKey(key);
    if (parsed?.floor === floor) count += 1;
  }
  return count;
}

export function getRoomStylingCostDelta(design: HouseDesign): number {
  void design;
  return 0;
}
