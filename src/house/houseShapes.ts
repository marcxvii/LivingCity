import type {
  AsymmetricRoofConfig,
  BayWindowStyle,
  FootprintPoint,
  HouseBayWindow,
  HouseDesign,
  ValidationIssue,
  WallOpening,
  WallSide,
} from './houseTypes';
import { HOUSE_LIMITS } from './houseTypes';
import type { FootprintEdge, FootprintRect } from './houseFootprint';
import {
  getFootprintEdges,
  getHouseFootprint,
  isPointInFootprint,
  resolveOpeningOnFootprint,
} from './houseFootprint';
import type { PorchStyle } from '../content/furniture';

export const BAY_WINDOW_LIMITS = {
  minWidthM: 1.5,
  maxWidthM: 3.2,
  minDepthM: 0.48,
  maxDepthM: 0.92,
  minSillM: 0.42,
  maxSillM: 0.95,
  minHeightM: 1.2,
  maxHeightM: 1.95,
  minGapFromOpeningM: 0.22,
} as const;

export const DEFAULT_ASYMMETRIC_ROOF_CONFIG: Required<AsymmetricRoofConfig> = {
  ridgeBias: 0.33,
  ridgeAxis: 'auto',
  overhangShortM: 0.36,
  overhangLongM: 0.58,
  clerestoryDropM: 0,
  ridgeHeightScale: 1.08,
};

export const BAY_WINDOW_BASE_COST = 160;
export const BAY_WINDOW_DEPTH_COST_PER_M = 120;
export const BAY_WINDOW_BENCH_COST = 55;
export const ARCHED_PORCH_EXTRA_COST = 95;
export const ASYMMETRIC_ROOF_EXTRA_COST = 70;

function round3(v: number): number {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rightOfEdge(edge: FootprintEdge): { x: number; z: number } {
  return { x: edge.outNz, z: -edge.outNx };
}

function pointAlongRight(edge: FootprintEdge, u: number): { x: number; z: number } {
  const right = rightOfEdge(edge);
  return {
    x: edge.midX + right.x * u,
    z: edge.midZ + right.z * u,
  };
}

function projectAlongRight(edge: FootprintEdge, x: number, z: number): number {
  const right = rightOfEdge(edge);
  return (x - edge.midX) * right.x + (z - edge.midZ) * right.z;
}

function distanceToEdgeLine(x: number, z: number, edge: FootprintEdge): { perp: number; alongFromStart: number } {
  const dx = edge.x2 - edge.x1;
  const dz = edge.z2 - edge.z1;
  const len = Math.max(1e-6, edge.length);
  const alongFromStart = ((x - edge.x1) * dx + (z - edge.z1) * dz) / len;
  const px = edge.x1 + (dx / len) * alongFromStart;
  const pz = edge.z1 + (dz / len) * alongFromStart;
  return { perp: Math.hypot(x - px, z - pz), alongFromStart };
}

export interface BayWindowFacetSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  length: number;
  outNx: number;
  outNz: number;
  midX: number;
  midZ: number;
  kind: 'left' | 'front' | 'right';
}

export interface ResolvedBayWindowGeometry {
  bay: HouseBayWindow;
  style: BayWindowStyle;
  edge: FootprintEdge;
  opening: WallOpening;
  centerX: number;
  centerZ: number;
  distFromMid: number;
  onEdge: boolean;
  fitsOnEdge: boolean;
  floorPolygon: FootprintPoint[];
  localFloorPoly2D: Array<{ x: number; z: number }>;
  facets: BayWindowFacetSegment[];
  headY: number;
  sillY: number;
  depthM: number;
  widthM: number;
  benchDepthM: number;
}

export function bayWindowToOpening(bay: HouseBayWindow): WallOpening {
  return {
    id: bay.id,
    wall: bay.wall,
    offsetM: bay.offsetM,
    widthM: bay.widthM,
    heightM: bay.heightM,
    sillM: bay.sillM,
    kind: 'window',
    ...(bay.localX !== undefined ? { localX: bay.localX } : {}),
    ...(bay.localZ !== undefined ? { localZ: bay.localZ } : {}),
  };
}

export function resolveBayWindowGeometry(
  design: HouseDesign,
  bay: HouseBayWindow,
): ResolvedBayWindowGeometry {
  const style: BayWindowStyle = bay.style ?? 'trapezoid';
  const widthM = bay.widthM;
  const depthM = bay.depthM;
  const opening = bayWindowToOpening(bay);
  const resolved = resolveOpeningOnFootprint(design, opening);
  const edge = resolved.edge;

  const anchorX =
    bay.localX !== undefined && bay.localZ !== undefined ? bay.localX : resolved.x;
  const anchorZ =
    bay.localX !== undefined && bay.localZ !== undefined ? bay.localZ : resolved.z;
  const lineInfo = distanceToEdgeLine(anchorX, anchorZ, edge);
  const uCenter = projectAlongRight(edge, anchorX, anchorZ);
  const wallCenter = pointAlongRight(edge, uCenter);
  const right = rightOfEdge(edge);
  const outX = edge.outNx;
  const outZ = edge.outNz;

  const frontW =
    style === 'trapezoid'
      ? Math.max(widthM * 0.62, widthM - depthM * 0.9, widthM * 0.56)
      : widthM;
  const frontHalf = frontW * 0.5;
  const halfW = widthM * 0.5;

  const localPts = [
    { x: -halfW, z: 0 },
    { x: -frontHalf, z: depthM },
    { x: frontHalf, z: depthM },
    { x: halfW, z: 0 },
  ];
  const localFloorPoly2D = localPts.map((p) => ({ x: round3(p.x), z: round3(p.z) }));
  const floorPolygon: FootprintPoint[] = localPts.map((p) => ({
    x: round3(wallCenter.x + right.x * p.x + outX * p.z),
    z: round3(wallCenter.z + right.z * p.x + outZ * p.z),
  }));

  const bayInteriorX = wallCenter.x + outX * depthM * 0.45;
  const bayInteriorZ = wallCenter.z + outZ * depthM * 0.45;
  const makeFacet = (
    a: FootprintPoint,
    b: FootprintPoint,
    kind: 'left' | 'front' | 'right',
  ): BayWindowFacetSegment => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const safeLen = Math.max(1e-6, length);
    let nx = dz / safeLen;
    let nz = -dx / safeLen;
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    if (nx * (midX - bayInteriorX) + nz * (midZ - bayInteriorZ) < 0) {
      nx = -nx;
      nz = -nz;
    }
    return {
      x1: a.x,
      z1: a.z,
      x2: b.x,
      z2: b.z,
      length: round3(length),
      outNx: round3(nx),
      outNz: round3(nz),
      midX: round3(midX),
      midZ: round3(midZ),
      kind,
    };
  };

  const facets: BayWindowFacetSegment[] = [
    makeFacet(floorPolygon[0]!, floorPolygon[1]!, 'left'),
    makeFacet(floorPolygon[1]!, floorPolygon[2]!, 'front'),
    makeFacet(floorPolygon[2]!, floorPolygon[3]!, 'right'),
  ];

  const centerX = wallCenter.x + outX * depthM * 0.5;
  const centerZ = wallCenter.z + outZ * depthM * 0.5;
  const onEdge = resolved.onEdge && lineInfo.perp <= 0.35;
  const fitsOnEdge =
    resolved.fitsOnEdge &&
    Math.abs(uCenter) + halfW <= edge.length * 0.5 + 0.01;

  return {
    bay,
    style,
    edge,
    opening,
    centerX: round3(centerX),
    centerZ: round3(centerZ),
    distFromMid: round3(uCenter),
    onEdge,
    fitsOnEdge,
    floorPolygon,
    localFloorPoly2D,
    facets,
    headY: round3(bay.sillM + bay.heightM),
    sillY: round3(bay.sillM),
    depthM: round3(depthM),
    widthM: round3(widthM),
    benchDepthM: bay.seatBench ? round3(Math.max(0.38, depthM * 0.85)) : 0,
  };
}

export function getBayWindowWallCutoutOpenings(design: HouseDesign): WallOpening[] {
  const result: WallOpening[] = [];
  for (const bay of design.bayWindows ?? []) {
    const geom = resolveBayWindowGeometry(design, bay);
    if (geom.onEdge) result.push(geom.opening);
  }
  return result;
}

export function getBayWindowColliderSegments(
  design: HouseDesign,
): Array<{
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  height: number;
  kind: 'exterior';
  bayId: string;
}> {
  const segments: Array<{
    x1: number;
    z1: number;
    x2: number;
    z2: number;
    thickness: number;
    height: number;
    kind: 'exterior';
    bayId: string;
  }> = [];
  for (const bay of design.bayWindows ?? []) {
    const geom = resolveBayWindowGeometry(design, bay);
    if (!geom.onEdge) continue;
    const height = round3(Math.max(design.wallHeightM, bay.sillM + bay.heightM));
    for (const facet of geom.facets) {
      segments.push({
        x1: facet.x1,
        z1: facet.z1,
        x2: facet.x2,
        z2: facet.z2,
        thickness: 0.14,
        height,
        kind: 'exterior',
        bayId: bay.id,
      });
    }
  }
  return segments;
}

export function moveBayWindowsWithDraggedWall(
  prevPoly: readonly FootprintPoint[],
  nextPoly: readonly FootprintPoint[],
  bays: readonly HouseBayWindow[] | undefined,
  movedEdge: FootprintEdge,
  deltaM: number,
  splitRange?: { startDistM: number; endDistM: number },
): HouseBayWindow[] | undefined {
  void nextPoly;
  if (!bays || bays.length === 0) return bays ? [...bays] : undefined;

  const prevEdges = getFootprintEdges(prevPoly.slice());
  const dx = movedEdge.x2 - movedEdge.x1;
  const dz = movedEdge.z2 - movedEdge.z1;

  return bays.map((bay) => {
    let baseX = bay.localX;
    let baseZ = bay.localZ;
    if (baseX === undefined || baseZ === undefined) {
      const matching =
        bay.wall === movedEdge.side
          ? movedEdge
          : prevEdges.find((e) => e.side === bay.wall) ?? movedEdge;
      const p = pointAlongRight(matching, bay.offsetM);
      baseX = p.x;
      baseZ = p.z;
    }

    const lineInfo = distanceToEdgeLine(baseX, baseZ, movedEdge);
    const onMovedEdge =
      bay.wall === movedEdge.side &&
      lineInfo.perp <= 0.6 &&
      lineInfo.alongFromStart >= -0.6 &&
      lineInfo.alongFromStart <= movedEdge.length + 0.6;
    const inSplit =
      !splitRange ||
      (lineInfo.alongFromStart >= splitRange.startDistM - 1e-3 &&
        lineInfo.alongFromStart <= splitRange.endDistM + 1e-3);

    if (onMovedEdge && inSplit) {
      return {
        ...bay,
        localX: round3(baseX + movedEdge.outNx * deltaM),
        localZ: round3(baseZ + movedEdge.outNz * deltaM),
      };
    }
    return {
      ...bay,
      localX: round3(baseX),
      localZ: round3(baseZ),
    };
    void dx;
    void dz;
  });
}

export function mirrorBayWindow(bay: HouseBayWindow, axis: 'x' | 'z'): HouseBayWindow {
  const wallMapX: Record<WallSide, WallSide> = {
    east: 'west',
    west: 'east',
    north: 'north',
    south: 'south',
  };
  const wallMapZ: Record<WallSide, WallSide> = {
    north: 'south',
    south: 'north',
    east: 'east',
    west: 'west',
  };
  const nextWall = axis === 'x' ? wallMapX[bay.wall] : wallMapZ[bay.wall];
  const negateOffset =
    (axis === 'x' && (bay.wall === 'north' || bay.wall === 'south')) ||
    (axis === 'z' && (bay.wall === 'east' || bay.wall === 'west'));
  const next: HouseBayWindow = {
    ...bay,
    wall: nextWall,
    offsetM: round3(negateOffset ? -bay.offsetM : bay.offsetM),
  };
  if (axis === 'x' && next.localX !== undefined) next.localX = round3(-next.localX);
  if (axis === 'z' && next.localZ !== undefined) next.localZ = round3(-next.localZ);
  return next;
}

interface FreeSpan {
  a: number;
  b: number;
}

function subtractIntervals(base: FreeSpan, blocked: FreeSpan[]): FreeSpan[] {
  let spans: FreeSpan[] = [base];
  const sorted = blocked
    .filter((s) => s.b > s.a)
    .sort((a, b) => a.a - b.a);
  for (const b of sorted) {
    const next: FreeSpan[] = [];
    for (const s of spans) {
      if (b.b <= s.a || b.a >= s.b) {
        next.push(s);
      } else {
        if (b.a > s.a) next.push({ a: s.a, b: Math.min(s.b, b.a) });
        if (b.b < s.b) next.push({ a: Math.max(s.a, b.b), b: s.b });
      }
    }
    spans = next;
  }
  return spans.filter((s) => s.b - s.a > 0.01);
}

export function createDefaultBayWindowForEdge(
  design: HouseDesign,
  preferredEdgeIndex: number | undefined,
  newId: string,
): HouseBayWindow | null {
  const poly = getHouseFootprint(design);
  const edges = getFootprintEdges(poly);
  if (edges.length === 0) return null;

  const allOpenings = [design.frontDoor, ...design.windows];
  const resolvedOpenings = allOpenings.map((o) => ({
    opening: o,
    resolved: resolveOpeningOnFootprint(design, o),
  }));
  const existingBays = (design.bayWindows ?? []).map((b) => resolveBayWindowGeometry(design, b));
  const doorEdges = new Set<number>(
    resolvedOpenings
      .filter((r) => r.opening.kind === 'door')
      .map((r) => r.resolved.edge.index),
  );

  const computeFreeSpans = (edge: FootprintEdge): FreeSpan[] => {
    const half = edge.length * 0.5 - 0.12;
    const blocked: FreeSpan[] = [];
    for (const item of resolvedOpenings) {
      if (item.resolved.edge.index !== edge.index) continue;
      const u = projectAlongRight(edge, item.resolved.x, item.resolved.z);
      const gap =
        item.opening.kind === 'door'
          ? 0.36
          : BAY_WINDOW_LIMITS.minGapFromOpeningM;
      blocked.push({
        a: u - item.opening.widthM * 0.5 - gap,
        b: u + item.opening.widthM * 0.5 + gap,
      });
    }
    for (const geom of existingBays) {
      if (geom.edge.index !== edge.index) continue;
      blocked.push({
        a: geom.distFromMid - geom.widthM * 0.5 - BAY_WINDOW_LIMITS.minGapFromOpeningM,
        b: geom.distFromMid + geom.widthM * 0.5 + BAY_WINDOW_LIMITS.minGapFromOpeningM,
      });
    }
    return subtractIntervals({ a: -half, b: half }, blocked);
  };

  const preferred = edges.find((e) => e.index === preferredEdgeIndex);
  const rest = edges
    .filter((e) => e.index !== preferredEdgeIndex)
    .sort((a, b) => {
      const doorDiff = (doorEdges.has(a.index) ? 1 : 0) - (doorEdges.has(b.index) ? 1 : 0);
      return doorDiff !== 0 ? doorDiff : b.length - a.length;
    });
  const candidates = preferred ? [preferred, ...rest] : [...edges].sort((a, b) => {
    const doorDiff = (doorEdges.has(a.index) ? 1 : 0) - (doorEdges.has(b.index) ? 1 : 0);
    return doorDiff !== 0 ? doorDiff : b.length - a.length;
  });

  for (const edge of candidates) {
    const spans = computeFreeSpans(edge).sort((a, b) => b.b - b.a - (a.b - a.a));
    const best = spans[0];
    if (!best || best.b - best.a < BAY_WINDOW_LIMITS.minWidthM) continue;
    const widthM = round3(
      clamp(Math.min(2.0, best.b - best.a), BAY_WINDOW_LIMITS.minWidthM, 2.2),
    );
    const centerU = (best.a + best.b) * 0.5;
    const pos = pointAlongRight(edge, centerU);
    return {
      id: newId,
      wall: edge.side,
      localX: round3(pos.x),
      localZ: round3(pos.z),
      offsetM: round3(centerU),
      widthM,
      depthM: 0.68,
      sillM: 0.56,
      heightM: 1.55,
      style: 'trapezoid',
      seatBench: true,
    };
  }

  const longest = [...edges].sort((a, b) => b.length - a.length)[0]!;
  const pos = pointAlongRight(longest, 0);
  return {
    id: newId,
    wall: longest.side,
    localX: round3(pos.x),
    localZ: round3(pos.z),
    offsetM: 0,
    widthM: round3(clamp(1.8, 1.2, longest.length * 0.8)),
    depthM: 0.68,
    sillM: 0.56,
    heightM: 1.55,
    style: 'trapezoid',
    seatBench: true,
  };
}

export function validateBayWindows(design: HouseDesign): {
  issues: ValidationIssue[];
  conflictIds: string[];
} {
  const issues: ValidationIssue[] = [];
  const conflictSet = new Set<string>();
  const poly = getHouseFootprint(design);
  const bays = design.bayWindows ?? [];
  const geoms = bays.map((b) => resolveBayWindowGeometry(design, b));
  const doorRes = resolveOpeningOnFootprint(design, design.frontDoor);

  const pushIssue = (
    id: string,
    bay: HouseBayWindow,
    geom: ResolvedBayWindowGeometry,
    message: string,
    severity: 'error' | 'warn' = 'error',
    isConflict = true,
  ) => {
    issues.push({
      id,
      severity,
      message,
      itemId: bay.id,
      x: geom.centerX,
      z: geom.centerZ,
      floor: 1,
    });
    if (isConflict) conflictSet.add(bay.id);
  };

  const spanGap = (aMin: number, aMax: number, bMin: number, bMax: number): number =>
    Math.max(aMin - bMax, bMin - aMax);

  for (const geom of geoms) {
    const bay = geom.bay;
    if (bay.widthM < BAY_WINDOW_LIMITS.minWidthM || bay.widthM > BAY_WINDOW_LIMITS.maxWidthM) {
      pushIssue(`bay-width-${bay.id}`, bay, geom, '凸窗宽度超出允许范围（1.5–3.2m）');
    }
    if (bay.depthM < BAY_WINDOW_LIMITS.minDepthM || bay.depthM > BAY_WINDOW_LIMITS.maxDepthM) {
      pushIssue(`bay-depth-${bay.id}`, bay, geom, '凸窗挑出深度超出允许范围（0.48–0.92m）');
    }
    if (bay.sillM < BAY_WINDOW_LIMITS.minSillM || bay.sillM > BAY_WINDOW_LIMITS.maxSillM) {
      pushIssue(`bay-sill-${bay.id}`, bay, geom, '凸窗窗台高超出允许范围（0.42–0.95m）');
    }
    if (bay.heightM < BAY_WINDOW_LIMITS.minHeightM || bay.heightM > BAY_WINDOW_LIMITS.maxHeightM) {
      pushIssue(`bay-height-${bay.id}`, bay, geom, '凸窗高度超出允许范围（1.2–1.95m）');
    }
    if (!geom.onEdge) {
      pushIssue(`bay-off-wall-${bay.id}`, bay, geom, '凸窗已脱离外墙，请拖回墙段上');
    }
    if (!geom.fitsOnEdge) {
      pushIssue(`bay-edge-short-${bay.id}`, bay, geom, '凸窗超出当前墙段长度，墙段过短');
    }

    const frontMid = geom.facets[1]!;
    if (isPointInFootprint(poly, frontMid.midX, frontMid.midZ, -0.1)) {
      pushIssue(
        `bay-in-courtyard-${bay.id}`,
        bay,
        geom,
        '凸窗外沿伸入房屋凹院或室内，请调整位置',
      );
    }

    const aMin = geom.distFromMid - geom.widthM * 0.5;
    const aMax = geom.distFromMid + geom.widthM * 0.5;

    if (doorRes.edge.index === geom.edge.index) {
      const doorRight = rightOfEdge(geom.edge);
      const doorU =
        (doorRes.x - geom.edge.midX) * doorRight.x +
        (doorRes.z - geom.edge.midZ) * doorRight.z;
      const gap = spanGap(
        aMin,
        aMax,
        doorU - design.frontDoor.widthM * 0.5,
        doorU + design.frontDoor.widthM * 0.5,
      );
      if (gap < 0.25) {
        pushIssue(
          `bay-door-${bay.id}`,
          bay,
          geom,
          '凸窗过于靠近入户门，可能挡住雨棚或动线',
        );
      }
    }

    for (const win of design.windows) {
      const wRes = resolveOpeningOnFootprint(design, win);
      if (wRes.edge.index !== geom.edge.index) continue;
      const right = rightOfEdge(geom.edge);
      const wU = (wRes.x - geom.edge.midX) * right.x + (wRes.z - geom.edge.midZ) * right.z;
      const gap = spanGap(aMin, aMax, wU - win.widthM * 0.5, wU + win.widthM * 0.5);
      if (gap < 0) {
        pushIssue(`bay-window-${bay.id}-${win.id}`, bay, geom, '凸窗与外墙窗重叠');
      }
    }
  }

  for (let i = 0; i < geoms.length; i++) {
    for (let j = i + 1; j < geoms.length; j++) {
      const a = geoms[i]!;
      const b = geoms[j]!;
      if (a.edge.index !== b.edge.index) continue;
      const gap = spanGap(
        a.distFromMid - a.widthM * 0.5,
        a.distFromMid + a.widthM * 0.5,
        b.distFromMid - b.widthM * 0.5,
        b.distFromMid + b.widthM * 0.5,
      );
      if (gap < 0) {
        pushIssue(`bay-pair-a-${a.bay.id}-${b.bay.id}`, a.bay, a, '两扇凸窗互相重叠');
        pushIssue(`bay-pair-b-${a.bay.id}-${b.bay.id}`, b.bay, b, '两扇凸窗互相重叠');
      }
    }
  }

  return { issues, conflictIds: Array.from(conflictSet) };
}

export interface AsymmetricRoofSlope {
  side: 'short' | 'long';
  uStart: number;
  uEnd: number;
  yEave: number;
  yRidge: number;
  runM: number;
  slopeLenM: number;
  angleRad: number;
  overhangM: number;
  midU: number;
  midY: number;
}

export interface AsymmetricRoofGeometry {
  ridgeAlongX: boolean;
  ridgeOffsetU: number;
  ridgeHeightM: number;
  clerestoryDropM: number;
  shortSlope: AsymmetricRoofSlope;
  longSlope: AsymmetricRoofSlope;
  gableProfile: Array<[number, number]>;
  clerestoryBand: {
    u: number;
    yBottom: number;
    yTop: number;
    spanLenM: number;
    normalSign: 1 | -1;
  } | null;
  ridgeAxisWorld: { x1: number; z1: number; x2: number; z2: number };
  chimneyAnchor: { x: number; z: number; yBase: number };
  roofLengthM: number;
  isWatertight: boolean;
}

export function normalizeAsymmetricRoofConfig(
  cfg?: AsymmetricRoofConfig,
): Required<AsymmetricRoofConfig> {
  const ridgeAxis =
    cfg?.ridgeAxis === 'x' || cfg?.ridgeAxis === 'z' || cfg?.ridgeAxis === 'auto'
      ? cfg.ridgeAxis
      : DEFAULT_ASYMMETRIC_ROOF_CONFIG.ridgeAxis;
  return {
    ridgeBias: round3(clamp(cfg?.ridgeBias ?? DEFAULT_ASYMMETRIC_ROOF_CONFIG.ridgeBias, 0.22, 0.78)),
    ridgeAxis,
    overhangShortM: round3(
      clamp(cfg?.overhangShortM ?? DEFAULT_ASYMMETRIC_ROOF_CONFIG.overhangShortM, 0.05, 1.6),
    ),
    overhangLongM: round3(
      clamp(cfg?.overhangLongM ?? DEFAULT_ASYMMETRIC_ROOF_CONFIG.overhangLongM, 0.05, 1.8),
    ),
    clerestoryDropM: round3(
      clamp(cfg?.clerestoryDropM ?? DEFAULT_ASYMMETRIC_ROOF_CONFIG.clerestoryDropM, 0, 0.85),
    ),
    ridgeHeightScale: round3(
      clamp(
        cfg?.ridgeHeightScale ?? DEFAULT_ASYMMETRIC_ROOF_CONFIG.ridgeHeightScale,
        0.75,
        1.35,
      ),
    ),
  };
}

export function resolveAsymmetricRidgeAlongX(
  widthM: number,
  depthM: number,
  cfg?: AsymmetricRoofConfig,
): boolean {
  const axis = cfg?.ridgeAxis ?? 'auto';
  if (axis === 'x') return true;
  if (axis === 'z') return false;
  return widthM >= depthM;
}

export function mirrorAsymmetricRoofConfig(
  cfg: AsymmetricRoofConfig | undefined,
  design: Pick<HouseDesign, 'widthM' | 'depthM' | 'footprint'>,
  axis: 'x' | 'z',
): AsymmetricRoofConfig | undefined {
  const ridgeAlongX = resolveAsymmetricRidgeAlongX(design.widthM, design.depthM, cfg);
  const shouldFlip = ridgeAlongX ? axis === 'z' : axis === 'x';
  if (!shouldFlip) return cfg;
  const base = normalizeAsymmetricRoofConfig(cfg);
  return {
    ...base,
    ridgeBias: round3(1 - base.ridgeBias),
  };
}

function makeSlope(
  side: 'short' | 'long',
  uStart: number,
  uEnd: number,
  yEave: number,
  yRidge: number,
  overhangM: number,
): AsymmetricRoofSlope {
  const runM = Math.abs(uEnd - uStart);
  const rise = yRidge - yEave;
  return {
    side,
    uStart: round3(uStart),
    uEnd: round3(uEnd),
    yEave: round3(yEave),
    yRidge: round3(yRidge),
    runM: round3(runM),
    slopeLenM: round3(Math.hypot(runM, rise)),
    angleRad: round3(Math.atan2(Math.abs(rise), Math.max(1e-6, runM))),
    overhangM: round3(overhangM),
    midU: round3((uStart + uEnd) * 0.5),
    midY: round3((yEave + yRidge) * 0.5),
  };
}

function yOnSlope(slope: AsymmetricRoofSlope, u: number): number {
  const du = slope.uEnd - slope.uStart;
  const t = Math.abs(du) < 1e-9 ? 0 : (u - slope.uStart) / du;
  // shortSlope runs eave -> ridge; longSlope runs ridge -> eave!
  const yStart = slope.side === 'short' ? slope.yEave : slope.yRidge;
  const yEnd = slope.side === 'short' ? slope.yRidge : slope.yEave;
  return yStart + t * (yEnd - yStart);
}

export function computeAsymmetricRoofGeometry(
  rect: FootprintRect,
  baseY: number,
  cfg?: AsymmetricRoofConfig,
): AsymmetricRoofGeometry {
  const c = normalizeAsymmetricRoofConfig(cfg);
  const width = Math.max(0.1, rect.x1 - rect.x0);
  const depth = Math.max(0.1, rect.z1 - rect.z0);
  const ridgeAlongX = resolveAsymmetricRidgeAlongX(width, depth, c);
  const spanCross = ridgeAlongX ? depth : width;
  const spanAlongRidge = ridgeAlongX ? width : depth;
  const halfSpan = spanCross * 0.5;
  const uMin = -halfSpan;
  const uMax = halfSpan;

  const ridgeOffsetU = (c.ridgeBias - 0.5) * spanCross;
  const shortOnNegative = c.ridgeBias <= 0.5;
  const ridgeHeightM = spanCross * 0.38 * c.ridgeHeightScale;
  const activeDrop = c.clerestoryDropM >= 0.08 ? c.clerestoryDropM : 0;
  const longStartY = ridgeHeightM - activeDrop;

  const shortOuterU = shortOnNegative
    ? uMin - c.overhangShortM
    : uMax + c.overhangShortM;
  const longOuterU = shortOnNegative
    ? uMax + c.overhangLongM
    : uMin - c.overhangLongM;

  const shortSlope = makeSlope(
    'short',
    shortOuterU,
    ridgeOffsetU,
    0,
    ridgeHeightM,
    c.overhangShortM,
  );
  const longSlope = makeSlope(
    'long',
    ridgeOffsetU,
    longOuterU,
    0,
    longStartY,
    c.overhangLongM,
  );

  const yAtLeftWall = shortOnNegative
    ? yOnSlope(shortSlope, uMin)
    : yOnSlope(longSlope, uMin);
  const yAtRightWall = shortOnNegative
    ? yOnSlope(longSlope, uMax)
    : yOnSlope(shortSlope, uMax);

  const gableProfile: Array<[number, number]> = [
    [round3(uMin), 0],
    [round3(uMin), round3(yAtLeftWall)],
    [round3(ridgeOffsetU), round3(shortOnNegative ? ridgeHeightM : longStartY)],
  ];
  if (activeDrop > 0) {
    gableProfile.push([
      round3(ridgeOffsetU),
      round3(shortOnNegative ? longStartY : ridgeHeightM),
    ]);
  }
  gableProfile.push(
    [round3(uMax), round3(yAtRightWall)],
    [round3(uMax), 0],
  );

  const roofLengthM = round3(spanAlongRidge + 0.72);
  const clerestoryBand =
    activeDrop > 0
      ? {
          u: round3(ridgeOffsetU),
          yBottom: round3(longStartY),
          yTop: round3(ridgeHeightM),
          spanLenM: roofLengthM,
          normalSign: (shortOnNegative ? 1 : -1) as 1 | -1,
        }
      : null;

  const cx = (rect.x0 + rect.x1) * 0.5;
  const cz = (rect.z0 + rect.z1) * 0.5;
  const halfRoofLen = roofLengthM * 0.5;
  const ridgeAxisWorld = ridgeAlongX
    ? {
        x1: round3(cx - halfRoofLen),
        z1: round3(cz + ridgeOffsetU),
        x2: round3(cx + halfRoofLen),
        z2: round3(cz + ridgeOffsetU),
      }
    : {
        x1: round3(cx + ridgeOffsetU),
        z1: round3(cz - halfRoofLen),
        x2: round3(cx + ridgeOffsetU),
        z2: round3(cz + halfRoofLen),
      };

  const chimneyT = 0.36;
  const chimneyU = longSlope.uStart + (longSlope.uEnd - longSlope.uStart) * chimneyT;
  const alongOffset = spanAlongRidge * 0.24;
  const chimneyX = ridgeAlongX ? cx + alongOffset : cx + chimneyU;
  const chimneyZ = ridgeAlongX ? cz + chimneyU : cz + alongOffset;
  const chimneyAnchor = {
    x: round3(chimneyX),
    z: round3(chimneyZ),
    yBase: round3(baseY + yOnSlope(longSlope, chimneyU)),
  };

  const shortMin = Math.min(shortSlope.uStart, shortSlope.uEnd);
  const shortMax = Math.max(shortSlope.uStart, shortSlope.uEnd);
  const longMin = Math.min(longSlope.uStart, longSlope.uEnd);
  const longMax = Math.max(longSlope.uStart, longSlope.uEnd);
  const isWatertight =
    Number.isFinite(ridgeHeightM) &&
    ridgeHeightM > 0 &&
    Math.min(shortMin, longMin) <= uMin + 1e-6 &&
    Math.max(shortMax, longMax) >= uMax - 1e-6 &&
    (shortOnNegative
      ? Math.abs(shortMax - ridgeOffsetU) < 0.01 && Math.abs(longMin - ridgeOffsetU) < 0.01
      : Math.abs(shortMin - ridgeOffsetU) < 0.01 && Math.abs(longMax - ridgeOffsetU) < 0.01) &&
    ridgeOffsetU > uMin &&
    ridgeOffsetU < uMax;

  return {
    ridgeAlongX,
    ridgeOffsetU: round3(ridgeOffsetU),
    ridgeHeightM: round3(ridgeHeightM),
    clerestoryDropM: round3(activeDrop),
    shortSlope,
    longSlope,
    gableProfile,
    clerestoryBand,
    ridgeAxisWorld,
    chimneyAnchor,
    roofLengthM,
    isWatertight,
  };
}

export interface PorchGeometryPlan {
  porchStyle: PorchStyle;
  centerX: number;
  widthM: number;
  depthM: number;
  doorMinX: number;
  doorMaxX: number;
  doorTopY: number;
  canopyClearHeightY: number;
  archSpringY: number;
  archCrownY: number;
  archInnerRadiusM: number;
  postsX: number[];
  leftClearM: number;
  rightClearM: number;
  ok: boolean;
  issue?: string;
}

export function computePorchGeometry(
  porchStyle: PorchStyle,
  wallLenM: number,
  doorCenterX: number,
  doorWidthM: number,
  doorTopY: number,
  wallHalfT: number,
): PorchGeometryPlan {
  const doorMinX = doorCenterX - doorWidthM * 0.5;
  const doorMaxX = doorCenterX + doorWidthM * 0.5;
  const postHalf = 0.075;
  const postMargin = 0.14;
  const forbiddenCenterLo = doorMinX - postMargin - postHalf - 0.02;
  const forbiddenCenterHi = doorMaxX + postMargin + postHalf + 0.02;

  const springRaw = doorTopY + 0.08;
  const halfArchSpan = (doorWidthM + 0.28) * 0.5;
  const radiusRaw = Math.max(
    halfArchSpan + 0.06,
    Math.hypot(halfArchSpan, doorTopY - springRaw) + 0.02,
  );
  const archInnerRadiusM = porchStyle === 'arched' ? round3(radiusRaw + 0.002) : 0;
  const archSpringY = porchStyle === 'arched' ? round3(springRaw) : round3(doorTopY + 0.06);
  const archCrownY =
    porchStyle === 'arched' ? round3(archSpringY + archInnerRadiusM) : round3(doorTopY + 0.3);

  let desiredWidth: number;
  let depthM: number;
  let canopyClearHeightY: number;
  switch (porchStyle) {
    case 'awning':
      desiredWidth = Math.max(doorWidthM + 1.5, 2.8);
      depthM = 1.35;
      canopyClearHeightY = doorTopY + 0.16;
      break;
    case 'gabled':
      desiredWidth = Math.max(doorWidthM + 1.4, 2.6);
      depthM = 1.5;
      canopyClearHeightY = doorTopY + 0.2;
      break;
    case 'pergola':
      desiredWidth = Math.max(doorWidthM + 1.8, 3.2);
      depthM = 1.8;
      canopyClearHeightY = doorTopY + 0.24;
      break;
    case 'stoop':
      desiredWidth = Math.max(doorWidthM + 0.8, 2.0);
      depthM = Math.max(0.75, wallHalfT + 0.65);
      canopyClearHeightY = doorTopY + 0.12;
      break;
    case 'arched':
      desiredWidth = Math.max(doorWidthM + 0.9, 2.4, archInnerRadiusM * 2 + 0.34);
      depthM = 1.25;
      canopyClearHeightY = archSpringY;
      break;
  }

  const safeWallLen = Math.max(0.2, wallLenM);
  const wallMin = -safeWallLen * 0.5 + 0.06;
  const wallMax = safeWallLen * 0.5 - 0.06;
  const widthM = round3(Math.min(desiredWidth, Math.max(0.2, wallMax - wallMin)));
  const minCenterX = wallMin + widthM * 0.5;
  const maxCenterX = wallMax - widthM * 0.5;

  let centerX = clamp(doorCenterX, minCenterX, maxCenterX);
  if (centerX - widthM * 0.5 > doorMinX) {
    centerX = clamp(doorMinX + widthM * 0.5 - 0.05, minCenterX, maxCenterX);
  }
  if (centerX + widthM * 0.5 < doorMaxX) {
    centerX = clamp(doorMaxX - widthM * 0.5 + 0.05, minCenterX, maxCenterX);
  }
  centerX = round3(centerX);

  const porchLeft = centerX - widthM * 0.5;
  const porchRight = centerX + widthM * 0.5;
  const postMinCenter = Math.max(wallMin + 0.04, porchLeft + 0.08);
  const postMaxCenter = Math.min(wallMax - 0.04, porchRight - 0.08);

  const postsX: number[] = [];
  let leftPostX: number | null = null;
  let rightPostX: number | null = null;
  if (porchStyle !== 'stoop') {
    let lp = centerX - widthM * 0.5 + 0.14;
    let rp = centerX + widthM * 0.5 - 0.14;
    if (lp > forbiddenCenterLo) lp = forbiddenCenterLo;
    if (rp < forbiddenCenterHi) rp = forbiddenCenterHi;
    lp = clamp(lp, postMinCenter, postMaxCenter);
    rp = clamp(rp, postMinCenter, postMaxCenter);
    leftPostX = round3(lp);
    rightPostX = round3(rp);
    postsX.push(leftPostX, rightPostX);
  }

  const leftClearM = round3(
    leftPostX !== null
      ? doorMinX - postMargin - (leftPostX + postHalf)
      : doorMinX - postMargin - porchLeft,
  );
  const rightClearM = round3(
    rightPostX !== null
      ? rightPostX - postHalf - (doorMaxX + postMargin)
      : porchRight - (doorMaxX + postMargin),
  );

  const postsBlocked =
    leftClearM < -0.001 ||
    rightClearM < -0.001 ||
    (leftPostX !== null && leftPostX > forbiddenCenterLo + 0.001) ||
    (rightPostX !== null && rightPostX < forbiddenCenterHi - 0.001);
  const archTooSmall =
    porchStyle === 'arched' &&
    (archInnerRadiusM * 2 < doorWidthM + 0.28 - 1e-6 || canopyClearHeightY < doorTopY + 0.06);
  const clearanceTooLow = canopyClearHeightY < doorTopY + 0.04;
  const wallTooNarrow = widthM < doorWidthM + 0.24 || safeWallLen <= doorWidthM + 0.3;

  const ok = !postsBlocked && !archTooSmall && !clearanceTooLow && !wallTooNarrow;
  const issue = ok
    ? undefined
    : wallTooNarrow
      ? '门廊所在墙段过窄，无法完整覆盖入户门'
      : postsBlocked
        ? '门廊立柱侵入入户门净空区'
        : archTooSmall
          ? '拱券跨度不足，无法完整包容门框'
          : '门廊净高低于门洞顶面';

  return {
    porchStyle,
    centerX,
    widthM,
    depthM: round3(depthM),
    doorMinX: round3(doorMinX),
    doorMaxX: round3(doorMaxX),
    doorTopY: round3(doorTopY),
    canopyClearHeightY: round3(canopyClearHeightY),
    archSpringY,
    archCrownY,
    archInnerRadiusM,
    postsX,
    leftClearM,
    rightClearM,
    ok,
    ...(issue ? { issue } : {}),
  };
}

export function validatePorchClearance(design: HouseDesign): {
  ok: boolean;
  issue?: string;
  minClearHeightY: number;
  blockedByPost: boolean;
  plan: PorchGeometryPlan;
} {
  const poly = getHouseFootprint(design);
  const edges = getFootprintEdges(poly);
  const doorRes = resolveOpeningOnFootprint(design, design.frontDoor);
  const edge =
    edges.find((e) => e.index === doorRes.edge.index) ??
    edges.find((e) => e.side === design.frontDoor.wall) ??
    doorRes.edge;
  const right = rightOfEdge(edge);
  const doorCenterX = (doorRes.x - edge.midX) * right.x + (doorRes.z - edge.midZ) * right.z;
  const doorTopY = design.frontDoor.sillM + design.frontDoor.heightM;
  const porchStyle: PorchStyle = design.porchStyle ?? 'awning';
  const plan = computePorchGeometry(
    porchStyle,
    edge.length,
    doorCenterX,
    design.frontDoor.widthM,
    doorTopY,
    HOUSE_LIMITS.exteriorWallThicknessM * 0.5,
  );

  const postHalf = 0.075;
  const doorMinX = plan.doorMinX;
  const doorMaxX = plan.doorMaxX;
  const blockedByPost = plan.postsX.some((px) => {
    const postMin = px - postHalf;
    const postMax = px + postHalf;
    const clearMin = doorMinX - 0.14;
    const clearMax = doorMaxX + 0.14;
    return postMax > clearMin && postMin < clearMax;
  });
  const minClearHeightY = plan.canopyClearHeightY;
  const ok = plan.ok && !blockedByPost && minClearHeightY >= doorTopY + 0.04;
  const issue = ok
    ? undefined
    : plan.issue ?? (blockedByPost ? '门廊立柱侵入入户门净空区' : '门廊檐底净高不足');

  return {
    ok,
    ...(issue ? { issue } : {}),
    minClearHeightY,
    blockedByPost,
    plan,
  };
}

export function computeShapeDesignCostDelta(
  design: Pick<HouseDesign, 'bayWindows' | 'porchStyle' | 'roofStyle' | 'roofConfig'>,
): {
  bayWindowCost: number;
  archedPorchExtra: number;
  asymmetricRoofExtra: number;
  totalExtra: number;
  bayWindowCount: number;
} {
  const bays = design.bayWindows ?? [];
  let bayWindowCost = 0;
  for (const bay of bays) {
    const depthCost = bay.depthM * BAY_WINDOW_DEPTH_COST_PER_M;
    const benchCost = bay.seatBench ? BAY_WINDOW_BENCH_COST : 0;
    bayWindowCost += BAY_WINDOW_BASE_COST + depthCost + benchCost;
  }
  bayWindowCost = round3(bayWindowCost);
  const archedPorchExtra = design.porchStyle === 'arched' ? ARCHED_PORCH_EXTRA_COST : 0;
  const asymmetricRoofExtra =
    design.roofStyle === 'asymmetric' ? ASYMMETRIC_ROOF_EXTRA_COST : 0;
  const totalExtra = round3(bayWindowCost + archedPorchExtra + asymmetricRoofExtra);
  return {
    bayWindowCost,
    archedPorchExtra,
    asymmetricRoofExtra,
    totalExtra,
    bayWindowCount: bays.length,
  };
}
