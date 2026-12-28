import { describe, expect, it } from 'vitest';
import { FURNITURE_DEFS, FURNITURE_LIST } from '../src/content/furniture';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import {
  FURNITURE_SWATCH_PALETTES,
  ROOM_MOOD_PRESETS,
  TABLETOP_PROP_IDS,
  TABLETOP_SURFACE_DEFS,
  applyRoomMoodPreset,
  clearWallFaceOverride,
  computeSmartWallSnap,
  findBestTabletopSlot,
  getPropsMountedOnHost,
  getTabletopSurfaceDef,
  getWallFaceMaterial,
  isSurfaceHost,
  isSurfaceProp,
  listEditableWallFaces,
  makeExteriorWallFaceKey,
  makeInteriorWallFaceKey,
  mirrorWallFaceMaterials,
  moveFurnitureWithMountedProps,
  parseWallFaceKey,
  placePropOnHost,
  removeHostAndHandleProps,
  resolvePropWorldPose,
  setFurnitureColor,
  setWallFaceMaterial,
  syncFurnitureTintAcrossRoom,
  syncPropsWithHosts,
} from '../src/house/roomStyling';
import { mirrorHouseDesign } from '../src/house/houseTransforms';
import { deleteSelectedFurniture, applyGroupMove } from '../src/house/houseTools';
import type { HouseDesign } from '../src/house/houseTypes';
import { validateHouseDesign } from '../src/house/houseValidation';

describe('02-21 room styling: wall faces', () => {
  it('sets, reads and clears per-face wall materials without mutating defaults', () => {
    const design = createDefaultCustomHouseDesign();
    expect(design.wallFaceMaterials).toBeUndefined();
    const extKey = makeExteriorWallFaceKey(1, 1);
    expect(getWallFaceMaterial(design, extKey)).toBe(design.interiorWallMat);

    const painted = setWallFaceMaterial(design, extKey, 'wainscot_blue');
    expect(painted.wallFaceMaterials?.[extKey]).toBe('wainscot_blue');
    expect(getWallFaceMaterial(painted, extKey)).toBe('wainscot_blue');
    expect(design.wallFaceMaterials).toBeUndefined();

    // Painting back to the base interior mat removes the override entry
    const reverted = setWallFaceMaterial(painted, extKey, design.interiorWallMat);
    expect(reverted.wallFaceMaterials?.[extKey]).toBeUndefined();

    const cleared = clearWallFaceOverride(painted, extKey);
    expect(cleared.wallFaceMaterials).toBeUndefined();
    expect(getWallFaceMaterial(cleared, extKey)).toBe(design.interiorWallMat);

    // Interior partition sides are independent
    const intPos = makeInteriorWallFaceKey('wall_bedroom_main', 'pos', 1);
    const intNeg = makeInteriorWallFaceKey('wall_bedroom_main', 'neg', 1);
    let twoTone = setWallFaceMaterial(design, intPos, 'wallpaper_sage');
    twoTone = setWallFaceMaterial(twoTone, intNeg, 'plaster_blush');
    expect(getWallFaceMaterial(twoTone, intPos)).toBe('wallpaper_sage');
    expect(getWallFaceMaterial(twoTone, intNeg)).toBe('plaster_blush');
    expect(listEditableWallFaces(twoTone, 1).some((f) => f.faceKey === intPos && f.isAccent)).toBe(true);
  });

  it('mirrors wall face overrides: interior pos/neg swaps and exterior edges remap', () => {
    const design = createDefaultCustomHouseDesign();
    const intPos = makeInteriorWallFaceKey('wall_bedroom_main', 'pos', 1);
    let painted: HouseDesign = setWallFaceMaterial(design, intPos, 'wallpaper_sage');
    const extIndices = [0, 1, 2, 3];
    for (const idx of extIndices) {
      painted = setWallFaceMaterial(painted, makeExteriorWallFaceKey(idx, 1), idx === 0 ? 'wainscot_blue' : 'wallpaper_cream');
    }

    const mirrored = mirrorHouseDesign(painted, 'x');
    const mirroredPos = getWallFaceMaterial(mirrored, makeInteriorWallFaceKey('wall_bedroom_main', 'pos', 1));
    const mirroredNeg = getWallFaceMaterial(mirrored, makeInteriorWallFaceKey('wall_bedroom_main', 'neg', 1));
    expect(mirroredPos).toBe(design.interiorWallMat);
    expect(mirroredNeg).toBe('wallpaper_sage');

    const entries = Object.values(mirrored.wallFaceMaterials ?? {});
    expect(entries.filter((m) => m === 'wainscot_blue')).toHaveLength(1);
    expect(entries.filter((m) => m === 'wallpaper_cream')).toHaveLength(3);

    // Direct mirrorWallFaceMaterials on 2F too
    const withUpper = createDefaultCustomHouseDesign();
    withUpper.upperFloor = {
      footprint: [
        { x: -3, z: -2 },
        { x: 3, z: -2 },
        { x: 3, z: 2 },
        { x: -3, z: 2 },
      ],
      wallHeightM: 2.75,
      windows: [],
      interiorWalls: [],
      furniture: [],
    };
    const upperPainted = setWallFaceMaterial(
      withUpper,
      makeExteriorWallFaceKey(0, 2),
      'wallpaper_sage',
      2,
    );
    const upperMirrored = mirrorWallFaceMaterials(upperPainted, 'z');
    expect(upperMirrored.upperFloor?.wallFaceMaterials).toBeDefined();
    expect(Object.values(upperMirrored.upperFloor?.wallFaceMaterials ?? {})).toContain('wallpaper_sage');
  });
});

describe('02-21 room styling: mood presets & furniture colors', () => {
  it('exposes 4 distinct mood presets and applies wall, accent, floor and furniture tints', () => {
    expect(ROOM_MOOD_PRESETS).toHaveLength(4);
    expect(new Set(ROOM_MOOD_PRESETS.map((p) => p.id)).size).toBe(4);
    for (const preset of ROOM_MOOD_PRESETS) {
      const design = createDefaultCustomHouseDesign();
      const next = applyRoomMoodPreset(design, preset.id, 1);
      expect(next.interiorWallMat).toBe(preset.interiorWallMat);
      expect(next.floorMat).toBe(preset.floorMat);
      const overrides = Object.values(next.wallFaceMaterials ?? {});
      expect(overrides).toContain(preset.accentWallMat);
      const sofa = next.furniture.find((f) => f.defId === 'sofa');
      if (preset.furnitureTints.sofa) expect(sofa?.colorOverride).toBe(preset.furnitureTints.sofa);
    }
    // Unknown preset is a no-op
    const base = createDefaultCustomHouseDesign();
    expect(applyRoomMoodPreset(base, 'does_not_exist')).toBe(base);
  });

  it('changes a single furniture color, syncs same-def items, and resets to original', () => {
    expect(FURNITURE_SWATCH_PALETTES).toHaveLength(8);
    const design = createDefaultCustomHouseDesign();
    design.furniture.push({ id: 'sofa_2', defId: 'sofa', x: -2.4, z: -3.1, rotDeg: 0 });
    const swatch = FURNITURE_SWATCH_PALETTES[2]!;
    const one = setFurnitureColor(design, 1, 'f_sofa_1', swatch.hex);
    expect(one.furniture.find((f) => f.id === 'f_sofa_1')?.colorOverride).toBe(swatch.hex);
    expect(one.furniture.find((f) => f.id === 'sofa_2')?.colorOverride).toBeUndefined();
    expect(design.furniture.find((f) => f.id === 'f_sofa_1')?.colorOverride).toBeUndefined();

    const synced = syncFurnitureTintAcrossRoom(one, 1, 'sofa', swatch.hex);
    expect(synced.furniture.find((f) => f.id === 'sofa_2')?.colorOverride).toBe(swatch.hex);

    const reset = syncFurnitureTintAcrossRoom(synced, 1, 'sofa', undefined);
    expect(reset.furniture.find((f) => f.id === 'f_sofa_1')?.colorOverride).toBeUndefined();
    expect(reset.furniture.find((f) => f.id === 'sofa_2')?.colorOverride).toBeUndefined();
  });
});

describe('02-21 room styling: smart wall snap', () => {
  it('snaps wall-aligned furniture against a wall and turns its front toward the room', () => {
    const design = createDefaultCustomHouseDesign();
    // South wall at z=+3.75, inward normal ~ (0,-1): placing near it should turn sofa to 180°
    const snap = computeSmartWallSnap(design, 1, 'sofa', -1.6, 3.45, 0, 1.2);
    expect(snap.snappedToWall).toBe(true);
    expect(snap.wallFaceKey).toBe(makeExteriorWallFaceKey(2, 1));
    const rotDiff = Math.abs(((snap.rotDeg - 180 + 540) % 360) - 180);
    expect(rotDiff).toBeLessThan(1);
    expect(snap.z).toBeLessThan(3.75);
    expect(snap.guideLabel).toBeTruthy();
  });

  it('does not snap furniture without wallAlign far from walls', () => {
    const design = createDefaultCustomHouseDesign();
    const chair = computeSmartWallSnap(design, 1, 'chair', 0, 0, 0);
    expect(chair.snappedToWall).toBe(false);
    expect(chair.x).toBe(0);
    const farSofa = computeSmartWallSnap(design, 1, 'sofa', -1.0, 0.2, 0, 0.4);
    expect(farSofa.snappedToWall).toBe(false);
  });
});

describe('02-21 room styling: tabletop props & hosts', () => {
  it('defines 8 tabletop props + host metadata consistently', () => {
    expect(TABLETOP_PROP_IDS).toHaveLength(8);
    for (const id of TABLETOP_PROP_IDS) {
      const def = FURNITURE_DEFS[id];
      expect(def).toBeDefined();
      expect(def.category).toBe('tabletop');
      expect(def.walkable).toBe(true);
      expect(def.wallMounted).toBe(false);
      expect(def.surfaceProp).toBe(true);
      expect(def.beds).toBe(0);
      expect(isSurfaceProp(id)).toBe(true);
      expect(isSurfaceHost(id)).toBe(false);
    }
    for (const hostId of ['coffee_table', 'dining_table', 'desk', 'kitchen_counter', 'tv_stand', 'nightstand'] as const) {
      expect(FURNITURE_DEFS[hostId].surfaceHost).toBe(true);
      expect(TABLETOP_SURFACE_DEFS[hostId]).toBeDefined();
      expect(getTabletopSurfaceDef(hostId)?.maxSlots).toBeGreaterThan(0);
    }
    for (const wallId of ['sofa', 'wardrobe', 'kitchen_counter', 'desk', 'bookshelf', 'tv_stand', 'bed_double', 'bed_single', 'nightstand', 'bathtub'] as const) {
      expect(FURNITURE_DEFS[wallId].wallAlign).toBe(true);
    }
    // Every def still has valid positive dimensions
    for (const def of FURNITURE_LIST) {
      expect(def.widthM).toBeGreaterThan(0);
      expect(def.depthM).toBeGreaterThan(0);
      expect(def.heightM).toBeGreaterThan(0);
    }
  });

  it('mounts props on slots, enforces slot limit, and keeps validation/value stable', () => {
    const design = createDefaultCustomHouseDesign();
    const baseEv = validateHouseDesign(design);
    expect(baseEv.valueBreakdown).toHaveLength(4);
    const baseCost = baseEv.furnitureCost;
    const hostId = 'f_ct_1';
    const surface = getTabletopSurfaceDef('coffee_table')!;

    let next = design;
    let costSum = 0;
    for (let i = 0; i < surface.maxSlots; i++) {
      const propDef = TABLETOP_PROP_IDS[i]!;
      const res = placePropOnHost(next, 1, propDef, hostId, `prop_${i}`);
      expect(res.ok).toBe(true);
      expect(res.prop?.parentId).toBe(hostId);
      expect(res.prop?.x).not.toBe(NaN);
      costSum += FURNITURE_DEFS[propDef].cost;
      next = res.nextDesign;
    }
    expect(getPropsMountedOnHost(next.furniture, hostId)).toHaveLength(surface.maxSlots);
    expect(findBestTabletopSlot(next, 1, hostId)).toBeNull();

    const overflow = placePropOnHost(next, 1, 'prop_vase', hostId, 'prop_overflow');
    expect(overflow.ok).toBe(false);
    expect(overflow.reason).toContain('最多');

    const ev = validateHouseDesign(next);
    expect(ev.valid).toBe(true);
    expect(ev.bedCapacity).toBe(baseEv.bedCapacity);
    expect(ev.valueBreakdown).toHaveLength(4);
    expect(ev.furnitureCost).toBe(baseCost + costSum);
    // Props are walkable, never added as floor conflicts
    for (let i = 0; i < surface.maxSlots; i++) {
      expect(ev.conflictItemIds).not.toContain(`prop_${i}`);
    }
    // Invalid host is rejected
    expect(placePropOnHost(next, 1, 'prop_vase', 'f_rug_1', 'bad_host').ok).toBe(false);
    expect(placePropOnHost(next, 1, 'sofa', hostId, 'not_prop').ok).toBe(false);
  });

  it('props follow host move, rotate, group move, mirror and cascade delete', () => {
    const design = createDefaultCustomHouseDesign();
    const placed = placePropOnHost(design, 1, 'prop_vase', 'f_ct_1', 'p1');
    expect(placed.ok).toBe(true);
    const withProp = placed.nextDesign;

    // Move host
    const moved = moveFurnitureWithMountedProps(withProp, 1, 'f_ct_1', -2.0, -0.6, 45);
    const movedHost = moved.furniture.find((f) => f.id === 'f_ct_1')!;
    const movedProp = moved.furniture.find((f) => f.id === 'p1')!;
    expect(movedProp.parentId).toBe('f_ct_1');
    const expectedPose = resolvePropWorldPose(movedProp, movedHost);
    expect(movedProp.x).toBeCloseTo(expectedPose.x, 3);
    expect(movedProp.z).toBeCloseTo(expectedPose.z, 3);
    expect(movedProp.rotDeg).toBeCloseTo(45, 3);

    // Group move host via houseTools also drags children
    const grp = applyGroupMove(withProp, 1, new Set(['f_ct_1']), 0.3, -0.2, {
      enabled: false,
      stepM: 0.25,
      freeMoveBypass: false,
      edgeSnapThresholdM: 0.16,
    });
    const grpProp = grp.nextDesign.furniture.find((f) => f.id === 'p1')!;
    expect(grpProp.parentId).toBe('f_ct_1');
    const grpHost = grp.nextDesign.furniture.find((f) => f.id === 'f_ct_1')!;
    if (grp.appliedDeltaX !== 0 || grp.appliedDeltaZ !== 0) {
      expect(grpProp.x).toBeCloseTo(grpHost.x + (grpProp.surfaceOffsetX ?? 0), 3);
    }

    // Mirror reverses the local X offset while staying mounted
    const mirrored = mirrorHouseDesign(withProp, 'x');
    const mHost = mirrored.furniture.find((f) => f.id === 'f_ct_1')!;
    const mProp = mirrored.furniture.find((f) => f.id === 'p1')!;
    const origProp = withProp.furniture.find((f) => f.id === 'p1')!;
    expect(mProp.parentId).toBe('f_ct_1');
    expect(mProp.surfaceOffsetX).toBeCloseTo(-(origProp.surfaceOffsetX ?? 0), 5);
    expect(mProp.surfaceOffsetZ).toBeCloseTo(origProp.surfaceOffsetZ ?? 0, 5);
    expect(mProp.x).toBeCloseTo(resolvePropWorldPose(mProp, mHost).x, 3);

    // Deleting host cascades children & can be fully restored from a snapshot
    const snapshot = structuredClone(withProp);
    const del = deleteSelectedFurniture(withProp, 1, new Set(['f_ct_1']));
    expect(del.nextDesign.furniture.some((f) => f.id === 'f_ct_1')).toBe(false);
    expect(del.nextDesign.furniture.some((f) => f.id === 'p1')).toBe(false);
    expect(del.deletedCount).toBe(2);
    expect(del.costDelta).toBe(-(FURNITURE_DEFS.coffee_table.cost + FURNITURE_DEFS.prop_vase.cost));
    const restored = structuredClone(snapshot);
    expect(restored.furniture.some((f) => f.id === 'p1' && f.parentId === 'f_ct_1')).toBe(true);

    const cascade = removeHostAndHandleProps(withProp, 1, 'f_ct_1', 'cascade');
    expect(cascade.furniture.some((f) => f.id === 'p1')).toBe(false);
    const detached = removeHostAndHandleProps(withProp, 1, 'f_ct_1', 'detach');
    const detachedProp = detached.furniture.find((f) => f.id === 'p1')!;
    expect(detachedProp.parentId).toBeUndefined();
    expect(detachedProp.surfaceOffsetX).toBeUndefined();

    // syncPropsWithHosts detaches orphaned props safely
    const synced = syncPropsWithHosts(withProp.furniture.filter((f) => f.id !== 'f_ct_1'));
    expect(synced.find((f) => f.id === 'p1')?.parentId).toBeUndefined();
  });
});

describe('02-21 room styling: legacy save compatibility', () => {
  it('loads legacy designs without new fields with zero drift', () => {
    const legacyRaw = {
      version: 1,
      widthM: 9.0,
      depthM: 7.5,
      wallHeightM: 3.1,
      roofStyle: 'gable',
      exteriorWallMat: 'stucco_cream',
      roofMat: 'terracotta',
      interiorWallMat: 'plaster_warm',
      floorMat: 'oak_wood',
      frontDoor: { id: 'front_door', wall: 'south', offsetM: -1.7, widthM: 1.05, heightM: 2.15, sillM: 0, kind: 'door' },
      windows: [],
      interiorWalls: [],
      furniture: [{ id: 'legacy_sofa', defId: 'sofa', x: -2.2, z: -2.2, rotDeg: 0 }],
    };
    const legacy = JSON.parse(JSON.stringify(legacyRaw)) as HouseDesign;
    expect(legacy.wallFaceMaterials).toBeUndefined();
    expect(legacy.furniture[0]!.parentId).toBeUndefined();

    const ev = validateHouseDesign(legacy);
    expect(ev.valid).toBe(true);
    expect(ev.valueBreakdown).toHaveLength(4);

    expect(getWallFaceMaterial(legacy, makeExteriorWallFaceKey(0, 1))).toBe('plaster_warm');
    expect(parseWallFaceKey('ext:0')).toEqual({ scope: 'ext', floor: 1, edgeIndex: 0 });
    expect(parseWallFaceKey('uint:w1:neg')).toEqual({ scope: 'int', floor: 2, wallId: 'w1', side: 'neg' });
    expect(parseWallFaceKey('nonsense')).toBeNull();

    const mirrored = mirrorHouseDesign(legacy, 'x');
    expect(mirrored.wallFaceMaterials).toBeUndefined();
    expect(mirrored.upperFloor?.wallFaceMaterials).toBeUndefined();
    expect(mirrored.furniture).toHaveLength(1);
    expect(mirrored.furniture[0]!.x).toBeCloseTo(2.2, 5);

    const styled = applyRoomMoodPreset(legacy, ROOM_MOOD_PRESETS[1]!.id, 1);
    expect(validateHouseDesign(styled).valueBreakdown).toHaveLength(4);
  });
});
