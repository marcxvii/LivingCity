/**
 * Pure presets and one-click layout helpers for editable residential houses (`02-02`).
 */
import type {
  FloorMaterialId,
  InteriorWallMaterialId,
  RoofMaterialId,
  WallMaterialId,
} from '../content/furniture';
import { computeFootprintBounds, createRectFootprint, normalizeFootprint } from './houseFootprint';
import type { HouseDesign, InteriorWall, WallOpening } from './houseTypes';

export interface DecorStylePreset {
  id: string;
  name: string;
  desc: string;
  exteriorWallMat: WallMaterialId;
  roofMat: RoofMaterialId;
  interiorWallMat: InteriorWallMaterialId;
  floorMat: FloorMaterialId;
}

export const DECOR_STYLE_PRESETS: ReadonlyArray<DecorStylePreset> = [
  {
    id: 'sunny_nordic',
    name: '暖阳北欧',
    desc: '奶油灰泥、温润橡木与苔绿点缀',
    exteriorWallMat: 'stucco_cream',
    roofMat: 'terracotta',
    interiorWallMat: 'plaster_warm',
    floorMat: 'oak_wood',
  },
  {
    id: 'french_cottage',
    name: '法式乡村',
    desc: '鼠尾草粉墙、青灰石板瓦与柔和米白砖',
    exteriorWallMat: 'stucco_sage',
    roofMat: 'slate_blue',
    interiorWallMat: 'wallpaper_sage',
    floorMat: 'warm_tile',
  },
  {
    id: 'modern_warm',
    name: '现代暖木',
    desc: '雪白护墙板、雪松木瓦与浅纹大理石',
    exteriorWallMat: 'timber_white',
    roofMat: 'cedar_brown',
    interiorWallMat: 'wainscot_blue',
    floorMat: 'marble_light',
  },
];

let uidCounter = 1;
export function makeHouseItemId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(uidCounter++).toString(36)}`;
}

/**
 * Create the default starter editable house for a 2×2 `house_custom` lot (16×16m).
 * Has a cozy sunlit living area, dining nook, kitchen counter, and one partitioned bedroom!
 */
export function createDefaultCustomHouseDesign(): HouseDesign {
  const widthM = 9.0;
  const depthM = 7.5;
  const halfD = depthM * 0.5;
  const splitX = 0.6; // Living/Dining on West (-4.5..0.6), Bedroom on East (0.6..4.5)

  const frontDoor: WallOpening = {
    id: 'front_door',
    wall: 'south',
    offsetM: -1.7,
    widthM: 1.05,
    heightM: 2.15,
    sillM: 0,
    kind: 'door',
  };

  const windows: WallOpening[] = [
    { id: 'win_s1', wall: 'south', offsetM: 2.35, widthM: 1.6, heightM: 1.25, sillM: 0.9, kind: 'window' },
    { id: 'win_n1', wall: 'north', offsetM: -2.0, widthM: 1.8, heightM: 1.25, sillM: 0.9, kind: 'window' },
    { id: 'win_n2', wall: 'north', offsetM: 2.35, widthM: 1.6, heightM: 1.25, sillM: 0.9, kind: 'window' },
    { id: 'win_w1', wall: 'west', offsetM: 0.3, widthM: 1.8, heightM: 1.3, sillM: 0.85, kind: 'window' },
    { id: 'win_e1', wall: 'east', offsetM: 0, widthM: 1.5, heightM: 1.2, sillM: 0.92, kind: 'window' },
  ];

  const interiorWalls: InteriorWall[] = [
    {
      id: 'wall_bedroom_main',
      x1: splitX,
      z1: -halfD,
      x2: splitX,
      z2: halfD,
      hasDoor: true,
      doorOffsetRatio: 0.62,
      doorWidthM: 0.98,
    },
  ];

  return {
    version: 1,
    widthM,
    depthM,
    wallHeightM: 3.1,
    roofStyle: 'gable',
    exteriorWallMat: 'stucco_cream',
    roofMat: 'terracotta',
    interiorWallMat: 'plaster_warm',
    floorMat: 'oak_wood',
    frontDoor,
    windows,
    interiorWalls,
    furniture: [
      // Living zone (west)
      { id: 'f_rug_1', defId: 'rug', x: -2.3, z: -0.9, rotDeg: 0 },
      { id: 'f_sofa_1', defId: 'sofa', x: -2.4, z: -2.35, rotDeg: 0 },
      { id: 'f_ct_1', defId: 'coffee_table', x: -2.4, z: -1.0, rotDeg: 0 },
      { id: 'f_lamp_1', defId: 'floor_lamp', x: -3.75, z: -2.9, rotDeg: 0 },
      { id: 'f_plant_1', defId: 'plant', x: -0.35, z: 2.95, rotDeg: 0 },
      { id: 'f_kitchen_1', defId: 'kitchen_counter', x: -0.25, z: -2.05, rotDeg: 90 },
      { id: 'f_dining_1', defId: 'dining_table', x: -3.15, z: 1.45, rotDeg: 0 },
      { id: 'f_paint_1', defId: 'painting', x: -0.1, z: -halfD + 0.25, rotDeg: 0 },
      // Bedroom zone (east)
      { id: 'f_bed_1', defId: 'bed_double', x: 2.8, z: -1.9, rotDeg: 0 },
      { id: 'f_ns_1', defId: 'nightstand', x: 1.45, z: -2.75, rotDeg: 0 },
      { id: 'f_ward_1', defId: 'wardrobe', x: 3.9, z: 1.6, rotDeg: 90 },
      { id: 'f_desk_1', defId: 'desk', x: 2.35, z: 2.95, rotDeg: 180 },
    ],
    stylePreset: 'sunny_nordic',
  };
}

/**
 * Compact editable design matching a 1×1 `house_detached` lot (8×8m) so existing detached
 * houses can also be edited inside and out without overflowing their plot.
 */
export function createCompactHouseDesign(): HouseDesign {
  const widthM = 6.2;
  const depthM = 5.8;
  const halfD = depthM * 0.5;
  return {
    version: 1,
    widthM,
    depthM,
    wallHeightM: 2.95,
    roofStyle: 'gable',
    exteriorWallMat: 'stucco_cream',
    roofMat: 'terracotta',
    interiorWallMat: 'plaster_warm',
    floorMat: 'oak_wood',
    frontDoor: {
      id: 'front_door',
      wall: 'south',
      offsetM: -1.1,
      widthM: 1.0,
      heightM: 2.1,
      sillM: 0,
      kind: 'door',
    },
    windows: [
      { id: 'win_s1', wall: 'south', offsetM: 1.5, widthM: 1.25, heightM: 1.15, sillM: 0.9, kind: 'window' },
      { id: 'win_n1', wall: 'north', offsetM: -1.1, widthM: 1.4, heightM: 1.15, sillM: 0.9, kind: 'window' },
      { id: 'win_n2', wall: 'north', offsetM: 1.5, widthM: 1.2, heightM: 1.15, sillM: 0.9, kind: 'window' },
      { id: 'win_e1', wall: 'east', offsetM: 0, widthM: 1.3, heightM: 1.15, sillM: 0.9, kind: 'window' },
    ],
    interiorWalls: [
      {
        id: 'wall_bed_compact',
        x1: 0.35,
        z1: -halfD,
        x2: 0.35,
        z2: halfD,
        hasDoor: true,
        doorOffsetRatio: 0.65,
        doorWidthM: 0.92,
      },
    ],
    furniture: [
      { id: 'f_sofa_c', defId: 'sofa', x: -1.55, z: -1.85, rotDeg: 0 },
      { id: 'f_ct_c', defId: 'coffee_table', x: -1.55, z: -0.65, rotDeg: 0 },
      { id: 'f_plant_c', defId: 'plant', x: -2.45, z: 2.15, rotDeg: 0 },
      { id: 'f_bed_c', defId: 'bed_double', x: 1.75, z: -1.35, rotDeg: 0 },
      { id: 'f_ns_c', defId: 'nightstand', x: 2.15, z: 1.95, rotDeg: 0 },
    ],
    stylePreset: 'sunny_nordic',
  };
}

/** Quick helper: partition an extra bedroom by inserting a clean interior wall with a doorway. */
export function addQuickBedroomPartition(design: HouseDesign): HouseDesign {
  const halfW = design.widthM * 0.5;
  const halfD = design.depthM * 0.5;
  // Find an existing vertical wall to subdivide, otherwise place a fresh horizontal/vertical split.
  const hasVertical = design.interiorWalls.some((w) => Math.abs(w.x1 - w.x2) < 0.15);
  const newWall: InteriorWall = !hasVertical
    ? {
        id: makeHouseItemId('wall'),
        x1: Math.round((halfW * 0.15) * 4) / 4,
        z1: -halfD,
        x2: Math.round((halfW * 0.15) * 4) / 4,
        z2: halfD,
        hasDoor: true,
        doorOffsetRatio: 0.62,
        doorWidthM: 0.96,
      }
    : {
        id: makeHouseItemId('wall'),
        x1: -halfW,
        z1: Math.round((halfD * 0.14) * 4) / 4,
        x2: Math.round((halfW * 0.12) * 4) / 4,
        z2: Math.round((halfD * 0.14) * 4) / 4,
        hasDoor: true,
        doorOffsetRatio: 0.72,
        doorWidthM: 0.96,
      };
  return {
    ...design,
    interiorWalls: [...design.interiorWalls, newWall],
  };
}

export function applyStylePreset(design: HouseDesign, presetId: string): HouseDesign {
  const preset = DECOR_STYLE_PRESETS.find((p) => p.id === presetId) ?? DECOR_STYLE_PRESETS[0]!;
  return {
    ...design,
    exteriorWallMat: preset.exteriorWallMat,
    roofMat: preset.roofMat,
    interiorWallMat: preset.interiorWallMat,
    floorMat: preset.floorMat,
    stylePreset: preset.id,
  };
}

/**
 * Clamp openings & interior walls cleanly inside the house bounds whenever the player
 * pulls an exterior wall inward or outward.
 * Preserves polygon `footprint` designs (`02-12`) without collapsing them back to rectangles
 * or silently deleting windows / furniture!
 */
export function clampDesignToBounds(design: HouseDesign, maxSize?: { maxW: number; maxD: number }): HouseDesign {
  const maxW = maxSize?.maxW ?? 12.0;
  const maxD = maxSize?.maxD ?? 11.0;
  const wallHeightM = Math.max(2.7, Math.min(3.9, Math.round(design.wallHeightM * 20) / 20));

  if (design.footprint && design.footprint.length >= 4) {
    const norm = normalizeFootprint(design.footprint);
    const bounds = computeFootprintBounds(norm);
    return {
      ...design,
      footprint: norm.length > 4 ? norm : undefined,
      widthM: bounds.widthM,
      depthM: bounds.depthM,
      wallHeightM,
    };
  }

  const widthM = Math.max(4.5, Math.min(maxW, Math.round(design.widthM * 4) / 4));
  const depthM = Math.max(4.5, Math.min(maxD, Math.round(design.depthM * 4) / 4));
  const halfW = widthM * 0.5;
  const halfD = depthM * 0.5;

  const wallLen = (w: WallOpening['wall']) => (w === 'north' || w === 'south' ? widthM : depthM);
  const clampOpening = (o: WallOpening): WallOpening => {
    const len = wallLen(o.wall);
    const maxOffset = Math.max(0, len * 0.5 - o.widthM * 0.5 - 0.35);
    return {
      ...o,
      offsetM: Math.max(-maxOffset, Math.min(maxOffset, Math.round(o.offsetM * 20) / 20)),
      localX: undefined,
      localZ: undefined,
    };
  };

  const interiorWalls = design.interiorWalls
    .map((w) => ({
      ...w,
      x1: Math.max(-halfW, Math.min(halfW, w.x1)),
      z1: Math.max(-halfD, Math.min(halfD, w.z1)),
      x2: Math.max(-halfW, Math.min(halfW, w.x2)),
      z2: Math.max(-halfD, Math.min(halfD, w.z2)),
    }))
    .filter((w) => Math.hypot(w.x2 - w.x1, w.z2 - w.z1) >= 1.0);

  return {
    ...design,
    widthM,
    depthM,
    wallHeightM,
    frontDoor: clampOpening(design.frontDoor),
    windows: design.windows.map(clampOpening),
    interiorWalls,
  };
}

/** Reset a sculpted L/U polygon back to its clean rectangular bounding box (undoable in editor). */
export function resetDesignToRectangle(design: HouseDesign): HouseDesign {
  const b = design.footprint && design.footprint.length >= 4
    ? computeFootprintBounds(design.footprint)
    : computeFootprintBounds(createRectFootprint(design.widthM, design.depthM));
  const clearOpening = (o: WallOpening): WallOpening => {
    const { localX: _lx, localZ: _lz, ...rest } = o;
    return rest;
  };
  return clampDesignToBounds({
    ...design,
    footprint: undefined,
    widthM: Math.max(4.5, b.widthM),
    depthM: Math.max(4.5, b.depthM),
    frontDoor: clearOpening(design.frontDoor),
    windows: design.windows.map(clearOpening),
    ...(design.bayWindows
      ? {
          bayWindows: design.bayWindows.map((bay) => {
            const { localX: _lx, localZ: _lz, ...rest } = bay;
            return rest;
          }),
        }
      : {}),
  });
}
