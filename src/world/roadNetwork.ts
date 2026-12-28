import { isInsideGrid, MAP_CONFIG } from './mapConfig';

export const DIR_N = 1; // z - 1
export const DIR_E = 2; // x + 1
export const DIR_S = 4; // z + 1
export const DIR_W = 8; // x - 1

export function cellKey(gx: number, gz: number): number {
  return gz * MAP_CONFIG.gridSize + gx;
}

export function keyToCell(key: number): { x: number; z: number } {
  const g = MAP_CONFIG.gridSize;
  return { x: key % g, z: Math.floor(key / g) };
}

const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

// Adjacent parallel streets join at the ends and at actual cross streets.
// Omit an internal rung only if both streets continue on both sides and
// neither end of the rung has a through connection. Symmetric under reversal.
function canTravel(roads: ReadonlySet<number>, x: number, z: number, dx: number, dz: number) {
  const has = (u: number, v: number) => isInsideGrid(u, v) && roads.has(cellKey(u, v));
  const nx = x + dx,
    nz = z + dz;
  if (!has(nx, nz)) return false;
  if (has(x - dx, z - dz) || has(nx + dx, nz + dz)) return true;
  return !(has(x + dz, z + dx) && has(x - dz, z - dx) && has(nx + dz, nz + dx) && has(nx - dz, nz - dx));
}

export function getRoadBitmask(roads: ReadonlySet<number>, gx: number, gz: number): number {
  let mask = 0;
  directions.forEach(([dx, dz], i) => {
    if (canTravel(roads, gx, gz, dx, dz)) mask |= 1 << i;
  });
  return mask;
}

/** BFS from the external highway entry cell to determine which roads link to the outside world. */
export function computeConnectedRoads(roads: ReadonlySet<number>): Set<number> {
  const connected = new Set<number>();
  const startKey = cellKey(MAP_CONFIG.externalEntryCell.x, MAP_CONFIG.externalEntryCell.z);
  if (!roads.has(startKey)) return connected;

  const queue: number[] = [startKey];
  connected.add(startKey);
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === undefined) break;
    const { x, z } = keyToCell(cur);
    for (const [dx, dz] of directions) {
      const nx = x + dx;
      const nz = z + dz;
      if (!isInsideGrid(nx, nz)) continue;
      const nk = cellKey(nx, nz);
      if (!connected.has(nk) && canTravel(roads, x, z, dx, dz)) {
        connected.add(nk);
        queue.push(nk);
      }
    }
  }
  return connected;
}

/** Find adjacent road cells around a rectangular footprint (used for access & pathfinding). */
export function getAdjacentRoadCells(
  gx: number,
  gz: number,
  w: number,
  d: number,
  roads: ReadonlySet<number>,
): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  const seen = new Set<number>();
  const pushIfRoad = (cx: number, cz: number) => {
    if (!isInsideGrid(cx, cz)) return;
    const k = cellKey(cx, cz);
    if (roads.has(k) && !seen.has(k)) {
      seen.add(k);
      out.push({ x: cx, z: cz });
    }
  };
  for (let dx = 0; dx < w; dx++) {
    pushIfRoad(gx + dx, gz - 1);
    pushIfRoad(gx + dx, gz + d);
  }
  for (let dz = 0; dz < d; dz++) {
    pushIfRoad(gx - 1, gz + dz);
    pushIfRoad(gx + w, gz + dz);
  }
  return out;
}

/** Cached A* pathfinder across road cells (returns grid cell waypoints inclusive). */
export class RoadPathCache {
  private cache = new Map<string, Array<{ x: number; z: number }> | null>();
  private readonly maxEntries = 1024;

  invalidate(): void {
    this.cache.clear();
  }

  findPath(
    roads: ReadonlySet<number>,
    start: { x: number; z: number },
    goal: { x: number; z: number },
  ): Array<{ x: number; z: number }> | null {
    const sk = cellKey(start.x, start.z);
    const gk = cellKey(goal.x, goal.z);
    if (!roads.has(sk) || !roads.has(gk)) return null;
    if (sk === gk) return [{ x: start.x, z: start.z }];

    const ck = `${sk}:${gk}`;
    const hit = this.cache.get(ck);
    if (hit !== undefined) return hit;

    const gScore = new Map<number, number>([[sk, 0]]);
    const fScore = new Map<number, number>([[sk, Math.abs(goal.x - start.x) + Math.abs(goal.z - start.z)]]);
    const cameFrom = new Map<number, number>();
    const open: number[] = [sk];
    const openSet = new Set<number>([sk]);
    const closed = new Set<number>();

    let result: Array<{ x: number; z: number }> | null = null;
    while (open.length > 0) {
      let bestIdx = 0;
      let bestF = Infinity;
      for (let i = 0; i < open.length; i++) {
        const k = open[i];
        const f = k !== undefined ? (fScore.get(k) ?? Infinity) : Infinity;
        if (f < bestF) {
          bestF = f;
          bestIdx = i;
        }
      }
      const cur = open.splice(bestIdx, 1)[0];
      if (cur === undefined) break;
      openSet.delete(cur);
      if (cur === gk) {
        const path: Array<{ x: number; z: number }> = [];
        let node: number | undefined = cur;
        while (node !== undefined) {
          path.push(keyToCell(node));
          node = cameFrom.get(node);
        }
        path.reverse();
        result = path;
        break;
      }
      closed.add(cur);
      const { x, z } = keyToCell(cur);
      const curG = gScore.get(cur) ?? Infinity;
      for (const [dx, dz] of directions) {
        const nx = x + dx;
        const nz = z + dz;
        if (!isInsideGrid(nx, nz)) continue;
        const nk = cellKey(nx, nz);
        if (closed.has(nk) || !canTravel(roads, x, z, dx, dz)) continue;
        const tentG = curG + 1;
        if (tentG < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, cur);
          gScore.set(nk, tentG);
          fScore.set(nk, tentG + Math.abs(goal.x - nx) + Math.abs(goal.z - nz));
          if (!openSet.has(nk)) {
            open.push(nk);
            openSet.add(nk);
          }
        }
      }
    }

    if (this.cache.size >= this.maxEntries) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(ck, result);
    return result;
  }
}
