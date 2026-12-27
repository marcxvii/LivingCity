/**
 * Shared map geometry & river definition (512 × 512 m, 64 × 64 cells × 8 m).
 * Pure TypeScript — imported by both simulation worker and Three.js renderer for exact alignment!
 */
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

export function isWaterAtWorld(wx: number, wz: number): boolean {
  const dist = Math.abs(wx - getRiverCenterX(wz));
  return dist < getRiverHalfWidth(wz);
}

export function isWaterCell(gx: number, gz: number): boolean {
  const [wx, wz] = gridToWorldCenter(gx, gz);
  const dist = Math.abs(wx - getRiverCenterX(wz));
  // Small safety bank margin so buildings never overhang steep bank slopes
  return dist < getRiverHalfWidth(wz) + 5.2;
}

/** Continuous terrain height function used identically by terrain mesh & scenery placement. */
export function getTerrainHeight(wx: number, wz: number): number {
  const rc = getRiverCenterX(wz);
  const rw = getRiverHalfWidth(wz);
  const rDist = Math.abs(wx - rc);

  // Riverbed channel
  if (rDist < rw + 9) {
    const t = Math.max(0, Math.min(1, (rDist - rw * 0.42) / (rw * 0.58 + 9)));
    const smooth = t * t * (3 - 2 * t);
    return -3.2 * (1 - smooth);
  }

  // Playable flat meadow plateau (west of river, smooth zero height for clean building placement!)
  const edgeDist = Math.max(Math.abs(wx), Math.abs(wz));
  if (edgeDist < 228) {
    // Gentle scenic bluff strictly beyond east bank far away from starter town
    if (wx > rc + rw + 20) {
      const bluffT = Math.min(1, (wx - (rc + rw + 20)) / 36);
      const smooth = bluffT * bluffT * (3 - 2 * bluffT);
      return smooth * 2.2 + Math.sin(wz * 0.025) * smooth * 0.8;
    }
    return 0;
  }

  // Outer rolling hills surrounding the valley diorama (wide gentle slope, zero harsh cliffs!)
  const rimT = Math.min(1, (edgeDist - 228) / 260);
  const s = rimT * rimT * (3 - 2 * rimT);
  const hills =
    Math.sin(wx * 0.009 + 0.7) * Math.cos(wz * 0.008) * 14 +
    Math.sin(wx * 0.005 - wz * 0.006) * 16 +
    24;
  return s * Math.max(5, hills);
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
