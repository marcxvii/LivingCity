/**
 * Single source of truth for orthogonal rectilinear house footprints (`02-12`).
 * Pure TypeScript (zero DOM / Three.js / Rapier deps) shared by validation,
 * 3D mesh/roof building, Rapier colliders, walk geometry, blueprints, and the 2D editor.
 *
 * Winding convention (XZ plane, +X = East, +Z = South):
 *   Vertices are ordered clockwise when viewed from above (+Y):
 *     NW (-w/2, -d/2) -> NE (+w/2, -d/2) -> SE (+w/2, +d/2) -> SW (-w/2, +d/2)
 *   For an edge (dx, dz) of length L:
 *     outward normal = ( dz / L, -dx / L)
 *     inward  normal = (-dz / L,  dx / L)
 *   Signed area (shoelace sum(x_i * z_{i+1} - x_{i+1} * z_i) / 2) is strictly POSITIVE.
 */
import type { FootprintPoint, HouseDesign, WallOpening, WallSide } from './houseTypes';

export interface FootprintEdge {
  index: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  length: number;
  axis: 'x' | 'z';
  side: WallSide;
  outNx: number;
  outNz: number;
  inNx: number;
  inNz: number;
  midX: number;
  midZ: number;
}

export interface FootprintBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  widthM: number;
  depthM: number;
}

export interface FootprintRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface FootprintCheckResult {
  ok: boolean;
  reason?: string;
  x?: number;
  z?: number;
}

export interface FootprintDragResult {
  ok: boolean;
  footprint: FootprintPoint[];
  bounds: FootprintBounds;
  areaDeltaM2: number;
  error?: string;
  errorX?: number;
  errorZ?: number;
}

export interface ResolvedOpening {
  edge: FootprintEdge;
  x: number;
  z: number;
  /** Inward normal (pointing INTO the house). */
  nx: number;
  nz: number;
  /** Outward normal (pointing OUT of the house). */
  outNx: number;
  outNz: number;
  /** Signed distance from edge midpoint along edge direction (x1,z1)->(x2,z2). */
  distFromMid: number;
  /** True when the anchor lies directly on the resolved edge. */
  onEdge: boolean;
  /** True when the opening width fits comfortably between the edge corners. */
  fitsOnEdge: boolean;
  /** Local coordinate along the edge axis matching the legacy `offsetM` sign. */
  edgeLocalOffsetM: number;
}

const EPS = 1e-4;
export const MIN_EDGE_LEN_M = 1.25;
export const MIN_WING_WIDTH_M = 1.75;
export const MIN_FOOTPRINT_AREA_M2 = 16.0;
export const SNAP_STEP_M = 0.25;

export function snapM(v: number, step = SNAP_STEP_M): number {
  return Math.round(v / step) * step;
}

function roundCoord(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function createRectFootprint(widthM: number, depthM: number): FootprintPoint[] {
  const hw = roundCoord(widthM * 0.5);
  const hd = roundCoord(depthM * 0.5);
  return [
    { x: -hw, z: -hd },
    { x: hw, z: -hd },
    { x: hw, z: hd },
    { x: -hw, z: hd },
  ];
}

export function getHouseFootprint(design: Pick<HouseDesign, 'widthM' | 'depthM' | 'footprint'>): FootprintPoint[] {
  if (design.footprint && design.footprint.length >= 4) {
    return design.footprint;
  }
  return createRectFootprint(design.widthM, design.depthM);
}

export function isRectangularFootprint(poly: readonly FootprintPoint[]): boolean {
  const norm = normalizeFootprint(poly);
  return norm.length === 4;
}

export function computeSignedArea(poly: readonly FootprintPoint[]): number {
  let sum = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

export function computePolygonArea(poly: readonly FootprintPoint[]): number {
  return Math.abs(computeSignedArea(poly));
}

export function computePolygonPerimeter(poly: readonly FootprintPoint[]): number {
  let sum = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    sum += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return sum;
}

export function computeFootprintBounds(poly: readonly FootprintPoint[]): FootprintBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  if (!Number.isFinite(minX)) {
    return { minX: -2.5, maxX: 2.5, minZ: -2.5, maxZ: 2.5, widthM: 5, depthM: 5 };
  }
  return {
    minX: roundCoord(minX),
    maxX: roundCoord(maxX),
    minZ: roundCoord(minZ),
    maxZ: roundCoord(maxZ),
    widthM: roundCoord(maxX - minX),
    depthM: roundCoord(maxZ - minZ),
  };
}

/** Merge consecutive collinear vertices and strip degenerate zero-length edges. */
export function normalizeFootprint(raw: readonly FootprintPoint[]): FootprintPoint[] {
  let pts = raw.map((p) => ({ x: roundCoord(p.x), z: roundCoord(p.z) }));
  if (pts.length < 3) return pts;

  let changed = true;
  let guard = 0;
  while (changed && pts.length >= 3 && guard++ < 64) {
    changed = false;
    // Drop consecutive duplicate points
    const dedup: FootprintPoint[] = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i]!;
      const prev = dedup[dedup.length - 1];
      if (!prev || Math.hypot(cur.x - prev.x, cur.z - prev.z) > 1e-3) {
        dedup.push(cur);
      } else {
        changed = true;
      }
    }
    if (dedup.length >= 2) {
      const first = dedup[0]!;
      const last = dedup[dedup.length - 1]!;
      if (Math.hypot(first.x - last.x, first.z - last.z) <= 1e-3) {
        dedup.pop();
        changed = true;
      }
    }
    pts = dedup;
    if (pts.length < 4) break;

    // Remove collinear middle points (including zero-width backtrack spikes!)
    const cleaned: FootprintPoint[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n]!;
      const cur = pts[i]!;
      const next = pts[(i + 1) % n]!;
      const dx1 = cur.x - prev.x;
      const dz1 = cur.z - prev.z;
      const dx2 = next.x - cur.x;
      const dz2 = next.z - cur.z;
      const cross = Math.abs(dx1 * dz2 - dz1 * dx2);
      if (cross < 1e-3) {
        changed = true;
        continue;
      }
      cleaned.push(cur);
    }
    pts = cleaned;
  }

  // Ensure positive signed area (CW in XZ plane)
  if (pts.length >= 3 && computeSignedArea(pts) < 0) {
    pts.reverse();
  }
  return pts;
}

export function getFootprintEdges(poly: readonly FootprintPoint[]): FootprintEdge[] {
  const edges: FootprintEdge[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < EPS) continue;
    const outNx = dz / len;
    const outNz = -dx / len;
    let side: WallSide = 'south';
    if (Math.abs(outNx) > Math.abs(outNz)) {
      side = outNx > 0 ? 'east' : 'west';
    } else {
      side = outNz > 0 ? 'south' : 'north';
    }
    const rx = Math.round(outNx) === 0 ? 0 : Math.round(outNx);
    const rz = Math.round(outNz) === 0 ? 0 : Math.round(outNz);
    edges.push({
      index: i,
      x1: a.x,
      z1: a.z,
      x2: b.x,
      z2: b.z,
      length: len,
      axis: Math.abs(dx) >= Math.abs(dz) ? 'x' : 'z',
      side,
      outNx: rx,
      outNz: rz,
      inNx: rx === 0 ? 0 : -rx,
      inNz: rz === 0 ? 0 : -rz,
      midX: (a.x + b.x) * 0.5,
      midZ: (a.z + b.z) * 0.5,
    });
  }
  return edges;
}

/** True if corner `index` is concave (reflex interior angle 270°) in our CW XZ polygon. */
export function isConcaveCorner(poly: readonly FootprintPoint[], index: number): boolean {
  const n = poly.length;
  const prev = poly[(index - 1 + n) % n]!;
  const cur = poly[index]!;
  const next = poly[(index + 1) % n]!;
  const dx1 = cur.x - prev.x;
  const dz1 = cur.z - prev.z;
  const dx2 = next.x - cur.x;
  const dz2 = next.z - cur.z;
  // In CW XZ polygon (+X east, +Z south), right turn (dx1*dz2 - dz1*dx2 > 0) is convex (90° interior)
  return dx1 * dz2 - dz1 * dx2 < -1e-4;
}

export function classifyFootprintShape(poly: readonly FootprintPoint[]): '矩形' | 'L 形翼楼' | 'U 形凹院' | '多段转角宅' {
  const norm = normalizeFootprint(poly);
  if (norm.length <= 4) return '矩形';
  if (norm.length === 6) return 'L 形翼楼';
  let concaveCount = 0;
  for (let i = 0; i < norm.length; i++) {
    if (isConcaveCorner(norm, i)) concaveCount++;
  }
  if (norm.length === 8 && concaveCount >= 2) return 'U 形凹院';
  return '多段转角宅';
}

function segmentsIntersectOrTouch(
  ax1: number,
  az1: number,
  ax2: number,
  az2: number,
  bx1: number,
  bz1: number,
  bx2: number,
  bz2: number,
): { x: number; z: number } | null {
  const aMinX = Math.min(ax1, ax2);
  const aMaxX = Math.max(ax1, ax2);
  const aMinZ = Math.min(az1, az2);
  const aMaxZ = Math.max(az1, az2);
  const bMinX = Math.min(bx1, bx2);
  const bMaxX = Math.max(bx1, bx2);
  const bMinZ = Math.min(bz1, bz2);
  const bMaxZ = Math.max(bz1, bz2);
  const pad = 1e-3;
  if (aMaxX < bMinX - pad || bMaxX < aMinX - pad || aMaxZ < bMinZ - pad || bMaxZ < aMinZ - pad) {
    return null;
  }
  const ix = (Math.max(aMinX, bMinX) + Math.min(aMaxX, bMaxX)) * 0.5;
  const iz = (Math.max(aMinZ, bMinZ) + Math.min(aMaxZ, bMaxZ)) * 0.5;
  return { x: roundCoord(ix), z: roundCoord(iz) };
}

export function checkSimpleOrthogonalPolygon(
  poly: readonly FootprintPoint[],
  opts?: { maxHalfW?: number; maxHalfD?: number; minEdgeLenM?: number; minAreaM2?: number },
): FootprintCheckResult {
  const n = poly.length;
  if (n < 4 || n % 2 !== 0) {
    return { ok: false, reason: '住宅外轮廓必须是闭合直角多边形' };
  }
  const signedArea = computeSignedArea(poly);
  if (signedArea < (opts?.minAreaM2 ?? MIN_FOOTPRINT_AREA_M2)) {
    return { ok: false, reason: `室内面积过小（需至少 ${(opts?.minAreaM2 ?? MIN_FOOTPRINT_AREA_M2).toFixed(0)}㎡）` };
  }

  const maxHalfW = opts?.maxHalfW;
  const maxHalfD = opts?.maxHalfD;
  const minEdge = opts?.minEdgeLenM ?? MIN_EDGE_LEN_M;

  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    if (maxHalfW !== undefined && Math.abs(a.x) > maxHalfW + 1e-3) {
      return { ok: false, reason: '外墙超出地块东西边界', x: a.x, z: a.z };
    }
    if (maxHalfD !== undefined && Math.abs(a.z) > maxHalfD + 1e-3) {
      return { ok: false, reason: '外墙超出地块南北边界', x: a.x, z: a.z };
    }
    const dx = Math.abs(b.x - a.x);
    const dz = Math.abs(b.z - a.z);
    if (dx > 1e-3 && dz > 1e-3) {
      return { ok: false, reason: '当前仅支持直角转角外墙', x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 };
    }
    const len = Math.hypot(dx, dz);
    if (len < minEdge - 1e-3) {
      return {
        ok: false,
        reason: `外墙段过短（${len.toFixed(2)}m，需至少 ${minEdge.toFixed(2)}m）`,
        x: (a.x + b.x) * 0.5,
        z: (a.z + b.z) * 0.5,
      };
    }
  }

  // Non-adjacent edges must never intersect or touch (prevents self-crossing & zero-width slits)
  for (let i = 0; i < n; i++) {
    const a1 = poly[i]!;
    const a2 = poly[(i + 1) % n]!;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = poly[j]!;
      const b2 = poly[(j + 1) % n]!;
      const hit = segmentsIntersectOrTouch(a1.x, a1.z, a2.x, a2.z, b1.x, b1.z, b2.x, b2.z);
      if (hit) {
        return { ok: false, reason: '外墙轮廓自交或重叠，请拉开转角距离', x: hit.x, z: hit.z };
      }
    }
  }

  // Ensure narrow corridors / concave slits aren't thinner than 1.0m
  const minParallelGap = 1.0;
  const edges = getFootprintEdges(poly);
  for (let i = 0; i < edges.length; i++) {
    const e1 = edges[i]!;
    for (let j = i + 2; j < edges.length; j++) {
      if (i === 0 && j === edges.length - 1) continue;
      const e2 = edges[j]!;
      if (e1.axis !== e2.axis) continue;
      if (e1.axis === 'x') {
        const overlap = Math.min(Math.max(e1.x1, e1.x2), Math.max(e2.x1, e2.x2)) -
          Math.max(Math.min(e1.x1, e1.x2), Math.min(e2.x1, e2.x2));
        if (overlap > 0.05) {
          const gap = Math.abs(e1.z1 - e2.z1);
          if (gap < minParallelGap - 1e-3) {
            return {
              ok: false,
              reason: `两段平行外墙间距过窄（${gap.toFixed(2)}m）`,
              x: (Math.max(Math.min(e1.x1, e1.x2), Math.min(e2.x1, e2.x2)) + Math.min(Math.max(e1.x1, e1.x2), Math.max(e2.x1, e2.x2))) * 0.5,
              z: (e1.z1 + e2.z1) * 0.5,
            };
          }
        }
      } else {
        const overlap = Math.min(Math.max(e1.z1, e1.z2), Math.max(e2.z1, e2.z2)) -
          Math.max(Math.min(e1.z1, e1.z2), Math.min(e2.z1, e2.z2));
        if (overlap > 0.05) {
          const gap = Math.abs(e1.x1 - e2.x1);
          if (gap < minParallelGap - 1e-3) {
            return {
              ok: false,
              reason: `两段平行外墙间距过窄（${gap.toFixed(2)}m）`,
              x: (e1.x1 + e2.x1) * 0.5,
              z: (Math.max(Math.min(e1.z1, e1.z2), Math.min(e2.z1, e2.z2)) + Math.min(Math.max(e1.z1, e1.z2), Math.max(e2.z1, e2.z2))) * 0.5,
            };
          }
        }
      }
    }
  }

  return { ok: true };
}

export function distToFootprintBoundary(poly: readonly FootprintPoint[], px: number, pz: number): number {
  let minD = Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    if (len2 < 1e-8) continue;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / len2));
    const d = Math.hypot(px - (a.x + t * dx), pz - (a.z + t * dz));
    if (d < minD) minD = d;
  }
  return minD;
}

/** Exact even-odd ray-cast test for orthogonal polygons with optional inward margin. */
export function isPointInFootprint(poly: readonly FootprintPoint[], px: number, pz: number, margin = 0): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = poly[i]!;
    const pj = poly[j]!;
    const intersects = (pi.z > pz) !== (pj.z > pz) &&
      px < ((pj.x - pi.x) * (pz - pi.z)) / (pj.z - pi.z + 1e-12) + pi.x;
    if (intersects) inside = !inside;
  }
  if (!inside) return false;
  if (margin <= 0) return true;
  return distToFootprintBoundary(poly, px, pz) >= margin - 1e-4;
}

/**
 * Push/pull an entire edge along its outward normal (`deltaM > 0` pushes outward).
 * Keeps all adjacent edges strictly orthogonal and auto-merges flush edges.
 */
export function moveFootprintEdge(
  poly: readonly FootprintPoint[],
  edgeIndex: number,
  deltaM: number,
  opts?: { maxHalfW?: number; maxHalfD?: number },
): FootprintDragResult {
  const base = normalizeFootprint(poly);
  const edges = getFootprintEdges(base);
  const edge = edges[edgeIndex];
  const baseArea = computePolygonArea(base);
  if (!edge) {
    return { ok: false, footprint: base, bounds: computeFootprintBounds(base), areaDeltaM2: 0, error: '未找到目标外墙段' };
  }
  const snappedDelta = snapM(deltaM);
  if (Math.abs(snappedDelta) < 1e-4) {
    return { ok: true, footprint: base, bounds: computeFootprintBounds(base), areaDeltaM2: 0 };
  }

  const next = base.map((p) => ({ ...p }));
  const n = next.length;
  const i1 = edge.index;
  const i2 = (edge.index + 1) % n;
  next[i1] = {
    x: roundCoord(next[i1]!.x + edge.outNx * snappedDelta),
    z: roundCoord(next[i1]!.z + edge.outNz * snappedDelta),
  };
  next[i2] = {
    x: roundCoord(next[i2]!.x + edge.outNx * snappedDelta),
    z: roundCoord(next[i2]!.z + edge.outNz * snappedDelta),
  };

  // Validate raw un-normalized polygon first to catch collapses/self-intersections clearly,
  // unless an adjacent edge collapsed to exact 0 (flush merge like turning L back into rectangle!).
  const norm = normalizeFootprint(next);
  const check = checkSimpleOrthogonalPolygon(norm, {
    maxHalfW: opts?.maxHalfW,
    maxHalfD: opts?.maxHalfD,
  });
  if (!check.ok) {
    return {
      ok: false,
      footprint: norm,
      bounds: computeFootprintBounds(norm),
      areaDeltaM2: Math.round((computePolygonArea(norm) - baseArea) * 10) / 10,
      error: check.reason,
      errorX: check.x,
      errorZ: check.z,
    };
  }
  return {
    ok: true,
    footprint: norm,
    bounds: computeFootprintBounds(norm),
    areaDeltaM2: Math.round((computePolygonArea(norm) - baseArea) * 10) / 10,
  };
}

/**
 * Split an exterior edge at `[startRatio, endRatio]` and push that sub-segment
 * outward (`deltaM > 0`, L/T side wing) or inward (`deltaM < 0`, concave courtyard)!
 * Setting `startRatio = 0` or `endRatio = 1` cleanly forms an L-shaped corner wing!
 */
export function extrudeFootprintEdgeSegment(
  poly: readonly FootprintPoint[],
  edgeIndex: number,
  startDistM: number,
  endDistM: number,
  deltaM: number,
  opts?: { maxHalfW?: number; maxHalfD?: number },
): FootprintDragResult {
  const base = normalizeFootprint(poly);
  const edges = getFootprintEdges(base);
  const edge = edges[edgeIndex];
  const baseArea = computePolygonArea(base);
  if (!edge) {
    return { ok: false, footprint: base, bounds: computeFootprintBounds(base), areaDeltaM2: 0, error: '未找到目标外墙段' };
  }
  const sDist = Math.max(0, Math.min(edge.length, snapM(Math.min(startDistM, endDistM))));
  const eDist = Math.max(0, Math.min(edge.length, snapM(Math.max(startDistM, endDistM))));
  const span = eDist - sDist;
  const snappedDelta = snapM(deltaM);
  if (Math.abs(snappedDelta) < 1e-4) {
    return { ok: true, footprint: base, bounds: computeFootprintBounds(base), areaDeltaM2: 0 };
  }
  if (span < MIN_WING_WIDTH_M - 1e-3) {
    return {
      ok: false,
      footprint: base,
      bounds: computeFootprintBounds(base),
      areaDeltaM2: 0,
      error: `侧翼/凹院宽度需至少 ${MIN_WING_WIDTH_M.toFixed(2)}m`,
      errorX: edge.midX,
      errorZ: edge.midZ,
    };
  }
  if (sDist === 0 && eDist >= edge.length - 1e-3) {
    return moveFootprintEdge(base, edgeIndex, snappedDelta, opts);
  }

  const ux = (edge.x2 - edge.x1) / edge.length;
  const uz = (edge.z2 - edge.z1) / edge.length;
  const ox = edge.outNx * snappedDelta;
  const oz = edge.outNz * snappedDelta;

  const pStart = { x: roundCoord(edge.x1 + ux * sDist), z: roundCoord(edge.z1 + uz * sDist) };
  const pEnd = { x: roundCoord(edge.x1 + ux * eDist), z: roundCoord(edge.z1 + uz * eDist) };
  const pStartOut = { x: roundCoord(pStart.x + ox), z: roundCoord(pStart.z + oz) };
  const pEndOut = { x: roundCoord(pEnd.x + ox), z: roundCoord(pEnd.z + oz) };

  const rebuilt: FootprintPoint[] = [];
  for (let i = 0; i < base.length; i++) {
    if (i === edge.index) {
      if (sDist > 1e-3) rebuilt.push(base[i]!);
      if (sDist > 1e-3) rebuilt.push(pStart);
      rebuilt.push(pStartOut);
      rebuilt.push(pEndOut);
      if (edge.length - eDist > 1e-3) rebuilt.push(pEnd);
    } else {
      rebuilt.push(base[i]!);
    }
  }

  const norm = normalizeFootprint(rebuilt);
  const check = checkSimpleOrthogonalPolygon(norm, {
    maxHalfW: opts?.maxHalfW,
    maxHalfD: opts?.maxHalfD,
  });
  if (!check.ok) {
    return {
      ok: false,
      footprint: norm,
      bounds: computeFootprintBounds(norm),
      areaDeltaM2: Math.round((computePolygonArea(norm) - baseArea) * 10) / 10,
      error: check.reason,
      errorX: check.x,
      errorZ: check.z,
    };
  }
  return {
    ok: true,
    footprint: norm,
    bounds: computeFootprintBounds(norm),
    areaDeltaM2: Math.round((computePolygonArea(norm) - baseArea) * 10) / 10,
  };
}

/** Match legacy `HouseMeshBuilder` local X offset sign along an exterior wall edge. */
export function getOpeningOffsetFromEdgeCenter(edge: FootprintEdge, wx: number, wz: number): number {
  if (edge.side === 'south' || edge.side === 'north') return wx - edge.midX;
  return wz - edge.midZ;
}

/**
 * Resolve a door or window onto the exact exterior edge of `design`'s polygon footprint.
 * - For legacy rectangular houses (`localX`/`localZ` absent), resolves identically to `offsetM`.
 * - For stepped L/U-shaped houses, prefers the edge matching `wall` closest to `(localX, localZ)`.
 */
export function resolveOpeningOnFootprint(
  design: Pick<HouseDesign, 'widthM' | 'depthM' | 'footprint'>,
  o: WallOpening,
): ResolvedOpening {
  const poly = getHouseFootprint(design);
  const edges = getFootprintEdges(poly);
  const sameSide = edges.filter((e) => e.side === o.wall);
  const pool = sameSide.length > 0 ? sameSide : edges;

  // Target anchor point in local house meters
  let targetX: number;
  let targetZ: number;
  if (o.localX !== undefined && o.localZ !== undefined) {
    targetX = o.localX;
    targetZ = o.localZ;
  } else {
    const hw = design.widthM * 0.5;
    const hd = design.depthM * 0.5;
    if (o.wall === 'south') {
      targetX = o.offsetM;
      targetZ = hd;
    } else if (o.wall === 'north') {
      targetX = o.offsetM;
      targetZ = -hd;
    } else if (o.wall === 'east') {
      targetX = hw;
      targetZ = o.offsetM;
    } else {
      targetX = -hw;
      targetZ = o.offsetM;
    }
  }

  let bestEdge = pool[0]!;
  let bestDist = Infinity;
  let bestPx = bestEdge.midX;
  let bestPz = bestEdge.midZ;
  for (const e of pool) {
    const dx = e.x2 - e.x1;
    const dz = e.z2 - e.z1;
    const len2 = dx * dx + dz * dz;
    const t = len2 < 1e-8 ? 0.5 : Math.max(0, Math.min(1, ((targetX - e.x1) * dx + (targetZ - e.z1) * dz) / len2));
    const px = e.x1 + t * dx;
    const pz = e.z1 + t * dz;
    const d = Math.hypot(targetX - px, targetZ - pz);
    // Prefer edges whose length actually fits the opening when equidistant
    const fitPenalty = e.length < o.widthM + 0.24 ? 0.35 : 0;
    if (d + fitPenalty < bestDist) {
      bestDist = d + fitPenalty;
      bestEdge = e;
      bestPx = px;
      bestPz = pz;
    }
  }

  // Exact unclamped projection distance along the edge direction
  const ux = (bestEdge.x2 - bestEdge.x1) / bestEdge.length;
  const uz = (bestEdge.z2 - bestEdge.z1) / bestEdge.length;
  const rawAlong = (targetX - bestEdge.midX) * ux + (targetZ - bestEdge.midZ) * uz;
  const maxHalfAlong = Math.max(0, bestEdge.length * 0.5 - o.widthM * 0.5 - 0.14);
  const fitsOnEdge = bestEdge.length >= o.widthM + 0.28 && Math.abs(rawAlong) <= bestEdge.length * 0.5 - o.widthM * 0.5 - 0.08;
  const distFromMid = Math.max(-maxHalfAlong, Math.min(maxHalfAlong, rawAlong));
  const rx = roundCoord(bestEdge.midX + ux * distFromMid);
  const rz = roundCoord(bestEdge.midZ + uz * distFromMid);

  // Measure actual geometric distance from the target anchor to this edge (for wall-drag error detection!)
  const anchorEdgeDist = Math.hypot(targetX - bestPx, targetZ - bestPz);
  const onEdge = o.localX === undefined || o.localZ === undefined ? true : anchorEdgeDist <= 0.16;

  return {
    edge: bestEdge,
    x: rx,
    z: rz,
    nx: bestEdge.inNx,
    nz: bestEdge.inNz,
    outNx: bestEdge.outNx,
    outNz: bestEdge.outNz,
    distFromMid,
    onEdge,
    fitsOnEdge,
    edgeLocalOffsetM: getOpeningOffsetFromEdgeCenter(bestEdge, rx, rz),
  };
}

/**
 * Re-anchor existing openings strictly when an exterior wall is dragged perpendicular to itself
 * so windows/doors travel smoothly WITH the wall they sit on (never orphaned in mid-air or deleted!).
 * If a window was anchored on a perpendicular wall that got cut short, its `localX`/`localZ` stay
 * unchanged so `validateHouseDesign` explicitly flags it instead of silently deleting/shifting it.
 */
export function moveOpeningWithDraggedWall(
  prevPoly: readonly FootprintPoint[],
  _nextPoly: readonly FootprintPoint[],
  o: WallOpening,
  movedEdge: FootprintEdge,
  deltaM: number,
  splitRange?: { startDistM: number; endDistM: number },
): WallOpening {
  const prevRes = resolveOpeningOnFootprint(
    { ...computeFootprintBounds(prevPoly), footprint: [...prevPoly] },
    o,
  );
  // Check if opening sat on the moved edge's line segment (and inside splitRange when pulling a wing!)
  if (prevRes.edge.index === movedEdge.index) {
    let shouldMove = true;
    if (splitRange) {
      const ux = (movedEdge.x2 - movedEdge.x1) / movedEdge.length;
      const uz = (movedEdge.z2 - movedEdge.z1) / movedEdge.length;
      const distAlong = (prevRes.x - movedEdge.x1) * ux + (prevRes.z - movedEdge.z1) * uz;
      const sMin = Math.min(splitRange.startDistM, splitRange.endDistM);
      const sMax = Math.max(splitRange.startDistM, splitRange.endDistM);
      shouldMove = distAlong >= sMin + 0.1 && distAlong <= sMax - 0.1;
    }
    if (shouldMove) {
      return {
        ...o,
        localX: roundCoord(prevRes.x + movedEdge.outNx * deltaM),
        localZ: roundCoord(prevRes.z + movedEdge.outNz * deltaM),
      };
    }
    return {
      ...o,
      localX: roundCoord(prevRes.x),
      localZ: roundCoord(prevRes.z),
    };
  }
  // If opening didn't have explicit local anchors yet, store them now so future wing splits lock it safely!
  if (o.localX === undefined || o.localZ === undefined) {
    return {
      ...o,
      localX: roundCoord(prevRes.x),
      localZ: roundCoord(prevRes.z),
    };
  }
  return o;
}

/**
 * Exact strip decomposition of any simple orthogonal polygon into disjoint rectangles.
 * Used for watertight floors, raised foundation plinths, flat roofs, and Rapier floor colliders.
 */
export function decomposeOrthogonalPolygonToRects(poly: readonly FootprintPoint[]): FootprintRect[] {
  const norm = normalizeFootprint(poly);
  const xs = Array.from(new Set(norm.map((p) => roundCoord(p.x)))).sort((a, b) => a - b);
  const zs = Array.from(new Set(norm.map((p) => roundCoord(p.z)))).sort((a, b) => a - b);

  // Build occupancy grid over elementary cells (xs[ix]..xs[ix+1], zs[iz]..zs[iz+1])
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  if (nx <= 0 || nz <= 0) return [];
  const occ: boolean[][] = Array.from({ length: nz }, (_, iz) =>
    Array.from({ length: nx }, (_, ix) => {
      const mx = (xs[ix]! + xs[ix + 1]!) * 0.5;
      const mz = (zs[iz]! + zs[iz + 1]!) * 0.5;
      return isPointInFootprint(norm, mx, mz);
    }),
  );

  // Greedy maximal rectangle merging (horizontal strips first, then merge matching X spans vertically)
  const rawRects: FootprintRect[] = [];
  for (let iz = 0; iz < nz; iz++) {
    let ix = 0;
    while (ix < nx) {
      if (!occ[iz]![ix]) {
        ix++;
        continue;
      }
      let endIx = ix;
      while (endIx + 1 < nx && occ[iz]![endIx + 1]) endIx++;
      rawRects.push({ x0: xs[ix]!, z0: zs[iz]!, x1: xs[endIx + 1]!, z1: zs[iz + 1]! });
      ix = endIx + 1;
    }
  }

  // Merge vertically adjacent rects with identical [x0, x1]
  const merged: FootprintRect[] = [];
  for (const r of rawRects) {
    const match = merged.find(
      (m) => Math.abs(m.x0 - r.x0) < 1e-3 && Math.abs(m.x1 - r.x1) < 1e-3 && Math.abs(m.z1 - r.z0) < 1e-3,
    );
    if (match) {
      match.z1 = r.z1;
    } else {
      merged.push({ ...r });
    }
  }
  return merged;
}

/**
 * Compute overlapping architectural roof wing boxes covering an L/U/T orthogonal polygon.
 * Unlike disjoint strip decomposition, overlapping wings extend slightly past each junction
 * so pitched gables/hips meet seamlessly at valleys with ZERO sky leaks!
 */
export function computeRoofWingRects(poly: readonly FootprintPoint[]): FootprintRect[] {
  const norm = normalizeFootprint(poly);
  if (norm.length <= 4) {
    const b = computeFootprintBounds(norm);
    return [{ x0: b.minX, z0: b.minZ, x1: b.maxX, z1: b.maxZ }];
  }

  const strips = decomposeOrthogonalPolygonToRects(norm);
  // Try pairing/extending adjacent strips into clean overlapping wing volumes where every interior cell
  // inside the polygon stays covered and no wing protrudes into the courtyard exterior!
  const xs = Array.from(new Set(norm.map((p) => roundCoord(p.x)))).sort((a, b) => a - b);
  const zs = Array.from(new Set(norm.map((p) => roundCoord(p.z)))).sort((a, b) => a - b);

  const canRectStayInside = (r: FootprintRect): boolean => {
    for (let iz = 0; iz < zs.length - 1; iz++) {
      const cz = (zs[iz]! + zs[iz + 1]!) * 0.5;
      if (cz <= r.z0 || cz >= r.z1) continue;
      for (let ix = 0; ix < xs.length - 1; ix++) {
        const cx = (xs[ix]! + xs[ix + 1]!) * 0.5;
        if (cx <= r.x0 || cx >= r.x1) continue;
        if (!isPointInFootprint(norm, cx, cz)) return false;
      }
    }
    return true;
  };

  // Expand each strip maximally in ±X then ±Z while staying strictly inside the polygon.
  const expanded = strips.map((s) => {
    const r = { ...s };
    for (const x of [...xs].reverse()) {
      if (x < r.x0 && canRectStayInside({ ...r, x0: x })) r.x0 = x;
    }
    for (const x of xs) {
      if (x > r.x1 && canRectStayInside({ ...r, x1: x })) r.x1 = x;
    }
    for (const z of [...zs].reverse()) {
      if (z < r.z0 && canRectStayInside({ ...r, z0: z })) r.z0 = z;
    }
    for (const z of zs) {
      if (z > r.z1 && canRectStayInside({ ...r, z1: z })) r.z1 = z;
    }
    return r;
  });

  // Deduplicate identical expanded boxes
  const unique: FootprintRect[] = [];
  for (const r of expanded) {
    const dup = unique.some(
      (u) =>
        Math.abs(u.x0 - r.x0) < 1e-3 &&
        Math.abs(u.z0 - r.z0) < 1e-3 &&
        Math.abs(u.x1 - r.x1) < 1e-3 &&
        Math.abs(u.z1 - r.z1) < 1e-3,
    );
    if (!dup) unique.push(r);
  }

  // Sort largest-area primary mass first, then trim secondary protruding wings so they stop
  // cleanly at the primary wing's centerline instead of punching through the opposite facade!
  unique.sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0));
  if (unique.length >= 2) {
    const main = unique[0]!;
    const mainCx = (main.x0 + main.x1) * 0.5;
    const mainCz = (main.z0 + main.z1) * 0.5;
    for (let i = 1; i < unique.length; i++) {
      const w = unique[i]!;
      // If wing protrudes past north edge (z0 < main.z0) and doesn't protrude past south edge, stop at mainCz!
      if (w.z0 < main.z0 - 0.1 && w.z1 <= main.z1 + 0.1 && w.z1 > mainCz) {
        w.z1 = Math.min(w.z1, mainCz + 0.25);
      } else if (w.z1 > main.z1 + 0.1 && w.z0 >= main.z0 - 0.1 && w.z0 < mainCz) {
        w.z0 = Math.max(w.z0, mainCz - 0.25);
      } else if (w.x0 < main.x0 - 0.1 && w.x1 <= main.x1 + 0.1 && w.x1 > mainCx) {
        w.x1 = Math.min(w.x1, mainCx + 0.25);
      } else if (w.x1 > main.x1 + 0.1 && w.x0 >= main.x0 - 0.1 && w.x0 < mainCx) {
        w.x0 = Math.max(w.x0, mainCx - 0.25);
      }
    }
  }
  return unique;
}

export function getFootprintCornerInsetBounds(poly: readonly FootprintPoint[]): number {
  const area = computePolygonArea(poly);
  const perim = computePolygonPerimeter(poly);
  // Accurate interior floor area accounting for exterior wall thickness (0.22m)
  return Math.max(4, Math.round((area - perim * 0.22) * 10) / 10);
}
