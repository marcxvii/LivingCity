import { FURNITURE_DEFS, type FurnitureDefId } from '../content/furniture';
import { getHouseFootprint, resolveOpeningOnFootprint, type FootprintEdge } from './houseFootprint';
import { computeFootprintBounds } from './houseFootprint';
import { HOUSE_LIMITS, type FootprintPoint, type FurnitureItem, type HouseDesign, type InteriorWall, type WallOpening } from './houseTypes';
import { getFurnitureOrientedRect, validateHouseDesign } from './houseValidation';
import { isSurfaceProp, syncPropsWithHosts } from './roomStyling';

export type BuildToolMode =
  | 'select'
  | 'eyedropper'
  | 'continuous_furniture'
  | 'continuous_wall'
  | 'continuous_window';

export type SnapStepM = 0.1 | 0.25 | 0.5;

export interface SnapConfig {
  enabled: boolean;
  stepM: SnapStepM;
  /** True while holding Alt to temporarily bypass snapping for free placement. */
  freeMoveBypass: boolean;
  /** Distance threshold (meters) for snapping to walls and neighbor furniture edges. */
  edgeSnapThresholdM: number;
}

export interface SnapGuide {
  axis: 'x' | 'z';
  pos: number;
  from: number;
  to: number;
  kind: 'grid' | 'wall' | 'item';
}

export type EyedropperSample =
  | {
      kind: 'furniture';
      defId: FurnitureDefId;
      rotDeg: number;
      colorOverride?: string;
      floor: 1 | 2;
      label: string;
    }
  | {
      kind: 'wall';
      hasDoor: boolean;
      doorOffsetRatio: number;
      doorWidthM: number;
      label: string;
    }
  | {
      kind: 'window';
      widthM: number;
      heightM: number;
      sillM: number;
      label: string;
    };

export interface SelectionBox {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface GroupMoveResult {
  ok: boolean;
  /** Applied design when ok=true; original unchanged design when ok=false. */
  nextDesign: HouseDesign;
  /** Always contains the attempted moved positions for rendering red conflict ghosts while dragging. */
  previewDesign: HouseDesign;
  movedCount: number;
  conflictItemIds: string[];
  conflictCount: number;
  reason?: string;
  errorX?: number;
  errorZ?: number;
  costDelta: number;
  appliedDeltaX: number;
  appliedDeltaZ: number;
  snapGuides: SnapGuide[];
  snappedTo: 'free' | 'grid' | 'wall' | 'item';
}

export interface GroupRotateResult {
  ok: boolean;
  nextDesign: HouseDesign;
  previewDesign: HouseDesign;
  rotatedCount: number;
  conflictItemIds: string[];
  reason?: string;
  errorX?: number;
  errorZ?: number;
}

export interface GroupDeleteResult {
  nextDesign: HouseDesign;
  deletedCount: number;
  costDelta: number;
}

export interface ContinuousFurniturePreview {
  ok: boolean;
  x: number;
  z: number;
  rotDeg: number;
  nextDesign: HouseDesign;
  previewDesign: HouseDesign;
  conflictItemIds: string[];
  reason?: string;
  snapGuides: SnapGuide[];
  snappedTo: 'free' | 'grid' | 'wall' | 'item';
  costDelta: number;
}

export interface ContinuousWindowPreview {
  ok: boolean;
  window: WallOpening;
  nextDesign: HouseDesign;
  previewDesign: HouseDesign;
  conflictItemIds: string[];
  reason?: string;
}

export const FREE_MOVE_STEP_M = 0.02;
export const DEFAULT_SNAP_CONFIG: SnapConfig = {
  enabled: true,
  stepM: 0.25,
  freeMoveBypass: false,
  edgeSnapThresholdM: 0.16,
};
export const SNAP_STEP_OPTIONS: ReadonlyArray<SnapStepM> = [0.1, 0.25, 0.5];

type FurnitureSample = Extract<EyedropperSample, { kind: 'furniture' }>;
type WallSample = Extract<EyedropperSample, { kind: 'wall' }>;
type WindowSample = Extract<EyedropperSample, { kind: 'window' }>;

interface ValidationIssueLike {
  id: string;
  severity: 'error' | 'warn';
  message: string;
  itemId?: string;
  x?: number;
  z?: number;
}

interface SnapCandidate {
  pos: number;
  kind: 'wall' | 'item';
  from: number;
  to: number;
}

function round3(value: number): number {
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value)) * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatMeters(value: number): string {
  return String(round3(value));
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => cloneValue(entry));
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const child = (value as Record<string, unknown>)[key];
      result[key] = child === undefined ? undefined : cloneValue(child);
    }
    return result;
  }
  return value;
}

function getInteriorWalls(design: HouseDesign, floor: 1 | 2): InteriorWall[] {
  if (floor === 2 && design.upperFloor) return design.upperFloor.interiorWalls;
  return design.interiorWalls;
}

function withExteriorWindows(design: HouseDesign, windows: WallOpening[]): HouseDesign {
  return { ...design, windows };
}

function issueKey(issue: ValidationIssueLike): string {
  return `${issue.id}|${issue.itemId ?? ''}|${issue.message}`;
}

function newErrorIssues(
  baseIssues: ReadonlyArray<ValidationIssueLike>,
  nextIssues: ReadonlyArray<ValidationIssueLike>,
): ValidationIssueLike[] {
  const baseKeys = new Set(baseIssues.map(issueKey));
  return nextIssues.filter((issue) => issue.severity === 'error' && !baseKeys.has(issueKey(issue)));
}

function firstErrorLocation(issues: ReadonlyArray<ValidationIssueLike>): { x?: number; z?: number } {
  for (const issue of issues) {
    if (issue.x !== undefined && issue.z !== undefined) return { x: issue.x, z: issue.z };
  }
  return {};
}

function orientedHalfExtents(item: FurnitureItem): { hx: number; hz: number } {
  const def = FURNITURE_DEFS[item.defId];
  const rect = getFurnitureOrientedRect(item);
  const c = Math.cos(rect.rotRad);
  const s = Math.sin(rect.rotRad);
  return {
    hx: Math.abs(c) * (rect.hx || def.widthM / 2) + Math.abs(s) * (rect.hz || def.depthM / 2),
    hz: Math.abs(s) * (rect.hx || def.widthM / 2) + Math.abs(c) * (rect.hz || def.depthM / 2),
  };
}

function polyEdgeCandidates(
  poly: FootprintPoint[],
  extT: number,
  halfExtent: number,
): number[] {
  const values: number[] = [];
  for (const point of poly) {
    values.push(point.x, point.z);
  }
  const result: number[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (!a || !b) continue;
    if (Math.abs(a.x - b.x) < 0.001) {
      result.push(a.x - extT - halfExtent, a.x + extT + halfExtent);
    } else if (Math.abs(a.z - b.z) < 0.001) {
      result.push(a.z - extT - halfExtent, a.z + extT + halfExtent);
    }
  }
  return result;
}

export function isSnapActive(cfg: SnapConfig): boolean {
  return cfg.enabled && !cfg.freeMoveBypass;
}

export function roundMeters(val: number, stepM: number): number {
  const safeStep = Number.isFinite(stepM) && stepM > 0 ? stepM : 1;
  return round3(Math.round(val / safeStep) * safeStep);
}

export function snapScalar(val: number, cfg: SnapConfig): number {
  return roundMeters(val, isSnapActive(cfg) ? cfg.stepM : FREE_MOVE_STEP_M);
}

export function cloneHouseDesignSnapshot(design: HouseDesign): HouseDesign {
  return cloneValue(design) as HouseDesign;
}

export function getFloorFurniture(design: HouseDesign, floor: 1 | 2): FurnitureItem[] {
  if (floor === 2 && design.upperFloor) return design.upperFloor.furniture;
  return design.furniture;
}

export function withFloorFurniture(
  design: HouseDesign,
  floor: 1 | 2,
  list: FurnitureItem[],
): HouseDesign {
  if (floor === 2 && design.upperFloor) {
    return { ...design, upperFloor: { ...design.upperFloor, furniture: list } };
  }
  return { ...design, furniture: list };
}

export function sampleFromFurniture(item: FurnitureItem, floor: 1 | 2): EyedropperSample {
  const def = FURNITURE_DEFS[item.defId];
  return {
    kind: 'furniture',
    defId: item.defId,
    rotDeg: item.rotDeg,
    colorOverride: item.colorOverride,
    floor,
    label: `${def.name} · ${round3(item.rotDeg)}°`,
  };
}

export function sampleFromWall(wall: InteriorWall): EyedropperSample {
  const doorWidthM = wall.doorWidthM;
  return {
    kind: 'wall',
    hasDoor: wall.hasDoor,
    doorOffsetRatio: wall.doorOffsetRatio,
    doorWidthM,
    label: wall.hasDoor ? `带门隔墙 · ${formatMeters(doorWidthM)}m` : '实心隔墙',
  };
}

export function sampleFromWindow(win: WallOpening): EyedropperSample {
  return {
    kind: 'window',
    widthM: win.widthM,
    heightM: win.heightM,
    sillM: win.sillM,
    label: `窗户 ${formatMeters(win.widthM)}×${formatMeters(win.heightM)}m`,
  };
}

export function snapWallEndpoint(
  design: HouseDesign,
  rawX: number,
  rawZ: number,
  cfg: SnapConfig,
  maxHalfW?: number,
  maxHalfD?: number,
): { x: number; z: number; guides: SnapGuide[]; snappedTo: 'free' | 'grid' | 'wall' } {
  const bounds = computeFootprintBounds(getHouseFootprint(design));
  const halfW = maxHalfW ?? bounds.widthM / 2;
  const halfD = maxHalfD ?? bounds.depthM / 2;

  if (!isSnapActive(cfg)) {
    return {
      x: roundMeters(clamp(rawX, -halfW, halfW), FREE_MOVE_STEP_M),
      z: roundMeters(clamp(rawZ, -halfD, halfD), FREE_MOVE_STEP_M),
      guides: [],
      snappedTo: 'free',
    };
  }

  const poly = getHouseFootprint(design);
  const extT = HOUSE_LIMITS.exteriorWallThicknessM;
  const referencePoints: Array<{ x: number; z: number }> = [];
  for (const wallFloor of [1, 2] as const) {
    for (const wall of getInteriorWalls(design, wallFloor)) {
      referencePoints.push({ x: wall.x1, z: wall.z1 }, { x: wall.x2, z: wall.z2 });
    }
  }
  for (const point of poly) {
    referencePoints.push({ x: point.x, z: point.z });
    referencePoints.push({
      x: point.x + (point.x >= bounds.minX && point.x < 0 ? extT : point.x > 0 ? -extT : 0),
      z: point.z + (point.z >= bounds.minZ && point.z < 0 ? extT : point.z > 0 ? -extT : 0),
    });
  }

  let bestPoint: { x: number; z: number } | null = null;
  let bestDistance = cfg.edgeSnapThresholdM;
  for (const point of referencePoints) {
    const distance = Math.hypot(rawX - point.x, rawZ - point.z);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestPoint = point;
    }
  }

  if (bestPoint) {
    const x = roundMeters(clamp(bestPoint.x, -halfW, halfW), 0.001);
    const z = roundMeters(clamp(bestPoint.z, -halfD, halfD), 0.001);
    return {
      x,
      z,
      guides: [
        { axis: 'x', pos: x, from: Math.min(z - 0.6, z), to: z + 0.6, kind: 'wall' },
        { axis: 'z', pos: z, from: x - 0.6, to: x + 0.6, kind: 'wall' },
      ],
      snappedTo: 'wall',
    };
  }

  const x = roundMeters(clamp(rawX, -halfW, halfW), cfg.stepM);
  const z = roundMeters(clamp(rawZ, -halfD, halfD), cfg.stepM);
  const guides: SnapGuide[] = [];
  if (Math.abs(x - rawX) > 1e-6) {
    guides.push({ axis: 'x', pos: x, from: z - 0.5, to: z + 0.5, kind: 'grid' });
  }
  if (Math.abs(z - rawZ) > 1e-6) {
    guides.push({ axis: 'z', pos: z, from: x - 0.5, to: x + 0.5, kind: 'grid' });
  }
  return { x, z, guides, snappedTo: 'grid' };
}

export function snapFurniturePoint(
  design: HouseDesign,
  floor: 1 | 2,
  defId: FurnitureDefId,
  rotDeg: number,
  rawX: number,
  rawZ: number,
  excludeIds: ReadonlySet<string>,
  cfg: SnapConfig,
): { x: number; z: number; guides: SnapGuide[]; snappedTo: 'free' | 'grid' | 'wall' | 'item' } {
  const def = FURNITURE_DEFS[defId];
  const hx = def.widthM / 2;
  const hz = def.depthM / 2;
  const rotRad = -(rotDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rotRad));
  const s = Math.abs(Math.sin(rotRad));
  const aabbHx = c * hx + s * hz;
  const aabbHz = s * hx + c * hz;

  if (!isSnapActive(cfg)) {
    return {
      x: snapScalar(rawX, cfg),
      z: snapScalar(rawZ, cfg),
      guides: [],
      snappedTo: 'free',
    };
  }

  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const extT = HOUSE_LIMITS.exteriorWallThicknessM;
  const intHalf = HOUSE_LIMITS.interiorWallThicknessM / 2;
  const xCandidates: SnapCandidate[] = [];
  const zCandidates: SnapCandidate[] = [];

  const minInnerX = bounds.minX + extT + aabbHx;
  const maxInnerX = bounds.maxX - extT - aabbHx;
  const minInnerZ = bounds.minZ + extT + aabbHz;
  const maxInnerZ = bounds.maxZ - extT - aabbHz;
  xCandidates.push(
    { pos: minInnerX, kind: 'wall', from: bounds.minZ, to: bounds.maxZ },
    { pos: maxInnerX, kind: 'wall', from: bounds.minZ, to: bounds.maxZ },
  );
  zCandidates.push(
    { pos: minInnerZ, kind: 'wall', from: bounds.minX, to: bounds.maxX },
    { pos: maxInnerZ, kind: 'wall', from: bounds.minX, to: bounds.maxX },
  );

  const polyXs = polyEdgeCandidates(poly, extT, aabbHx);
  const polyZs = polyEdgeCandidates(poly, extT, aabbHz);
  for (const pos of polyXs) {
    xCandidates.push({ pos, kind: 'wall', from: bounds.minZ, to: bounds.maxZ });
  }
  for (const pos of polyZs) {
    zCandidates.push({ pos, kind: 'wall', from: bounds.minX, to: bounds.maxX });
  }

  for (const wall of getInteriorWalls(design, floor)) {
    if (Math.abs(wall.x1 - wall.x2) < 0.001) {
      const minZ = Math.min(wall.z1, wall.z2);
      const maxZ = Math.max(wall.z1, wall.z2);
      const offset = intHalf + aabbHx;
      xCandidates.push(
        { pos: wall.x1 - offset, kind: 'wall', from: minZ - aabbHz, to: maxZ + aabbHz },
        { pos: wall.x1 + offset, kind: 'wall', from: minZ - aabbHz, to: maxZ + aabbHz },
      );
    } else if (Math.abs(wall.z1 - wall.z2) < 0.001) {
      const minX = Math.min(wall.x1, wall.x2);
      const maxX = Math.max(wall.x1, wall.x2);
      const offset = intHalf + aabbHz;
      zCandidates.push(
        { pos: wall.z1 - offset, kind: 'wall', from: minX - aabbHx, to: maxX + aabbHx },
        { pos: wall.z1 + offset, kind: 'wall', from: minX - aabbHx, to: maxX + aabbHx },
      );
    }
  }

  for (const item of getFloorFurniture(design, floor)) {
    if (excludeIds.has(item.id)) continue;
    if (item.parentId && isSurfaceProp(item.defId)) continue;
    const center = getFurnitureOrientedRect(item);
    const other = orientedHalfExtents(item);
    const otherMinX = center.cx - other.hx;
    const otherMaxX = center.cx + other.hx;
    const otherMinZ = center.cz - other.hz;
    const otherMaxZ = center.cz + other.hz;
    xCandidates.push(
      { pos: otherMinX - aabbHx, kind: 'item', from: otherMinZ, to: otherMaxZ },
      { pos: otherMaxX + aabbHx, kind: 'item', from: otherMinZ, to: otherMaxZ },
      { pos: otherMinX - other.hx - aabbHx, kind: 'item', from: otherMinZ, to: otherMaxZ },
      { pos: otherMinX + other.hx - aabbHx, kind: 'item', from: otherMinZ, to: otherMaxZ },
      { pos: center.cx, kind: 'item', from: otherMinZ, to: otherMaxZ },
    );
    zCandidates.push(
      { pos: otherMinZ - aabbHz, kind: 'item', from: otherMinX, to: otherMaxX },
      { pos: otherMaxZ + aabbHz, kind: 'item', from: otherMinX, to: otherMaxX },
      { pos: otherMinZ + other.hz - aabbHz, kind: 'item', from: otherMinX, to: otherMaxX },
      { pos: otherMaxZ - other.hz - aabbHz, kind: 'item', from: otherMinX, to: otherMaxX },
      { pos: center.cz, kind: 'item', from: otherMinX, to: otherMaxX },
    );
  }

  const choose = (
    raw: number,
    candidates: SnapCandidate[],
    otherRaw: number,
  ): { value: number; candidate: SnapCandidate | null } => {
    let best: SnapCandidate | null = null;
    let bestDelta = cfg.edgeSnapThresholdM + 1e-9;
    for (const candidate of candidates) {
      const delta = Math.abs(candidate.pos - raw);
      if (delta <= cfg.edgeSnapThresholdM && delta < bestDelta) {
        bestDelta = delta;
        best = candidate;
      }
    }
    if (best) return { value: round3(best.pos), candidate: best };
    const value = snapScalar(raw, cfg);
    return {
      value,
      candidate: {
        pos: value,
        kind: 'wall',
        from: otherRaw - 0.5,
        to: otherRaw + 0.5,
      },
    };
  };

  const xChoice = choose(rawX, xCandidates, rawZ);
  const zChoice = choose(rawZ, zCandidates, rawX);
  const xSnapped = xChoice.candidate !== null && xChoice.candidate.kind !== 'wall' || (xChoice.candidate?.kind === 'wall' && Math.abs(xChoice.value - snapScalar(rawX, cfg)) > 1e-6 && xCandidates.some((candidate) => Math.abs(candidate.pos - rawX) <= cfg.edgeSnapThresholdM));
  const zSnapped = (zChoice.candidate !== null && zChoice.candidate.kind !== 'wall') || (zChoice.candidate?.kind === 'wall' && zCandidates.some((candidate) => Math.abs(candidate.pos - rawZ) <= cfg.edgeSnapThresholdM));

  const guides: SnapGuide[] = [];
  if (xSnapped && xChoice.candidate) {
    guides.push({
      axis: 'x',
      pos: xChoice.value,
      from: Math.min(zChoice.value - aabbHz, xChoice.candidate.from),
      to: Math.max(zChoice.value + aabbHz, xChoice.candidate.to),
      kind: xChoice.candidate.kind,
    });
  }
  if (zSnapped && zChoice.candidate) {
    guides.push({
      axis: 'z',
      pos: zChoice.value,
      from: Math.min(xChoice.value - aabbHx, zChoice.candidate.from),
      to: Math.max(xChoice.value + aabbHx, zChoice.candidate.to),
      kind: zChoice.candidate.kind,
    });
  }

  const kind = xSnapped || zSnapped
    ? (xChoice.candidate?.kind === 'item' || zChoice.candidate?.kind === 'item' ? 'item' : 'wall')
    : 'grid';

  return {
    x: xChoice.value,
    z: zChoice.value,
    guides,
    snappedTo: kind,
  };
}

export function getItemsInMarquee(
  design: HouseDesign,
  floor: 1 | 2,
  box: SelectionBox,
): string[] {
  const minX = Math.min(box.x0, box.x1);
  const maxX = Math.max(box.x0, box.x1);
  const minZ = Math.min(box.z0, box.z1);
  const maxZ = Math.max(box.z0, box.z1);
  const ids: string[] = [];
  for (const item of getFloorFurniture(design, floor)) {
    if (item.parentId && isSurfaceProp(item.defId)) continue;
    const rect = getFurnitureOrientedRect(item);
    const half = orientedHalfExtents(item);
    const inside = item.x >= minX && item.x <= maxX && item.z >= minZ && item.z <= maxZ;
    const intersects =
      rect.cx + half.hx >= minX &&
      rect.cx - half.hx <= maxX &&
      rect.cz + half.hz >= minZ &&
      rect.cz - half.hz <= maxZ;
    if (inside || intersects) ids.push(item.id);
  }
  return ids;
}

export function toggleSelectionId(
  current: readonly string[],
  id: string,
  additive: boolean,
): string[] {
  if (!additive) return [id];
  const unique = Array.from(new Set(current));
  if (unique.includes(id)) return unique.filter((entry) => entry !== id);
  return [...unique, id];
}

export function computeSelectionCentroid(
  design: HouseDesign,
  floor: 1 | 2,
  selectedIds: ReadonlySet<string>,
): { x: number; z: number } | null {
  let x = 0;
  let z = 0;
  let count = 0;
  for (const item of getFloorFurniture(design, floor)) {
    if (!selectedIds.has(item.id)) continue;
    x += item.x;
    z += item.z;
    count += 1;
  }
  if (count === 0) return null;
  return { x: round3(x / count), z: round3(z / count) };
}

export function summarizeSelectionCost(
  design: HouseDesign,
  floor: 1 | 2,
  selectedIds: ReadonlySet<string>,
): { count: number; totalCost: number; totalBeds: number; label: string } {
  let count = 0;
  let totalCost = 0;
  let totalBeds = 0;
  for (const item of getFloorFurniture(design, floor)) {
    if (!selectedIds.has(item.id)) continue;
    const def = FURNITURE_DEFS[item.defId];
    count += 1;
    totalCost += def.cost;
    totalBeds += def.beds;
  }
  const label =
    count === 0
      ? '未选中家具'
      : `已选 ${count} 件 · ¥${totalCost}${totalBeds > 0 ? ` · ${totalBeds} 床位` : ''}`;
  return { count, totalCost, totalBeds, label };
}

export function buildWallFromSample(
  start: { x: number; z: number },
  end: { x: number; z: number },
  sample: WallSample | null,
  newId: string,
): InteriorWall | null {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  let x2 = round3(end.x);
  let z2 = round3(end.z);
  if (Math.abs(dx) >= Math.abs(dz)) z2 = round3(start.z);
  else x2 = round3(start.x);
  const x1 = round3(start.x);
  const z1 = round3(start.z);
  if (Math.hypot(x2 - x1, z2 - z1) < 1.2) return null;
  return {
    id: newId,
    x1,
    z1,
    x2,
    z2,
    hasDoor: sample ? sample.hasDoor : true,
    doorOffsetRatio: sample ? sample.doorOffsetRatio : 0.5,
    doorWidthM: sample ? sample.doorWidthM : 0.94,
  } as InteriorWall;
}

export function previewContinuousFurniture(
  design: HouseDesign,
  floor: 1 | 2,
  sample: FurnitureSample,
  rawX: number,
  rawZ: number,
  newId: string,
  cfg: SnapConfig,
): ContinuousFurniturePreview {
  const snapped = snapFurniturePoint(
    design,
    floor,
    sample.defId,
    sample.rotDeg,
    rawX,
    rawZ,
    new Set<string>(),
    cfg,
  );
  const item = {
    id: newId,
    defId: sample.defId,
    x: snapped.x,
    z: snapped.z,
    rotDeg: sample.rotDeg,
    colorOverride: sample.colorOverride,
  } as FurnitureItem;
  const previewDesign = withFloorFurniture(
    design,
    floor,
    [...getFloorFurniture(design, floor), item],
  );
  const baseEv = validateHouseDesign(design);
  const ev = validateHouseDesign(previewDesign);
  const newItemIssues = ev.issues.filter(
    (issue) => issue.itemId === newId || issue.x === item.x && issue.z === item.z && issue.severity === 'error',
  );
  const addedErrors = newErrorIssues(baseEv.issues, ev.issues);
  const newConflict = ev.conflictItemIds.includes(newId) || newItemIssues.length > 0 || addedErrors.length > 0;
  const preExistingOnly =
    !ev.valid &&
    baseEv.issues.some((issue) => issue.severity === 'error') &&
    addedErrors.length === 0 &&
    !ev.conflictItemIds.includes(newId);
  const ok = !newConflict && (ev.valid || preExistingOnly);
  const reasonIssue =
    newItemIssues[0] ??
    addedErrors[0] ??
    ev.issues.find((issue) => issue.itemId === newId);
  const costDelta = round3(ev.totalDesignCost - baseEv.totalDesignCost);

  return {
    ok,
    x: snapped.x,
    z: snapped.z,
    rotDeg: sample.rotDeg,
    nextDesign: ok ? previewDesign : design,
    previewDesign,
    conflictItemIds: ok ? [] : Array.from(new Set([newId, ...ev.conflictItemIds])),
    reason: ok ? undefined : reasonIssue?.message ?? '此处无法放置该家具（与墙体或其他家具冲突）',
    snapGuides: snapped.guides,
    snappedTo: snapped.snappedTo,
    costDelta: ok ? costDelta : costDelta,
  };
}

export function previewContinuousWindow(
  design: HouseDesign,
  edge: FootprintEdge,
  sample: WindowSample,
  rawX: number,
  rawZ: number,
  newId: string,
  cfg: SnapConfig,
): ContinuousWindowPreview {
  const rawAlong = edge.axis === 'x' ? rawX : rawZ;
  const step = isSnapActive(cfg) ? cfg.stepM : FREE_MOVE_STEP_M;
  const margin = 0.18;
  const halfSpan = edge.length / 2 - margin - sample.widthM / 2;
  const alongEdge = roundMeters(rawAlong, step);
  const midAlong = edge.axis === 'x' ? edge.midX : edge.midZ;
  let distFromMid = roundMeters(alongEdge - midAlong, step);
  const minDist = Math.max(-edge.length / 2 + margin + sample.widthM / 2, -halfSpan);
  const maxDist = Math.min(edge.length / 2 - margin - sample.widthM / 2, halfSpan);
  const ux = (edge.x2 - edge.x1) / edge.length;
  const uz = (edge.z2 - edge.z1) / edge.length;

  if (halfSpan < 0) {
    const fallback: WallOpening = {
      id: newId,
      wall: edge.side,
      kind: 'window',
      offsetM: 0,
      widthM: sample.widthM,
      heightM: sample.heightM,
      sillM: sample.sillM,
      localX: round3(edge.midX),
      localZ: round3(edge.midZ),
    };
    return {
      ok: false,
      window: fallback,
      nextDesign: design,
      previewDesign: design,
      conflictItemIds: [],
      reason: '该段外墙过短，无法容纳此窗户',
    };
  }

  distFromMid = roundMeters(clamp(distFromMid, minDist, maxDist), 0.001);
  const localX = round3(edge.midX + ux * distFromMid);
  const localZ = round3(edge.midZ + uz * distFromMid);
  const window: WallOpening = {
    id: newId,
    wall: edge.side,
    kind: 'window',
    offsetM: distFromMid,
    widthM: sample.widthM,
    heightM: sample.heightM,
    sillM: sample.sillM,
    localX,
    localZ,
  };
  const previewDesign = withExteriorWindows(design, [...design.windows, window]);
  const baseEv = validateHouseDesign(design);
  const ev = validateHouseDesign(previewDesign);
  const resolved = resolveOpeningOnFootprint(design, window);
  const ownIssues = ev.issues.filter(
    (issue) => issue.id.includes(newId) || issue.itemId === newId,
  );
  const addedErrors = newErrorIssues(baseEv.issues, ev.issues);
  const relatedIssues = addedErrors.filter((issue) =>
    issue.id.startsWith('op_') ||
    issue.id.startsWith('opening') ||
    issue.id.includes('window'),
  );
  const failureIssues = ownIssues.length > 0 ? ownIssues : relatedIssues;
  const ok =
    resolved.fitsOnEdge &&
    !ev.conflictItemIds.includes(newId) &&
    failureIssues.length === 0 &&
    (ev.valid || (!baseEv.valid && newErrorIssues(baseEv.issues, ev.issues).length === 0));

  return {
    ok,
    window,
    nextDesign: ok ? previewDesign : design,
    previewDesign,
    conflictItemIds: ok ? [] : ev.conflictItemIds,
    reason: ok
      ? undefined
      : failureIssues[0]?.message ?? (!resolved.fitsOnEdge ? '窗户超出该墙段的安全边距' : '此处窗户与现有门窗重叠或墙段过短'),
  };
}

export function applyGroupMove(
  design: HouseDesign,
  floor: 1 | 2,
  selectedIds: ReadonlySet<string>,
  deltaX: number,
  deltaZ: number,
  cfg: SnapConfig,
  anchorItemId?: string,
): GroupMoveResult {
  const currentList = getFloorFurniture(design, floor);
  const movedItems = currentList.filter((item) => selectedIds.has(item.id));
  const movedIds = new Set(movedItems.map((item) => item.id));
  let appliedDeltaX = round3(deltaX);
  let appliedDeltaZ = round3(deltaZ);
  let guides: SnapGuide[] = [];
  let snappedTo: GroupMoveResult['snappedTo'] = 'grid';

  const anchor = anchorItemId && movedIds.has(anchorItemId)
    ? movedItems.find((item) => item.id === anchorItemId)
    : undefined;

  if (anchor) {
    const snapped = snapFurniturePoint(
      design,
      floor,
      anchor.defId,
      anchor.rotDeg,
      anchor.x + deltaX,
      anchor.z + deltaZ,
      selectedIds,
      cfg,
    );
    appliedDeltaX = round3(snapped.x - anchor.x);
    appliedDeltaZ = round3(snapped.z - anchor.z);
    guides = snapped.guides;
    snappedTo = snapped.snappedTo;
  } else {
    appliedDeltaX = roundMeters(snapScalar(deltaX, cfg), 0.001);
    appliedDeltaZ = roundMeters(snapScalar(deltaZ, cfg), 0.001);
    if (appliedDeltaX !== 0 || appliedDeltaZ !== 0) {
      snappedTo = isSnapActive(cfg) ? 'grid' : 'free';
    } else {
      snappedTo = 'free';
    }
  }

  const movedList = currentList.map((item) =>
    selectedIds.has(item.id)
      ? { ...item, x: round3(item.x + appliedDeltaX), z: round3(item.z + appliedDeltaZ) }
      : item,
  );
  const nextList = syncPropsWithHosts(movedList);
  const previewDesign = withFloorFurniture(design, floor, nextList);
  const baseEv = validateHouseDesign(design);
  const nextEv = validateHouseDesign(previewDesign);
  const movedConflicts = nextEv.conflictItemIds.filter((id) => movedIds.has(id));
  const addedErrors = newErrorIssues(baseEv.issues, nextEv.issues);
  const invalid =
    movedConflicts.length > 0 ||
    (baseEv.valid && !nextEv.valid) ||
    addedErrors.length > 0 ||
    (baseEv.entranceClear && !nextEv.entranceClear);

  if (!invalid) {
    return {
      ok: true,
      nextDesign: previewDesign,
      previewDesign,
      movedCount: movedItems.length,
      conflictItemIds: [],
      conflictCount: 0,
      costDelta: Math.round(nextEv.totalDesignCost - baseEv.totalDesignCost),
      appliedDeltaX,
      appliedDeltaZ,
      snapGuides: guides,
      snappedTo,
    };
  }

  const relatedIds = movedConflicts.length > 0
    ? movedConflicts
    : addedErrors.map((issue) => issue.itemId).filter((id): id is string => Boolean(id && movedIds.has(id)));
  const conflictIds = relatedIds.length > 0 ? Array.from(new Set(relatedIds)) : movedItems.map((item) => item.id);
  const location = firstErrorLocation(addedErrors.length > 0 ? addedErrors : nextEv.issues);
  const reason = addedErrors[0]?.message ??
    (movedConflicts.length > 0
      ? `组内有 ${movedConflicts.length} 件家具与内隔墙或其他家具冲突，已整组取消`
      : '移动后阻塞入户门、通道或楼梯，已整组取消');

  return {
    ok: false,
    nextDesign: design,
    previewDesign,
    movedCount: movedItems.length,
    conflictItemIds: conflictIds,
    conflictCount: conflictIds.length,
    reason,
    errorX: location.x,
    errorZ: location.z,
    costDelta: 0,
    appliedDeltaX,
    appliedDeltaZ,
    snapGuides: guides,
    snappedTo,
  };
}

export function applyGroupRotate(
  design: HouseDesign,
  floor: 1 | 2,
  selectedIds: ReadonlySet<string>,
  deltaDeg: number,
): GroupRotateResult {
  const centroid = computeSelectionCentroid(design, floor, selectedIds);
  const currentList = getFloorFurniture(design, floor);
  const rotatedIds = new Set<string>();
  const theta = -(deltaDeg * Math.PI) / 180;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const rotatedList = currentList.map((item) => {
    if (!selectedIds.has(item.id)) return item;
    rotatedIds.add(item.id);
    let x = item.x;
    let z = item.z;
    if (centroid) {
      const dx = item.x - centroid.x;
      const dz = item.z - centroid.z;
      x = round3(centroid.x + c * dx + s * dz);
      z = round3(centroid.z - s * dx + c * dz);
    }
    return {
      ...item,
      x,
      z,
      rotDeg: round3(item.rotDeg + deltaDeg),
    };
  });
  const nextList = syncPropsWithHosts(rotatedList);
  const previewDesign = withFloorFurniture(design, floor, nextList);
  const baseEv = validateHouseDesign(design);
  const nextEv = validateHouseDesign(previewDesign);
  const rotatedConflicts = nextEv.conflictItemIds.filter((id) => rotatedIds.has(id));
  const addedErrors = newErrorIssues(baseEv.issues, nextEv.issues);
  const invalid =
    rotatedConflicts.length > 0 ||
    (baseEv.valid && !nextEv.valid) ||
    addedErrors.length > 0 ||
    (baseEv.entranceClear && !nextEv.entranceClear);

  if (!invalid) {
    return {
      ok: true,
      nextDesign: previewDesign,
      previewDesign,
      rotatedCount: rotatedIds.size,
      conflictItemIds: [],
    };
  }

  const location = firstErrorLocation(addedErrors);
  const conflictItemIds = rotatedConflicts.length > 0
    ? rotatedConflicts
    : Array.from(rotatedIds);
  return {
    ok: false,
    nextDesign: design,
    previewDesign,
    rotatedCount: rotatedIds.size,
    conflictItemIds,
    reason: addedErrors[0]?.message ??
      (rotatedConflicts.length > 0
        ? `旋转后 ${rotatedConflicts.length} 件家具与墙体或其他家具冲突，已取消`
        : '旋转后阻塞入户门或通道，已取消'),
    errorX: location.x,
    errorZ: location.z,
  };
}

export function deleteSelectedFurniture(
  design: HouseDesign,
  floor: 1 | 2,
  selectedIds: ReadonlySet<string>,
): GroupDeleteResult {
  const currentList = getFloorFurniture(design, floor);
  const removedHostIds = new Set<string>(
    currentList.filter((item) => selectedIds.has(item.id)).map((item) => item.id),
  );
  let deletedCount = 0;
  let cost = 0;
  const nextList = currentList.filter((item) => {
    const remove = selectedIds.has(item.id) || (item.parentId !== undefined && removedHostIds.has(item.parentId));
    if (!remove) return true;
    deletedCount += 1;
    cost += FURNITURE_DEFS[item.defId].cost;
    return false;
  });
  return {
    nextDesign: deletedCount > 0 ? withFloorFurniture(design, floor, nextList) : design,
    deletedCount,
    costDelta: -cost,
  };
}
