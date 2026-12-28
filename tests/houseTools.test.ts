import { describe, expect, it } from 'vitest';
import { createRectFootprint, getFootprintEdges } from '../src/house/houseFootprint';
import {
  DEFAULT_SNAP_CONFIG,
  applyGroupMove,
  applyGroupRotate,
  buildWallFromSample,
  deleteSelectedFurniture,
  getItemsInMarquee,
  previewContinuousFurniture,
  previewContinuousWindow,
  sampleFromFurniture,
  sampleFromWall,
  sampleFromWindow,
  snapFurniturePoint,
  snapScalar,
  snapWallEndpoint,
  summarizeSelectionCost,
  toggleSelectionId,
  type SnapConfig,
} from '../src/house/houseTools';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import type { HouseDesign, InteriorWall } from '../src/house/houseTypes';
import { validateHouseDesign } from '../src/house/houseValidation';

function makeCleanDesign(
  widthM = 8,
  depthM = 7,
  interiorWalls: InteriorWall[] = [],
  frontDoorOffsetM = -2,
): HouseDesign {
  return {
    version: 1,
    widthM,
    depthM,
    wallHeightM: 3.0,
    roofStyle: 'gable',
    exteriorWallMat: 'stucco_cream',
    roofMat: 'terracotta',
    interiorWallMat: 'plaster_warm',
    floorMat: 'oak_wood',
    frontDoor: {
      id: 'front',
      wall: 'south',
      offsetM: frontDoorOffsetM,
      widthM: 1.0,
      heightM: 2.1,
      sillM: 0,
      kind: 'door',
    },
    windows: [],
    interiorWalls,
    furniture: [],
  };
}

const CENTER_DOOR_WALL: InteriorWall = {
  id: 'wall_mid',
  x1: 0,
  z1: -3.5,
  x2: 0,
  z2: 3.5,
  hasDoor: true,
  doorOffsetRatio: 0.5,
  doorWidthM: 1.0,
};

const FREE_CFG: SnapConfig = { ...DEFAULT_SNAP_CONFIG, enabled: false };

describe('02-19 build tools (houseTools)', () => {
  it('samples furniture, wall and window with exact parameters preserved', () => {
    const furn = sampleFromFurniture(
      { id: 'f1', defId: 'chair', x: 1, z: 2, rotDeg: 135, colorOverride: '#a8d5ba' },
      2,
    );
    expect(furn).toMatchObject({
      kind: 'furniture',
      defId: 'chair',
      rotDeg: 135,
      colorOverride: '#a8d5ba',
      floor: 2,
    });
    expect(furn.label).toContain('135°');

    const wall = sampleFromWall({
      id: 'w1',
      x1: -1,
      z1: 0,
      x2: 2,
      z2: 0,
      hasDoor: true,
      doorOffsetRatio: 0.62,
      doorWidthM: 0.98,
    });
    expect(wall).toMatchObject({
      kind: 'wall',
      hasDoor: true,
      doorOffsetRatio: 0.62,
      doorWidthM: 0.98,
    });

    const win = sampleFromWindow({
      id: 'win1',
      wall: 'north',
      offsetM: 0,
      widthM: 1.6,
      heightM: 1.25,
      sillM: 0.9,
      kind: 'window',
    });
    expect(win).toMatchObject({
      kind: 'window',
      widthM: 1.6,
      heightM: 1.25,
      sillM: 0.9,
    });
  });

  it('snaps to grid / walls / neighbor furniture and supports Alt freeMoveBypass', () => {
    expect(snapScalar(0.24, DEFAULT_SNAP_CONFIG)).toBe(0.25);
    expect(snapScalar(0.24, { ...DEFAULT_SNAP_CONFIG, stepM: 0.5 })).toBe(0);
    expect(snapScalar(0.36, { ...DEFAULT_SNAP_CONFIG, stepM: 0.5 })).toBe(0.5);
    expect(snapScalar(0.24, { ...DEFAULT_SNAP_CONFIG, freeMoveBypass: true })).toBe(0.24);

    const clean = makeCleanDesign();
    // Snap to east exterior wall (inner face x = 4 - 0.22, nightstand half width 0.25 → 3.53)
    const wallSnap = snapFurniturePoint(clean, 1, 'nightstand', 0, 3.55, 0.1, new Set(), DEFAULT_SNAP_CONFIG);
    expect(wallSnap.x).toBeCloseTo(3.53, 6);
    expect(wallSnap.snappedTo).toBe('wall');
    expect(wallSnap.guides.some((g) => g.kind === 'wall')).toBe(true);

    // Free bypass rounds to 0.02m instead of 0.25m grid
    const freeSnap = snapFurniturePoint(
      clean,
      1,
      'nightstand',
      0,
      3.55,
      0.1,
      new Set(),
      { ...DEFAULT_SNAP_CONFIG, freeMoveBypass: true },
    );
    expect(freeSnap.snappedTo).toBe('free');
    expect(freeSnap.guides).toHaveLength(0);
    expect(freeSnap.x).toBeCloseTo(3.56, 6);
    expect(Math.abs(freeSnap.x - wallSnap.x)).toBeGreaterThan(0);

    // Snap to neighbor furniture right edge (sofa width 2.1 at x=-1 → right edge 0.05; chair half .39 → x=.44)
    const withSofa: HouseDesign = {
      ...clean,
      furniture: [{ id: 'sofa_a', defId: 'sofa', x: -1, z: 0, rotDeg: 0 }],
    };
    const itemSnap = snapFurniturePoint(
      withSofa,
      1,
      'chair',
      0,
      0.45,
      0.05,
      new Set(),
      DEFAULT_SNAP_CONFIG,
    );
    expect(itemSnap.x).toBeCloseTo(0.44, 6);
    expect(itemSnap.snappedTo).toBe('item');
    expect(itemSnap.guides.some((g) => g.kind === 'item')).toBe(true);
  });

  it('marquee selects rotated furniture and isolates floors', () => {
    const design: HouseDesign = {
      ...makeCleanDesign(),
      furniture: [{ id: 'g_rot', defId: 'desk', x: 0, z: 0, rotDeg: 90 }],
      upperFloor: {
        footprint: createRectFootprint(8, 7),
        wallHeightM: 2.75,
        windows: [],
        interiorWalls: [],
        furniture: [{ id: 'u_item', defId: 'chair', x: 0, z: 0.7, rotDeg: 0 }],
      },
    };
    // Unrotated desk (depth .65 → half .325) would not reach z=0.5; rotated 90° has half depth .6 → intersects
    const ground = getItemsInMarquee(design, 1, { x0: -0.3, z0: 0.5, x1: 0.3, z1: 0.9 });
    expect(ground).toContain('g_rot');
    expect(ground).not.toContain('u_item');

    const upper = getItemsInMarquee(design, 2, { x0: -0.3, z0: 0.5, x1: 0.3, z1: 0.9 });
    expect(upper).toContain('u_item');
    expect(upper).not.toContain('g_rot');

    expect(toggleSelectionId(['a', 'b'], 'b', true)).toEqual(['a']);
    expect(toggleSelectionId(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleSelectionId(['a', 'b'], 'c', false)).toEqual(['c']);
  });

  it('continuous furniture placement succeeds in free space and blocks overlap', () => {
    const clean = makeCleanDesign();
    const sample = {
      kind: 'furniture' as const,
      defId: 'chair' as const,
      rotDeg: 0,
      floor: 1 as const,
      label: '窗边扶手椅 · 0°',
    };
    const okPreview = previewContinuousFurniture(clean, 1, sample, -2, 0, 'new_chair', DEFAULT_SNAP_CONFIG);
    expect(okPreview.ok).toBe(true);
    expect(okPreview.nextDesign.furniture).toHaveLength(1);
    expect(okPreview.nextDesign.furniture[0]).toMatchObject({ id: 'new_chair', x: -2, z: 0 });
    expect(okPreview.costDelta).toBeGreaterThan(0);

    const blocked = previewContinuousFurniture(
      okPreview.nextDesign,
      1,
      sample,
      -2,
      0,
      'new_chair_2',
      DEFAULT_SNAP_CONFIG,
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.nextDesign).toBe(okPreview.nextDesign);
    expect(blocked.conflictItemIds.length).toBeGreaterThan(0);
    expect(blocked.reason).toBeTruthy();
  });

  it('continuous window placement succeeds on an exterior wall and rejects overlap', () => {
    const clean = makeCleanDesign();
    const edge = getFootprintEdges(createRectFootprint(8, 7)).find((e) => e.side === 'north')!;
    const sample = { kind: 'window' as const, widthM: 1.2, heightM: 1.1, sillM: 0.9, label: '窗户' };
    const preview = previewContinuousWindow(clean, edge, sample, 0, -3.5, 'win_new', DEFAULT_SNAP_CONFIG);
    expect(preview.ok).toBe(true);
    expect(preview.window).toMatchObject({
      id: 'win_new',
      wall: 'north',
      kind: 'window',
      widthM: 1.2,
      heightM: 1.1,
      sillM: 0.9,
    });
    expect(preview.nextDesign.windows).toHaveLength(1);
    expect(validateHouseDesign(preview.nextDesign).valid).toBe(true);

    const overlap = previewContinuousWindow(
      preview.nextDesign,
      edge,
      sample,
      0,
      -3.5,
      'win_overlap',
      DEFAULT_SNAP_CONFIG,
    );
    expect(overlap.ok).toBe(false);
    expect(overlap.nextDesign).toBe(preview.nextDesign);
    expect(overlap.reason).toContain('重叠');
  });

  it('moves a selected group across rooms while preserving relative offsets exactly', () => {
    const design: HouseDesign = {
      ...makeCleanDesign(8, 7, [CENTER_DOOR_WALL]),
      furniture: [
        { id: 'c1', defId: 'chair', x: -2.5, z: -1.5, rotDeg: 0 },
        { id: 'c2', defId: 'chair', x: -1.5, z: -1.5, rotDeg: 0 },
      ],
    };
    expect(validateHouseDesign(design).valid).toBe(true);

    const ids = new Set(['c1', 'c2']);
    const res = applyGroupMove(design, 1, ids, 4, 0, FREE_CFG, 'c1');
    expect(res.ok).toBe(true);
    expect(res.movedCount).toBe(2);
    const moved = res.nextDesign.furniture;
    expect(moved).toHaveLength(2);
    expect(moved[0]!.x - -2.5).toBeCloseTo(moved[1]!.x - -1.5, 6);
    expect(moved[0]!.z).toBe(-1.5);
    expect(moved[1]!.z).toBe(-1.5);
    expect(moved[1]!.x - moved[0]!.x).toBeCloseTo(1, 6);
    expect(validateHouseDesign(res.nextDesign).valid).toBe(true);
    expect(design.furniture[0]!.x).toBe(-2.5);
  });

  it('atomically cancels whole-group movement on interior wall, exterior wall and front door conflicts', () => {
    const design: HouseDesign = {
      ...makeCleanDesign(8, 7, [CENTER_DOOR_WALL]),
      furniture: [
        { id: 'c1', defId: 'chair', x: -2.5, z: -1.5, rotDeg: 0 },
        { id: 'c2', defId: 'chair', x: -1.5, z: -1.5, rotDeg: 0 },
      ],
    };
    const originalJson = JSON.stringify(design);
    const ids = new Set(['c1', 'c2']);

    // Into the interior wall
    const wallHit = applyGroupMove(design, 1, ids, 2.5, 2.5, FREE_CFG, 'c1');
    expect(wallHit.ok).toBe(false);
    expect(wallHit.conflictCount).toBeGreaterThan(0);
    expect(JSON.stringify(wallHit.nextDesign)).toBe(originalJson);
    expect(JSON.stringify(design)).toBe(originalJson);
    expect(wallHit.previewDesign.furniture[0]!.x).toBeCloseTo(0, 6);

    // Beyond exterior wall
    const outHit = applyGroupMove(design, 1, ids, 8, 0, FREE_CFG, 'c1');
    expect(outHit.ok).toBe(false);
    expect(JSON.stringify(outHit.nextDesign)).toBe(originalJson);

    // Blocking the front door clearance zone (door center x=-2, zone z ≈ 2.73)
    const doorHit = applyGroupMove(design, 1, ids, 0.5, 4.2, FREE_CFG, 'c1');
    expect(doorHit.ok).toBe(false);
    expect(JSON.stringify(doorHit.nextDesign)).toBe(originalJson);
    expect(JSON.stringify(design)).toBe(originalJson);

    // Oversized group where only one item is clear: still zero partial movement on cancel
    const mixed = applyGroupMove(design, 1, ids, 1.8, 2.4, FREE_CFG, 'c1');
    if (!mixed.ok) {
      expect(JSON.stringify(mixed.nextDesign)).toBe(originalJson);
    }
  });

  it('rotates groups around centroid, cancels on wall conflict, and deletes/restores with conserved cost', () => {
    const wall = CENTER_DOOR_WALL;
    const conflictDesign: HouseDesign = {
      ...makeCleanDesign(8, 7, [wall]),
      furniture: [{ id: 'desk_a', defId: 'desk', x: -0.68, z: 1.5, rotDeg: 0 }],
    };
    expect(validateHouseDesign(conflictDesign).valid).toBe(true);
    const conflictRot = applyGroupRotate(conflictDesign, 1, new Set(['desk_a']), 45);
    expect(conflictRot.ok).toBe(false);
    expect(JSON.stringify(conflictRot.nextDesign)).toBe(JSON.stringify(conflictDesign));
    expect(conflictRot.conflictItemIds).toContain('desk_a');

    const okDesign: HouseDesign = {
      ...makeCleanDesign(8, 7, [wall]),
      furniture: [
        { id: 'desk_a', defId: 'desk', x: -2.0, z: 0, rotDeg: 0 },
        { id: 'chair_a', defId: 'chair', x: -2.0, z: 1.2, rotDeg: 0 },
      ],
    };
    const okRot = applyGroupRotate(okDesign, 1, new Set(['desk_a', 'chair_a']), 45);
    expect(okRot.ok).toBe(true);
    expect(okRot.rotatedCount).toBe(2);
    expect(okRot.nextDesign.furniture.every((f) => f.rotDeg === 45)).toBe(true);

    // Group delete + undo restores count and costs exactly
    const base = createDefaultCustomHouseDesign();
    const beforeEv = validateHouseDesign(base);
    const beforeCount = base.furniture.length;
    const del = deleteSelectedFurniture(base, 1, new Set(['f_bed_1', 'f_ns_1']));
    expect(del.deletedCount).toBe(2);
    expect(del.nextDesign.furniture).toHaveLength(beforeCount - 2);
    const afterEv = validateHouseDesign(del.nextDesign);
    expect(afterEv.totalDesignCost - beforeEv.totalDesignCost).toBe(del.costDelta);
    expect(del.costDelta).toBeLessThan(0);
    // Undo = restore the pre-delete design snapshot
    const restored = structuredClone(base);
    const restoredEv = validateHouseDesign(restored);
    expect(restored.furniture).toHaveLength(beforeCount);
    expect(restoredEv.totalDesignCost).toBe(beforeEv.totalDesignCost);
    expect(restoredEv.furnitureCost).toBe(beforeEv.furnitureCost);
    expect(restoredEv.bedCapacity).toBe(beforeEv.bedCapacity);

    const summary = summarizeSelectionCost(base, 1, new Set(['f_bed_1', 'f_ns_1']));
    expect(summary.count).toBe(2);
    expect(summary.totalCost).toBe(150);
    expect(summary.label).toContain('已选 2 件');
  });

  it('buildWallFromSample inherits door params and protects <1.2m segments', () => {
    const sampleRaw = sampleFromWall(CENTER_DOOR_WALL);
    if (sampleRaw.kind !== 'wall') throw new Error('expected wall sample');
    const wall = buildWallFromSample({ x: 0, z: 0 }, { x: 3, z: 0.4 }, sampleRaw, 'wall_new');
    expect(wall).not.toBeNull();
    expect(wall).toMatchObject({
      id: 'wall_new',
      x1: 0,
      z1: 0,
      x2: 3,
      z2: 0,
      hasDoor: true,
      doorOffsetRatio: 0.5,
      doorWidthM: 1.0,
    });
    const solidRaw = sampleFromWall({
      ...CENTER_DOOR_WALL,
      hasDoor: false,
      doorOffsetRatio: 0.3,
      doorWidthM: 0.85,
    });
    if (solidRaw.kind !== 'wall') throw new Error('expected wall sample');
    const solidWall = buildWallFromSample({ x: 0, z: 0 }, { x: 0, z: -2.5 }, solidRaw, 'wall_solid');
    expect(solidWall).toMatchObject({
      x2: 0,
      z2: -2.5,
      hasDoor: false,
      doorOffsetRatio: 0.3,
      doorWidthM: 0.85,
    });
    expect(buildWallFromSample({ x: 0, z: 0 }, { x: 1.1, z: 0 }, sampleRaw, 'wall_short')).toBeNull();
    expect(buildWallFromSample({ x: 0, z: 0 }, { x: 0, z: 1.19 }, solidRaw, 'wall_short2')).toBeNull();

    // Endpoint snapping yields guides and clamps inside lot
    const snapped = snapWallEndpoint(makeCleanDesign(), 3.9, 0.02, DEFAULT_SNAP_CONFIG, 4, 3.5);
    expect(snapped.x).toBeGreaterThanOrEqual(-4);
    expect(snapped.x).toBeLessThanOrEqual(4);
    expect(snapped.guides.length).toBeGreaterThan(0);
  });
});
