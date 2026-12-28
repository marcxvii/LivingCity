/**
 * Pure shared geometry helpers for walking from the street into editable homes (`02-05`).
 * Zero Three.js / DOM / Rapier dependencies so Node/Vitest, Rapier physics,
 * renderer door interaction, and indoor resident placement share the exact same math.
 */
import { BUILDING_DEFS } from '../../content/buildings';
import { FURNITURE_DEFS } from '../../content/furniture';
import {
  computeFootprintBounds,
  getFootprintEdges,
  getHouseFootprint,
  isPointInFootprint,
  resolveOpeningOnFootprint,
} from '../../house/houseFootprint';
import {
  BALCONY_RAILING_HEIGHT_M,
  getBalconyGeometry,
  getStairGeometry,
  getUpperFloorElevationM,
  getUpperFloorPolygon,
  isPointInAnyBalcony,
  isPointInUpperSlab,
  sampleStairSurfaceY,
} from '../../house/houseLevels';
import { createDefaultCustomHouseDesign } from '../../house/housePresets';
import {
  getBayWindowColliderSegments,
  getBayWindowWallCutoutOpenings,
  resolveBayWindowGeometry,
} from '../../house/houseShapes';
import { HOUSE_LIMITS, type HouseDesign } from '../../house/houseTypes';
import {
  getFurnitureOrientedRect,
  getInteriorWallSolidSegments,
  getOpeningWorldPos,
} from '../../house/houseValidation';
import type { BuildingInstance } from '../../simulation/types';
import { getFootprintSize, gridToWorldCenter, MAP_CONFIG } from '../../world/mapConfig';

export interface WallSegment2D {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  height: number;
  kind: 'exterior' | 'interior';
}

export interface HouseDoorInfo {
  buildingId: number;
  centerX: number;
  centerZ: number;
  yawRad: number;
  doorLocal: { x: number; z: number };
  outwardNormalLocal: { x: number; z: number };
  doorWorld: { x: number; z: number };
  outwardNormalWorld: { x: number; z: number };
  outsidePos: { x: number; z: number };
  streetSpawnPos: { x: number; z: number };
  streetApproachYaw: number;
  insidePos: { x: number; z: number };
  insideLookYaw: number;
}

export interface IndoorResidentPose {
  residentId: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

export function isWalkableHouse(b: BuildingInstance): boolean {
  return b.defId === 'house_custom' || Boolean(b.customDesign);
}

export function getWalkableHouseDesign(b: BuildingInstance): HouseDesign | null {
  if (b.customDesign) return b.customDesign;
  if (b.defId === 'house_custom') return createDefaultCustomHouseDesign();
  return null;
}

export function getBuildingCenterAndYaw(b: BuildingInstance): { cx: number; cz: number; yawRad: number } {
  const def = BUILDING_DEFS[b.defId];
  const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
  const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
  const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
  const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
  const yawRad = b.yawDeg !== undefined ? (b.yawDeg * Math.PI) / 180 : b.rotation * (Math.PI * 0.5);
  return { cx, cz, yawRad };
}

/** Match Three.js right-handed rotation.y = yawRad: local -> world. */
export function houseLocalToWorld(
  lx: number,
  lz: number,
  cx: number,
  cz: number,
  yawRad: number,
): { x: number; z: number } {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return {
    x: cx + lx * c + lz * s,
    z: cz - lx * s + lz * c,
  };
}

/** Exact inverse of `houseLocalToWorld`: world -> local. */
export function worldToHouseLocal(
  wx: number,
  wz: number,
  cx: number,
  cz: number,
  yawRad: number,
): { x: number; z: number } {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  const dx = wx - cx;
  const dz = wz - cz;
  return {
    x: dx * c - dz * s,
    z: dx * s + dz * c,
  };
}

export function dirLocalToWorld(
  dxL: number,
  dzL: number,
  yawRad: number,
): { x: number; z: number } {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return {
    x: dxL * c + dzL * s,
    z: -dxL * s + dzL * c,
  };
}

/**
 * Clamp a local position so it does not collide with interior wall segments or solid furniture.
 */
export function resolveSafeHouseLocalPoint(
  design: HouseDesign,
  nx: number,
  nz: number,
  radius = 0.28,
): { x: number; z: number } {
  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const padExt = HOUSE_LIMITS.exteriorWallThicknessM + radius;
  let x = Math.max(bounds.minX + padExt, Math.min(bounds.maxX - padExt, nx));
  let z = Math.max(bounds.minZ + padExt, Math.min(bounds.maxZ - padExt, nz));

  // If the point fell outside an L/U wing (into a concave courtyard), nudge inward toward nearest valid edge interior
  if (!isPointInFootprint(poly, x, z, padExt * 0.8)) {
    const edges = getFootprintEdges(poly);
    let bestD = Infinity;
    let bestX = x;
    let bestZ = z;
    for (const e of edges) {
      const dx = e.x2 - e.x1;
      const dz = e.z2 - e.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      const t = Math.max(0.1, Math.min(0.9, ((x - e.x1) * dx + (z - e.z1) * dz) / len2));
      const cx = e.x1 + t * dx + e.inNx * (padExt + 0.15);
      const cz = e.z1 + t * dz + e.inNz * (padExt + 0.15);
      if (!isPointInFootprint(poly, cx, cz, 0.08)) continue;
      const d = Math.hypot(x - cx, z - cz);
      if (d < bestD) {
        bestD = d;
        bestX = cx;
        bestZ = cz;
      }
    }
    x = bestX;
    z = bestZ;
  }

  const pad = HOUSE_LIMITS.interiorWallThicknessM * 0.5 + radius;
  for (const w of design.interiorWalls) {
    for (const s of getInteriorWallSolidSegments(w)) {
      const dx = s.x2 - s.x1;
      const dz = s.z2 - s.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / len2));
      const cx = s.x1 + t * dx;
      const cz = s.z1 + t * dz;
      const vx = x - cx;
      const vz = z - cz;
      const dist = Math.hypot(vx, vz);
      if (dist < pad && dist > 1e-4) {
        const push = pad - dist;
        x += (vx / dist) * push;
        z += (vz / dist) * push;
      }
    }
  }

  for (const item of design.furniture) {
    const def = FURNITURE_DEFS[item.defId];
    if (def.walkable || def.wallMounted) continue;
    const r = getFurnitureOrientedRect(item);
    const c = Math.cos(-r.rotRad);
    const s = Math.sin(-r.rotRad);
    const dx = x - r.cx;
    const dz = z - r.cz;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const ex = r.hx + radius * 0.72;
    const ez = r.hz + radius * 0.72;
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      const px = ex - Math.abs(lx);
      const pz = ez - Math.abs(lz);
      let nlx = lx;
      let nlz = lz;
      if (px < pz) nlx = lx >= 0 ? ex : -ex;
      else nlz = lz >= 0 ? ez : -ez;
      const ic = Math.cos(r.rotRad);
      const is = Math.sin(r.rotRad);
      x = r.cx + nlx * ic - nlz * is;
      z = r.cz + nlx * is + nlz * ic;
    }
  }

  return { x, z };
}

function pointInConvexPolygon2D(pts: ReadonlyArray<{ x: number; z: number }>, px: number, pz: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

function distToSeg2D(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export function isLocalPointInsideHouse(design: HouseDesign, lx: number, lz: number, margin = 0): boolean {
  const poly = getHouseFootprint(design);
  if (isPointInFootprint(poly, lx, lz, margin)) return true;
  if (isPointInUpperSlab(design, lx, lz, margin)) return true;
  if (isPointInAnyBalcony(design, lx, lz, -0.05)) return true;
  // Recessed bay window alcoves are part of the interior living space.
  for (const bay of design.bayWindows ?? []) {
    const geom = resolveBayWindowGeometry(design, bay);
    if (!geom.onEdge) continue;
    if (!pointInConvexPolygon2D(geom.floorPolygon, lx, lz)) continue;
    const safeMargin = Math.max(0, margin);
    const boundaryClear = geom.facets.every(
      (f) => distToSeg2D(lx, lz, f.x1, f.z1, f.x2, f.z2) >= safeMargin * 0.6,
    );
    if (boundaryClear) return true;
  }
  return false;
}

/**
 * Sample exact walkable floor elevation (local meters above ground floor top `y = 0`)
 * accounting for ground slab, stair inclined ramps, upper floor slab, and balconies.
 */
export function resolveWalkElevationAt(
  design: HouseDesign,
  lx: number,
  lz: number,
  currentLocalY = 0,
): { y: number; level: 1 | 2; onStair: boolean; onBalcony: boolean } {
  const upperY = getUpperFloorElevationM(design);
  // Check staircases first (smooth ramp interpolation between 0 and upperY)
  if (design.upperFloor && design.stairs) {
    for (const st of design.stairs) {
      const sy = sampleStairSurfaceY(design, st, lx, lz);
      if (sy !== null && Math.abs(currentLocalY - sy) <= 1.25) {
        return { y: sy, level: sy > upperY * 0.55 ? 2 : 1, onStair: true, onBalcony: false };
      }
    }
  }
  // Check balconies when near upper floor elevation
  if (currentLocalY > upperY * 0.5 && isPointInAnyBalcony(design, lx, lz, -0.1)) {
    return { y: upperY, level: 2, onStair: false, onBalcony: true };
  }
  // Check upper floor slab when above halfway height
  if (currentLocalY > upperY * 0.5 && isPointInUpperSlab(design, lx, lz, -0.1)) {
    return { y: upperY, level: 2, onStair: false, onBalcony: false };
  }
  return { y: 0, level: 1, onStair: false, onBalcony: false };
}

/**
 * Build exact 2nd-floor exterior walls (cutting doorway gaps for every balcony!),
 * plus 2nd-floor interior partition walls with doorways.
 */
export function buildUpperFloorWallSegments(design: HouseDesign): WallSegment2D[] {
  const upper = design.upperFloor;
  const upperPoly = getUpperFloorPolygon(design);
  if (!upper || !upperPoly) return [];
  const ub = computeFootprintBounds(upperPoly);
  const proxy = { widthM: ub.widthM, depthM: ub.depthM, footprint: upperPoly };

  const segs: WallSegment2D[] = [];
  const edges = getFootprintEdges(upperPoly);
  const tExt = HOUSE_LIMITS.exteriorWallThicknessM;
  const halfExt = tExt * 0.5;
  const h = upper.wallHeightM;

  // Map balcony door gaps onto each upper-floor exterior edge index
  const edgeGaps = new Map<number, Array<{ min: number; max: number }>>();
  for (const balc of design.balconies ?? []) {
    const bg = getBalconyGeometry(design, balc);
    if (!bg) continue;
    const res = resolveOpeningOnFootprint(proxy, bg.door);
    if (!res.onEdge) continue;
    const dAlong = res.edge.length * 0.5 + res.distFromMid;
    const dHalf = Math.max(0.45, balc.doorWidthM * 0.5 - 0.04);
    const list = edgeGaps.get(res.edge.index) ?? [];
    list.push({ min: Math.max(0, dAlong - dHalf), max: Math.min(res.edge.length, dAlong + dHalf) });
    edgeGaps.set(res.edge.index, list);
  }

  for (const edge of edges) {
    const x1 = edge.x1 - edge.outNx * halfExt;
    const z1 = edge.z1 - edge.outNz * halfExt;
    const x2 = edge.x2 - edge.outNx * halfExt;
    const z2 = edge.z2 - edge.outNz * halfExt;
    const ux = (x2 - x1) / edge.length;
    const uz = (z2 - z1) / edge.length;
    const gaps = (edgeGaps.get(edge.index) ?? []).sort((a, b) => a.min - b.min);
    let cursor = 0;
    const pushSeg = (s0: number, s1: number) => {
      if (s1 - s0 < 0.08) return;
      segs.push({
        x1: x1 + ux * s0,
        z1: z1 + uz * s0,
        x2: x1 + ux * s1,
        z2: z1 + uz * s1,
        thickness: tExt,
        height: h,
        kind: 'exterior',
      });
    };
    for (const g of gaps) {
      if (g.min > cursor) pushSeg(cursor, g.min);
      cursor = Math.max(cursor, g.max);
    }
    if (cursor < edge.length) pushSeg(cursor, edge.length);
  }

  const tInt = HOUSE_LIMITS.interiorWallThicknessM;
  for (const w of upper.interiorWalls) {
    for (const s of getInteriorWallSolidSegments(w)) {
      if (Math.hypot(s.x2 - s.x1, s.z2 - s.z1) < 0.08) continue;
      segs.push({
        x1: s.x1,
        z1: s.z1,
        x2: s.x2,
        z2: s.z2,
        thickness: tInt,
        height: h,
        kind: 'interior',
      });
    }
  }
  return segs;
}

/** Continuous 3-sided safety railing segments for every balcony (`02-13`). */
export function buildBalconyRailingSegments(design: HouseDesign): WallSegment2D[] {
  const segs: WallSegment2D[] = [];
  for (const balc of design.balconies ?? []) {
    const bg = getBalconyGeometry(design, balc);
    if (!bg) continue;
    for (const r of bg.railings) {
      segs.push({
        x1: r.x1,
        z1: r.z1,
        x2: r.x2,
        z2: r.z2,
        thickness: 0.14,
        height: BALCONY_RAILING_HEIGHT_M + 0.18,
        kind: 'exterior',
      });
    }
  }
  return segs;
}

/** Side guardrail segments along staircases so walking up/down feels guided & safe. */
export function buildStairSideRailSegments(design: HouseDesign): Array<{
  x1: number; z1: number; x2: number; z2: number;
  startY: number; endY: number;
}> {
  if (!design.upperFloor || !design.stairs) return [];
  const res: Array<{ x1: number; z1: number; x2: number; z2: number; startY: number; endY: number }> = [];
  for (const st of design.stairs) {
    const g = getStairGeometry(design, st);
    const hw = st.widthM * 0.5 + 0.04;
    for (const side of [-1, 1]) {
      res.push({
        x1: st.startX + g.rx * side * hw,
        z1: st.startZ + g.rz * side * hw,
        x2: g.endX + g.rx * side * hw,
        z2: g.endZ + g.rz * side * hw,
        startY: 0,
        endY: g.totalRiseM,
      });
    }
  }
  return res;
}

/**
 * Compute exact solid wall segments for Rapier physics:
 * - Exterior polygon edges match `HouseMeshBuilder` thickness and cut an exact doorway opening for `frontDoor`
 * - Interior partition walls use `getInteriorWallSolidSegments` so interior doorways stay walkable
 */
export function buildHouseWallSegments(design: HouseDesign): WallSegment2D[] {
  const segs: WallSegment2D[] = [];
  const poly = getHouseFootprint(design);
  const edges = getFootprintEdges(poly);
  const tExt = HOUSE_LIMITS.exteriorWallThicknessM;
  const halfExt = tExt * 0.5;
  const h = design.wallHeightM;
  const doorRes = resolveOpeningOnFootprint(design, design.frontDoor);
  const edgeGaps = new Map<number, Array<{ min: number; max: number }>>();
  const addGap = (edgeIndex: number, min: number, max: number) => {
    const list = edgeGaps.get(edgeIndex) ?? [];
    list.push({ min, max });
    edgeGaps.set(edgeIndex, list);
  };
  if (doorRes.onEdge) {
    const edge = edges[doorRes.edge.index];
    if (edge) {
      const dAlong = edge.length * 0.5 + doorRes.distFromMid;
      const dHalf = design.frontDoor.widthM * 0.5 - 0.04;
      addGap(edge.index, Math.max(0, dAlong - dHalf), Math.min(edge.length, dAlong + dHalf));
    }
  }
  for (const bayOpening of getBayWindowWallCutoutOpenings(design)) {
    const res = resolveOpeningOnFootprint(design, bayOpening);
    if (!res.onEdge) continue;
    const edge = edges[res.edge.index];
    if (!edge) continue;
    const dAlong = edge.length * 0.5 + res.distFromMid;
    const dHalf = bayOpening.widthM * 0.5;
    addGap(edge.index, Math.max(0, dAlong - dHalf), Math.min(edge.length, dAlong + dHalf));
  }

  for (const edge of edges) {
    // Shift centerline inward by halfExt to match `HouseMeshBuilder` exterior face flush on polygon boundary
    const x1 = edge.x1 - edge.outNx * halfExt;
    const z1 = edge.z1 - edge.outNz * halfExt;
    const x2 = edge.x2 - edge.outNx * halfExt;
    const z2 = edge.z2 - edge.outNz * halfExt;
    const ux = (x2 - x1) / edge.length;
    const uz = (z2 - z1) / edge.length;

    const pushSeg = (s0: number, s1: number) => {
      if (s1 - s0 < 0.08) return;
      const ax = x1 + ux * s0;
      const az = z1 + uz * s0;
      const bx = x1 + ux * s1;
      const bz = z1 + uz * s1;
      // Canonicalize direction (west->east or north->south) so callers can inspect gaps reliably.
      const swap = edge.axis === 'x' ? ax > bx : az > bz;
      segs.push({
        x1: swap ? bx : ax,
        z1: swap ? bz : az,
        x2: swap ? ax : bx,
        z2: swap ? az : bz,
        thickness: tExt,
        height: h,
        kind: 'exterior',
      });
    };

    const gaps = (edgeGaps.get(edge.index) ?? []).sort((a, b) => a.min - b.min);
    if (gaps.length === 0) {
      pushSeg(0, edge.length);
      continue;
    }
    let cursor = 0;
    for (const gap of gaps) {
      if (gap.min > cursor) pushSeg(cursor, gap.min);
      cursor = Math.max(cursor, gap.max);
    }
    if (cursor < edge.length) pushSeg(cursor, edge.length);
  }

  // Bay-window outer facets close the recessed alcove seamlessly so players cannot walk out through glass.
  for (const baySeg of getBayWindowColliderSegments(design)) {
    segs.push({
      x1: baySeg.x1,
      z1: baySeg.z1,
      x2: baySeg.x2,
      z2: baySeg.z2,
      thickness: baySeg.thickness,
      height: baySeg.height,
      kind: 'exterior',
    });
  }

  const tInt = HOUSE_LIMITS.interiorWallThicknessM;
  for (const w of design.interiorWalls) {
    for (const s of getInteriorWallSolidSegments(w)) {
      if (Math.hypot(s.x2 - s.x1, s.z2 - s.z1) < 0.08) continue;
      segs.push({
        x1: s.x1,
        z1: s.z1,
        x2: s.x2,
        z2: s.z2,
        thickness: tInt,
        height: h,
        kind: 'interior',
      });
    }
  }

  return segs;
}

export function getHouseDoorInfo(b: BuildingInstance): HouseDoorInfo | null {
  const design = getWalkableHouseDesign(b);
  if (!design) return null;
  const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
  const dp = getOpeningWorldPos(design, design.frontDoor);
  // `getOpeningWorldPos` returns inward normal `(nx, nz)`. Flip for outward normal (avoid -0).
  const outL = { x: -dp.nx || 0, z: -dp.nz || 0 };
  const outW = dirLocalToWorld(outL.x, outL.z, yawRad);

  const doorWorld = houseLocalToWorld(dp.x, dp.z, cx, cz, yawRad);
  const outsidePos = houseLocalToWorld(
    dp.x + outL.x * (HOUSE_LIMITS.exteriorWallThicknessM + 1.35),
    dp.z + outL.z * (HOUSE_LIMITS.exteriorWallThicknessM + 1.35),
    cx,
    cz,
    yawRad,
  );
  const streetSpawnPos = houseLocalToWorld(
    dp.x + outL.x * Math.max(7.2, Math.min(9.0, HOUSE_LIMITS.exteriorWallThicknessM + 7.6)),
    dp.z + outL.z * Math.max(7.2, Math.min(9.0, HOUSE_LIMITS.exteriorWallThicknessM + 7.6)),
    cx,
    cz,
    yawRad,
  );
  const insideLocalRaw = {
    x: dp.x + dp.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 1.05),
    z: dp.z + dp.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 1.05),
  };
  const insideLocal = resolveSafeHouseLocalPoint(design, insideLocalRaw.x, insideLocalRaw.z, 0.3);
  const insidePos = houseLocalToWorld(insideLocal.x, insideLocal.z, cx, cz, yawRad);

  const sofa = design.furniture.find((f) => f.defId === 'sofa');
  const focalL = sofa ? { x: sofa.x, z: sofa.z } : { x: 0, z: 0 };
  const focalW = houseLocalToWorld(focalL.x, focalL.z, cx, cz, yawRad);

  // Camera forward vector is `(-sin(yaw), -cos(yaw))`.
  const streetApproachYaw = Math.atan2(-(doorWorld.x - streetSpawnPos.x), -(doorWorld.z - streetSpawnPos.z));
  const insideLookYaw = Math.atan2(-(focalW.x - insidePos.x), -(focalW.z - insidePos.z));

  return {
    buildingId: b.id,
    centerX: cx,
    centerZ: cz,
    yawRad,
    doorLocal: { x: dp.x, z: dp.z },
    outwardNormalLocal: outL,
    doorWorld,
    outwardNormalWorld: outW,
    outsidePos,
    streetSpawnPos,
    streetApproachYaw,
    insidePos,
    insideLookYaw,
  };
}

/**
 * Locate the closest walkable house door (or the house the player is currently inside).
 */
export function findWalkableHouseNear(
  buildings: readonly BuildingInstance[],
  wx: number,
  wz: number,
  doorRadius = 3.6,
): { building: BuildingInstance; design: HouseDesign; door: HouseDoorInfo; inside: boolean; distance: number } | null {
  let insideMatch: { building: BuildingInstance; design: HouseDesign; door: HouseDoorInfo; inside: boolean; distance: number } | null = null;
  let nearestDoor: { building: BuildingInstance; design: HouseDesign; door: HouseDoorInfo; inside: boolean; distance: number } | null = null;

  for (const b of buildings) {
    if (!isWalkableHouse(b)) continue;
    const design = getWalkableHouseDesign(b);
    const door = getHouseDoorInfo(b);
    if (!design || !door) continue;

    const local = worldToHouseLocal(wx, wz, door.centerX, door.centerZ, door.yawRad);
    if (isLocalPointInsideHouse(design, local.x, local.z, 0.05)) {
      const dist = Math.hypot(wx - door.doorWorld.x, wz - door.doorWorld.z);
      if (!insideMatch || dist < insideMatch.distance) {
        insideMatch = { building: b, design, door, inside: true, distance: dist };
      }
      continue;
    }

    const dist = Math.hypot(wx - door.doorWorld.x, wz - door.doorWorld.z);
    if (dist <= doorRadius && (!nearestDoor || dist < nearestDoor.distance)) {
      nearestDoor = { building: b, design, door, inside: false, distance: dist };
    }
  }

  return insideMatch ?? nearestDoor;
}

/**
 * Deterministic safe standing poses inside a walkable home for its real `home_rest` residents.
 * Uses furniture anchors (sofa front, dining nook, bedroom window) and resolves wall/furniture collisions.
 */
export function computeIndoorResidentPoses(
  b: BuildingInstance,
  design: HouseDesign,
  homeResidentIds: number[],
): IndoorResidentPose[] {
  if (homeResidentIds.length === 0) return [];
  const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
  const candidates: Array<{ x: number; z: number; lookX: number; lookZ: number }> = [];

  // Place residents at airy, natural living-area spots (near windows or open center)
  // — never wedged against the coffee table or walls!
  const sofa = design.furniture.find((f) => f.defId === 'sofa');
  if (sofa) {
    candidates.push({ x: sofa.x + 1.05, z: sofa.z + 2.35, lookX: sofa.x, lookZ: sofa.z - 0.5 });
    candidates.push({ x: sofa.x - 1.55, z: sofa.z + 2.15, lookX: sofa.x, lookZ: sofa.z - 0.5 });
  }
  const win = design.windows.find((w) => w.wall === 'north' || w.wall === 'west') ?? design.windows[0];
  if (win) {
    const wp = getOpeningWorldPos(design, win);
    candidates.push({
      x: wp.x + wp.nx * 1.15,
      z: wp.z + wp.nz * 1.15,
      lookX: wp.x,
      lookZ: wp.z,
    });
  }
  const dining = design.furniture.find((f) => f.defId === 'dining_table');
  if (dining) {
    candidates.push({ x: dining.x + 1.55, z: dining.z, lookX: dining.x, lookZ: dining.z });
  }
  const bed = design.furniture.find((f) => f.defId === 'bed_double' || f.defId === 'bed_single');
  if (bed) {
    candidates.push({ x: bed.x - 0.95, z: bed.z + 1.25, lookX: bed.x, lookZ: bed.z });
  }
  // Fallback grid points
  candidates.push(
    { x: -1.35, z: 0.45, lookX: -2.4, lookZ: -2.35 },
    { x: 0.0, z: 1.4, lookX: -1.5, lookZ: 0 },
    { x: 1.8, z: 0.2, lookX: 2.5, lookZ: -1 },
  );

  const poses: IndoorResidentPose[] = [];
  const usedLocal: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < homeResidentIds.length; i++) {
    const rid = homeResidentIds[i]!;
    let picked = resolveSafeHouseLocalPoint(design, candidates[i % candidates.length]!.x, candidates[i % candidates.length]!.z, 0.34);
    let lookL = { x: candidates[i % candidates.length]!.lookX, z: candidates[i % candidates.length]!.lookZ };

    // Avoid stacking residents on top of each other if a sofa/anchor was already claimed.
    if (usedLocal.some((u) => Math.hypot(u.x - picked.x, u.z - picked.z) < 0.72)) {
      for (const cand of candidates) {
        const safe = resolveSafeHouseLocalPoint(design, cand.x, cand.z, 0.34);
        if (!usedLocal.some((u) => Math.hypot(u.x - safe.x, u.z - safe.z) < 0.72)) {
          picked = safe;
          lookL = { x: cand.lookX, z: cand.lookZ };
          break;
        }
      }
    }
    usedLocal.push(picked);
    const wPos = houseLocalToWorld(picked.x, picked.z, cx, cz, yawRad);
    const wLook = houseLocalToWorld(lookL.x, lookL.z, cx, cz, yawRad);
    poses.push({
      residentId: rid,
      x: wPos.x,
      y: HOUSE_LIMITS.floorSlabHeightM,
      z: wPos.z,
      heading: Math.atan2(wLook.x - wPos.x, wLook.z - wPos.z),
    });
  }

  return poses;
}
