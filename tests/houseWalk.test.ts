import { describe, expect, it } from 'vitest';
import { CityWalkPhysics } from '../src/features/firstPerson/CityWalkPhysics';
import {
  buildHouseWallSegments,
  computeIndoorResidentPoses,
  findWalkableHouseNear,
  getHouseDoorInfo,
  houseLocalToWorld,
  isLocalPointInsideHouse,
  isWalkableHouse,
  worldToHouseLocal,
} from '../src/features/firstPerson/houseWalkGeometry';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { HOUSE_LIMITS } from '../src/house/houseTypes';
import type { BuildingInstance } from '../src/simulation/types';
import type { WorldGeometrySnapshot } from '../src/workers/protocol';

function makeCustomHouse(overrides: Partial<BuildingInstance> = {}): BuildingInstance {
  return {
    id: 42,
    defId: 'house_custom',
    gx: 20,
    gz: 28,
    rotation: 0,
    yawDeg: 0,
    customDesign: createDefaultCustomHouseDesign(),
    level: 1,
    upgradeProgress: 0,
    residentIds: [1, 2],
    workerIds: [],
    businessFund: 0,
    todayRevenue: 0,
    todayPayroll: 0,
    todayImports: 0,
    lastDayRevenue: 0,
    lastDayPayroll: 0,
    todayCustomers: 0,
    lastDayCustomers: 0,
    daysUnprofitable: 0,
    suspendedDays: 0,
    variant: 0,
    accessCell: null,
    roadConnected: true,
    hasAnyAdjacentRoad: true,
    businessStatus: 'n_a',
    builtDay: 1,
    ...overrides,
  };
}

describe('houseWalkGeometry & CityWalkPhysics (02-05)', () => {
  it('inverts local <-> world transforms accurately across arbitrary rotations', () => {
    const cx = -32.4;
    const cz = 18.7;
    for (const deg of [0, 27, 90, 143, 180, 273, 359]) {
      const yaw = (deg * Math.PI) / 180;
      const w = houseLocalToWorld(2.35, -1.8, cx, cz, yaw);
      const back = worldToHouseLocal(w.x, w.z, cx, cz, yaw);
      expect(back.x).toBeCloseTo(2.35, 5);
      expect(back.z).toBeCloseTo(-1.8, 5);
    }
  });

  it('cuts an exact front doorway opening and interior bedroom doorway in wall segments', () => {
    const design = createDefaultCustomHouseDesign();
    const segs = buildHouseWallSegments(design);
    const southSegs = segs.filter(
      (s) => s.kind === 'exterior' && Math.abs(s.z1 - s.z2) < 1e-4 && s.z1 > 0,
    );
    // South wall carries the front door, so it must be split into two segments with a gap.
    expect(southSegs.length).toBe(2);
    const sorted = southSegs.sort((a, b) => a.x1 - b.x1);
    const gap = sorted[1]!.x1 - sorted[0]!.x2;
    expect(gap).toBeGreaterThanOrEqual(0.9);
    expect(gap).toBeLessThanOrEqual(design.frontDoor.widthM + 0.05);

    const interiorSegs = segs.filter((s) => s.kind === 'interior');
    expect(interiorSegs.length).toBe(2);
  });

  it('computes safe door spawn/inside points and detects proximity accurately', () => {
    const house = makeCustomHouse({ yawDeg: 35 });
    const shop = makeCustomHouse({ id: 99, defId: 'shop_cafe', customDesign: undefined, gx: 24, gz: 28 });
    expect(isWalkableHouse(house)).toBe(true);
    expect(isWalkableHouse(shop)).toBe(false);

    const door = getHouseDoorInfo(house)!;
    const design = house.customDesign!;
    const insideLocal = worldToHouseLocal(door.insidePos.x, door.insidePos.z, door.centerX, door.centerZ, door.yawRad);
    const outsideLocal = worldToHouseLocal(door.outsidePos.x, door.outsidePos.z, door.centerX, door.centerZ, door.yawRad);
    expect(isLocalPointInsideHouse(design, insideLocal.x, insideLocal.z, 0.2)).toBe(true);
    expect(isLocalPointInsideHouse(design, outsideLocal.x, outsideLocal.z, 0.0)).toBe(false);

    const nearOut = findWalkableHouseNear([house, shop], door.outsidePos.x, door.outsidePos.z, 4);
    expect(nearOut?.building.id).toBe(42);
    expect(nearOut?.inside).toBe(false);

    const inside = findWalkableHouseNear([house, shop], door.insidePos.x, door.insidePos.z, 4);
    expect(inside?.building.id).toBe(42);
    expect(inside?.inside).toBe(true);

    const far = findWalkableHouseNear([house, shop], door.centerX + 30, door.centerZ + 30, 4);
    expect(far).toBeNull();
  });

  it('places real home_rest residents at distinct safe poses inside the home', () => {
    const house = makeCustomHouse({ yawDeg: 22 });
    const poses = computeIndoorResidentPoses(house, house.customDesign!, [101, 102, 103]);
    expect(poses.length).toBe(3);
    const door = getHouseDoorInfo(house)!;
    for (let i = 0; i < poses.length; i++) {
      const p = poses[i]!;
      expect(p.y).toBeCloseTo(HOUSE_LIMITS.floorSlabHeightM, 3);
      const local = worldToHouseLocal(p.x, p.z, door.centerX, door.centerZ, door.yawRad);
      expect(isLocalPointInsideHouse(house.customDesign!, local.x, local.z, 0.25)).toBe(true);
      for (let j = i + 1; j < poses.length; j++) {
        const q = poses[j]!;
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.65);
      }
    }
  });

  it('lets a Rapier capsule walk through the front door, blocks solid walls, and tracks house moves', async () => {
    const house = makeCustomHouse({ yawDeg: 0 });
    const door = getHouseDoorInfo(house)!;
    const geo: WorldGeometrySnapshot = {
      version: 1,
      roads: [],
      connectedRoads: [],
      roadSources: {},
      lockedRoads: [],
      roadStyles: {},
      buildings: [house],
    };
    const phys = new CityWalkPhysics();
    await phys.init(geo, door.outsidePos.x, door.outsidePos.z, 0);

    // Step straight inward through the open front doorway!
    let pos = { x: door.outsidePos.x, y: 0, z: door.outsidePos.z };
    const inX = -door.outwardNormalWorld.x;
    const inZ = -door.outwardNormalWorld.z;
    for (let i = 0; i < 60; i++) {
      pos = phys.move(inX * 0.08, inZ * 0.08, 0.02);
    }
    const afterWalkLocal = worldToHouseLocal(pos.x, pos.z, door.centerX, door.centerZ, door.yawRad);
    expect(isLocalPointInsideHouse(house.customDesign!, afterWalkLocal.x, afterWalkLocal.z, 0.1)).toBe(true);
    // Standing on raised interior floor slab!
    expect(pos.y).toBeGreaterThan(HOUSE_LIMITS.floorSlabHeightM + 1.4);

    // Walk toward the solid west exterior wall: must be blocked inside the house.
    for (let i = 0; i < 80; i++) {
      pos = phys.move(-0.1, 0, 0.02);
    }
    const againstWestLocal = worldToHouseLocal(pos.x, pos.z, door.centerX, door.centerZ, door.yawRad);
    expect(againstWestLocal.x).toBeGreaterThan(-house.customDesign!.widthM * 0.5 + 0.15);

    // Move the house to a new lot & rotate, syncGeometry, verify door works at new position!
    const movedHouse = makeCustomHouse({ gx: 26, gz: 30, yawDeg: 25 });
    const movedDoor = getHouseDoorInfo(movedHouse)!;
    phys.syncGeometry({ ...geo, version: 2, buildings: [movedHouse] });
    phys.teleport(movedDoor.outsidePos.x, movedDoor.outsidePos.z, 0);

    const mInX = -movedDoor.outwardNormalWorld.x;
    const mInZ = -movedDoor.outwardNormalWorld.z;
    for (let i = 0; i < 60; i++) {
      pos = phys.move(mInX * 0.08, mInZ * 0.08, 0.02);
    }
    const movedLocal = worldToHouseLocal(pos.x, pos.z, movedDoor.centerX, movedDoor.centerZ, movedDoor.yawRad);
    expect(isLocalPointInsideHouse(movedHouse.customDesign!, movedLocal.x, movedLocal.z, 0.1)).toBe(true);
    phys.dispose();
  });
});
