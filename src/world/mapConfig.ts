/**
 * Shared map geometry & river definition (512 × 512 m, 64 × 64 cells × 8 m).
 * Pure TypeScript — imported by both simulation worker and Three.js renderer for exact alignment!
 */
export type Landscape = 'valley' | 'lake' | 'peaks';

// Distance to an irregular shoreline, in metres. The old valley has no inland water.
export function lakeDistance(x: number, z: number, landscape: Landscape = 'valley') {
  if (landscape === 'valley') return Infinity;
  const lake = landscape === 'lake';
  const u = x + (lake ? 53 : 128);
  const v = z + (lake ? 65 : -63);
  const radius = lake ? 30 : 19;
  return Math.hypot(u * (lake ? 0.58 : 1.18), v + 5 * Math.sin(u / 13))
    - radius - 2.6 * Math.sin(z / 8 + x / 11) - 1.4 * Math.cos(x / 6);
}

export const MAP_CONFIG = {
  gridSize: 64,
  cellSize: 8,
  worldSize: 512, // 64 * 8
  halfWorld: 256,
  externalEntryCell: { x: 0, z: 31 },
  starterRoadEndX: 19, // pre-built entrance road spans x: 0..19, z: 31
  waterLevelY: -0.65,
  riverWidthHalf: 22,
} as const;

export function gridToWorldCenter(gx: number, gz: number): [number, number] {
  return [
    (gx - MAP_CONFIG.gridSize * 0.5 + 0.5) * MAP_CONFIG.cellSize,
    (gz - MAP_CONFIG.gridSize * 0.5 + 0.5) * MAP_CONFIG.cellSize,
  ];
}

export function worldToGrid(wx: number, wz: number): { x: number; z: number } {
  return {
    x: Math.floor(wx / MAP_CONFIG.cellSize + MAP_CONFIG.gridSize * 0.5),
    z: Math.floor(wz / MAP_CONFIG.cellSize + MAP_CONFIG.gridSize * 0.5),
  };
}

export function isInsideGrid(gx: number, gz: number): boolean {
  return gx >= 0 && gz >= 0 && gx < MAP_CONFIG.gridSize && gz < MAP_CONFIG.gridSize;
}

/** Graceful meandering Azure River (`晴岚河`) curving through the east side of the valley. */
export function getRiverCenterX(worldZ: number): number {
  return 118 + Math.sin(worldZ * 0.0145 + 0.4) * 28 + Math.cos(worldZ * 0.008) * 14;
}

export function getRiverHalfWidth(worldZ: number): number {
  return MAP_CONFIG.riverWidthHalf + Math.sin(worldZ * 0.021) * 4.5;
}

export function isWaterAtWorld(wx: number, wz: number, landscape?: Landscape): boolean {
  const dist = Math.abs(wx - getRiverCenterX(wz));
  return dist < getRiverHalfWidth(wz) || lakeDistance(wx, wz, landscape) < 0;
}

export function isWaterCell(gx: number, gz: number, landscape?: Landscape): boolean {
  const [wx, wz] = gridToWorldCenter(gx, gz);
  const dist = Math.abs(wx - getRiverCenterX(wz));
  // Small safety bank margin so buildings never overhang steep bank slopes
  return dist < getRiverHalfWidth(wz) + 5.2 || lakeDistance(wx, wz, landscape) < 10;
}

/** Continuous terrain height function used identically by terrain mesh & scenery placement. */
export function getTerrainHeight(wx: number, wz: number, landscape?: Landscape): number {
  const rc = getRiverCenterX(wz);
  const rw = getRiverHalfWidth(wz);
  const rDist = Math.abs(wx - rc);

  const bank = rDist - rw;
  const bed = -3.2 * (1 - smoothRamp(rw * 0.42, rw + 9, rDist));
  const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
  const bluff = smoothRamp(20, 56, wx - rc - rw) * (2.2 + Math.sin(wz * 0.025) * 0.8);
  if (edgeDist <= 228) {
    const shore = lakeDistance(wx, wz, landscape);
    return bed + bluff - 2.6 * (1 - smoothRamp(-8, 4, shore));
  }

  // Fade the east bluff into the rim and gradually close the valley beyond the map.
  const s = smoothRamp(228, 488, edgeDist);
  const hills =
    Math.sin(wx * 0.009 + 0.7) * Math.cos(wz * 0.008) * 14 +
    Math.sin(wx * 0.005 - wz * 0.006) * 16 +
    24;
  const rise = Math.max(smoothRamp(9, 80, bank), smoothRamp(430, 630, Math.abs(wz)));
  return bed + bluff * (1 - s) + s * rise * Math.max(5, hills) * (landscape === 'peaks' ? 2.8 : 1)
    + smoothRamp(257, 370, edgeDist) * rise *
      (landscape === 'peaks' ? 82 : 26) * Math.abs(Math.sin(wx / 58) * Math.cos(wz / 67));
}

function smoothRamp(start: number, end: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

/** Scenic natural grove positions generated deterministically outside the core buildable starter block. */
export function isScenicGroveAllowed(gx: number, gz: number): boolean {
  if (!isInsideGrid(gx, gz)) return false;
  if (isWaterCell(gx, gz)) return false;
  // Keep starter build area open & inviting around entrance road end (x: 12..34, z: 22..40)
  if (gx >= 12 && gx <= 34 && gz >= 22 && gz <= 40) return false;
  if (gz === MAP_CONFIG.externalEntryCell.z && gx <= MAP_CONFIG.starterRoadEndX + 2) return false;
  return true;
}

export function getFootprintCells(
  gx: number,
  gz: number,
  width: number,
  depth: number,
  rotation: number,
): Array<{ x: number; z: number }> {
  const rot = ((rotation % 4) + 4) % 4;
  const w = rot % 2 === 0 ? width : depth;
  const d = rot % 2 === 0 ? depth : width;
  const cells: Array<{ x: number; z: number }> = [];
  for (let dz = 0; dz < d; dz++) {
    for (let dx = 0; dx < w; dx++) {
      cells.push({ x: gx + dx, z: gz + dz });
    }
  }
  return cells;
}

export function getFootprintSize(width: number, depth: number, rotation: number): { w: number; d: number } {
  const rot = ((rotation % 4) + 4) % 4;
  return rot % 2 === 0 ? { w: width, d: depth } : { w: depth, d: width };
}
