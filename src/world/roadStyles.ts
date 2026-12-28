import type { Landscape } from '../world/mapConfig';
import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import {
  getFootprintSize,
  getRiverCenterX,
  getRiverHalfWidth,
  gridToWorldCenter,
  isInsideGrid,
  isTerrainBlocked,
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

function isHistoricLandmarkDef(defId: BuildingDefId): boolean {
  return (
    defId === 'landmark_cathedral' ||
    defId === 'shop_bookstore' ||
    defId === 'civic_library'
  );
}

function isTownhouseDef(defId: BuildingDefId): boolean {
  return defId === 'house_townhouse';
}

function isParkAccentDef(defId: BuildingDefId): boolean {
  return (
    defId === 'park_small' ||
    defId === 'plaza_fountain' ||
    defId === 'garden_bed' ||
    defId === 'decor_tree' ||
    defId === 'courtyard_hedge'
  );
}

function isVillaDef(defId: BuildingDefId): boolean {
  return defId === 'house_detached' || defId === 'house_custom' || defId === 'house_luxury';
}

const ORTHO_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

interface CellFrontage {
  commercialIds: Set<number>;
  townhouseIds: Set<number>;
  historicLandmarkCount: number;
  modernCount: number;
  parkCount: number;
  villaCount: number;
  waterfrontDeck: boolean;
  anyBuilding: boolean;
}

function getRoadStyleOverride(
  roadStyles: ReadonlyMap<number, RoadStyleId> | Record<number, RoadStyleId> | undefined,
  key: number,
): RoadStyleId | undefined {
  if (!roadStyles) return undefined;
  return roadStyles instanceof Map
    ? roadStyles.get(key)
    : (roadStyles as Record<number, RoadStyleId>)[key];
}

function getRoadSourceForStyle(
  roadSources: ReadonlyMap<number, RoadSource> | Record<number, RoadSource> | undefined,
  key: number,
): RoadSource | undefined {
  if (!roadSources) return undefined;
  return roadSources instanceof Map
    ? roadSources.get(key)
    : (roadSources as Record<number, RoadSource>)[key];
}

function getOrCreateFrontage(map: Map<number, CellFrontage>, key: number): CellFrontage {
  let f = map.get(key);
  if (!f) {
    f = {
      commercialIds: new Set<number>(),
      townhouseIds: new Set<number>(),
      historicLandmarkCount: 0,
      modernCount: 0,
      parkCount: 0,
      villaCount: 0,
      waterfrontDeck: false,
      anyBuilding: false,
    };
    map.set(key, f);
  }
  return f;
}

/**
 * Index strictly orthogonal building frontages (never diagonal corners) onto adjacent road cells.
 * This prevents curve tiles that only graze a building corner from abruptly changing surface style.
 */
function buildOrthogonalFrontages(
  roadSet: ReadonlySet<number>,
  buildings: readonly RoadContextBuilding[],
): Map<number, CellFrontage> {
  const frontages = new Map<number, CellFrontage>();
  buildings.forEach((b, idx) => {
    const def = BUILDING_DEFS[b.defId];
    const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
    const commercial = isCommercialDef(b.defId);
    const historicLandmark = isHistoricLandmarkDef(b.defId);
    const townhouse = isTownhouseDef(b.defId);
    const modern = isModernAnchorDef(b.defId);
    const park = isParkAccentDef(b.defId);
    const villa = isVillaDef(b.defId);
    const deck = b.defId === 'waterfront_deck';

    const visit = (cx: number, cz: number) => {
      if (!isInsideGrid(cx, cz)) return;
      const k = cellKey(cx, cz);
      if (!roadSet.has(k)) return;
      const f = getOrCreateFrontage(frontages, k);
      f.anyBuilding = true;
      if (commercial) f.commercialIds.add(idx);
      if (historicLandmark) f.historicLandmarkCount++;
      if (townhouse) f.townhouseIds.add(idx);
      if (modern) f.modernCount++;
      if (park) f.parkCount++;
      if (villa) f.villaCount++;
      if (deck) f.waterfrontDeck = true;
    };

    for (let dx = 0; dx < w; dx++) {
      visit(b.gx + dx, b.gz - 1);
      visit(b.gx + dx, b.gz + d);
    }
    for (let dz = 0; dz < d; dz++) {
      visit(b.gx - 1, b.gz + dz);
      visit(b.gx + w, b.gz + dz);
    }
  });
  return frontages;
}

const BRIDGEABLE_STYLES = new Set<RoadStyleId>(['modern', 'avenue', 'cobble', 'pedestrian', 'park_path']);
const PEDESTRIAN_FAMILY = new Set<RoadStyleId>(['pedestrian', 'cobble', 'boardwalk', 'park_path']);

/**
 * Resolve surface styles for the entire road network in one coherent pass:
 * 1. Explicit player overrides always win.
 * 2. Waterfront cells become warm timber boardwalks.
 * 3. Commercial / historic / park / villa frontage blooms cleanly along contiguous orthogonal strips
 *    (never triggered by a lone diagonal corner grazing a building).
 * 4. Blank connector cells seamlessly bridge matching neighboring styles or inherit the connected
 *    urban arterial style instead of abruptly dropping into gravel patches.
 */
export function resolveAllRoadStyles(
  roadSet: ReadonlySet<number>,
  roadSources: ReadonlyMap<number, RoadSource> | Record<number, RoadSource> | undefined,
  roadStyles: ReadonlyMap<number, RoadStyleId> | Record<number, RoadStyleId> | undefined,
  buildings: readonly RoadContextBuilding[],
): Map<number, RoadStyleId> {
  const result = new Map<number, RoadStyleId>();
  if (roadSet.size === 0) return result;

  const frontages = buildOrthogonalFrontages(roadSet, buildings);
  const intrinsic = new Map<number, RoadStyleId>();
  const degreeMap = new Map<number, number>();
  const unresolved: number[] = [];

  // Precompute contiguous commercial & townhouse frontage clusters along orthogonal road edges
  // so an entire 2-wide shop or row of townhouses transitions uniformly (never half-asphalt / half-cobble!).
  const commercialClusterEligible = new Set<number>();
  const townhouseClusterEligible = new Set<number>();
  const seenComm = new Set<number>();
  const seenTown = new Set<number>();

  for (const [startKey, startF] of frontages) {
    if (startF.commercialIds.size > 0 && !seenComm.has(startKey)) {
      const cluster: number[] = [];
      const uniqueShops = new Set<number>();
      let clusterPark = 0;
      const q = [startKey];
      seenComm.add(startKey);
      let head = 0;
      while (head < q.length) {
        const cur = q[head++]!;
        cluster.push(cur);
        const cf = frontages.get(cur)!;
        for (const id of cf.commercialIds) uniqueShops.add(id);
        clusterPark += cf.parkCount;
        const { x, z } = keyToCell(cur);
        for (const [dx, dz] of ORTHO_DIRS) {
          const nx = x + dx;
          const nz = z + dz;
          if (!isInsideGrid(nx, nz)) continue;
          const nk = cellKey(nx, nz);
          if (seenComm.has(nk)) continue;
          const nf = frontages.get(nk);
          if (nf && nf.commercialIds.size > 0) {
            seenComm.add(nk);
            q.push(nk);
          }
        }
      }
      if (uniqueShops.size >= 2 || clusterPark >= 1) {
        for (const ck of cluster) commercialClusterEligible.add(ck);
      }
    }

    if (startF.townhouseIds.size > 0 && !seenTown.has(startKey)) {
      const cluster: number[] = [];
      const uniqueTowns = new Set<number>();
      let clusterLandmark = 0;
      const q = [startKey];
      seenTown.add(startKey);
      let head = 0;
      while (head < q.length) {
        const cur = q[head++]!;
        cluster.push(cur);
        const cf = frontages.get(cur)!;
        for (const id of cf.townhouseIds) uniqueTowns.add(id);
        clusterLandmark += cf.historicLandmarkCount;
        const { x, z } = keyToCell(cur);
        for (const [dx, dz] of ORTHO_DIRS) {
          const nx = x + dx;
          const nz = z + dz;
          if (!isInsideGrid(nx, nz)) continue;
          const nk = cellKey(nx, nz);
          if (seenTown.has(nk)) continue;
          const nf = frontages.get(nk);
          if (nf && (nf.townhouseIds.size > 0 || nf.historicLandmarkCount > 0)) {
            seenTown.add(nk);
            q.push(nk);
          }
        }
      }
      if (uniqueTowns.size >= 2 || clusterLandmark >= 1) {
        for (const ck of cluster) townhouseClusterEligible.add(ck);
      }
    }
  }

  for (const key of roadSet) {
    const override = getRoadStyleOverride(roadStyles, key);
    if (override) {
      result.set(key, override);
      intrinsic.set(key, override);
      continue;
    }

    const { x: gx, z: gz } = keyToCell(key);
    const [wx, wz] = gridToWorldCenter(gx, gz);

    if (gx === MAP_CONFIG.externalEntryCell.x && gz === MAP_CONFIG.externalEntryCell.z) {
      result.set(key, 'modern');
      intrinsic.set(key, 'modern');
      continue;
    }

    let degree = 0;
    for (const [dx, dz] of ORTHO_DIRS) {
      if (isInsideGrid(gx + dx, gz + dz) && roadSet.has(cellKey(gx + dx, gz + dz))) degree++;
    }
    degreeMap.set(key, degree);

    const distToShore = Math.abs(wx - getRiverCenterX(wz)) - getRiverHalfWidth(wz);
    const f = frontages.get(key);
    if (f?.waterfrontDeck || (distToShore >= 0 && distToShore <= 17.5)) {
      result.set(key, 'boardwalk');
      intrinsic.set(key, 'boardwalk');
      continue;
    }

    if (!f || !f.anyBuilding) {
      if (gz === MAP_CONFIG.externalEntryCell.z && gx <= MAP_CONFIG.starterRoadEndX) {
        result.set(key, 'modern');
        intrinsic.set(key, 'modern');
      } else {
        unresolved.push(key);
      }
      continue;
    }

    const src = getRoadSourceForStyle(roadSources, key);
    let resolved: RoadStyleId;

    const sharedFrontage = ORTHO_DIRS.some(([dx, dz]) =>
      isInsideGrid(gx + dx, gz + dz) && (frontages.get(cellKey(gx + dx, gz + dz))?.villaCount ?? 0) > 0);
    if (src === 'auto' && degree <= 1 && !sharedFrontage && f.villaCount > 0 &&
        f.commercialIds.size === 0 && f.modernCount === 0 && f.historicLandmarkCount === 0) {
      resolved = 'driveway';
    } else if (f.commercialIds.size > 0 && f.modernCount === 0 && commercialClusterEligible.has(key)) {
      resolved = 'pedestrian';
    } else if (f.modernCount === 0 && (f.historicLandmarkCount >= 1 || townhouseClusterEligible.has(key))) {
      resolved = 'cobble';
    } else if (f.modernCount >= 1) {
      resolved = 'modern';
    } else if (f.parkCount >= 1 && f.commercialIds.size === 0 && f.villaCount === 0) {
      resolved = 'park_path';
    } else if (f.villaCount >= 1) {
      resolved = 'avenue';
    } else {
      resolved = 'modern';
    }

    result.set(key, resolved);
    intrinsic.set(key, resolved);
  }

  // Pass 2: blank connector cells (no directly facing building) inherit cleanly along the road graph.
  // - If two nearby anchors (within 5 cells along different directions) share a style, bridge them seamlessly.
  // - Otherwise inherit the nearest urban road style (preferring 'modern' over rural gravel).
  // - Fall back to 'cobble' near the river or 'gravel' only for isolated rural spurs.
  for (const startKey of unresolved) {
    const queue: Array<{ k: number; dist: number }> = [{ k: startKey, dist: 0 }];
    const visited = new Set<number>([startKey]);
    const foundCounts = new Map<RoadStyleId, number>();
    const pedFamilyAnchors: RoadStyleId[] = [];
    let nearestUrban: RoadStyleId | null = null;
    let nearestAnyDist = Infinity;
    let head = 0;

    while (head < queue.length) {
      const cur = queue[head++]!;
      if (cur.dist >= 16) continue;
      const { x, z } = keyToCell(cur.k);
      for (const [dx, dz] of ORTHO_DIRS) {
        const nx = x + dx;
        const nz = z + dz;
        if (!isInsideGrid(nx, nz)) continue;
        const nk = cellKey(nx, nz);
        if (!roadSet.has(nk) || visited.has(nk)) continue;
        visited.add(nk);
        const nd = cur.dist + 1;
        const st = intrinsic.get(nk);
        if (st) {
          if (nd <= 5) {
            if (BRIDGEABLE_STYLES.has(st)) foundCounts.set(st, (foundCounts.get(st) ?? 0) + 1);
            if (PEDESTRIAN_FAMILY.has(st)) pedFamilyAnchors.push(st);
          }
          if (BRIDGEABLE_STYLES.has(st) && nd < nearestAnyDist) {
            nearestAnyDist = nd;
            nearestUrban = st;
          }
          // Stop expanding past a resolved anchor so distant districts don't bleed across each other
          continue;
        }
        queue.push({ k: nk, dist: nd });
      }
    }

    let bridged: RoadStyleId | null = null;
    // Seamlessly continue pedestrian/waterfront family strips (even across different styles,
    // e.g. commercial pedestrian promenade meeting riverside boardwalk) instead of inserting asphalt!
    if (pedFamilyAnchors.length >= 2) {
      const { x: gx, z: gz } = keyToCell(startKey);
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const distToShore = Math.abs(wx - getRiverCenterX(wz)) - getRiverHalfWidth(wz);
      const hasBoardwalk = pedFamilyAnchors.includes('boardwalk');
      if (distToShore <= 24 && hasBoardwalk) {
        bridged = 'boardwalk';
      } else {
        let best: RoadStyleId | null = null;
        let bestCount = 0;
        for (const st of ['pedestrian', 'cobble', 'park_path'] as const) {
          const count = pedFamilyAnchors.filter((a) => a === st).length;
          if (count > bestCount) {
            best = st;
            bestCount = count;
          }
        }
        bridged = best ?? (hasBoardwalk ? 'boardwalk' : null);
      }
    }
    if (!bridged) {
      for (const [st, count] of foundCounts) {
        if (st !== 'modern' && count >= 2) {
          bridged = st;
          break;
        }
      }
    }

    if (bridged) {
      result.set(startKey, bridged);
    } else if (nearestUrban === 'modern' || nearestUrban === 'avenue') {
      result.set(startKey, nearestUrban);
    } else if (nearestUrban) {
      // Blank approach leading up to a single shop/park/landmark keeps clean modern roadbed
      result.set(startKey, 'modern');
    } else {
      const { x: gx, z: gz } = keyToCell(startKey);
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const distToShore = Math.abs(wx - getRiverCenterX(wz)) - getRiverHalfWidth(wz);
      result.set(startKey, distToShore <= 38 ? 'cobble' : 'gravel');
    }
  }

  return result;
}

/**
 * Determine the rendered surface style for a single road cell.
 * Shares the exact same logic as `resolveAllRoadStyles` so tests and renderer stay 100% consistent.
 */
export function resolveEffectiveRoadStyle(
  key: number,
  roadSet: ReadonlySet<number>,
  roadSources: ReadonlyMap<number, RoadSource> | Record<number, RoadSource> | undefined,
  roadStyles: ReadonlyMap<number, RoadStyleId> | Record<number, RoadStyleId> | undefined,
  buildings: readonly RoadContextBuilding[],
): RoadStyleId {
  const override = getRoadStyleOverride(roadStyles, key);
  if (override) return override;
  const all = resolveAllRoadStyles(roadSet, roadSources, roadStyles, buildings);
  return all.get(key) ?? 'modern';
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
  landscape?: Landscape,
): Array<GridCell & { status: 'new' | 'exists' | 'blocked' }> {
  return cells.map((c) => {
    if (!isInsideGrid(c.x, c.z)) return { ...c, status: 'blocked' as const };
    const k = cellKey(c.x, c.z);
    if (isTerrainBlocked(c.x, c.z, landscape) || occupiedCells.has(k)) return { ...c, status: 'blocked' as const };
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
