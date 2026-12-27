/**
 * Deterministic spatial validator & evaluator for editable houses (`02-02`).
 * Builds a 0.25m walkability grid shared by 2D plan feedback, save gating,
 * room detection, bed capacity, and valuation breakdown.
 */
import { FURNITURE_DEFS } from '../content/furniture';
import {
  checkSimpleOrthogonalPolygon,
  computeFootprintBounds,
  getFootprintCornerInsetBounds,
  getHouseFootprint,
  isPointInFootprint,
  resolveOpeningOnFootprint,
} from './houseFootprint';
import {
  HOUSE_LIMITS,
  type DetectedRoom,
  type FurnitureItem,
  type HouseDesign,
  type HouseEvaluation,
  type InteriorWall,
  type ValidationIssue,
  type WallOpening,
  type WallSide,
} from './houseTypes';

const CELL_SIZE = 0.25;

export interface OrientedRect {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  rotRad: number;
}

export function getOpeningWorldPos(design: HouseDesign, o: WallOpening): { x: number; z: number; nx: number; nz: number } {
  const res = resolveOpeningOnFootprint(design, o);
  return { x: res.x, z: res.z, nx: res.nx, nz: res.nz };
}

export function getFrontDoorDirection(wall: WallSide): { dx: number; dz: number } {
  switch (wall) {
    case 'south': return { dx: 0, dz: 1 };
    case 'north': return { dx: 0, dz: -1 };
    case 'east': return { dx: 1, dz: 0 };
    case 'west': return { dx: -1, dz: 0 };
  }
}

export function getWallDoorSegment(w: InteriorWall): { x: number; z: number; len: number; horiz: boolean } | null {
  if (!w.hasDoor) return null;
  const dx = w.x2 - w.x1;
  const dz = w.z2 - w.z1;
  const totalLen = Math.hypot(dx, dz);
  if (totalLen < Math.max(0.75, w.doorWidthM * 0.8)) return null;
  const ratio = Math.max(0.18, Math.min(0.82, w.doorOffsetRatio));
  return {
    x: w.x1 + dx * ratio,
    z: w.z1 + dz * ratio,
    len: Math.min(w.doorWidthM, totalLen - 0.35),
    horiz: Math.abs(dx) >= Math.abs(dz),
  };
}

/** Break an interior wall into solid segments excluding its doorway opening. */
export function getInteriorWallSolidSegments(
  w: InteriorWall,
): Array<{ x1: number; z1: number; x2: number; z2: number }> {
  const dx = w.x2 - w.x1;
  const dz = w.z2 - w.z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return [];
  const door = getWallDoorSegment(w);
  if (!door) return [{ x1: w.x1, z1: w.z1, x2: w.x2, z2: w.z2 }];
  const ux = dx / len;
  const uz = dz / len;
  const distToDoor = Math.hypot(door.x - w.x1, door.z - w.z1);
  const startGap = Math.max(0, distToDoor - door.len * 0.5);
  const endGap = Math.min(len, distToDoor + door.len * 0.5);
  const segs: Array<{ x1: number; z1: number; x2: number; z2: number }> = [];
  if (startGap > 0.06) {
    segs.push({ x1: w.x1, z1: w.z1, x2: w.x1 + ux * startGap, z2: w.z1 + uz * startGap });
  }
  if (len - endGap > 0.06) {
    segs.push({ x1: w.x1 + ux * endGap, z1: w.z1 + uz * endGap, x2: w.x2, z2: w.z2 });
  }
  return segs;
}

export function getFurnitureOrientedRect(item: FurnitureItem): OrientedRect {
  const def = FURNITURE_DEFS[item.defId];
  // Match Three.js right-handed rotation.y (+X -> (cos, -sin) in XZ plane)
  return {
    cx: item.x,
    cz: item.z,
    hx: def.widthM * 0.5,
    hz: def.depthM * 0.5,
    rotRad: -(item.rotDeg * Math.PI) / 180,
  };
}

function getObbCorners(r: OrientedRect): Array<{ x: number; z: number }> {
  const c = Math.cos(r.rotRad);
  const s = Math.sin(r.rotRad);
  const dx1 = c * r.hx;
  const dz1 = s * r.hx;
  const dx2 = -s * r.hz;
  const dz2 = c * r.hz;
  return [
    { x: r.cx + dx1 + dx2, z: r.cz + dz1 + dz2 },
    { x: r.cx - dx1 + dx2, z: r.cz - dz1 + dz2 },
    { x: r.cx - dx1 - dx2, z: r.cz - dz1 - dz2 },
    { x: r.cx + dx1 - dx2, z: r.cz + dz1 - dz2 },
  ];
}

function pointInObb(px: number, pz: number, r: OrientedRect, margin = 0): boolean {
  const dx = px - r.cx;
  const dz = pz - r.cz;
  const c = Math.cos(-r.rotRad);
  const s = Math.sin(-r.rotRad);
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= r.hx + margin && Math.abs(lz) <= r.hz + margin;
}

function obbOverlap(a: OrientedRect, b: OrientedRect, shrink = 0.04): boolean {
  const aa: OrientedRect = { ...a, hx: Math.max(0.05, a.hx - shrink), hz: Math.max(0.05, a.hz - shrink) };
  const bb: OrientedRect = { ...b, hx: Math.max(0.05, b.hx - shrink), hz: Math.max(0.05, b.hz - shrink) };
  const axes = [
    { x: Math.cos(aa.rotRad), z: Math.sin(aa.rotRad) },
    { x: -Math.sin(aa.rotRad), z: Math.cos(aa.rotRad) },
    { x: Math.cos(bb.rotRad), z: Math.sin(bb.rotRad) },
    { x: -Math.sin(bb.rotRad), z: Math.cos(bb.rotRad) },
  ];
  const ca = getObbCorners(aa);
  const cb = getObbCorners(bb);
  for (const ax of axes) {
    let minA = Infinity;
    let maxA = -Infinity;
    for (const p of ca) {
      const proj = p.x * ax.x + p.z * ax.z;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of cb) {
      const proj = p.x * ax.x + p.z * ax.z;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA <= minB || maxB <= minA) return false;
  }
  return true;
}

function distPointToSegment(px: number, pz: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / len2));
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

export function validateHouseDesign(design: HouseDesign): HouseEvaluation {
  const issues: ValidationIssue[] = [];
  const conflictIds = new Set<string>();
  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const extT = HOUSE_LIMITS.exteriorWallThicknessM;
  const innerMinX = bounds.minX + extT;
  const innerMaxX = bounds.maxX - extT;
  const innerMinZ = bounds.minZ + extT;
  const innerMaxZ = bounds.maxZ - extT;

  // 0. Validate orthogonal footprint polygon geometry (self-intersection, thin necks, min length)
  const polyCheck = checkSimpleOrthogonalPolygon(poly);
  if (!polyCheck.ok) {
    issues.push({
      id: 'footprint_invalid',
      severity: 'error',
      message: polyCheck.reason ?? '外墙轮廓非法',
      x: polyCheck.x,
      z: polyCheck.z,
    });
  }

  // 0b. Validate exterior openings (front door & windows) sit cleanly on exterior walls without overlapping
  const allOpenings: Array<{ o: WallOpening; isDoor: boolean; res: ReturnType<typeof resolveOpeningOnFootprint> }> = [
    { o: design.frontDoor, isDoor: true, res: resolveOpeningOnFootprint(design, design.frontDoor) },
    ...design.windows.map((w) => ({ o: w, isDoor: false, res: resolveOpeningOnFootprint(design, w) })),
  ];
  for (const entry of allOpenings) {
    const label = entry.isDoor ? '入户门' : '窗户';
    if (!entry.res.onEdge) {
      conflictIds.add(entry.o.id);
      issues.push({
        id: `op_off_${entry.o.id}`,
        severity: 'error',
        message: `${label}脱离了外墙位置，请手动挪到有效墙面（不会自动删除）`,
        itemId: entry.o.id,
        x: entry.o.localX ?? entry.res.x,
        z: entry.o.localZ ?? entry.res.z,
      });
    } else if (!entry.res.fitsOnEdge) {
      conflictIds.add(entry.o.id);
      issues.push({
        id: `op_fit_${entry.o.id}`,
        severity: 'error',
        message: `${label}所在外墙段过短（${entry.res.edge.length.toFixed(2)}m），无法容纳 ${entry.o.widthM.toFixed(2)}m 洞口`,
        itemId: entry.o.id,
        x: entry.res.x,
        z: entry.res.z,
      });
    }
  }
  for (let i = 0; i < allOpenings.length; i++) {
    const a = allOpenings[i]!;
    for (let j = i + 1; j < allOpenings.length; j++) {
      const b = allOpenings[j]!;
      if (a.res.edge.index !== b.res.edge.index) continue;
      if (!a.res.onEdge || !b.res.onEdge) continue;
      const dist = Math.hypot(a.res.x - b.res.x, a.res.z - b.res.z);
      const minGap = (a.o.widthM + b.o.widthM) * 0.5 + 0.08;
      if (dist < minGap) {
        conflictIds.add(a.o.id);
        conflictIds.add(b.o.id);
        issues.push({
          id: `op_ov_${a.o.id}_${b.o.id}`,
          severity: 'error',
          message: `${a.isDoor || b.isDoor ? '门窗' : '两扇窗户'}位置重叠，请拉开间距`,
          itemId: b.o.id,
          x: (a.res.x + b.res.x) * 0.5,
          z: (a.res.z + b.res.z) * 0.5,
        });
      }
    }
  }

  // 1. Validate bounds for all furniture items against the exact orthogonal polygon!
  const solidFurniture: Array<{ item: FurnitureItem; rect: OrientedRect }> = [];
  for (const item of design.furniture) {
    const def = FURNITURE_DEFS[item.defId];
    const rect = getFurnitureOrientedRect(item);
    const corners = getObbCorners(rect);
    const wallMargin = def.wallMounted ? 0.06 : extT - 0.03;
    let outside = !isPointInFootprint(poly, item.x, item.z, Math.max(0.02, wallMargin * 0.5));
    if (!outside) {
      for (const c of corners) {
        if (!isPointInFootprint(poly, c.x, c.z, wallMargin)) {
          outside = true;
          break;
        }
      }
    }
    if (outside) {
      conflictIds.add(item.id);
      issues.push({
        id: `out_${item.id}`,
        severity: 'error',
        message: `${def.name}超出外墙范围（或落入凹院），请移动家具或调整外墙`,
        itemId: item.id,
        x: item.x,
        z: item.z,
      });
    }
    if (!def.walkable && !def.wallMounted) {
      solidFurniture.push({ item, rect });
    }
  }

  // 2. Check solid furniture overlap
  for (let i = 0; i < solidFurniture.length; i++) {
    const a = solidFurniture[i]!;
    for (let j = i + 1; j < solidFurniture.length; j++) {
      const b = solidFurniture[j]!;
      if (obbOverlap(a.rect, b.rect)) {
        conflictIds.add(a.item.id);
        conflictIds.add(b.item.id);
        issues.push({
          id: `ov_${a.item.id}_${b.item.id}`,
          severity: 'error',
          message: `${FURNITURE_DEFS[a.item.defId].name}与${FURNITURE_DEFS[b.item.defId].name}位置重叠`,
          itemId: a.item.id,
          x: a.item.x,
          z: a.item.z,
        });
      }
    }
  }

  // 3. Check front door clearance zone (1.0m wide x 1.0m deep immediately inside entrance)
  const doorResolved = resolveOpeningOnFootprint(design, design.frontDoor);
  const doorPos = { x: doorResolved.x, z: doorResolved.z, nx: doorResolved.nx, nz: doorResolved.nz };
  const doorZoneCenterX = doorPos.x + doorPos.nx * (extT + 0.55);
  const doorZoneCenterZ = doorPos.z + doorPos.nz * (extT + 0.55);
  const doorHoriz = doorResolved.edge.axis === 'x';
  const doorClearRect: OrientedRect = {
    cx: doorZoneCenterX,
    cz: doorZoneCenterZ,
    hx: doorHoriz ? Math.max(0.55, design.frontDoor.widthM * 0.52) : 0.55,
    hz: !doorHoriz ? Math.max(0.55, design.frontDoor.widthM * 0.52) : 0.55,
    rotRad: 0,
  };

  let entranceClear = isPointInFootprint(poly, doorZoneCenterX, doorZoneCenterZ, 0.12);
  for (const sf of solidFurniture) {
    if (obbOverlap(sf.rect, doorClearRect, 0.01)) {
      entranceClear = false;
      conflictIds.add(sf.item.id);
      issues.push({
        id: `door_blk_${sf.item.id}`,
        severity: 'error',
        message: `${FURNITURE_DEFS[sf.item.defId].name}堵住了入户门通道，请移开至少 0.6 米`,
        itemId: sf.item.id,
        x: sf.item.x,
        z: sf.item.z,
      });
    }
  }

  // Check if any interior wall directly slices across the front door opening
  for (const w of design.interiorWalls) {
    const segs = getInteriorWallSolidSegments(w);
    for (const seg of segs) {
      const d = distPointToSegment(doorZoneCenterX, doorZoneCenterZ, seg.x1, seg.z1, seg.x2, seg.z2);
      if (d < 0.42) {
        entranceClear = false;
        conflictIds.add(w.id);
        issues.push({
          id: `wall_door_${w.id}`,
          severity: 'error',
          message: '隔墙挡住了入户门正面通道，请调整隔墙位置或留出入口',
          itemId: w.id,
          x: doorZoneCenterX,
          z: doorZoneCenterZ,
        });
      }
    }
  }

  // 4. Build interior solid-wall list and check furniture colliding with solid interior partitions
  const wallSegs: Array<{ x1: number; z1: number; x2: number; z2: number; wallId: string }> = [];
  for (const w of design.interiorWalls) {
    for (const s of getInteriorWallSolidSegments(w)) {
      wallSegs.push({ ...s, wallId: w.id });
    }
  }

  for (const sf of solidFurniture) {
    const corners = getObbCorners(sf.rect);
    const hitWall = wallSegs.some((seg) => {
      if (distPointToSegment(sf.item.x, sf.item.z, seg.x1, seg.z1, seg.x2, seg.z2) < 0.14) return true;
      for (const c of corners) {
        if (distPointToSegment(c.x, c.z, seg.x1, seg.z1, seg.x2, seg.z2) < 0.04) return true;
      }
      // Also check midpoint of edges vs short wall intersection
      for (let i = 0; i < 4; i++) {
        const p1 = corners[i]!;
        const p2 = corners[(i + 1) % 4]!;
        if (distPointToSegment((p1.x + p2.x) * 0.5, (p1.z + p2.z) * 0.5, seg.x1, seg.z1, seg.x2, seg.z2) < 0.05) {
          return true;
        }
      }
      return false;
    });
    if (hitWall) {
      conflictIds.add(sf.item.id);
      issues.push({
        id: `fw_${sf.item.id}`,
        severity: 'error',
        message: `${FURNITURE_DEFS[sf.item.defId].name}穿过了室内隔墙，请微调位置`,
        itemId: sf.item.id,
        x: sf.item.x,
        z: sf.item.z,
      });
    }
  }

  // 5. Build 0.25m walkability grid for room detection & entrance reachability
  const cols = Math.max(4, Math.floor((innerMaxX - innerMinX) / CELL_SIZE));
  const rows = Math.max(4, Math.floor((innerMaxZ - innerMinZ) / CELL_SIZE));
  const roomWallMask = new Uint8Array(cols * rows); // 1 = solid interior wall (rooms split here)
  const navBlockedMask = new Uint8Array(cols * rows); // 1 = wall or solid furniture

  const toGrid = (wx: number, wz: number) => ({
    c: Math.max(0, Math.min(cols - 1, Math.floor((wx - innerMinX) / CELL_SIZE))),
    r: Math.max(0, Math.min(rows - 1, Math.floor((wz - innerMinZ) / CELL_SIZE))),
  });
  const toWorld = (c: number, r: number) => ({
    x: innerMinX + (c + 0.5) * CELL_SIZE,
    z: innerMinZ + (r + 0.5) * CELL_SIZE,
  });

  const wallPad = HOUSE_LIMITS.interiorWallThicknessM * 0.5 + 0.08;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const p = toWorld(c, r);
      if (!isPointInFootprint(poly, p.x, p.z, extT * 0.75)) {
        roomWallMask[idx] = 1;
        navBlockedMask[idx] = 1;
        continue;
      }
      for (const seg of wallSegs) {
        if (distPointToSegment(p.x, p.z, seg.x1, seg.z1, seg.x2, seg.z2) <= wallPad) {
          roomWallMask[idx] = 1;
          navBlockedMask[idx] = 1;
          break;
        }
      }
      if (!navBlockedMask[idx]) {
        for (const sf of solidFurniture) {
          if (pointInObb(p.x, p.z, sf.rect, 0.04)) {
            navBlockedMask[idx] = 1;
            break;
          }
        }
      }
    }
  }

  // BFS from entry zone on navBlockedMask to verify entrance isn't trapped
  const entryGrid = toGrid(doorZoneCenterX, doorZoneCenterZ);
  const entryIdx = entryGrid.r * cols + entryGrid.c;
  const navVisited = new Uint8Array(cols * rows);
  let reachableCells = 0;
  if (!navBlockedMask[entryIdx]) {
    const queue = [entryIdx];
    navVisited[entryIdx] = 1;
    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++]!;
      reachableCells++;
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;
      const nbs: Array<[number, number]> = [[cc + 1, cr], [cc - 1, cr], [cc, cr + 1], [cc, cr - 1]];
      for (const [nc, nr] of nbs) {
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const ni = nr * cols + nc;
        if (navVisited[ni] || navBlockedMask[ni]) continue;
        navVisited[ni] = 1;
        queue.push(ni);
      }
    }
  } else {
    entranceClear = false;
  }

  if (entranceClear && reachableCells < 16) {
    entranceClear = false;
    issues.push({
      id: 'door_trapped',
      severity: 'error',
      message: '入户门被家具或隔墙围死，室内通行空间不足 1㎡',
      x: doorZoneCenterX,
      z: doorZoneCenterZ,
    });
  }

  // 6. Room detection via flood fill over structural walls (treating doorways as pass-through boundaries!)
  const structuralRoomMask = new Uint8Array(cols * rows);
  const allWallSegs = design.interiorWalls.map((w) => ({ x1: w.x1, z1: w.z1, x2: w.x2, z2: w.z2 }));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const p = toWorld(c, r);
      if (!isPointInFootprint(poly, p.x, p.z, extT * 0.75)) {
        structuralRoomMask[idx] = 1;
        continue;
      }
      for (const seg of allWallSegs) {
        if (distPointToSegment(p.x, p.z, seg.x1, seg.z1, seg.x2, seg.z2) <= wallPad) {
          structuralRoomMask[idx] = 1;
          break;
        }
      }
    }
  }

  const roomLabel = new Int32Array(cols * rows).fill(-1);
  const rooms: DetectedRoom[] = [];
  let roomSeq = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startIdx = r * cols + c;
      if (structuralRoomMask[startIdx] || roomLabel[startIdx] !== -1) continue;
      const q = [startIdx];
      roomLabel[startIdx] = roomSeq;
      let head = 0;
      let sumX = 0;
      let sumZ = 0;
      let cellCount = 0;
      let reachable = false;
      while (head < q.length) {
        const cur = q[head++]!;
        const cr = Math.floor(cur / cols);
        const cc = cur % cols;
        const p = toWorld(cc, cr);
        sumX += p.x;
        sumZ += p.z;
        cellCount++;
        if (navVisited[cur]) reachable = true;
        const nbs: Array<[number, number]> = [[cc + 1, cr], [cc - 1, cr], [cc, cr + 1], [cc, cr - 1]];
        for (const [nc, nr] of nbs) {
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const ni = nr * cols + nc;
          if (structuralRoomMask[ni] || roomLabel[ni] !== -1) continue;
          roomLabel[ni] = roomSeq;
          q.push(ni);
        }
      }
      const areaM2 = Math.round(cellCount * CELL_SIZE * CELL_SIZE * 10) / 10;
      if (areaM2 >= 1.5) {
        // Count furniture inside this room
        const itemsHere: FurnitureItem[] = [];
        for (const item of design.furniture) {
          const g = toGrid(item.x, item.z);
          if (roomLabel[g.r * cols + g.c] === roomSeq) itemsHere.push(item);
        }
        const hasBed = itemsHere.some((it) => FURNITURE_DEFS[it.defId].beds > 0);
        const hasSofa = itemsHere.some((it) => it.defId === 'sofa');
        const hasKitchen = itemsHere.some((it) => it.defId === 'kitchen_counter');
        const hasBath = itemsHere.some((it) => it.defId === 'bathtub');
        const hasDesk = itemsHere.some((it) => it.defId === 'desk' || it.defId === 'bookshelf');
        let name = '多用途空间';
        if (hasBed) name = '卧室';
        else if (hasSofa && hasKitchen) name = '客餐厅与厨房';
        else if (hasSofa) name = '客厅';
        else if (hasKitchen) name = '餐厨空间';
        else if (hasBath) name = '卫浴间';
        else if (hasDesk) name = '书房';

        rooms.push({
          id: `room_${roomSeq + 1}`,
          name,
          areaM2,
          centerX: sumX / cellCount,
          centerZ: sumZ / cellCount,
          isBedroom: hasBed,
          reachableFromEntry: reachable,
          furnitureCount: itemsHere.length,
        });
      }
      roomSeq++;
    }
  }

  // Warn if a bedroom is completely sealed with no doorway connecting it to the front door
  for (const rm of rooms) {
    if (!rm.reachableFromEntry && rm.areaM2 >= 2.5) {
      issues.push({
        id: `unreach_${rm.id}`,
        severity: rm.isBedroom ? 'error' : 'warn',
        message: `${rm.name}（${rm.areaM2}㎡）无法从入户门抵达，请给隔墙加上房门或挪开阻挡家具`,
        x: rm.centerX,
        z: rm.centerZ,
      });
    }
  }

  // 7. Compute exact polygon floor area, beds, comfort, costs, and valuation breakdown
  const floorAreaM2 = design.footprint && design.footprint.length > 4
    ? getFootprintCornerInsetBounds(poly)
    : Math.round((innerMaxX - innerMinX) * (innerMaxZ - innerMinZ) * 10) / 10;
  let bedCapacity = 0;
  let furnitureCost = 0;
  let furnitureComfort = 0;
  for (const item of design.furniture) {
    const def = FURNITURE_DEFS[item.defId];
    bedCapacity += def.beds;
    furnitureCost += def.cost;
    furnitureComfort += def.comfortBonus;
  }
  const bedroomCount = rooms.filter((r) => r.isBedroom).length;
  const effectiveBeds = Math.max(0, bedCapacity);
  const windowBonus = Math.min(10, design.windows.length * 2);
  const comfortScore = Math.max(45, Math.min(100, Math.round(52 + furnitureComfort * 0.65 + windowBonus)));

  const shellCost = Math.round(floorAreaM2 * 4.2 + design.interiorWalls.length * 35 + design.windows.length * 25);
  const totalDesignCost = shellCost + furnitureCost;
  const areaValue = Math.round(floorAreaM2 * 11);
  const bedValue = bedroomCount * 140 + effectiveBeds * 65;
  const decorValue = Math.round(furnitureCost * 0.85 + windowBonus * 12);
  const roofValue = design.roofStyle === 'mansard' ? 120 : design.roofStyle === 'hip' ? 85 : design.roofStyle === 'gable' ? 60 : 40;
  const estimatedValue = areaValue + bedValue + decorValue + roofValue;

  const hasError = issues.some((i) => i.severity === 'error');
  return {
    valid: !hasError && entranceClear,
    entranceClear,
    issues,
    conflictItemIds: Array.from(conflictIds),
    floorAreaM2,
    rooms,
    bedroomCount,
    bedCapacity: effectiveBeds,
    comfortScore,
    furnitureCost,
    shellCost,
    totalDesignCost,
    estimatedValue,
    valueBreakdown: [
      { label: `室内面积 (${floorAreaM2}㎡)`, value: areaValue },
      { label: `卧室与床位 (${bedroomCount}室 / ${effectiveBeds}床)`, value: bedValue },
      { label: `软装与采光 (${design.furniture.length}件 / ${design.windows.length}窗)`, value: decorValue },
      { label: '屋顶与立面造型', value: roofValue },
    ],
  };
}
