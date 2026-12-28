/**
 * Pure deterministic transforms & metadata builders for personal blueprints (`02-03`):
 * - mirrorHouseDesign (X left-right / Z front-back) keeping door openings & validation intact
 * - generateBlueprintThumbnail (crisp SVG floor-plan data URL, zero GPU readback)
 * - createBlueprintFromDesign (computes versioned stats & honest material cost)
 */
import { BUILDING_DEFS } from '../content/buildings';
import {
  FLOOR_MATERIALS,
  FURNITURE_DEFS,
  ROOF_MATERIALS,
} from '../content/furniture';
import type { BlueprintBaseDefId, BlueprintDecorTier, HouseBlueprint } from './blueprintTypes';
import {
  createCompactHouseDesign,
  createDefaultCustomHouseDesign,
  DECOR_STYLE_PRESETS,
  makeHouseItemId,
} from './housePresets';
import {
  computeFootprintBounds,
  computeRoofWingRects,
  getHouseFootprint,
  normalizeFootprint,
  resolveOpeningOnFootprint,
} from './houseFootprint';
import {
  computeAsymmetricRoofGeometry,
  mirrorAsymmetricRoofConfig,
  mirrorBayWindow,
  resolveBayWindowGeometry,
} from './houseShapes';
import { getBalconyGeometry, getStairGeometry, mirrorStairDir } from './houseLevels';
import {
  HOUSE_LIMITS,
  type FurnitureItem,
  type HouseBalcony,
  type HouseDesign,
  type HouseStaircase,
  type InteriorWall,
  type WallOpening,
  type WallSide,
} from './houseTypes';
import { getWallDoorSegment, validateHouseDesign } from './houseValidation';
import {
  mirrorWallFaceMaterials,
  syncPropsWithHosts,
} from './roomStyling';

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function mirrorWallOpening(o: WallOpening, axis: 'x' | 'z'): WallOpening {
  if (axis === 'x') {
    let wall: WallSide = o.wall;
    let offsetM = o.offsetM;
    if (o.wall === 'east') wall = 'west';
    else if (o.wall === 'west') wall = 'east';
    else offsetM = -o.offsetM;
    return {
      ...o,
      wall,
      offsetM,
      ...(o.localX !== undefined ? { localX: -o.localX } : {}),
    };
  }
  let wall: WallSide = o.wall;
  let offsetM = o.offsetM;
  if (o.wall === 'north') wall = 'south';
  else if (o.wall === 'south') wall = 'north';
  else offsetM = -o.offsetM;
  return {
    ...o,
    wall,
    offsetM,
    ...(o.localZ !== undefined ? { localZ: -o.localZ } : {}),
  };
}

function mirrorInteriorWall(w: InteriorWall, axis: 'x' | 'z'): InteriorWall {
  // Flipping coordinates preserves the parameterized segment order from (x1,z1)->(x2,z2),
  // so `doorOffsetRatio` stays aligned with the mirrored endpoints!
  if (axis === 'x') {
    return { ...w, x1: -w.x1, x2: -w.x2 };
  }
  return { ...w, z1: -w.z1, z2: -w.z2 };
}

function mirrorFurnitureItem(item: FurnitureItem, axis: 'x' | 'z'): FurnitureItem {
  if (axis === 'x') {
    return {
      ...item,
      x: -item.x,
      rotDeg: normalizeDeg(360 - item.rotDeg),
      ...(item.surfaceOffsetX !== undefined ? { surfaceOffsetX: -item.surfaceOffsetX } : {}),
    };
  }
  return {
    ...item,
    z: -item.z,
    rotDeg: normalizeDeg(180 - item.rotDeg),
    ...(item.surfaceOffsetZ !== undefined ? { surfaceOffsetZ: -item.surfaceOffsetZ } : {}),
  };
}

function mirrorFurnitureList(list: FurnitureItem[], axis: 'x' | 'z'): FurnitureItem[] {
  return syncPropsWithHosts(list.map((f) => mirrorFurnitureItem(f, axis)));
}

function mirrorStair(st: HouseStaircase, axis: 'x' | 'z'): HouseStaircase {
  return {
    ...st,
    startX: axis === 'x' ? -st.startX : st.startX,
    startZ: axis === 'z' ? -st.startZ : st.startZ,
    dirDeg: mirrorStairDir(st.dirDeg, axis),
  };
}

function mirrorBalcony(b: HouseBalcony, axis: 'x' | 'z'): HouseBalcony {
  let wall: WallSide = b.wall;
  if (axis === 'x') {
    if (b.wall === 'east') wall = 'west';
    else if (b.wall === 'west') wall = 'east';
  } else {
    if (b.wall === 'north') wall = 'south';
    else if (b.wall === 'south') wall = 'north';
  }
  return {
    ...b,
    wall,
    localX: axis === 'x' ? -b.localX : b.localX,
    localZ: axis === 'z' ? -b.localZ : b.localZ,
  };
}

/**
 * Mirror a house design cleanly across the local X (left-right) or Z (front-back) axis.
 * Returns a fresh deep clone; never mutates the input design.
 */
export function mirrorHouseDesign(design: HouseDesign, axis: 'x' | 'z' = 'x'): HouseDesign {
  const cloned = structuredClone(design);
  const mirroredFootprint = cloned.footprint && cloned.footprint.length >= 4
    ? normalizeFootprint(
        cloned.footprint.map((p) => (axis === 'x' ? { x: -p.x, z: p.z } : { x: p.x, z: -p.z })).reverse(),
      )
    : undefined;
  const mirroredUpper = cloned.upperFloor
    ? {
        ...cloned.upperFloor,
        footprint: normalizeFootprint(
          cloned.upperFloor.footprint
            .map((p) => (axis === 'x' ? { x: -p.x, z: p.z } : { x: p.x, z: -p.z }))
            .reverse(),
        ),
        windows: cloned.upperFloor.windows.map((w) => mirrorWallOpening(w, axis)),
        interiorWalls: cloned.upperFloor.interiorWalls.map((w) => mirrorInteriorWall(w, axis)),
        furniture: mirrorFurnitureList(cloned.upperFloor.furniture, axis),
      }
    : undefined;
  const mirroredBays = cloned.bayWindows
    ? cloned.bayWindows.map((b) => mirrorBayWindow(b, axis))
    : undefined;
  const mirroredRoofConfig =
    cloned.roofStyle === 'asymmetric'
      ? mirrorAsymmetricRoofConfig(cloned.roofConfig, cloned, axis)
      : undefined;
  const mirroredBase: HouseDesign = {
    ...cloned,
    footprint: mirroredFootprint && mirroredFootprint.length > 4 ? mirroredFootprint : undefined,
    frontDoor: mirrorWallOpening(cloned.frontDoor, axis),
    windows: cloned.windows.map((w) => mirrorWallOpening(w, axis)),
    interiorWalls: cloned.interiorWalls.map((w) => mirrorInteriorWall(w, axis)),
    furniture: mirrorFurnitureList(cloned.furniture, axis),
    ...(mirroredUpper ? { upperFloor: mirroredUpper } : {}),
    ...(cloned.stairs ? { stairs: cloned.stairs.map((s) => mirrorStair(s, axis)) } : {}),
    ...(cloned.balconies ? { balconies: cloned.balconies.map((b) => mirrorBalcony(b, axis)) } : {}),
    ...(mirroredBays ? { bayWindows: mirroredBays } : {}),
    ...(cloned.roofStyle === 'asymmetric' && mirroredRoofConfig
      ? { roofConfig: mirroredRoofConfig }
      : {}),
  };
  return mirrorWallFaceMaterials(mirroredBase, axis);
}

export function deriveDecorTier(comfortScore: number, furnitureCost: number): BlueprintDecorTier {
  if (comfortScore >= 92 || furnitureCost >= 950) return '典雅';
  if (comfortScore >= 80 || furnitureCost >= 520) return '精致';
  if (comfortScore >= 66 || furnitureCost >= 220) return '舒适';
  return '简朴';
}

export function computeBlueprintPlacementCost(baseDefId: BlueprintBaseDefId, design: HouseDesign): number {
  const def = BUILDING_DEFS[baseDefId];
  const baseDesign = baseDefId === 'house_custom' ? createDefaultCustomHouseDesign() : createCompactHouseDesign();
  const baseEval = validateHouseDesign(baseDesign);
  const nextEval = validateHouseDesign(design);
  const delta = Math.round(nextEval.totalDesignCost - baseEval.totalDesignCost);
  // Floor at 50% of base building cost so stripped designs cannot grant free/negative money.
  return Math.max(Math.round(def.cost * 0.5), def.cost + delta);
}

/**
 * Render a deterministic, crisp architectural floor-plan SVG data URL for blueprint cards.
 * Works identically in Node/Vitest and browser without GPU readback overhead.
 */
export function generateBlueprintThumbnail(design: HouseDesign): string {
  const vbW = 240;
  const vbH = 160;
  const pad = 22;
  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const midX = (bounds.minX + bounds.maxX) * 0.5;
  const midZ = (bounds.minZ + bounds.maxZ) * 0.5;
  const scale = Math.min((vbW - pad * 2) / Math.max(bounds.widthM, 4), (vbH - pad * 2) / Math.max(bounds.depthM, 4));
  const cx = vbW * 0.5;
  const cy = vbH * 0.5;
  const tx = (x: number) => Number((cx + (x - midX) * scale).toFixed(1));
  const tz = (z: number) => Number((cy + (z - midZ) * scale).toFixed(1));

  const floorHex = FLOOR_MATERIALS.find((m) => m.id === design.floorMat)?.color ?? '#d9c099';
  const roofHex = ROOF_MATERIALS.find((m) => m.id === design.roofMat)?.color ?? '#b86245';
  const wallStroke = Math.max(2.6, HOUSE_LIMITS.exteriorWallThicknessM * scale);
  const polyPoints = poly.map((p) => `${tx(p.x)},${tz(p.z)}`).join(' ');

  const furnitureRects = design.furniture
    .map((item) => {
      const def = FURNITURE_DEFS[item.defId];
      const w = Math.max(2, def.widthM * scale);
      const d = Math.max(2, def.depthM * scale);
      const x = tx(item.x);
      const z = tz(item.z);
      const fill = def.walkable ? '#e8dcc4' : def.beds > 0 ? '#7fa58c' : def.wallMounted ? '#c89a5c' : '#9c8a72';
      const opacity = def.walkable ? '0.68' : '0.92';
      return `<rect x="${(-w / 2).toFixed(1)}" y="${(-d / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${d.toFixed(1)}" rx="1.5" fill="${fill}" opacity="${opacity}" stroke="#3e3932" stroke-width="0.6" transform="translate(${x} ${z}) rotate(${(-item.rotDeg).toFixed(1)})"/>`;
    })
    .join('');

  const interiorWallLines = design.interiorWalls
    .map((w) => {
      const x1 = tx(w.x1);
      const z1 = tz(w.z1);
      const x2 = tx(w.x2);
      const z2 = tz(w.z2);
      const door = getWallDoorSegment(w);
      let doorGap = '';
      if (door) {
        const dx = door.horiz ? door.len * scale : wallStroke * 0.9;
        const dz = door.horiz ? wallStroke * 0.9 : door.len * scale;
        doorGap = `<rect x="${(tx(door.x) - dx / 2).toFixed(1)}" y="${(tz(door.z) - dz / 2).toFixed(1)}" width="${dx.toFixed(1)}" height="${dz.toFixed(1)}" fill="${floorHex}"/>`;
      }
      return `<line x1="${x1}" y1="${z1}" x2="${x2}" y2="${z2}" stroke="#4b4338" stroke-width="${Math.max(1.8, HOUSE_LIMITS.interiorWallThicknessM * scale).toFixed(1)}" stroke-linecap="square"/>${doorGap}`;
    })
    .join('');

  const openingMark = (o: WallOpening, isDoor: boolean) => {
    const res = resolveOpeningOnFootprint(design, o);
    const color = isDoor ? '#3b8c6b' : '#7ec2e4';
    const thick = wallStroke + 1.4;
    if (res.edge.axis === 'x') {
      const ox = tx(res.x) - (o.widthM * scale) / 2;
      const oz = tz(res.z) - thick / 2;
      const arrow = isDoor
        ? `<circle cx="${tx(res.x)}" cy="${(tz(res.z) + res.outNz * 8).toFixed(1)}" r="2.6" fill="#2c8a66"/>`
        : '';
      return `<rect x="${ox.toFixed(1)}" y="${oz.toFixed(1)}" width="${(o.widthM * scale).toFixed(1)}" height="${thick.toFixed(1)}" fill="${color}"/>${arrow}`;
    }
    const ox = tx(res.x) - thick / 2;
    const oz = tz(res.z) - (o.widthM * scale) / 2;
    const arrow = isDoor
      ? `<circle cx="${(tx(res.x) + res.outNx * 8).toFixed(1)}" cy="${tz(res.z)}" r="2.6" fill="#2c8a66"/>`
      : '';
    return `<rect x="${ox.toFixed(1)}" y="${oz.toFixed(1)}" width="${thick.toFixed(1)}" height="${(o.widthM * scale).toFixed(1)}" fill="${color}"/>${arrow}`;
  };

  const windowsSvg = design.windows.map((w) => openingMark(w, false)).join('');
  const doorSvg = openingMark(design.frontDoor, true);
  const upperSvg = design.upperFloor
    ? `<polygon points="${design.upperFloor.footprint.map((p) => `${tx(p.x)},${tz(p.z)}`).join(' ')}" fill="#7ec2e4" fill-opacity="0.14" stroke="#2c7a9b" stroke-width="1.6" stroke-dasharray="4,2"/>`
    : '';
  const stairsSvg = (design.stairs ?? [])
    .map((s) => {
      const g = getStairGeometry(design, s);
      return `<rect x="${tx(g.holeRect.x0)}" y="${tz(g.holeRect.z0)}" width="${Math.max(2, (g.holeRect.x1 - g.holeRect.x0) * scale).toFixed(1)}" height="${Math.max(2, (g.holeRect.z1 - g.holeRect.z0) * scale).toFixed(1)}" fill="#c89e68" fill-opacity="0.55" stroke="#5e4324" stroke-width="1"/>`;
    })
    .join('');
  const balcSvg = (design.balconies ?? [])
    .map((b) => {
      const g = getBalconyGeometry(design, b);
      if (!g) return '';
      return `<rect x="${tx(g.deckRect.x0)}" y="${tz(g.deckRect.z0)}" width="${Math.max(2, (g.deckRect.x1 - g.deckRect.x0) * scale).toFixed(1)}" height="${Math.max(2, (g.deckRect.z1 - g.deckRect.z0) * scale).toFixed(1)}" fill="#d8e9ef" fill-opacity="0.7" stroke="#2c7a9b" stroke-width="1.4"/>`;
    })
    .join('');
  const baysSvg = (design.bayWindows ?? [])
    .map((bay) => {
      const geom = resolveBayWindowGeometry(design, bay);
      const pts = geom.floorPolygon.map((p) => `${tx(p.x)},${tz(p.z)}`).join(' ');
      return `<polygon points="${pts}" fill="#9ecbe0" fill-opacity="0.55" stroke="#4a555c" stroke-width="1.2" stroke-linejoin="round"/>`;
    })
    .join('');
  let asymRoofSvg = '';
  if (design.roofStyle === 'asymmetric') {
    const wingRects = computeRoofWingRects(poly);
    const mainRect = wingRects[0];
    if (mainRect) {
      const roofGeom = computeAsymmetricRoofGeometry(mainRect, 0, design.roofConfig);
      const r = roofGeom.ridgeAxisWorld;
      asymRoofSvg = `<line x1="${tx(r.x1)}" y1="${tz(r.z1)}" x2="${tx(r.x2)}" y2="${tz(r.z2)}" stroke="#8a5210" stroke-width="1.6" stroke-dasharray="5,3" stroke-linecap="round"/>`;
    }
  }
  let archedPorchSvg = '';
  if (design.porchStyle === 'arched') {
    const res = resolveOpeningOnFootprint(design, design.frontDoor);
    const halfW = design.frontDoor.widthM * 0.5 + 0.18;
    const txAxis = res.outNz;
    const tzAxis = -res.outNx;
    const x1 = res.x - txAxis * halfW;
    const z1 = res.z - tzAxis * halfW;
    const x2 = res.x + txAxis * halfW;
    const z2 = res.z + tzAxis * halfW;
    const cx = res.x + res.outNx * 0.62;
    const cz = res.z + res.outNz * 0.62;
    archedPorchSvg = `<path d="M ${tx(x1)} ${tz(z1)} Q ${tx(cx)} ${tz(cz)} ${tx(x2)} ${tz(z2)}" fill="none" stroke="#2c8a66" stroke-width="1.5" stroke-linecap="round"/>`;
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="${vbW}" height="${vbH}">`,
    `<rect width="${vbW}" height="${vbH}" fill="#f6f1e4"/>`,
    `<rect x="6" y="6" width="${vbW - 12}" height="${vbH - 12}" rx="8" fill="none" stroke="${roofHex}" stroke-width="2" stroke-opacity="0.35"/>`,
    `<polygon points="${polyPoints}" fill="${floorHex}" stroke="#3f382f" stroke-width="${wallStroke.toFixed(1)}" stroke-linejoin="miter"/>`,
    furnitureRects,
    interiorWallLines,
    stairsSvg,
    balcSvg,
    upperSvg,
    baysSvg,
    asymRoofSvg,
    windowsSvg,
    doorSvg,
    archedPorchSvg,
    `</svg>`,
  ].join('');

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function createBlueprintFromDesign(params: {
  id?: string;
  name: string;
  baseDefId: BlueprintBaseDefId;
  design: HouseDesign;
  defaultYawDeg?: number;
  version?: number;
  createdAt?: number;
}): HouseBlueprint {
  const cleanName = params.name.trim() || '未命名住宅蓝图';
  const design = structuredClone(params.design);
  const ev = validateHouseDesign(design);
  const def = BUILDING_DEFS[params.baseDefId];
  const preset = DECOR_STYLE_PRESETS.find((p) => p.id === design.stylePreset);
  const now = Date.now();
  return {
    id: params.id ?? makeHouseItemId('bp'),
    name: cleanName,
    version: params.version ?? 1,
    schemaVersion: 1,
    baseDefId: params.baseDefId,
    footprintW: def.width,
    footprintD: def.depth,
    design,
    styleName: preset?.name ?? '自定义风格',
    roofStyle: design.roofStyle,
    floorAreaM2: ev.floorAreaM2,
    bedroomCount: ev.bedroomCount,
    bedCapacity: ev.bedCapacity,
    comfortScore: ev.comfortScore,
    decorTier: deriveDecorTier(ev.comfortScore, ev.furnitureCost),
    materialCost: computeBlueprintPlacementCost(params.baseDefId, design),
    defaultYawDeg: normalizeDeg(params.defaultYawDeg ?? 0),
    thumbnailDataUrl: generateBlueprintThumbnail(design),
    createdAt: params.createdAt ?? now,
    updatedAt: now,
  };
}
