import type { Landscape } from '../world/mapConfig';
import { getFootprintCells, getFootprintSize, isInsideGrid, isTerrainBlocked, terrainObstacle, MAP_CONFIG } from './mapConfig';
import { cellKey, computeConnectedRoads, keyToCell } from './roadNetwork';

export type RoadSource = 'manual' | 'auto' | 'external';

export interface BuildingFootprintInput {
  id: number;
  gx: number;
  gz: number;
  width: number;
  depth: number;
  rotation: number;
  requiresRoad: boolean;
}

export interface AutoRoadPlanInput {
  landscape?: Landscape;
  roads: ReadonlySet<number>;
  connectedRoads: ReadonlySet<number>;
  roadSources: ReadonlyMap<number, RoadSource>;
  lockedRoads: ReadonlySet<number>;
  buildings: readonly BuildingFootprintInput[];
  /** Target footprint after placement/move. */
  target: {
    gx: number;
    gz: number;
    width: number;
    depth: number;
    rotation: number;
    requiresRoad: boolean;
  };
  /** When moving an existing building, supply its id & previous footprint so old auto spurs can be pruned. */
  movingBuilding?: {
    id: number;
    prevGx: number;
    prevGz: number;
    prevRotation: number;
  };
  /** Max search cost (in cells) for auto-connecting to an existing connected road. */
  maxSearchCost?: number;
}

export interface AutoRoadPlan {
  added: number[];
  removed: number[];
  kept: number[];
  entryCell: { x: number; z: number } | null;
  connected: boolean;
  blocked: boolean;
  blockerReason?: string;
  blockerCell?: { x: number; z: number };
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

export function getRoadSource(
  roadSources: ReadonlyMap<number, RoadSource> | Record<string, RoadSource> | undefined,
  key: number,
): RoadSource {
  const entryKey = cellKey(MAP_CONFIG.externalEntryCell.x, MAP_CONFIG.externalEntryCell.z);
  if (key === entryKey) return 'external';
  if (!roadSources) return 'manual';
  if (roadSources instanceof Map) return roadSources.get(key) ?? 'manual';
  return (roadSources as Record<number, RoadSource>)[key] ?? 'manual';
}

export function isProtectedRoad(
  roadSources: ReadonlyMap<number, RoadSource>,
  lockedRoads: ReadonlySet<number>,
  key: number,
): boolean {
  if (lockedRoads.has(key)) return true;
  return getRoadSource(roadSources, key) !== 'auto';
}

function getPerimeterCells(gx: number, gz: number, w: number, d: number): Array<{ x: number; z: number; side: number }> {
  const cells: Array<{ x: number; z: number; side: number }> = [];
  const seen = new Set<number>();
  const push = (x: number, z: number, side: number) => {
    if (!isInsideGrid(x, z)) return;
    const k = cellKey(x, z);
    if (seen.has(k)) return;
    seen.add(k);
    cells.push({ x, z, side });
  };
  // side 0: north, 1: east, 2: south, 3: west
  for (let dx = 0; dx < w; dx++) {
    push(gx + dx, gz + d, 2);
    push(gx + dx, gz - 1, 0);
  }
  for (let dz = 0; dz < d; dz++) {
    push(gx + w, gz + dz, 1);
    push(gx - 1, gz + dz, 3);
  }
  return cells;
}

/**
 * Compute front-facing side index (0=N, 1=E, 2=S, 3=W) matching building rotation.
 * At rotation 0 buildings visually face south (+Z, side 2).
 */
function getFrontSide(rotation: number): number {
  const rot = ((rotation % 4) + 4) % 4;
  return (2 + (4 - rot)) % 4;
}

function collectBuildingOccupiedCells(
  buildings: readonly BuildingFootprintInput[],
  excludeBuildingId: number | null,
): Set<number> {
  const occ = new Set<number>();
  for (const b of buildings) {
    if (excludeBuildingId !== null && b.id === excludeBuildingId) continue;
    const cells = getFootprintCells(b.gx, b.gz, b.width, b.depth, b.rotation);
    for (const c of cells) occ.add(cellKey(c.x, c.z));
  }
  return occ;
}

function collectOtherBuildingAdjacency(
  buildings: readonly BuildingFootprintInput[],
  excludeBuildingId: number | null,
): Set<number> {
  const adj = new Set<number>();
  for (const b of buildings) {
    if (excludeBuildingId !== null && b.id === excludeBuildingId) continue;
    if (!b.requiresRoad) continue;
    const { w, d } = getFootprintSize(b.width, b.depth, b.rotation);
    for (const p of getPerimeterCells(b.gx, b.gz, w, d)) {
      adj.add(cellKey(p.x, p.z));
    }
  }
  return adj;
}

function countRoadNeighbors(roadSet: ReadonlySet<number>, key: number): number {
  const { x, z } = keyToCell(key);
  let deg = 0;
  for (const [dx, dz] of DIRS) {
    const nx = x + dx;
    const nz = z + dz;
    if (isInsideGrid(nx, nz) && roadSet.has(cellKey(nx, nz))) deg++;
  }
  return deg;
}

function describeBlocker(
  cell: { x: number; z: number } | undefined,
  kind: 'water' | 'building' | 'bounds' | 'distance' | 'none',
  landscape?: Landscape,
): string {
  const pos = cell ? `（位置 ${cell.x},${cell.z}）` : '';
  if (kind === 'water') {
    const obstacle = cell ? terrainObstacle(cell.x, cell.z, landscape) : '地形';
    return `${obstacle}阻挡了道路${pos}，请在主路这一侧选一块平地`;
  }
  if (kind === 'building') {
    return `被现有建筑围挡${pos}，自动路径无处绕行；请换个位置、旋转朝向或手动铺路`;
  }
  if (kind === 'bounds') {
    return `靠近地图边界${pos}，无法继续绕行；请向内侧移动建筑`;
  }
  if (kind === 'distance') {
    return '距离已有连通道路过远，暂未自动铺设长距离道路；请移近街区或手动铺设主路';
  }
  return '暂未找到连通外部主干道的合法路径；请换个位置或手动铺路';
}

/**
 * Pure planner shared by both Worker simulation and Renderer live preview.
 * Guarantees: never modifies inputs, never deletes manual/external/locked/shared roads,
 * never crosses water or buildings, and produces exact added/removed/kept diffs.
 */
export function planAutoRoad(input: AutoRoadPlanInput): AutoRoadPlan {
  const {
    roads,
    connectedRoads,
    roadSources,
    lockedRoads,
    buildings,
    target,
    movingBuilding,
  } = input;
  const maxSearchCost = input.maxSearchCost ?? 24;
  const avenue = MAP_CONFIG.externalEntryCell.z;

  const movingId = movingBuilding?.id ?? null;
  const targetSize = getFootprintSize(target.width, target.depth, target.rotation);
  const occupied = collectBuildingOccupiedCells(buildings, movingId);
  const targetCells = getFootprintCells(target.gx, target.gz, target.width, target.depth, target.rotation);
  for (const c of targetCells) occupied.add(cellKey(c.x, c.z));

  const targetPerimeter = getPerimeterCells(target.gx, target.gz, targetSize.w, targetSize.d);
  const frontSide = getFrontSide(target.rotation);
  const keptSet = new Set<number>();

  // When moving, pre-identify purely-local auto spur cells belonging only to the moving building
  // so the pathfinder connects directly to the real road network instead of detouring to a dead spur.
  const candidateAuto = new Set<number>();
  const ephemeralAuto = new Set<number>();
  if (movingBuilding) {
    const prevSize = getFootprintSize(target.width, target.depth, movingBuilding.prevRotation);
    const prevPerimeter = getPerimeterCells(movingBuilding.prevGx, movingBuilding.prevGz, prevSize.w, prevSize.d);
    const otherAdjPre = collectOtherBuildingAdjacency(buildings, movingBuilding.id);
    const bfsQueue: number[] = [];
    const bfsSeen = new Set<number>();
    for (const p of prevPerimeter) {
      const k = cellKey(p.x, p.z);
      if (!roads.has(k)) continue;
      if (isProtectedRoad(roadSources, lockedRoads, k)) {
        keptSet.add(k);
        continue;
      }
      if (!bfsSeen.has(k)) {
        bfsSeen.add(k);
        bfsQueue.push(k);
      }
    }
    let head = 0;
    while (head < bfsQueue.length && candidateAuto.size < 96) {
      const cur = bfsQueue[head++]!;
      if (isProtectedRoad(roadSources, lockedRoads, cur)) {
        keptSet.add(cur);
        continue;
      }
      candidateAuto.add(cur);
      const { x, z } = keyToCell(cur);
      for (const [dx, dz] of DIRS) {
        const nx = x + dx;
        const nz = z + dz;
        if (!isInsideGrid(nx, nz)) continue;
        const nk = cellKey(nx, nz);
        if (!roads.has(nk) || bfsSeen.has(nk)) continue;
        bfsSeen.add(nk);
        if (isProtectedRoad(roadSources, lockedRoads, nk)) {
          keptSet.add(nk);
        } else {
          bfsQueue.push(nk);
        }
      }
    }

    // Peel a copy of the road graph to mark dead-end cells that only served the moving building.
    const simRoads = new Set<number>(roads);
    let peelChanged = true;
    while (peelChanged) {
      peelChanged = false;
      for (const k of Array.from(candidateAuto)) {
        if (ephemeralAuto.has(k) || !simRoads.has(k)) continue;
        if (isProtectedRoad(roadSources, lockedRoads, k) || otherAdjPre.has(k)) continue;
        if (countRoadNeighbors(simRoads, k) <= 1) {
          simRoads.delete(k);
          ephemeralAuto.add(k);
          peelChanged = true;
        }
      }
    }
    if (ephemeralAuto.size > 0) {
      const simConnected = computeConnectedRoads(simRoads);
      for (const rk of connectedRoads) {
        if (isProtectedRoad(roadSources, lockedRoads, rk) && !simConnected.has(rk)) {
          ephemeralAuto.clear();
          break;
        }
      }
    }
  }

  const stableConnected = new Set<number>();
  for (const rk of connectedRoads) {
    if (!ephemeralAuto.has(rk)) stableConnected.add(rk);
  }

  // Record existing roads adjacent to the new target location as kept.
  const adjacentConnected: Array<{ x: number; z: number; key: number; front: boolean }> = [];
  for (const p of targetPerimeter) {
    const k = cellKey(p.x, p.z);
    if (roads.has(k)) {
      if (!ephemeralAuto.has(k)) keptSet.add(k);
      if (stableConnected.has(k)) {
        adjacentConnected.push({ x: p.x, z: p.z, key: k, front: p.side === frontSide });
      }
    }
  }

  let added: number[] = [];
  let entryCell: { x: number; z: number } | null = null;
  let connected = !target.requiresRoad;
  let blocked = false;
  let blockerReason: string | undefined;
  let blockerCell: { x: number; z: number } | undefined;

  if (target.requiresRoad) {
    if (adjacentConnected.length > 0) {
      adjacentConnected.sort((a, b) => Number(b.front) - Number(a.front));
      const chosen = adjacentConnected[0]!;
      entryCell = { x: chosen.x, z: chosen.z };
      connected = true;
    } else if (stableConnected.size === 0) {
      connected = false;
      blocked = true;
      blockerReason = describeBlocker(undefined, 'none');
    } else {
      // Multi-source Dijkstra from perimeter cells to any connected road cell.
      // Encode (cellKey, dirIdx+1) slightly softly by penalizing turns so auto spurs stay tidy.
      const dist = new Map<number, number>();
      const cameFrom = new Map<number, number>();
      const dirOf = new Map<number, number>();
      const closed = new Set<number>();
      const open: number[] = [];
      const openSet = new Set<number>();

      const blockerState: {
        kind: 'water' | 'building' | 'bounds' | 'distance' | 'none';
        cell: { x: number; z: number } | undefined;
        dist: number;
      } = { kind: 'none', cell: undefined, dist: Infinity };

      // Compute centroid of connected roads purely for informative blocker picking.
      let goalSumX = 0;
      let goalSumZ = 0;
      for (const rk of stableConnected) {
        const c = keyToCell(rk);
        goalSumX += c.x;
        goalSumZ += c.z;
      }
      const goalAvgX = goalSumX / stableConnected.size;
      const goalAvgZ = goalSumZ / stableConnected.size;

      const considerBlocker = (x: number, z: number, kind: 'water' | 'building' | 'bounds') => {
        const d = Math.hypot(x - goalAvgX, z - goalAvgZ);
        if (d < blockerState.dist) {
          blockerState.dist = d;
          blockerState.kind = kind;
          blockerState.cell = { x, z };
        }
      };

      for (const p of targetPerimeter) {
        const k = cellKey(p.x, p.z);
        if (isTerrainBlocked(p.x, p.z, input.landscape)) {
          considerBlocker(p.x, p.z, 'water');
          continue;
        }
        if (occupied.has(k)) {
          considerBlocker(p.x, p.z, 'building');
          continue;
        }
        // Prefer a straight avenue over an equally short spur occupying the next lot.
        const towardAvenue = (p.side === 2 && p.z === avenue - 1) || (p.side === 0 && p.z === avenue + 1);
        const avenueBias = p.z === avenue || towardAvenue ? -0.12 : 0;
        const startCost = avenueBias + (roads.has(k) && !ephemeralAuto.has(k) ? 0.15 : ephemeralAuto.has(k) ? 0.85 : 1.0) + (p.side === frontSide ? 0 : 0.08);
        if (startCost < (dist.get(k) ?? Infinity)) {
          dist.set(k, startCost);
          dirOf.set(k, -1);
          if (!openSet.has(k)) {
            open.push(k);
            openSet.add(k);
          }
        }
      }

      let foundGoal: number | null = null;
      let expanded = 0;
      let exceededDistance = false;
      const maxExpanded = 1800;

      while (open.length > 0 && expanded < maxExpanded) {
        let bestIdx = 0;
        let bestCost = Infinity;
        for (let i = 0; i < open.length; i++) {
          const ok = open[i]!;
          const c = dist.get(ok) ?? Infinity;
          if (c < bestCost) {
            bestCost = c;
            bestIdx = i;
          }
        }
        const cur = open.splice(bestIdx, 1)[0]!;
        openSet.delete(cur);
        if (closed.has(cur)) continue;
        closed.add(cur);
        expanded++;

        if (stableConnected.has(cur)) {
          foundGoal = cur;
          break;
        }
        if (bestCost > maxSearchCost) {
          exceededDistance = true;
          continue;
        }

        const { x, z } = keyToCell(cur);
        const prevDir = dirOf.get(cur) ?? -1;
        for (let dIdx = 0; dIdx < DIRS.length; dIdx++) {
          const [dx, dz] = DIRS[dIdx]!;
          const nx = x + dx;
          const nz = z + dz;
          if (!isInsideGrid(nx, nz)) {
            considerBlocker(x, z, 'bounds');
            continue;
          }
          const nk = cellKey(nx, nz);
          if (closed.has(nk)) continue;
          if (isTerrainBlocked(nx, nz, input.landscape)) {
            considerBlocker(nx, nz, 'water');
            continue;
          }
          if (occupied.has(nk)) {
            considerBlocker(nx, nz, 'building');
            continue;
          }
          const stepCost = roads.has(nk) && !ephemeralAuto.has(nk) ? 0.2 : ephemeralAuto.has(nk) ? 0.85 : 1.0;
          const turnPenalty = prevDir !== -1 && prevDir !== dIdx ? 0.14 : 0;
          // For a diagonal approach to the tip, stay on the frontage until
          // it meets the existing road. Turning a cell early boxes in later infill.
          const earlyTurn = dz !== 0 && nz === avenue && !roads.has(nk) ? 0.05 : 0;
          const nextCost = bestCost + stepCost + turnPenalty + earlyTurn;
          if (nextCost <= maxSearchCost + 0.5 && nextCost < (dist.get(nk) ?? Infinity)) {
            dist.set(nk, nextCost);
            cameFrom.set(nk, cur);
            dirOf.set(nk, dIdx);
            if (!openSet.has(nk)) {
              open.push(nk);
              openSet.add(nk);
            }
          }
        }
      }

      if (foundGoal !== null) {
        const pathKeys: number[] = [];
        let node: number | undefined = foundGoal;
        while (node !== undefined) {
          pathKeys.push(node);
          node = cameFrom.get(node);
        }
        pathKeys.reverse(); // from building perimeter to existing connected road
        for (const pk of pathKeys) {
          if (roads.has(pk)) keptSet.add(pk);
          else added.push(pk);
        }
        const entryKey = pathKeys[0];
        if (entryKey !== undefined) entryCell = keyToCell(entryKey);
        connected = true;
      } else {
        connected = false;
        blocked = true;
        if (exceededDistance && blockerState.kind !== 'water') {
          blockerState.kind = 'distance';
        }
        blockerCell = blockerState.cell;
        blockerReason = describeBlocker(blockerState.cell, blockerState.kind, input.landscape);
      }
    }
  }

  // Close a short gap along the entrance avenue when a rear lot would otherwise
  // send all traffic around the block. Never extend past the street serving this lot.
  if (connected && entryCell && entryCell.x > MAP_CONFIG.starterRoadEndX &&
      stableConnected.has(cellKey(MAP_CONFIG.starterRoadEndX, avenue))) {
    const work = new Set([...roads, ...added]);
    let tip = Number(MAP_CONFIG.starterRoadEndX);
    while (tip < MAP_CONFIG.gridSize - 1 && stableConnected.has(cellKey(tip + 1, avenue))) tip++;
    const gap: number[] = [];
    for (let x = tip + 1; x <= entryCell.x + 1 && x < MAP_CONFIG.gridSize; x++) {
      const key = cellKey(x, avenue);
      if (work.has(key)) {
        const servesLot = added.includes(key) ||
          (stableConnected.has(key) && Math.abs(x - entryCell.x) + Math.abs(entryCell.z - avenue) <= 5);
        if (gap.length && servesLot) {
          added.push(...gap);
          keptSet.add(cellKey(tip, avenue));
        }
        break;
      }
      // Also check the previous column at the existing tip.
      const doubleWidth = [-1, 1].some(dz =>
        work.has(cellKey(x, avenue + dz)) &&
        (work.has(cellKey(x - 1, avenue + dz)) ||
          (x + 1 < MAP_CONFIG.gridSize && work.has(cellKey(x + 1, avenue + dz)))));
      if (doubleWidth || gap.length >= 10 || added.length + gap.length >= maxSearchCost ||
          occupied.has(key) || isTerrainBlocked(x, avenue, input.landscape)) break;
      gap.push(key);
    }
  }

  // Prune unused old auto-road spurs when moving a building.
  const removed: number[] = [];
  if (movingBuilding) {
    const addedSet = new Set(added);
    const otherAdj = collectOtherBuildingAdjacency(buildings, movingBuilding.id);
    const entryKey = entryCell ? cellKey(entryCell.x, entryCell.z) : -1;

    // Build working road set including newly added cells so shared spurs stay attached.
    const workRoads = new Set<number>(roads);
    for (const ak of added) workRoads.add(ak);

    // Keep any ephemeral auto cell that was actually chosen as part of the new route.
    const chosenRoute = new Set<number>();
    for (const rk of keptSet) chosenRoute.add(rk);
    if (entryKey !== -1) chosenRoute.add(entryKey);

    // Iteratively peel dead-end (deg <= 1) auto cells that don't serve any other building or new entry.
    let changed = true;
    while (changed) {
      changed = false;
      for (const k of Array.from(candidateAuto)) {
        if (!workRoads.has(k)) continue;
        if (addedSet.has(k) || k === entryKey || chosenRoute.has(k)) continue;
        if (isProtectedRoad(roadSources, lockedRoads, k)) {
          keptSet.add(k);
          continue;
        }
        if (otherAdj.has(k)) {
          keptSet.add(k);
          continue;
        }
        const deg = countRoadNeighbors(workRoads, k);
        if (deg <= 1) {
          workRoads.delete(k);
          candidateAuto.delete(k);
          keptSet.delete(k);
          removed.push(k);
          changed = true;
        }
      }
    }

    // Any surviving auto candidate that stayed adjacent to old building is kept.
    for (const k of candidateAuto) {
      if (workRoads.has(k)) keptSet.add(k);
    }

    // Safety invariant: verify no previously connected protected road got disconnected.
    if (removed.length > 0) {
      const nextConnected = computeConnectedRoads(workRoads);
      let violatesProtected = false;
      for (const rk of connectedRoads) {
        if (isProtectedRoad(roadSources, lockedRoads, rk) && !nextConnected.has(rk)) {
          violatesProtected = true;
          break;
        }
      }
      if (violatesProtected) {
        for (const rk of removed) keptSet.add(rk);
        removed.length = 0;
      }
    }
  }

  return {
    added,
    removed,
    kept: Array.from(keptSet),
    entryCell,
    connected,
    blocked,
    blockerReason,
    blockerCell,
  };
}
