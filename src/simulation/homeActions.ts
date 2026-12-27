import { FURNITURE_DEFS } from '../content/furniture';
import { getStairGeometry } from '../house/houseLevels';
import { getHouseFootprint, isPointInFootprint } from '../house/houseFootprint';
import type { HouseDesign } from '../house/houseTypes';
import { getInteriorWallSolidSegments, getOpeningWorldPos } from '../house/houseValidation';

export type Point = { x: number; z: number };
export type HomeTarget = Point & {
  key: string;
  level: number;
  kind: 'chair' | 'sofa' | 'lamp' | 'window';
  yaw: number;
};
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export function homeTargets(d: HouseDesign): HomeTarget[] {
  const targets: HomeTarget[] = [];
  for (const [i, floor] of [d, d.upperFloor].entries()) {
    if (!floor) continue;
    const level = i + 1;
    for (const f of floor.furniture) {
      if (f.defId !== 'chair' && f.defId !== 'sofa' && f.defId !== 'floor_lamp') continue;
      targets.push({
        key: level + ':' + f.id,
        level,
        x: f.x,
        z: f.z,
        yaw: (f.rotDeg * Math.PI) / 180,
        kind: f.defId === 'floor_lamp' ? 'lamp' : f.defId,
      });
    }
    for (const win of floor.windows) {
      const { x, z } = getOpeningWorldPos({ ...d, footprint: floor.footprint }, win);
      targets.push({ key: level + ':' + win.id, level, x, z, yaw: 0, kind: 'window' });
    }
  }
  return targets;
}

export function nearestTarget(d: HouseDesign, p: Point, level: number, reserved: string[]) {
  const floor = level === 2 ? d.upperFloor : d;
  if (!floor) return;
  const poly = getHouseFootprint({ ...d, footprint: floor.footprint });
  const walls = floor.interiorWalls.flatMap(getInteriorWallSolidSegments);
  return homeTargets(d)
    .filter((t) => {
      if (t.level !== level || reserved.includes(t.key) || distance(t, p) > (t.kind === 'sofa' ? 1.8 : 1.45))
        return false;
      const dx = t.x - p.x,
        dz = t.z - p.z;
      if (
        walls.some((w) => {
          const u = w.x2 - w.x1,
            v = w.z2 - w.z1,
            det = dx * v - dz * u;
          if (Math.abs(det) < 1e-6) return false;
          const a = ((w.x1 - p.x) * v - (w.z1 - p.z) * u) / det;
          const b = ((w.x1 - p.x) * dz - (w.z1 - p.z) * dx) / det;
          return a >= 0 && a <= 1 && b >= 0 && b <= 1;
        })
      )
        return false;
      for (let i = 1; i < 8; i++) {
        if (!isPointInFootprint(poly, p.x + (dx * i) / 8, p.z + (dz * i) / 8)) return false;
      }
      return true;
    })
    .sort((a, b) => distance(a, p) - distance(b, p))[0];
}

// Precompute blockers once per floor plan, then sample the resident's walking grid.
export function clearance(d: HouseDesign) {
  const poly = getHouseFootprint(d);
  const walls = d.interiorWalls.flatMap(getInteriorWallSolidSegments);
  const stairs = d.stairs?.map((st) => getStairGeometry(d, st).holeRect) ?? [];
  return (p: Point) => {
    if (stairs.some((s) => p.x > s.x0 - 0.2 && p.x < s.x1 + 0.2 && p.z > s.z0 - 0.2 && p.z < s.z1 + 0.2))
      return false;
    if (!isPointInFootprint(poly, p.x, p.z, 0.43)) return false;
    for (const w of walls) {
      const dx = w.x2 - w.x1,
        dz = w.z2 - w.z1;
      const t = Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.z - w.z1) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(p.x - w.x1 - t * dx, p.z - w.z1 - t * dz) < 0.35) return false;
    }
    for (const f of d.furniture) {
      const def = FURNITURE_DEFS[f.defId];
      if (def.walkable || def.wallMounted) continue;
      const a = (f.rotDeg * Math.PI) / 180,
        dx = p.x - f.x,
        dz = p.z - f.z;
      if (
        Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) < def.widthM / 2 + 0.26 &&
        Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) < def.depthM / 2 + 0.26
      )
        return false;
    }
    return true;
  };
}
