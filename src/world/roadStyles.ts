import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import {
  getFootprintSize,
  getRiverCenterX,
  getRiverHalfWidth,
  gridToWorldCenter,
  isInsideGrid,
  isWaterCell,
  MAP_CONFIG,
} from './mapConfig';
import { cellKey, keyToCell } from './roadNetwork';
import type { RoadSource } from './autoRoad';

export type RoadStyleId =
  | 'gravel'
  | 'avenue'
  | 'cobble'
  | 'pedestrian'
  | 'modern'
  | 'boardwalk'
  | 'park_path'
  | 'driveway';

export type RoadStyleSelection = 'auto' | RoadStyleId;

export type RoadDrawMode = 'line' | 'curve' | 'freehand' | 'style';

export interface RoadStyleMeta {
  id: RoadStyleSelection;
  label: string;
  shortDesc: string;
  swatch: string;
  accent: string;
}

export const ROAD_STYLE_LIST: ReadonlyArray<RoadStyleMeta> = [
  { id: 'auto', label: '自动', shortDesc: '按河岸、商业街、公园与住宅环境自动匹配材质', swatch: '#b9b4a8', accent: '#2c7a6b' },
  { id: 'boardwalk', label: '滨水栈道', shortDesc: '晴岚河畔暖木栈板、系缆桩与柔光护栏', swatch: '#b88c60', accent: '#6fa7b8' },
  { id: 'pedestrian', label: '商业步行街', shortDesc: '暖米石砖人行街面，适合连续商铺与露台衔接', swatch: '#dfd2be', accent: '#c96b4b' },
  { id: 'cobble', label: '古街石板', shortDesc: '扇形花岗石板路，契合书店、教堂与老街', swatch: '#9c958c', accent: '#d6a45c' },
  { id: 'avenue', label: '别墅林荫', shortDesc: '暖灰石路配两侧浅绿草缘与雅致路缘', swatch: '#8f968e', accent: '#6ea36a' },
  { id: 'park_path', label: '公园小径', shortDesc: '圆润鹅卵与浅黄砂岩步道，穿行庭院花圃', swatch: '#cfc19d', accent: '#79a85d' },
  { id: 'gravel', label: '乡间碎石', shortDesc: '质朴浅褐碎石小路，适合山脚与独立庄园', swatch: '#b5a288', accent: '#7c9158' },
  { id: 'driveway', label: '庄园车道', shortDesc: '双轨石条入户车道，柔和衔接入户门厅', swatch: '#c9c1b2', accent: '#7f8c70' },
  { id: 'modern', label: '现代街道', shortDesc: '宽敞双车道与斑马线，支撑通勤与主干道', swatch: '#737b80', accent: '#f0eadc' },
] as const;

export const ROAD_STYLE_MAP: Record<RoadStyleSelection, RoadStyleMeta> = Object.fromEntries(
  ROAD_STYLE_LIST.map((item) => [item.id, item]),
) as Record<RoadStyleSelection, RoadStyleMeta>;

export interface RoadContextBuilding {
  gx: number;
  gz: number;
  rotation: number;
  defId: BuildingDefId;
}

export interface GridCell {
  x: number;
  z: number;
}

export function isCommercialDef(defId: BuildingDefId): boolean {
  return BUILDING_DEFS[defId].category === 'commercial';
}

export function isLandscapeDef(defId: BuildingDefId): boolean {
  return BUILDING_DEFS[defId].category === 'landscape';
}

function isModernAnchorDef(defId: BuildingDefId): boolean {
  return (
    defId === 'work_office' ||
    defId === 'work_tech' ||
    defId === 'apartment_highrise' ||
    defId === 'shop_supermarket' ||
    defId === 'civic_hospital' ||
    defId === 'civic_sports' ||
    defId === 'transit_stop'
  );
}

function isHistoricAnchorDef(defId: BuildingDefId): boolean {
  return (
    defId === 'landmark_cathedral' ||
    defId === 'shop_bookstore' ||
    defId === 'civic_library' ||
    defId === 'house_townhouse'
  );
}

function isVillaDef(defId: BuildingDefId): boolean {
  return defId === 'house_detached' || defId === 'house_custom' || defId === 'house_luxury';
}

/**
 * Determine the rendered surface style for a road cell.
 * Explicit overrides always win; otherwise choose naturally by waterfront, shops, parks, and housing.
 */
export function resolveEffectiveRoadStyle(
  key: number,
  roadSet: ReadonlySet<number>,
  roadSources: ReadonlyMap<number, RoadSource> | Record<number, RoadSource> | undefined,
  roadStyles: ReadonlyMap<number, RoadStyleId> | Record<number, RoadStyleId> | undefined,
  buildings: readonly RoadContextBuilding[],
): RoadStyleId {
  const override = !roadStyles
    ? undefined
    : roadStyles instanceof Map
      ? roadStyles.get(key)
      : (roadStyles as Record<number, RoadStyleId>)[key];
  if (override) return override;

  const { x: gx, z: gz } = keyToCell(key);
  const [wx, wz] = gridToWorldCenter(gx, gz);

  // External highway entry stays modern arterial
  if (gx === MAP_CONFIG.externalEntryCell.x && gz === MAP_CONFIG.externalEntryCell.z) {
    return 'modern';
  }

  // Waterfront boardwalk right alongside Azure River (`晴岚河`)
  const distToShore = Math.abs(wx - getRiverCenterX(wz)) - getRiverHalfWidth(wz);
  if (distToShore >= 0 && distToShore <= 17.5) {
    return 'boardwalk';
  }

  // Count orthogonal neighbor degree
  let degree = 0;
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ] as const;
  for (const [dx, dz] of dirs) {
    if (isInsideGrid(gx + dx, gz + dz) && roadSet.has(cellKey(gx + dx, gz + dz))) degree++;
  }

  let commercialCount = 0;
  let historicCount = 0;
  let modernCount = 0;
  let parkCount = 0;
  let villaCount = 0;
  let anyBuildingNearby = false;

  for (const b of buildings) {
    const def = BUILDING_DEFS[b.defId];
    const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
    const dx = Math.max(0, b.gx - gx, gx - (b.gx + w - 1));
    const dz = Math.max(0, b.gz - gz, gz - (b.gz + d - 1));
    const dist = Math.max(dx, dz);
    if (dist > 1) continue;

    anyBuildingNearby = true;
    if (isCommercialDef(b.defId)) commercialCount++;
    if (isHistoricAnchorDef(b.defId)) historicCount++;
    if (isModernAnchorDef(b.defId)) modernCount++;
    if (
      b.defId === 'park_small' ||
      b.defId === 'plaza_fountain' ||
      b.defId === 'garden_bed' ||
      b.defId === 'decor_tree' ||
      b.defId === 'courtyard_hedge'
    ) {
      parkCount++;
    }
    if (b.defId === 'waterfront_deck') {
      return 'boardwalk';
    }
    if (isVillaDef(b.defId)) villaCount++;
  }

  const src = !roadSources
    ? undefined
    : roadSources instanceof Map
      ? roadSources.get(key)
      : (roadSources as Record<number, RoadSource>)[key];
  if (src === 'auto' && degree <= 1 && villaCount > 0 && commercialCount === 0 && modernCount === 0) {
    return 'driveway';
  }
  if (commercialCount >= 2 || (commercialCount >= 1 && parkCount >= 1 && modernCount === 0)) {
    return 'pedestrian';
  }
  if (historicCount >= 1 && modernCount === 0) {
    return 'cobble';
  }
  if (modernCount >= 1) {
    return 'modern';
  }
  if (parkCount >= 1 && commercialCount === 0 && villaCount === 0) {
    return 'park_path';
  }
  if (villaCount >= 1) {
    return 'avenue';
  }
  if (!anyBuildingNearby) {
    if (gz === MAP_CONFIG.externalEntryCell.z && gx <= MAP_CONFIG.starterRoadEndX) {
      return 'modern';
    }
    return distToShore <= 38 ? 'cobble' : 'gravel';
  }
  return 'modern';
}

/**
 * Connect two adjacent/distant grid cells using strictly orthogonal (4-connected) steps.
 */
function bridgeCellsOrthogonal(from: GridCell, to: GridCell): GridCell[] {
  const out: GridCell[] = [];
  let cx = from.x;
  let cz = from.z;
  while (cx !== to.x || cz !== to.z) {
    const dx = to.x - cx;
    const dz = to.z - cz;
    if (Math.abs(dx) >= Math.abs(dz) && dx !== 0) {
      cx += Math.sign(dx);
    } else if (dz !== 0) {
      cz += Math.sign(dz);
    }
    out.push({ x: cx, z: cz });
  }
  return out;
}

/**
 * Remove redundant 1-cell staircase loops when two cells already touch cleanly.
 */
function dedupeSequentialCells(raw: GridCell[]): GridCell[] {
  const out: GridCell[] = [];
  const seen = new Set<number>();
  for (const c of raw) {
    if (!isInsideGrid(c.x, c.z)) continue;
    const k = cellKey(c.x, c.z);
    if (out.length > 0) {
      const last = out[out.length - 1]!;
      if (last.x === c.x && last.z === c.z) continue;
    }
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(c);
  }
  return out;
}

/**
 * Sample a smooth quadratic Bézier curve in grid coordinates and return a strictly
 * 4-connected sequence of grid cells (guaranteed continuous for A* pathfinding).
 */
export function planCurveRoadCells(start: GridCell, control: GridCell, end: GridCell): GridCell[] {
  const chord = Math.hypot(end.x - start.x, end.z - start.z);
  const ctrlLen = Math.hypot(control.x - start.x, control.z - start.z) + Math.hypot(end.x - control.x, end.z - control.z);
  const steps = Math.max(8, Math.ceil(Math.max(chord, ctrlLen) * 4));
  const raw: GridCell[] = [{ x: start.x, z: start.z }];

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const gx = Math.round(u * u * start.x + 2 * u * t * control.x + t * t * end.x);
    const gz = Math.round(u * u * start.z + 2 * u * t * control.z + t * t * end.z);
    const prev = raw[raw.length - 1]!;
    if (gx === prev.x && gz === prev.z) continue;
    raw.push(...bridgeCellsOrthogonal(prev, { x: gx, z: gz }));
  }

  return dedupeSequentialCells(raw);
}

/**
 * Sample smooth world-space points along the curve for live visual arc preview.
 */
export function sampleCurveWorldPoints(start: GridCell, control: GridCell, end: GridCell, segments = 24): Array<[number, number]> {
  const [sx, sz] = gridToWorldCenter(start.x, start.z);
  const [cx, cz] = gridToWorldCenter(control.x, control.z);
  const [ex, ez] = gridToWorldCenter(end.x, end.z);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const u = 1 - t;
    pts.push([
      u * u * sx + 2 * u * t * cx + t * t * ex,
      u * u * sz + 2 * u * t * cz + t * t * ez,
    ]);
  }
  return pts;
}

/**
 * Compute a graceful default perpendicular control point between start and end
 * when the player drags an assisted curve without specifying a midpoint yet.
 */
export function suggestCurveControlPoint(start: GridCell, end: GridCell, bendDir = 1): GridCell {
  const mx = (start.x + end.x) * 0.5;
  const mz = (start.z + end.z) * 0.5;
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  if (len < 2) return { x: Math.round(mx), z: Math.round(mz) };
  // Bend gently (~22% of chord), capped to 5 cells so curves feel architectural, not sloppy.
  const amp = Math.min(5, Math.max(1.5, len * 0.24)) * bendDir;
  const nx = -dz / len;
  const nz = dx / len;
  return {
    x: Math.max(0, Math.min(MAP_CONFIG.gridSize - 1, Math.round(mx + nx * amp))),
    z: Math.max(0, Math.min(MAP_CONFIG.gridSize - 1, Math.round(mz + nz * amp))),
  };
}

/**
 * Fill gaps between freehand dragged pointer cells so fast sweeps stay 4-connected.
 */
export function planFreehandRoadCells(points: readonly GridCell[]): GridCell[] {
  if (points.length === 0) return [];
  const raw: GridCell[] = [{ x: points[0]!.x, z: points[0]!.z }];
  for (let i = 1; i < points.length; i++) {
    const prev = raw[raw.length - 1]!;
    const cur = points[i]!;
    if (prev.x === cur.x && prev.z === cur.z) continue;
    raw.push(...bridgeCellsOrthogonal(prev, cur));
  }
  return dedupeSequentialCells(raw);
}

/**
 * Classify a sequence of candidate road cells against map bounds, water, existing buildings & roads.
 */
export function classifyRoadCells(
  cells: readonly GridCell[],
  roadSet: ReadonlySet<number>,
  occupiedCells: ReadonlySet<number>,
): Array<GridCell & { status: 'new' | 'exists' | 'blocked' }> {
  return cells.map((c) => {
    if (!isInsideGrid(c.x, c.z)) return { ...c, status: 'blocked' as const };
    const k = cellKey(c.x, c.z);
    if (isWaterCell(c.x, c.z) || occupiedCells.has(k)) return { ...c, status: 'blocked' as const };
    if (roadSet.has(k)) return { ...c, status: 'exists' as const };
    return { ...c, status: 'new' as const };
  });
}

/**
 * Return true when a road cell is close enough to Azure River to warrant waterfront bollards/railings.
 */
export function isWaterfrontRoadCell(gx: number, gz: number): boolean {
  const [wx, wz] = gridToWorldCenter(gx, gz);
  const distToShore = Math.abs(wx - getRiverCenterX(wz)) - getRiverHalfWidth(wz);
  return distToShore >= 0 && distToShore <= 17.5;
}
