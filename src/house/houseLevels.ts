/**
 * Pure single-source-of-truth geometry helpers for 2nd stories, staircases,
 * stairwell slab openings, and balconies (`02-13`).
 * Zero DOM / Three.js / Rapier dependencies — shared identically by validation,
 * 3D mesh/roof generation, Rapier physics, walk elevation, thumbnails, and UI.
 */
import {
  computeFootprintBounds,
  decomposeOrthogonalPolygonToRects,
  getFootprintEdges,
  getHouseFootprint,
  isPointInFootprint,
  normalizeFootprint,
  resolveOpeningOnFootprint,
  snapM,
  type FootprintEdge,
  type FootprintRect,
} from './houseFootprint';
import {
  HOUSE_LIMITS,
  type FootprintPoint,
  type HouseBalcony,
  type HouseDesign,
  type HouseStaircase,
  type StairDirDeg,
  type UpperFloorConfig,
  type WallOpening,
} from './houseTypes';

export const DEFAULT_STAIR_WIDTH_M = 1.05;
export const DEFAULT_STAIR_RUN_M = 3.8;
export const DEFAULT_UPPER_WALL_HEIGHT_M = 2.75;
export const BALCONY_RAILING_HEIGHT_M = 1.02;
export const BALCONY_SLAB_THICKNESS_M = 0.16;
export const MIN_HEADROOM_M = 2.05;

export interface StairGeometry {
  stair: HouseStaircase;
  /** Unit horizontal climb direction (XZ). */
  ux: number;
  uz: number;
  /** Unit lateral right vector (XZ), perpendicular to (ux, uz). */
  rx: number;
  rz: number;
  /** World-local top end center point (arrival at upper floor). */
  endX: number;
  endZ: number;
  /** Rise from finished ground floor (0) to finished upper floor (upperFloorY). */
  totalRiseM: number;
  stepCount: number;
  stepRiseM: number;
  stepRunM: number;
  /** Exact horizontal slope angle in radians (always < 48° for comfortable walking). */
  slopeAngleRad: number;
  /** Exact axis-aligned bounding rect of the stair run / stairwell hole. */
  holeRect: FootprintRect;
  /** Entry landing rect just before bottom step (ground floor). */
  bottomLandingRect: FootprintRect;
  /** Exit landing rect just beyond top step (upper floor). */
  topLandingRect: FootprintRect;
  /** Center X/Z of the stair run. */
  centerX: number;
  centerZ: number;
}

export interface BalconyRailingSeg {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface BalconyGeometry {
  balcony: HouseBalcony;
  edge: FootprintEdge;
  /** Exact projecting deck rectangle in local XZ meters. */
  deckRect: FootprintRect;
  /** Door opening cut directly into the upper-floor exterior wall. */
  door: WallOpening;
  /** Center point of the balcony door on the upper-floor wall. */
  doorX: number;
  doorZ: number;
  /** Three continuous outer balustrade segments (left, outer front, right). */
  railings: BalconyRailingSeg[];
  /** Outer corner points where structural support columns drop toward ground y=0. */
  supportPosts: Array<{ x: number; z: number; hitsGroundRoof: boolean }>;
  areaM2: number;
  /** Whether the balcony door fits comfortably on its upper-floor wall edge. */
  fitsOnEdge: boolean;
}

function roundCoord(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/** Local elevation of finished 2nd-floor surface above finished 1st-floor surface (`y=0`). */
export function getUpperFloorElevationM(design: Pick<HouseDesign, 'wallHeightM'>): number {
  return roundCoord(design.wallHeightM + HOUSE_LIMITS.upperFloorSlabThicknessM);
}

export function getStairDirVector(dirDeg: StairDirDeg): { ux: number; uz: number; rx: number; rz: number } {
  switch (dirDeg) {
    case 0: return { ux: 0, uz: 1, rx: -1, rz: 0 };   // South (+Z)
    case 90: return { ux: 1, uz: 0, rx: 0, rz: 1 };   // East (+X)
    case 180: return { ux: 0, uz: -1, rx: 1, rz: 0 }; // North (-Z)
    case 270: return { ux: -1, uz: 0, rx: 0, rz: -1 }; // West (-X)
  }
}

export function mirrorStairDir(dirDeg: StairDirDeg, axis: 'x' | 'z'): StairDirDeg {
  if (axis === 'x') {
    if (dirDeg === 90) return 270;
    if (dirDeg === 270) return 90;
    return dirDeg;
  }
  if (dirDeg === 0) return 180;
  if (dirDeg === 180) return 0;
  return dirDeg;
}

export function getStairGeometry(design: Pick<HouseDesign, 'wallHeightM'>, stair: HouseStaircase): StairGeometry {
  const { ux, uz, rx, rz } = getStairDirVector(stair.dirDeg);
  const run = Math.max(2.4, stair.runLengthM);
  const width = Math.max(0.85, stair.widthM);
  const hw = width * 0.5;
  const endX = roundCoord(stair.startX + ux * run);
  const endZ = roundCoord(stair.startZ + uz * run);
  const totalRiseM = getUpperFloorElevationM(design);
  const stepCount = Math.max(12, Math.round(totalRiseM / 0.21));
  const stepRiseM = totalRiseM / stepCount;
  const stepRunM = run / stepCount;
  const slopeAngleRad = Math.atan2(totalRiseM, run);

  const minX = Math.min(stair.startX, endX) - Math.abs(rx) * hw;
  const maxX = Math.max(stair.startX, endX) + Math.abs(rx) * hw;
  const minZ = Math.min(stair.startZ, endZ) - Math.abs(rz) * hw;
  const maxZ = Math.max(stair.startZ, endZ) + Math.abs(rz) * hw;

  const landingDepth = 0.85;
  const blStartX = stair.startX - ux * landingDepth;
  const blStartZ = stair.startZ - uz * landingDepth;
  const bottomLandingRect: FootprintRect = {
    x0: roundCoord(Math.min(blStartX, stair.startX) - Math.abs(rx) * hw),
    z0: roundCoord(Math.min(blStartZ, stair.startZ) - Math.abs(rz) * hw),
    x1: roundCoord(Math.max(blStartX, stair.startX) + Math.abs(rx) * hw),
    z1: roundCoord(Math.max(blStartZ, stair.startZ) + Math.abs(rz) * hw),
  };

  const tlEndX = endX + ux * landingDepth;
  const tlEndZ = endZ + uz * landingDepth;
  const topLandingRect: FootprintRect = {
    x0: roundCoord(Math.min(endX, tlEndX) - Math.abs(rx) * hw),
    z0: roundCoord(Math.min(endZ, tlEndZ) - Math.abs(rz) * hw),
    x1: roundCoord(Math.max(endX, tlEndX) + Math.abs(rx) * hw),
    z1: roundCoord(Math.max(endZ, tlEndZ) + Math.abs(rz) * hw),
  };

  return {
    stair,
    ux,
    uz,
    rx,
    rz,
    endX,
    endZ,
    totalRiseM,
    stepCount,
    stepRiseM,
    stepRunM,
    slopeAngleRad,
    holeRect: {
      x0: roundCoord(minX),
      z0: roundCoord(minZ),
      x1: roundCoord(maxX),
      z1: roundCoord(maxZ),
    },
    bottomLandingRect,
    topLandingRect,
    centerX: roundCoord((stair.startX + endX) * 0.5),
    centerZ: roundCoord((stair.startZ + endZ) * 0.5),
  };
}

/** Sample local floor height along a stair ramp if `(lx, lz)` lies on the stair run. */
export function sampleStairSurfaceY(design: Pick<HouseDesign, 'wallHeightM'>, stair: HouseStaircase, lx: number, lz: number): number | null {
  const g = getStairGeometry(design, stair);
  const dx = lx - stair.startX;
  const dz = lz - stair.startZ;
  const along = dx * g.ux + dz * g.uz;
  const lat = Math.abs(dx * g.rx + dz * g.rz);
  if (lat > stair.widthM * 0.5 + 0.06) return null;
  if (along < -0.05 || along > stair.runLengthM + 0.05) return null;
  const t = Math.max(0, Math.min(1, along / stair.runLengthM));
  return t * g.totalRiseM;
}

/**
 * Exact orthogonal polygon subtraction (`poly - union(holes)`) returning disjoint rectangles.
 * Guarantees ZERO Z-fighting and exact alignment between 3D holed floor slabs, ceiling soffits,
 * ground-floor lower roofs, and Rapier floor colliders!
 */
export function decomposePolygonMinusHoles(
  poly: readonly FootprintPoint[],
  holes: readonly FootprintRect[],
): FootprintRect[] {
  const norm = normalizeFootprint(poly);
  if (holes.length === 0) return decomposeOrthogonalPolygonToRects(norm);

  const xsSet = new Set<number>(norm.map((p) => roundCoord(p.x)));
  const zsSet = new Set<number>(norm.map((p) => roundCoord(p.z)));
  for (const h of holes) {
    xsSet.add(roundCoord(Math.min(h.x0, h.x1)));
    xsSet.add(roundCoord(Math.max(h.x0, h.x1)));
    zsSet.add(roundCoord(Math.min(h.z0, h.z1)));
    zsSet.add(roundCoord(Math.max(h.z0, h.z1)));
  }

  const xs = Array.from(xsSet).sort((a, b) => a - b);
  const zs = Array.from(zsSet).sort((a, b) => a - b);
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  if (nx <= 0 || nz <= 0) return [];

  const inAnyHole = (mx: number, mz: number): boolean => {
    for (const h of holes) {
      const x0 = Math.min(h.x0, h.x1);
      const x1 = Math.max(h.x0, h.x1);
      const z0 = Math.min(h.z0, h.z1);
      const z1 = Math.max(h.z0, h.z1);
      if (mx > x0 + 1e-4 && mx < x1 - 1e-4 && mz > z0 + 1e-4 && mz < z1 - 1e-4) return true;
    }
    return false;
  };

  const rawRects: FootprintRect[] = [];
  for (let iz = 0; iz < nz; iz++) {
    const mz = (zs[iz]! + zs[iz + 1]!) * 0.5;
    let ix = 0;
    while (ix < nx) {
      const mx = (xs[ix]! + xs[ix + 1]!) * 0.5;
      const occupied = isPointInFootprint(norm, mx, mz) && !inAnyHole(mx, mz);
      if (!occupied) {
        ix++;
        continue;
      }
      let endIx = ix;
      while (endIx + 1 < nx) {
        const mxNext = (xs[endIx + 1]! + xs[endIx + 2]!) * 0.5;
        if (!isPointInFootprint(norm, mxNext, mz) || inAnyHole(mxNext, mz)) break;
        endIx++;
      }
      rawRects.push({ x0: xs[ix]!, z0: zs[iz]!, x1: xs[endIx + 1]!, z1: zs[iz + 1]! });
      ix = endIx + 1;
    }
  }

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

export function getUpperFloorPolygon(design: HouseDesign): FootprintPoint[] | null {
  if (!design.upperFloor || design.upperFloor.footprint.length < 4) return null;
  return normalizeFootprint(design.upperFloor.footprint);
}

/** Return the list of stairwell opening rects clipped inside the upper floor. */
export function getStairwellHoleRects(design: HouseDesign): FootprintRect[] {
  if (!design.upperFloor || !design.stairs || design.stairs.length === 0) return [];
  return design.stairs.map((s) => getStairGeometry(design, s).holeRect);
}

/** Exact upper-floor solid slab rects with stairwell holes cleanly cut out. */
export function getUpperFloorSolidRects(design: HouseDesign): FootprintRect[] {
  const poly = getUpperFloorPolygon(design);
  if (!poly) return [];
  return decomposePolygonMinusHoles(poly, getStairwellHoleRects(design));
}

/** Ground-floor roof/terrace rects NOT covered by the upper floor volume. */
export function getGroundExposedRoofRects(design: HouseDesign): FootprintRect[] {
  const groundPoly = getHouseFootprint(design);
  const upperPoly = getUpperFloorPolygon(design);
  if (!upperPoly) return [];
  const upperRects = decomposeOrthogonalPolygonToRects(upperPoly);
  return decomposePolygonMinusHoles(groundPoly, upperRects);
}

export function getBalconyGeometry(design: HouseDesign, balcony: HouseBalcony): BalconyGeometry | null {
  const upperPoly = getUpperFloorPolygon(design);
  if (!upperPoly) return null;
  const bounds = computeFootprintBounds(upperPoly);
  const doorOpening: WallOpening = {
    id: `balcony_door_${balcony.id}`,
    wall: balcony.wall,
    offsetM: 0,
    localX: balcony.localX,
    localZ: balcony.localZ,
    widthM: balcony.doorWidthM,
    heightM: 2.15,
    sillM: 0,
    kind: 'door',
  };
  const resolved = resolveOpeningOnFootprint(
    { widthM: bounds.widthM, depthM: bounds.depthM, footprint: upperPoly },
    doorOpening,
  );
  const e = resolved.edge;
  // Project balcony deck outward from the upper-floor exterior wall edge
  const halfW = Math.min(balcony.widthM * 0.5, Math.max(0.95, e.length * 0.5 - 0.12));
  const ux = e.outNz;
  const uz = -e.outNx;
  // Clamp deck center cleanly within the wall edge span
  const edgeAlong = (resolved.x - e.midX) * ux + (resolved.z - e.midZ) * uz;
  const maxDeckOff = Math.max(0, e.length * 0.5 - halfW - 0.08);
  const deckOff = Math.max(-maxDeckOff, Math.min(maxDeckOff, edgeAlong));
  const cx = e.midX + ux * deckOff;
  const cz = e.midZ + uz * deckOff;

  const p0 = { x: cx - ux * halfW, z: cz - uz * halfW };
  const p1 = { x: cx + ux * halfW, z: cz + uz * halfW };
  const p2 = { x: p1.x + e.outNx * balcony.depthM, z: p1.z + e.outNz * balcony.depthM };
  const p3 = { x: p0.x + e.outNx * balcony.depthM, z: p0.z + e.outNz * balcony.depthM };

  const x0 = roundCoord(Math.min(p0.x, p1.x, p2.x, p3.x));
  const x1 = roundCoord(Math.max(p0.x, p1.x, p2.x, p3.x));
  const z0 = roundCoord(Math.min(p0.z, p1.z, p2.z, p3.z));
  const z1 = roundCoord(Math.max(p0.z, p1.z, p2.z, p3.z));

  const groundPoly = getHouseFootprint(design);
  const postInset = 0.09;
  const postA = {
    x: roundCoord(p3.x - e.outNx * postInset + ux * postInset),
    z: roundCoord(p3.z - e.outNz * postInset + uz * postInset),
  };
  const postB = {
    x: roundCoord(p2.x - e.outNx * postInset - ux * postInset),
    z: roundCoord(p2.z - e.outNz * postInset - uz * postInset),
  };

  return {
    balcony,
    edge: e,
    deckRect: { x0, z0, x1, z1 },
    door: {
      ...doorOpening,
      localX: resolved.x,
      localZ: resolved.z,
      offsetM: resolved.edgeLocalOffsetM,
    },
    doorX: resolved.x,
    doorZ: resolved.z,
    railings: [
      { x1: roundCoord(p0.x), z1: roundCoord(p0.z), x2: roundCoord(p3.x), z2: roundCoord(p3.z) },
      { x1: roundCoord(p3.x), z1: roundCoord(p3.z), x2: roundCoord(p2.x), z2: roundCoord(p2.z) },
      { x1: roundCoord(p2.x), z1: roundCoord(p2.z), x2: roundCoord(p1.x), z2: roundCoord(p1.z) },
    ],
    supportPosts: [
      { ...postA, hitsGroundRoof: isPointInFootprint(groundPoly, postA.x, postA.z, -0.05) },
      { ...postB, hitsGroundRoof: isPointInFootprint(groundPoly, postB.x, postB.z, -0.05) },
    ],
    areaM2: Math.round((x1 - x0) * (z1 - z0) * 10) / 10,
    fitsOnEdge: resolved.onEdge && resolved.fitsOnEdge && balcony.widthM <= e.length - 0.16,
  };
}

export function isPointInUpperSlab(design: HouseDesign, lx: number, lz: number, margin = 0): boolean {
  const poly = getUpperFloorPolygon(design);
  if (!poly) return false;
  if (!isPointInFootprint(poly, lx, lz, margin)) return false;
  for (const h of getStairwellHoleRects(design)) {
    if (lx > h.x0 + 0.02 && lx < h.x1 - 0.02 && lz > h.z0 + 0.02 && lz < h.z1 - 0.02) {
      return false;
    }
  }
  return true;
}

export function isPointInAnyBalcony(design: HouseDesign, lx: number, lz: number, margin = 0): boolean {
  if (!design.balconies || design.balconies.length === 0) return false;
  for (const b of design.balconies) {
    const g = getBalconyGeometry(design, b);
    if (!g) continue;
    if (
      lx >= g.deckRect.x0 + margin &&
      lx <= g.deckRect.x1 - margin &&
      lz >= g.deckRect.z0 + margin &&
      lz <= g.deckRect.z1 - margin
    ) {
      return true;
    }
  }
  return false;
}

export function isPointInRect(rect: FootprintRect, x: number, z: number, margin = 0): boolean {
  return x >= rect.x0 + margin && x <= rect.x1 - margin && z >= rect.z0 + margin && z <= rect.z1 - margin;
}

export function rectsOverlap(a: FootprintRect, b: FootprintRect, shrink = 0.04): boolean {
  return !(
    a.x1 - shrink <= b.x0 + shrink ||
    b.x1 - shrink <= a.x0 + shrink ||
    a.z1 - shrink <= b.z0 + shrink ||
    b.z1 - shrink <= a.z0 + shrink
  );
}

/**
 * Create a well-proportioned partial 2nd floor, matching interior staircase (positioned cleanly
 * away from the front door), and a sunlit balcony overlooking the street/yard!
 */
export function createDefaultUpperFloorBundle(
  design: HouseDesign,
  uidFn: (prefix: string) => string,
): { upperFloor: UpperFloorConfig; stairs: HouseStaircase[]; balconies: HouseBalcony[] } {
  const groundPoly = getHouseFootprint(design);
  const gb = computeFootprintBounds(groundPoly);

  // Pick a clean partial 2nd-floor slab (~55–68% of ground width) anchored toward the north/east wing
  // or full primary rectangle for compact homes so the stair & balcony always fit generously!
  const targetW = gb.widthM <= 6.8 ? Math.max(4.5, gb.widthM - 0.5) : Math.max(5.0, snapM(gb.widthM * 0.64));
  const targetD = gb.depthM <= 6.4 ? Math.max(4.5, gb.depthM - 0.5) : Math.max(5.0, snapM(gb.depthM * 0.78));

  // Anchor the partial upper box against the east-north corner (leaving a cute lower west/south terrace!)
  const maxX = snapM(gb.maxX - 0.25);
  const minX = Math.max(gb.minX + 0.25, snapM(maxX - targetW));
  const minZ = snapM(gb.minZ + 0.25);
  const maxZ = Math.min(gb.maxZ - 0.25, snapM(minZ + targetD));

  // Verify all 4 corners lie inside ground footprint (handles L/U shapes gracefully by picking largest interior strip!)
  let ux0 = minX;
  let ux1 = maxX;
  let uz0 = minZ;
  let uz1 = maxZ;
  const checkInside = (x0: number, z0: number, x1: number, z1: number) =>
    isPointInFootprint(groundPoly, x0 + 0.15, z0 + 0.15) &&
    isPointInFootprint(groundPoly, x1 - 0.15, z0 + 0.15) &&
    isPointInFootprint(groundPoly, x1 - 0.15, z1 - 0.15) &&
    isPointInFootprint(groundPoly, x0 + 0.15, z1 - 0.15) &&
    isPointInFootprint(groundPoly, (x0 + x1) * 0.5, (z0 + z1) * 0.5);

  if (!checkInside(ux0, uz0, ux1, uz1)) {
    const rects = decomposeOrthogonalPolygonToRects(groundPoly).sort(
      (a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0),
    );
    const best = rects[0]!;
    ux0 = snapM(best.x0 + 0.2);
    ux1 = snapM(best.x1 - 0.2);
    uz0 = snapM(best.z0 + 0.2);
    uz1 = snapM(best.z1 - 0.2);
    // Keep partial if wide enough
    if (ux1 - ux0 > 6.5) ux0 = snapM(ux1 - Math.max(5.0, (ux1 - ux0) * 0.72));
  }

  const upperFootprint: FootprintPoint[] = normalizeFootprint([
    { x: ux0, z: uz0 },
    { x: ux1, z: uz0 },
    { x: ux1, z: uz1 },
    { x: ux0, z: uz1 },
  ]);

  // Pick a clean collision-free staircase location inside both the upper slab AND ground floor
  const upperD = uz1 - uz0;
  const upperW = ux1 - ux0;
  const runNS = Math.max(2.6, Math.min(DEFAULT_STAIR_RUN_M, snapM(upperD - 1.7)));
  const runEW = Math.max(2.6, Math.min(DEFAULT_STAIR_RUN_M, snapM(upperW - 1.7)));
  const candidates: HouseStaircase[] = [
    { id: uidFn('stair'), startX: snapM(ux0 + 0.9), startZ: snapM(uz1 - 0.9), dirDeg: 180, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runNS },
    { id: uidFn('stair'), startX: snapM(ux0 + 0.9), startZ: snapM(uz0 + 0.9), dirDeg: 0, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runNS },
    { id: uidFn('stair'), startX: snapM(ux1 - 0.9), startZ: snapM(uz1 - 0.9), dirDeg: 180, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runNS },
    { id: uidFn('stair'), startX: snapM(ux1 - 0.9), startZ: snapM(uz0 + 0.9), dirDeg: 0, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runNS },
    { id: uidFn('stair'), startX: snapM(ux0 + 0.9), startZ: snapM(uz1 - 0.95), dirDeg: 90, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runEW },
    { id: uidFn('stair'), startX: snapM(ux0 + 0.9), startZ: snapM(uz0 + 0.95), dirDeg: 90, widthM: DEFAULT_STAIR_WIDTH_M, runLengthM: runEW },
  ];

  // Filter out candidates that slice through ground interior walls
  const hitsGroundWall = (st: HouseStaircase): boolean => {
    const g = getStairGeometry(design, st);
    const hr = g.holeRect;
    for (const w of design.interiorWalls) {
      const wx0 = Math.min(w.x1, w.x2);
      const wx1 = Math.max(w.x1, w.x2);
      const wz0 = Math.min(w.z1, w.z2);
      const wz1 = Math.max(w.z1, w.z2);
      if (wx1 >= hr.x0 - 0.08 && wx0 <= hr.x1 + 0.08 && wz1 >= hr.z0 - 0.08 && wz0 <= hr.z1 + 0.08) {
        return true;
      }
    }
    return false;
  };
  const fitsUpper = (st: HouseStaircase): boolean => {
    const g = getStairGeometry(design, st);
    const hr = g.holeRect;
    return hr.x0 >= ux0 + 0.2 && hr.x1 <= ux1 - 0.2 && hr.z0 >= uz0 + 0.2 && hr.z1 <= uz1 - 0.2;
  };
  const pickedStair =
    candidates.find((c) => fitsUpper(c) && !hitsGroundWall(c)) ??
    candidates.find((c) => fitsUpper(c)) ??
    candidates[0]!;
  const stair: HouseStaircase = {
    ...pickedStair,
    id: candidates[0]!.id,
  };
  const stairG = getStairGeometry(design, stair);

  // Place a sunlit balcony projecting southward from the upper floor (avoiding the top stair landing)
  const upperMidX = (ux0 + ux1) * 0.5;
  const upperEdges = getFootprintEdges(upperFootprint);
  const southEdge = upperEdges.find((e) => e.side === 'south') ?? upperEdges[0]!;
  const balconyW = Math.min(3.2, Math.max(2.0, snapM(southEdge.length * 0.58)));
  const stairCenterOnX = stairG.centerX;
  const balcTargetX = stairCenterOnX < upperMidX ? upperMidX + 0.85 : upperMidX - 0.85;
  const balcony: HouseBalcony = {
    id: uidFn('balc'),
    wall: 'south',
    localX: snapM(Math.max(ux0 + balconyW * 0.5 + 0.3, Math.min(ux1 - balconyW * 0.5 - 0.3, balcTargetX))),
    localZ: uz1,
    widthM: balconyW,
    depthM: 1.5,
    doorWidthM: 1.15,
    hasPlanters: true,
  };

  // Place starter upper-floor bed & bookshelf cleanly away from the stair opening & landing
  const upperHole = stairG.holeRect;
  const placeOnRight = stairG.centerX < upperMidX;
  const bedX = snapM(placeOnRight ? ux1 - 1.35 : ux0 + 1.35);
  const bedZ = snapM(uz0 + 1.45);
  const shelfX = snapM(placeOnRight ? ux1 - 0.58 : ux0 + 0.58);
  const shelfZ = snapM(Math.min(uz1 - 0.85, bedZ + 2.1));
  const shelfRot = placeOnRight ? 270 : 90;

  const starterFurniture: UpperFloorConfig['furniture'] = [];
  const bedBox = { x0: bedX - 1.0, z0: bedZ - 1.15, x1: bedX + 1.0, z1: bedZ + 1.15 };
  if (!rectsOverlap(bedBox, upperHole, -0.05) && bedBox.x0 > ux0 + 0.25 && bedBox.x1 < ux1 - 0.25) {
    starterFurniture.push({ id: uidFn('ufurn'), defId: 'bed_double', x: bedX, z: bedZ, rotDeg: 0 });
  }
  const shelfBox = { x0: shelfX - 0.4, z0: shelfZ - 0.75, x1: shelfX + 0.4, z1: shelfZ + 0.75 };
  if (!rectsOverlap(shelfBox, upperHole, -0.05) && !rectsOverlap(shelfBox, bedBox, 0.0) && shelfBox.z1 < uz1 - 0.25) {
    starterFurniture.push({ id: uidFn('ufurn'), defId: 'bookshelf', x: shelfX, z: shelfZ, rotDeg: shelfRot });
  }

  const upperFloor: UpperFloorConfig = {
    footprint: upperFootprint,
    wallHeightM: DEFAULT_UPPER_WALL_HEIGHT_M,
    windows: [
      {
        id: uidFn('uwin'),
        wall: 'north',
        offsetM: 0,
        localX: roundCoord(placeOnRight ? upperMidX + 0.75 : upperMidX - 0.75),
        localZ: uz0,
        widthM: 1.7,
        heightM: 1.25,
        sillM: 0.85,
        kind: 'window',
      },
      {
        id: uidFn('uwin'),
        wall: placeOnRight ? 'east' : 'west',
        offsetM: 0,
        localX: placeOnRight ? ux1 : ux0,
        localZ: roundCoord((uz0 + uz1) * 0.5),
        widthM: 1.6,
        heightM: 1.25,
        sillM: 0.85,
        kind: 'window',
      },
    ],
    interiorWalls: [],
    furniture: starterFurniture,
  };

  return {
    upperFloor,
    stairs: [stair],
    balconies: [balcony],
  };
}
