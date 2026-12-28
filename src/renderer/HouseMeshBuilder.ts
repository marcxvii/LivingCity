/**
 * Parametric 3D house shell, roofs, interior partitions, openings & furniture builder (`02-02`).
 * Uses Three.js `MeshStandardNodeMaterial` / `MeshBasicNodeMaterial` (WebGPU-compatible).
 * Shares exact dimensions with `HouseDesign` and `validateHouseDesign`.
 */
import * as THREE from 'three/webgpu';
import {
  EXTERIOR_WALL_MATERIALS,
  FLOOR_MATERIALS,
  FURNITURE_DEFS,
  getSwatchById,
  INTERIOR_WALL_MATERIALS,
  ROOF_MATERIALS,
  type FloorMaterialId,
  type InteriorWallMaterialId,
} from '../content/furniture';
import {
  computeFootprintBounds,
  computeRoofWingRects,
  decomposeOrthogonalPolygonToRects,
  distToFootprintBoundary,
  getFootprintEdges,
  getHouseFootprint,
  isConcaveCorner,
  isPointInFootprint,
  resolveOpeningOnFootprint,
  type FootprintEdge,
  type FootprintRect,
} from '../house/houseFootprint';
import {
  BALCONY_RAILING_HEIGHT_M,
  BALCONY_SLAB_THICKNESS_M,
  getBalconyGeometry,
  getGroundExposedRoofRects,
  getStairGeometry,
  getUpperFloorElevationM,
  getUpperFloorPolygon,
  getUpperFloorSolidRects,
} from '../house/houseLevels';
import {
  HOUSE_LIMITS,
  type FootprintPoint as _FP,
  type FurnitureItem,
  type HouseBalcony,
  type HouseDesign,
  type HouseStaircase,
  type InteriorWall,
  type WallOpening,
} from '../house/houseTypes';
import {
  getFurnitureOrientedRect,
  getInteriorWallSolidSegments,
  getOpeningWorldPos,
} from '../house/houseValidation';
import {
  resolveBayWindowGeometry,
  type ResolvedBayWindowGeometry,
} from '../house/houseShapes';
import { getWallFaceMaterial, resolvePropWorldPose } from '../house/roomStyling';
import { buildAsymmetricRoofMesh, buildBayWindowMesh } from './houseShapeBuilders';
import {
  buildFrontPorch,
  buildHouseYard,
  getExteriorWallTexture,
  getRoofTexture,
} from './houseFacadeEnhancements';

export type RoofDisplayMode = 'show' | 'cutaway' | 'hide';

export interface HouseBuildOptions {
  roofMode?: RoofDisplayMode;
  showYardBase?: boolean;
  isEditor?: boolean;
  selectedItemId?: string | null;
  conflictItemIds?: ReadonlySet<string>;
  entranceClear?: boolean;
  showEntryZone?: boolean;
  /** Optional editor floor visibility filter (`02-13`). */
  activeFloor?: 1 | 2 | 'all';
}

export interface BuiltHouseHandle {
  group: THREE.Group;
  /** Open/close the front door leaf (0 = closed, 1 = open inward ~80°). */
  setDoorOpen: (openAmount: number) => void;
  /** Lazily mount or dispose warm interior point lights (saves GPU/memory when far away). */
  applyControls: (lightsOn: boolean, open: string[]) => void;
  setInteriorLightsActive: (active: boolean) => void;
  /** Number of currently mounted interior point lights (for lifecycle diagnostics). */
  getInteriorLightsCount: () => number;
  dispose: () => void;
}

const floorTextureCache = new Map<FloorMaterialId, THREE.CanvasTexture>();

function getFloorTexture(matId: FloorMaterialId): THREE.CanvasTexture {
  const existing = floorTextureCache.get(matId);
  if (existing) return existing;
  const sw = getSwatchById(FLOOR_MATERIALS, matId);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = sw.color;
  ctx.fillRect(0, 0, 256, 256);

  if (matId === 'oak_wood') {
    ctx.strokeStyle = 'rgba(110, 72, 36, 0.22)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
      const offset = ((y / 32) % 2) * 64;
      ctx.beginPath();
      ctx.moveTo(offset + 64, y);
      ctx.lineTo(offset + 64, y + 32);
      ctx.stroke();
      ctx.fillStyle = ((y / 32) % 3 === 0) ? 'rgba(255,245,225,0.06)' : 'rgba(90,56,28,0.04)';
      ctx.fillRect(0, y + 1, 256, 30);
    }
  } else if (matId === 'warm_tile' || matId === 'terracotta_tile') {
    ctx.strokeStyle = matId === 'terracotta_tile' ? 'rgba(95,42,24,0.34)' : 'rgba(130,112,92,0.36)';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 256; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }
    // Subtle checkerboard tone variation so tiles read cleanly under soft interior lighting
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(105,88,68,0.06)';
        ctx.fillRect(c * 64 + 2, r * 64 + 2, 60, 60);
      }
    }
  } else if (matId === 'marble_light') {
    ctx.strokeStyle = 'rgba(155,152,146,0.22)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, 30 + i * 40);
      ctx.bezierCurveTo(80, 10 + i * 38, 170, 56 + i * 36, 256, 24 + i * 42);
      ctx.stroke();
    }
  } else {
    // soft_carpet weave
    ctx.fillStyle = 'rgba(100,88,72,0.06)';
    for (let y = 0; y < 256; y += 8) {
      for (let x = ((y / 8) % 2) * 4; x < 256; x += 8) {
        ctx.fillRect(x, y, 4, 4);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  floorTextureCache.set(matId, tex);
  return tex;
}

function makeStd(color: string | number, roughness = 0.72, metalness = 0.04, opts?: { emissive?: string | number; emissiveIntensity?: number; opacity?: number; transparent?: boolean }) {
  const mat = new THREE.MeshStandardNodeMaterial({
    color,
    roughness,
    metalness,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
  });
  if (opts?.emissive !== undefined) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity ?? 0.6;
  }
  return mat;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  trackGeo: THREE.BufferGeometry[],
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  trackGeo.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

function buildExteriorEdgeWithOpenings(
  parent: THREE.Group,
  edge: FootprintEdge,
  concaveStart: boolean,
  concaveEnd: boolean,
  design: HouseDesign,
  openings: WallOpening[],
  extMat: THREE.Material,
  intMat: THREE.Material,
  trimMat: THREE.Material,
  glassMat: THREE.Material,
  doorWoodMat: THREE.Material,
  stoneMat: THREE.Material,
  brassMat: THREE.Material,
  shutterMat: THREE.Material,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
  bayWindows: ResolvedBayWindowGeometry[] = [],
  roofMat?: THREE.Material,
  selectedItemId?: string | null,
  conflictItemIds?: ReadonlySet<string>,
  wallFacePrefix?: 'ext' | 'uext',
  floorLevel?: 1 | 2,
  getIntFaceMat?: (faceKey: string) => THREE.Material,
): THREE.Group | null {
  const wallLen = edge.length;
  let capturedDoorLeaf: THREE.Group | null = null;
  const h = design.wallHeightM;
  const t = HOUSE_LIMITS.exteriorWallThicknessM;
  const halfT = t * 0.5;

  // Frame positioned at edge midpoint, inset by halfT so exterior face sits exactly on the polygon boundary.
  // Local +Z points OUTWARD `(outNx, outNz)`!
  const wg = new THREE.Group();
  wg.position.set(edge.midX - edge.outNx * halfT, 0, edge.midZ - edge.outNz * halfT);
  // In Three.js Y-up, local +Z rotates to `(sin(yaw), cos(yaw))`.
  wg.rotation.y = Math.atan2(edge.outNx, edge.outNz);

  // Convert local edge right-hand +X axis (which equals cross(up, outN) = (outNz, -outNx)) to edge offset
  const rightX = edge.outNz;
  const rightZ = -edge.outNx;
  const toLocalX = (o: WallOpening) => {
    const res = resolveOpeningOnFootprint(design, o);
    return (res.x - edge.midX) * rightX + (res.z - edge.midZ) * rightZ;
  };

  type SortedOpening = {
    o: WallOpening;
    lx: number;
    minX: number;
    maxX: number;
    bay?: ResolvedBayWindowGeometry;
  };
  const sorted: SortedOpening[] = [
    ...openings.map((o) => {
      const lx = toLocalX(o);
      const minX = Math.max(-wallLen * 0.5 + 0.14, lx - o.widthM * 0.5);
      const maxX = Math.min(wallLen * 0.5 - 0.14, lx + o.widthM * 0.5);
      return { o, lx, minX, maxX };
    }),
    ...bayWindows.map((geom) => {
      const o = geom.opening;
      const lx = geom.distFromMid;
      const minX = Math.max(-wallLen * 0.5 + 0.14, lx - o.widthM * 0.5);
      const maxX = Math.min(wallLen * 0.5 - 0.14, lx + o.widthM * 0.5);
      return { o, lx, minX, maxX, bay: geom };
    }),
  ]
    .filter((s) => s.maxX - s.minX > 0.25)
    .sort((a, b) => a.minX - b.minX);

  const addWallSeg = (x0: number, x1: number, y0: number, y1: number) => {
    const sw = x1 - x0;
    const sh = y1 - y0;
    if (sw < 0.03 || sh < 0.03) return;
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    // Exterior half (+Z outward)
    addBox(wg, sw, sh, halfT, cx, cy, halfT * 0.5, extMat, trackGeo);
    // Interior half (-Z inward) - per-face material + raycast metadata (`02-21`)
    const faceKey = wallFacePrefix ? `${wallFacePrefix}:${edge.index}` : undefined;
    const faceMat = faceKey && getIntFaceMat ? getIntFaceMat(faceKey) : intMat;
    const innerMesh = addBox(wg, sw, sh, halfT, cx, cy, -halfT * 0.5, faceMat, trackGeo, false, true);
    if (faceKey) {
      innerMesh.userData = { ...innerMesh.userData, wallFaceKey: faceKey, floorLevel: floorLevel ?? 1 };
    }
  };

  // Convex corners extend +halfT to close seams cleanly; concave corners stop flush so nothing pokes into courtyards!
  const startExt = concaveStart ? 0 : halfT;
  const endExt = concaveEnd ? 0 : halfT;
  let cursor = -wallLen * 0.5;
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i]!;
    if (s.minX > cursor + 0.02) {
      addWallSeg(i === 0 ? cursor - startExt : cursor, s.minX, 0, h);
    }
    const sill = Math.max(0, s.o.sillM);
    const top = Math.min(h - 0.12, sill + s.o.heightM);
    if (sill > 0.02) addWallSeg(s.minX, s.maxX, 0, sill);
    if (h > top + 0.02) addWallSeg(s.minX, s.maxX, top, h);

    const ow = s.maxX - s.minX;
    const oh = top - sill;
    const ox = (s.minX + s.maxX) * 0.5;
    const oy = (sill + top) * 0.5;

    if (s.bay) {
      // Featured bay window replaces the plain flat window frame; never captures the front door leaf.
      buildBayWindowMesh({
        parent: wg,
        bay: s.bay.bay,
        resolved: s.bay,
        ox: s.lx,
        halfT,
        extMat,
        intMat,
        trimMat,
        glassMat,
        roofMat: roofMat ?? trimMat,
        stoneMat,
        doorWoodMat,
        brassMat,
        isSelected: selectedItemId === s.bay.bay.id,
        isConflict: conflictItemIds?.has(s.bay.bay.id) ?? false,
        trackGeo,
        trackMat,
      });
      cursor = s.maxX;
      continue;
    }

    // Frame trim (tucked slightly down to seal top jamb tightly against door/window head)
    const ft = 0.085;
    addBox(wg, ow + 0.1, ft, t + 0.05, ox, top - ft * 0.45, 0, trimMat, trackGeo);
    addBox(wg, ft, oh, t + 0.04, s.minX + ft * 0.35, oy, 0, trimMat, trackGeo);
    addBox(wg, ft, oh, t + 0.04, s.maxX - ft * 0.35, oy, 0, trimMat, trackGeo);

    if (s.o.kind === 'window') {
      // Window sill projecting slightly outward
      addBox(wg, ow + 0.18, 0.07, t + 0.14, ox, sill + 0.02, 0.04, trimMat, trackGeo);
      const sash = new THREE.Group();
      sash.position.set(ox - ow / 2 + 0.05, oy, 0);
      sash.userData.windowId = s.o.id;
      wg.add(sash);
      const mid = ow / 2 - 0.05;
      addBox(sash, 0.05, oh - 0.08, 0.05, mid * 2, 0, 0, trimMat, trackGeo, false);
      for (const side of [-1, 1]) addBox(sash, mid * 2, 0.05, 0.05, mid, side * (oh / 2 - 0.06), 0, trimMat, trackGeo, false);
      // Cross mullions
      addBox(sash, 0.04, oh - 0.08, 0.05, mid, 0, 0, trimMat, trackGeo, false);
      addBox(sash, ow - 0.08, 0.04, 0.05, mid, 0, 0, trimMat, trackGeo, false);
      // Subtle translucent glass pane (see right out to the city!)
      addBox(sash, ow - 0.1, oh - 0.1, 0.02, mid, 0, 0, glassMat, trackGeo, false, false).userData.homePane = true;
      // Exterior wooden shutters on wider windows with safe corner clearance
      const leftClear = s.minX - (-wallLen * 0.5);
      const rightClear = (wallLen * 0.5) - s.maxX;
      if (ow >= 1.1 && leftClear >= 0.36 && rightClear >= 0.36) {
        addBox(wg, 0.28, oh, 0.04, s.minX - 0.18, oy, halfT + 0.02, shutterMat, trackGeo);
        addBox(wg, 0.28, oh, 0.04, s.maxX + 0.18, oy, halfT + 0.02, shutterMat, trackGeo);
      }
    } else {
      // Check whether this opening is a 2nd-story French balcony door vs the main ground front door
      const isBalconyDoor = s.o.id.startsWith('balcony_door_');
      const doorLeaf = new THREE.Group();
      doorLeaf.position.set(s.minX + 0.05, sill, 0);
      doorLeaf.rotation.y = 0.0;
      capturedDoorLeaf = doorLeaf;

      if (isBalconyDoor) {
        // Light sunlit French balcony glass door (swings inward cleanly, zero bulky ground porch canopy!)
        const frameW = ow - 0.1;
        const frameH = oh - 0.05;
        const stilesMat = trimMat;
        addBox(doorLeaf, 0.08, frameH, 0.055, 0.04, frameH * 0.5, 0, stilesMat, trackGeo, true, true);
        addBox(doorLeaf, 0.08, frameH, 0.055, frameW - 0.04, frameH * 0.5, 0, stilesMat, trackGeo, true, true);
        addBox(doorLeaf, frameW, 0.1, 0.055, frameW * 0.5, frameH - 0.05, 0, stilesMat, trackGeo, true, true);
        addBox(doorLeaf, frameW, 0.24, 0.055, frameW * 0.5, 0.12, 0, stilesMat, trackGeo, true, true);
        addBox(doorLeaf, frameW - 0.16, frameH - 0.34, 0.02, frameW * 0.5, 0.24 + (frameH - 0.34) * 0.5, 0, glassMat, trackGeo, false, false);
        const knobGeo = new THREE.SphereGeometry(0.032, 8, 8);
        trackGeo.push(knobGeo);
        const kOut = new THREE.Mesh(knobGeo, brassMat);
        kOut.position.set(frameW - 0.12, 0.96, 0.05);
        doorLeaf.add(kOut);
        wg.add(doorLeaf);
        // Subtle timber threshold strip flush with balcony deck
        addBox(wg, ow + 0.12, 0.035, t + 0.12, ox, 0.017, 0.02, doorWoodMat, trackGeo, false, true);
      } else {
        // Primary ground-floor front door leaf pivoted at left jamb so `setDoorOpen(0..1)` swings cleanly inward!
        const leafGeo = new THREE.BoxGeometry(ow - 0.1, oh - 0.05, 0.06);
        trackGeo.push(leafGeo);
        const leafMesh = new THREE.Mesh(leafGeo, doorWoodMat);
        leafMesh.position.set((ow - 0.1) * 0.5, (oh - 0.05) * 0.5, 0);
        leafMesh.castShadow = true;
        leafMesh.receiveShadow = true;
        doorLeaf.add(leafMesh);
        const knobGeo = new THREE.SphereGeometry(0.04, 8, 8);
        trackGeo.push(knobGeo);
        const kOut = new THREE.Mesh(knobGeo, brassMat);
        kOut.position.set(ow - 0.22, 0.98, 0.06);
        doorLeaf.add(kOut);
        const kIn = new THREE.Mesh(knobGeo, brassMat);
        kIn.position.set(ow - 0.22, 0.98, -0.06);
        doorLeaf.add(kIn);
        const winGeo = new THREE.BoxGeometry(ow * 0.55, 0.42, 0.075);
        trackGeo.push(winGeo);
        const winMesh = new THREE.Mesh(winGeo, glassMat);
        winMesh.position.set((ow - 0.1) * 0.5, oh - 0.48, 0);
        doorLeaf.add(winMesh);
        wg.add(doorLeaf);

        // Styled front porch (awning / gabled / pergola / stoop) replacing the plain slab canopy
        buildFrontPorch({
          parent: wg,
          porchStyle: design.porchStyle ?? 'awning',
          ox,
          sMinX: s.minX,
          sMaxX: s.maxX,
          ow,
          top,
          halfT,
          trimMat,
          stoneMat,
          doorWoodMat,
          shutterMat,
          brassMat,
          trackGeo,
          trackMat,
          edgeLen: wallLen,
          doorDistFromMid: ox,
          roofMat,
        });
      }
    }

    cursor = s.maxX;
  }

  if (cursor < wallLen * 0.5 - 0.02) {
    addWallSeg(sorted.length === 0 ? cursor - startExt : cursor, wallLen * 0.5 + endExt, 0, h);
  }

  // Interior baseboard along wall floor edge
  addBox(wg, wallLen - 0.06, 0.12, 0.04, 0, 0.06, -halfT - 0.015, trimMat, trackGeo, false, true);
  // Crisp exterior eaves cornice trim along top edge (flush at concave corners!)
  const trimLen = wallLen + startExt + endExt + 0.04;
  const trimCx = (endExt - startExt) * 0.5;
  addBox(wg, trimLen, 0.11, t + 0.08, trimCx, h - 0.04, 0.02, trimMat, trackGeo, false, true);
  parent.add(wg);
  return capturedDoorLeaf;
}

function makePolygonShapeXZ(poly: readonly _FP[]): THREE.Shape {
  // Shape lies in XY where X = world X and Y = -world Z, so rotating by -Math.PI/2 around X maps (X, Y, 0) -> (X, 0, -Y) = (X, 0, Z)!
  const shape = new THREE.Shape();
  poly.forEach((p, idx) => {
    if (idx === 0) shape.moveTo(p.x, -p.z);
    else shape.lineTo(p.x, -p.z);
  });
  shape.closePath();
  return shape;
}

function buildRoofVolumeForRect(
  group: THREE.Group,
  rect: FootprintRect,
  h: number,
  ridgeHOverride: number | null,
  design: HouseDesign,
  mat: THREE.Material,
  trimMat: THREE.Material,
  isCutaway: boolean,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
): void {
  const w = rect.x1 - rect.x0;
  const d = rect.z1 - rect.z0;
  const cx = (rect.x0 + rect.x1) * 0.5;
  const cz = (rect.z0 + rect.z1) * 0.5;
  const ov = 0.38;
  const hw = w * 0.5 + ov;
  const hd = d * 0.5 + ov;

  const wingGroup = new THREE.Group();
  wingGroup.position.set(cx, 0, cz);
  group.add(wingGroup);

  if (design.roofStyle === 'gable') {
    const ridgeH = ridgeHOverride ?? Math.min(2.6, Math.max(1.5, Math.min(w, d) * 0.34));
    const ridgeAlongX = w >= d;
    const roofLift = 0.085; // Keep pitched slab underside cleanly above interior ceiling soffit!
    if (ridgeAlongX) {
      const slopeLen = Math.hypot(hd, ridgeH);
      const slopeAngle = Math.atan2(ridgeH, hd);
      const p1 = addBox(wingGroup, hw * 2, 0.16, slopeLen + 0.1, 0, h + roofLift + ridgeH * 0.5, hd * 0.5, mat, trackGeo, !isCutaway);
      p1.rotation.x = slopeAngle;
      const p2 = addBox(wingGroup, hw * 2, 0.16, slopeLen + 0.1, 0, h + roofLift + ridgeH * 0.5, -hd * 0.5, mat, trackGeo, !isCutaway);
      p2.rotation.x = -slopeAngle;
      addBox(wingGroup, hw * 2 + 0.08, 0.18, 0.2, 0, h + roofLift + ridgeH + 0.06, 0, trimMat, trackGeo, !isCutaway);
      const shape = new THREE.Shape();
      shape.moveTo(-d * 0.5, 0);
      shape.lineTo(d * 0.5, 0);
      shape.lineTo(0, ridgeH);
      shape.closePath();
      const gGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
      gGeo.rotateY(Math.PI * 0.5);
      gGeo.translate(-w * 0.5, h + roofLift * 0.5, 0);
      trackGeo.push(gGeo);
      const extColor = getSwatchById(EXTERIOR_WALL_MATERIALS, design.exteriorWallMat).color;
      const gMat = isCutaway
        ? makeStd(extColor, 0.85, 0, { transparent: true, opacity: 0.2 })
        : makeStd(extColor, 0.85, 0);
      trackMat.push(gMat);
      const gableMesh = new THREE.Mesh(gGeo, gMat);
      gableMesh.castShadow = !isCutaway;
      gableMesh.receiveShadow = true;
      wingGroup.add(gableMesh);
    } else {
      const slopeLen = Math.hypot(hw, ridgeH);
      const slopeAngle = Math.atan2(ridgeH, hw);
      const p1 = addBox(wingGroup, slopeLen + 0.1, 0.16, hd * 2, hw * 0.5, h + roofLift + ridgeH * 0.5, 0, mat, trackGeo, !isCutaway);
      p1.rotation.z = -slopeAngle;
      const p2 = addBox(wingGroup, slopeLen + 0.1, 0.16, hd * 2, -hw * 0.5, h + roofLift + ridgeH * 0.5, 0, mat, trackGeo, !isCutaway);
      p2.rotation.z = slopeAngle;
      addBox(wingGroup, 0.2, 0.18, hd * 2 + 0.08, 0, h + roofLift + ridgeH + 0.06, 0, trimMat, trackGeo, !isCutaway);
      const shape = new THREE.Shape();
      shape.moveTo(-w * 0.5, 0);
      shape.lineTo(w * 0.5, 0);
      shape.lineTo(0, ridgeH);
      shape.closePath();
      const gGeo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      gGeo.translate(0, h + roofLift * 0.5, -d * 0.5);
      trackGeo.push(gGeo);
      const extColor = getSwatchById(EXTERIOR_WALL_MATERIALS, design.exteriorWallMat).color;
      const gMat = isCutaway
        ? makeStd(extColor, 0.85, 0, { transparent: true, opacity: 0.2 })
        : makeStd(extColor, 0.85, 0);
      trackMat.push(gMat);
      const gableMesh = new THREE.Mesh(gGeo, gMat);
      gableMesh.castShadow = !isCutaway;
      gableMesh.receiveShadow = true;
      wingGroup.add(gableMesh);
    }
  } else if (design.roofStyle === 'hip') {
    const ridgeH = ridgeHOverride ?? Math.min(2.5, Math.max(1.5, Math.min(w, d) * 0.34));
    const pyGeo = new THREE.ConeGeometry(1, ridgeH, 4);
    pyGeo.rotateY(Math.PI * 0.25);
    pyGeo.scale(hw * Math.SQRT2, 1, hd * Math.SQRT2);
    pyGeo.translate(0, h + ridgeH * 0.5, 0);
    trackGeo.push(pyGeo);
    const hipMesh = new THREE.Mesh(pyGeo, mat);
    hipMesh.castShadow = !isCutaway;
    hipMesh.receiveShadow = true;
    wingGroup.add(hipMesh);
  } else {
    // Mansard classical double-slope roof
    const skirtH = 1.25;
    const baseR = Math.max(hw, hd);
    const mGeo = new THREE.CylinderGeometry(baseR * 0.78, baseR, skirtH, 4);
    mGeo.rotateY(Math.PI * 0.25);
    const sx = (hw * Math.SQRT2) / baseR;
    const sz = (hd * Math.SQRT2) / baseR;
    mGeo.scale(sx, 1, sz);
    mGeo.translate(0, h + skirtH * 0.5, 0);
    trackGeo.push(mGeo);
    const mMesh = new THREE.Mesh(mGeo, mat);
    mMesh.castShadow = !isCutaway;
    wingGroup.add(mMesh);
    const capW = w * 0.78 + 0.22;
    const capD = d * 0.78 + 0.22;
    // Slight crown rim + recessed dark-slate / matching roof cap so mansard tops look sculpted, not flat white
    addBox(wingGroup, capW + 0.12, 0.1, capD + 0.12, 0, h + skirtH + 0.05, 0, trimMat, trackGeo, !isCutaway);
    addBox(wingGroup, capW - 0.16, 0.08, capD - 0.16, 0, h + skirtH + 0.12, 0, mat, trackGeo, !isCutaway);
  }
}

function buildRoof(
  design: HouseDesign,
  roofMat: THREE.Material,
  trimMat: THREE.Material,
  roofMode: RoofDisplayMode,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
): THREE.Group | null {
  if (roofMode === 'hide') return null;

  const group = new THREE.Group();
  const isCutaway = roofMode === 'cutaway';
  const mat = isCutaway
    ? makeStd(getSwatchById(ROOF_MATERIALS, design.roofMat).color, 0.7, 0, { transparent: true, opacity: 0.24 })
    : roofMat;
  if (isCutaway) trackMat.push(mat);

  if (design.roofStyle === 'asymmetric') {
    buildAsymmetricRoofMesh({
      group,
      design,
      roofMat: mat,
      trimMat,
      isCutaway,
      trackGeo,
      trackMat,
      baseY: design.wallHeightM,
    });
    return group;
  }

  const poly = getHouseFootprint(design);
  const edges = getFootprintEdges(poly);
  const bounds = computeFootprintBounds(poly);
  const h = design.wallHeightM;

  if (design.roofStyle === 'flat') {
    const deckShape = makePolygonShapeXZ(poly);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, { depth: 0.22, bevelEnabled: false });
    deckGeo.rotateX(-Math.PI * 0.5);
    deckGeo.translate(0, h, 0);
    trackGeo.push(deckGeo);
    const deckMesh = new THREE.Mesh(deckGeo, trimMat);
    deckMesh.castShadow = !isCutaway;
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
    // Exact perimeter parapet along every polygon edge
    for (const e of edges) {
      const angle = Math.atan2(e.z2 - e.z1, e.x2 - e.x1);
      const p = addBox(group, e.length + 0.24, 0.34, 0.2, e.midX, h + 0.36, e.midZ, mat, trackGeo, !isCutaway);
      p.rotation.y = -angle;
    }
  } else {
    const wings = computeRoofWingRects(poly);
    // Primary mass sets the dominant ridge height; secondary wings nest cleanly slightly below it!
    const main = wings[0]!;
    const mainMinDim = Math.min(main.x1 - main.x0, main.z1 - main.z0);
    const mainRidgeH = Math.min(2.55, Math.max(1.5, mainMinDim * 0.34));
    wings.forEach((rect, idx) => {
      const wingMin = Math.min(rect.x1 - rect.x0, rect.z1 - rect.z0);
      const ridgeH =
        idx === 0
          ? mainRidgeH
          : Math.max(1.3, Math.min(mainRidgeH - 0.12, wingMin * 0.34));
      buildRoofVolumeForRect(group, rect, h, ridgeH, design, mat, trimMat, isCutaway, trackGeo, trackMat);
    });
  }

  // Cute stone chimney positioned cleanly over the primary wing interior
  if (!isCutaway && design.roofStyle !== 'flat') {
    const chimMat = makeStd('#b57762', 0.88, 0);
    trackMat.push(chimMat);
    const wings = computeRoofWingRects(poly);
    const first = wings[0] ?? { x0: bounds.minX, z0: bounds.minZ, x1: bounds.maxX, z1: bounds.maxZ };
    const cx = first.x0 + (first.x1 - first.x0) * 0.72;
    const cz = first.z0 + (first.z1 - first.z0) * 0.3;
    addBox(group, 0.62, 1.8, 0.62, cx, h + 1.55, cz, chimMat, trackGeo);
    addBox(group, 0.78, 0.14, 0.78, cx, h + 2.48, cz, trimMat, trackGeo);
  }

  // Watertight polygon attic ceiling & cornice soffit so concave inner corners NEVER leak sky or roof slope!
  if (!isCutaway) {
    const ceilMat = makeStd('#f8f3ea', 0.94, 0, { emissive: '#f4ead8', emissiveIntensity: 0.16 });
    trackMat.push(ceilMat);
    const cShape = makePolygonShapeXZ(poly);
    const cGeo = new THREE.ExtrudeGeometry(cShape, { depth: 0.1, bevelEnabled: false });
    cGeo.rotateX(-Math.PI * 0.5);
    cGeo.translate(0, h - 0.05, 0);
    trackGeo.push(cGeo);
    const cMesh = new THREE.Mesh(cGeo, ceilMat);
    cMesh.receiveShadow = true;
    group.add(cMesh);
  }

  return group;
}

function buildFurnitureMesh(
  item: FurnitureItem,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
  opts?: { floor?: 1 | 2; host?: FurnitureItem },
): THREE.Group {
  const def = FURNITURE_DEFS[item.defId];
  const g = new THREE.Group();
  const tintHex = item.colorOverride;
  const primary = makeStd(tintHex ?? def.primaryColor, 0.68, 0.04);
  // When sofa/armchair is recolored, keep cushions in warm cream so they stay distinct from the body (`02-21`)
  const accentHex =
    tintHex && (item.defId === 'sofa' || item.defId === 'chair') ? '#f4efe6' : def.accentColor;
  const accent = makeStd(accentHex, 0.62, 0.08);
  const wood = makeStd('#a37952', 0.58, 0.02);
  const darkWood = makeStd('#6e4e35', 0.62, 0.04);
  const brass = makeStd('#d6b468', 0.3, 0.72);
  trackMat.push(primary, accent, wood, darkWood, brass);

  const { widthM: w, depthM: d, heightM: h } = def;
  switch (item.defId) {
    case 'bed_double':
    case 'bed_single': {
      const pillowCount = item.defId === 'bed_double' ? 2 : 1;
      // Bed frame & headboard
      addBox(g, w, 0.22, d, 0, 0.18, 0, wood, trackGeo);
      addBox(g, w + 0.04, h, 0.12, 0, h * 0.5, -d * 0.5 + 0.06, darkWood, trackGeo);
      // Mattress (kept soft white when quilt is tinted)
      const mattressMat = tintHex ? makeStd('#fffaf0', 0.92, 0) : primary;
      if (tintHex) trackMat.push(mattressMat);
      addBox(g, w - 0.12, 0.24, d - 0.18, 0, 0.38, 0.04, mattressMat, trackGeo);
      // Folded quilt blanket (follows colorOverride tint)
      addBox(g, w - 0.08, 0.26, d * 0.62, 0, 0.4, d * 0.16, tintHex ? primary : accent, trackGeo);
      // Pillows
      const pMat = makeStd('#fffcf7', 0.9, 0);
      trackMat.push(pMat);
      for (let i = 0; i < pillowCount; i++) {
        const px = pillowCount === 1 ? 0 : (i === 0 ? -w * 0.22 : w * 0.22);
        addBox(g, w * (pillowCount === 1 ? 0.65 : 0.36), 0.14, 0.42, px, 0.54, -d * 0.32, pMat, trackGeo);
      }
      break;
    }
    case 'wardrobe': {
      addBox(g, w, h, d, 0, h * 0.5, 0, primary, trackGeo);
      addBox(g, w * 0.46, h - 0.16, 0.04, -w * 0.24, h * 0.5, d * 0.5 + 0.015, wood, trackGeo);
      addBox(g, w * 0.46, h - 0.16, 0.04, w * 0.24, h * 0.5, d * 0.5 + 0.015, wood, trackGeo);
      addBox(g, 0.04, 0.22, 0.05, -0.06, 1.0, d * 0.5 + 0.04, brass, trackGeo);
      addBox(g, 0.04, 0.22, 0.05, 0.06, 1.0, d * 0.5 + 0.04, brass, trackGeo);
      break;
    }
    case 'nightstand': {
      addBox(g, w, 0.45, d, 0, 0.225, 0, primary, trackGeo);
      const lampShadeMat = makeStd('#fff1cf', 0.5, 0, { emissive: '#ffd584', emissiveIntensity: 0.7 });
      trackMat.push(lampShadeMat);
      const shadeGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.22, 12);
      trackGeo.push(shadeGeo);
      const shade = new THREE.Mesh(shadeGeo, lampShadeMat);
      shade.position.set(0, 0.62, 0);
      g.add(shade);
      addBox(g, 0.05, 0.15, 0.05, 0, 0.5, 0, brass, trackGeo);
      break;
    }
    case 'chair': {
      for (const x of [-0.29, 0.29]) {
        for (const z of [-0.28, 0.28]) addBox(g, 0.06, 0.34, 0.06, x, 0.17, z, wood, trackGeo);
        addBox(g, 0.09, 0.23, d, x * 1.16, 0.51, 0, primary, trackGeo);
      }
      addBox(g, w, 0.16, d, 0, 0.34, 0, primary, trackGeo);
      addBox(g, w, 0.49, 0.15, 0, 0.63, -0.3, primary, trackGeo);
      addBox(g, 0.51, 0.3, 0.12, 0, 0.56, -0.18, accent, trackGeo);
      break;
    }
    case 'sofa': {
      addBox(g, w, 0.36, d, 0, 0.22, 0, primary, trackGeo);
      addBox(g, w, 0.44, 0.2, 0, 0.58, -d * 0.5 + 0.1, primary, trackGeo);
      addBox(g, 0.18, 0.54, d, -w * 0.5 + 0.09, 0.38, 0, primary, trackGeo);
      addBox(g, 0.18, 0.54, d, w * 0.5 - 0.09, 0.38, 0, primary, trackGeo);
      // Two warm accent cushions
      addBox(g, 0.36, 0.32, 0.14, -w * 0.32, 0.52, -d * 0.18, accent, trackGeo);
      addBox(g, 0.36, 0.32, 0.14, w * 0.32, 0.52, -d * 0.18, accent, trackGeo);
      break;
    }
    case 'coffee_table': {
      addBox(g, w, 0.07, d, 0, h - 0.035, 0, primary, trackGeo);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBox(g, 0.06, h - 0.05, 0.06, sx * (w * 0.42), (h - 0.05) * 0.5, sz * (d * 0.38), darkWood, trackGeo);
      }
      addBox(g, 0.24, 0.05, 0.18, -0.18, h + 0.025, 0.05, accent, trackGeo);
      break;
    }
    case 'tv_stand': {
      addBox(g, w, 0.48, d, 0, 0.24, 0, primary, trackGeo);
      addBox(g, w * 0.72, 0.58, 0.05, 0, 0.82, -0.02, accent, trackGeo);
      addBox(g, 0.18, 0.08, 0.14, 0, 0.52, 0, darkWood, trackGeo);
      break;
    }
    case 'floor_lamp': {
      const baseGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.05, 14);
      const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.38, 10);
      const shadeGeo = new THREE.CylinderGeometry(0.18, 0.26, 0.36, 16);
      trackGeo.push(baseGeo, poleGeo, shadeGeo);
      const shadeMat = makeStd('#fff1cf', 0.45, 0, { emissive: '#ffcf78', emissiveIntensity: 0.9 });
      trackMat.push(shadeMat);
      const base = new THREE.Mesh(baseGeo, brass);
      base.position.y = 0.025;
      const pole = new THREE.Mesh(poleGeo, brass);
      pole.position.y = 0.72;
      const shade = new THREE.Mesh(shadeGeo, shadeMat);
      shade.userData.lamp = true;
      shade.position.y = 1.48;
      g.add(base, pole, shade);
      break;
    }
    case 'rug': {
      addBox(g, w, 0.025, d, 0, 0.015, 0, primary, trackGeo, false, true);
      addBox(g, w * 0.82, 0.028, d * 0.78, 0, 0.016, 0, accent, trackGeo, false, true);
      addBox(g, w * 0.72, 0.031, d * 0.66, 0, 0.017, 0, primary, trackGeo, false, true);
      break;
    }
    case 'plant': {
      const potGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.36, 12);
      const stemGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.65, 8);
      trackGeo.push(potGeo, stemGeo);
      const pot = new THREE.Mesh(potGeo, accent);
      pot.position.y = 0.18;
      pot.castShadow = true;
      const stem = new THREE.Mesh(stemGeo, darkWood);
      stem.position.y = 0.62;
      g.add(pot, stem);
      for (const [lx, ly, lz, r] of [
        [0, 1.04, 0, 0.24],
        [-0.14, 0.92, 0.1, 0.18],
        [0.14, 0.95, -0.08, 0.19],
        [0.05, 1.15, 0.06, 0.16],
      ] as Array<[number, number, number, number]>) {
        const lg = new THREE.DodecahedronGeometry(r, 0);
        trackGeo.push(lg);
        const lm = new THREE.Mesh(lg, primary);
        lm.position.set(lx, ly, lz);
        lm.castShadow = true;
        g.add(lm);
      }
      break;
    }
    case 'dining_table': {
      addBox(g, w * 0.76, 0.07, d * 0.66, 0, 0.74, 0, primary, trackGeo);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        addBox(g, 0.06, 0.72, 0.06, sx * w * 0.32, 0.36, sz * d * 0.26, darkWood, trackGeo);
      }
      // 4 dining chairs
      for (const [cx, cz] of [
        [-w * 0.26, -d * 0.44],
        [w * 0.26, -d * 0.44],
        [-w * 0.26, d * 0.44],
        [w * 0.26, d * 0.44],
      ] as Array<[number, number]>) {
        addBox(g, 0.38, 0.06, 0.36, cx, 0.44, cz, accent, trackGeo);
        addBox(g, 0.05, 0.44, 0.05, cx - 0.14, 0.22, cz - 0.12, darkWood, trackGeo);
        addBox(g, 0.05, 0.44, 0.05, cx + 0.14, 0.22, cz - 0.12, darkWood, trackGeo);
        addBox(g, 0.05, 0.44, 0.05, cx - 0.14, 0.22, cz + 0.12, darkWood, trackGeo);
        addBox(g, 0.05, 0.44, 0.05, cx + 0.14, 0.22, cz + 0.12, darkWood, trackGeo);
        addBox(g, 0.38, 0.38, 0.05, cx, 0.65, cz + (cz > 0 ? 0.15 : -0.15), wood, trackGeo);
      }
      break;
    }
    case 'kitchen_counter': {
      addBox(g, w, 0.84, d, 0, 0.42, 0, accent, trackGeo);
      addBox(g, w + 0.04, 0.08, d + 0.04, 0, 0.88, 0, primary, trackGeo);
      // Sink basin
      const steel = makeStd('#b5bec4', 0.28, 0.8);
      trackMat.push(steel);
      addBox(g, 0.56, 0.04, 0.42, -w * 0.24, 0.91, 0, steel, trackGeo);
      addBox(g, 0.04, 0.24, 0.04, -w * 0.24, 1.03, -0.18, steel, trackGeo);
      // Stove plate
      const stove = makeStd('#2f353b', 0.3, 0.4);
      trackMat.push(stove);
      addBox(g, 0.58, 0.03, 0.44, w * 0.24, 0.915, 0, stove, trackGeo);
      break;
    }
    case 'desk': {
      addBox(g, w, 0.06, d, 0, 0.74, 0, primary, trackGeo);
      addBox(g, 0.06, 0.72, d - 0.1, -w * 0.44, 0.36, 0, darkWood, trackGeo);
      addBox(g, 0.06, 0.72, d - 0.1, w * 0.44, 0.36, 0, darkWood, trackGeo);
      // Laptop screen
      const scr = makeStd('#2b323a', 0.35, 0.4);
      trackMat.push(scr);
      addBox(g, 0.36, 0.24, 0.03, 0, 0.91, -0.12, scr, trackGeo);
      addBox(g, 0.42, 0.07, 0.4, 0, 0.44, 0.25, accent, trackGeo);
      break;
    }
    case 'bookshelf': {
      addBox(g, w, h, d, 0, h * 0.5, 0, primary, trackGeo);
      const bookCols = ['#c96b4b', '#4d9988', '#d9a441', '#5e738c', '#e6dccb'];
      for (let row = 0; row < 4; row++) {
        const bm = makeStd(bookCols[row % bookCols.length]!, 0.75, 0);
        trackMat.push(bm);
        addBox(g, w - 0.16, 0.26, d - 0.08, 0, 0.38 + row * 0.42, 0.04, bm, trackGeo);
      }
      break;
    }
    case 'bathtub': {
      addBox(g, w, 0.56, d, 0, 0.28, 0, primary, trackGeo);
      addBox(g, w - 0.18, 0.12, d - 0.18, 0, 0.54, 0, accent, trackGeo);
      addBox(g, 0.06, 0.24, 0.06, w * 0.42, 0.66, 0, brass, trackGeo);
      break;
    }
    case 'prop_vase': {
      const bodyGeo = new THREE.CylinderGeometry(0.045, 0.065, 0.22, 14);
      const neckGeo = new THREE.CylinderGeometry(0.028, 0.04, 0.08, 12);
      const stemGeo = new THREE.CylinderGeometry(0.008, 0.01, 0.2, 6);
      trackGeo.push(bodyGeo, neckGeo, stemGeo);
      const body = new THREE.Mesh(bodyGeo, accent);
      body.position.y = 0.11;
      const neck = new THREE.Mesh(neckGeo, accent);
      neck.position.y = 0.24;
      const stem = new THREE.Mesh(stemGeo, primary);
      stem.position.set(0, 0.34, 0);
      g.add(body, neck, stem);
      for (const [lx, ly, lz, r] of [[-0.05, 0.4, 0.02, 0.05], [0.05, 0.42, -0.02, 0.055], [0, 0.46, 0, 0.045]] as Array<[number, number, number, number]>) {
        const leafGeo = new THREE.SphereGeometry(r, 8, 6);
        trackGeo.push(leafGeo);
        const leaf = new THREE.Mesh(leafGeo, primary);
        leaf.position.set(lx, ly, lz);
        g.add(leaf);
      }
      break;
    }
    case 'prop_books': {
      const colors = [def.primaryColor, def.accentColor, '#5e738c'];
      for (let i = 0; i < 3; i++) {
        const bm = makeStd(colors[i % colors.length]!, 0.8, 0);
        trackMat.push(bm);
        addBox(g, 0.24 - i * 0.02, 0.045, 0.18 - i * 0.01, 0, 0.025 + i * 0.048, 0, bm, trackGeo);
      }
      break;
    }
    case 'prop_mug_set': {
      addBox(g, 0.24, 0.02, 0.17, 0, 0.01, 0, wood, trackGeo);
      const mugGeo = new THREE.CylinderGeometry(0.038, 0.034, 0.075, 12);
      trackGeo.push(mugGeo);
      for (const mx of [-0.06, 0.06]) {
        const mug = new THREE.Mesh(mugGeo, primary);
        mug.position.set(mx, 0.06, 0);
        g.add(mug);
      }
      const handleGeo = new THREE.TorusGeometry(0.022, 0.007, 6, 10);
      trackGeo.push(handleGeo);
      for (const mx of [-0.095, 0.095]) {
        const handle = new THREE.Mesh(handleGeo, primary);
        handle.position.set(mx * 1.02, 0.06, 0);
        handle.rotation.y = Math.PI / 2;
        g.add(handle);
      }
      break;
    }
    case 'prop_table_lamp': {
      const baseGeo = new THREE.CylinderGeometry(0.07, 0.085, 0.035, 14);
      const poleGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8);
      const shadeGeo = new THREE.CylinderGeometry(0.07, 0.115, 0.14, 16);
      trackGeo.push(baseGeo, poleGeo, shadeGeo);
      const shadeMat = makeStd('#fff1cf', 0.45, 0, { emissive: '#ffcf78', emissiveIntensity: 0.9 });
      trackMat.push(shadeMat);
      const base = new THREE.Mesh(baseGeo, brass);
      base.position.y = 0.018;
      const pole = new THREE.Mesh(poleGeo, brass);
      pole.position.y = 0.15;
      const shade = new THREE.Mesh(shadeGeo, shadeMat);
      shade.userData.lamp = true;
      shade.position.y = 0.31;
      g.add(base, pole, shade);
      break;
    }
    case 'prop_candle': {
      const glassGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.11, 12);
      const waxGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.06, 12);
      const flameGeo = new THREE.ConeGeometry(0.015, 0.045, 8);
      trackGeo.push(glassGeo, waxGeo, flameGeo);
      const glassMat = makeStd('#f6ead2', 0.25, 0.05, { transparent: true, opacity: 0.55 });
      const flameMat = makeStd('#ffd27a', 0.5, 0, { emissive: '#ffb347', emissiveIntensity: 1.1 });
      trackMat.push(glassMat, flameMat);
      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.y = 0.055;
      const wax = new THREE.Mesh(waxGeo, primary);
      wax.position.y = 0.035;
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 0.135;
      flame.userData.lamp = true;
      g.add(glass, wax, flame);
      break;
    }
    case 'prop_succulent': {
      const potGeo = new THREE.CylinderGeometry(0.06, 0.045, 0.09, 12);
      trackGeo.push(potGeo);
      const pot = new THREE.Mesh(potGeo, accent);
      pot.position.y = 0.045;
      g.add(pot);
      for (const [lx, ly, lz, r] of [[0, 0.12, 0, 0.055], [-0.04, 0.11, 0.02, 0.04], [0.04, 0.11, -0.02, 0.04], [0, 0.15, 0.03, 0.035]] as Array<[number, number, number, number]>) {
        const lg = new THREE.DodecahedronGeometry(r, 0);
        trackGeo.push(lg);
        const lm = new THREE.Mesh(lg, primary);
        lm.position.set(lx, ly, lz);
        g.add(lm);
      }
      break;
    }
    case 'prop_photo_frame': {
      addBox(g, w, h, 0.02, 0, h * 0.5, 0, primary, trackGeo);
      addBox(g, w - 0.055, h - 0.06, 0.024, 0, h * 0.5 + 0.005, 0.004, accent, trackGeo);
      addBox(g, 0.05, 0.09, 0.05, 0, 0.045, -0.035, primary, trackGeo);
      break;
    }
    case 'prop_fruit_bowl': {
      const bowlGeo = new THREE.CylinderGeometry(0.12, 0.075, 0.075, 16);
      trackGeo.push(bowlGeo);
      const bowl = new THREE.Mesh(bowlGeo, primary);
      bowl.position.y = 0.04;
      g.add(bowl);
      const fruitMat = makeStd('#f0a04a', 0.55, 0);
      const appleMat = makeStd('#d9534f', 0.5, 0);
      trackMat.push(fruitMat, appleMat);
      const fGeo = new THREE.SphereGeometry(0.042, 10, 8);
      trackGeo.push(fGeo);
      for (const [lx, ly, lz, mat] of [[-0.04, 0.1, 0.02, fruitMat], [0.04, 0.1, 0.03, fruitMat], [0, 0.11, -0.04, appleMat]] as Array<[number, number, number, THREE.Material]>) {
        const fruit = new THREE.Mesh(fGeo, mat);
        fruit.position.set(lx, ly, lz);
        g.add(fruit);
      }
      break;
    }
    case 'painting': {
      addBox(g, w, h, 0.05, 0, 1.55, 0, primary, trackGeo, false);
      addBox(g, w - 0.12, h - 0.12, 0.06, 0, 1.55, 0.008, accent, trackGeo, false);
      const sunMat = makeStd('#f4d28b', 0.6, 0);
      trackMat.push(sunMat);
      addBox(g, 0.22, 0.22, 0.07, w * 0.18, 1.65, 0.01, sunMat, trackGeo, false);
      break;
    }
  }

  const host = opts?.host;
  const mounted = Boolean(item.parentId && host);
  const pose = mounted && host
    ? resolvePropWorldPose(item, host)
    : { x: item.x, y: 0, z: item.z, rotDeg: item.rotDeg };
  g.position.set(pose.x, pose.y, pose.z);
  g.rotation.y = (pose.rotDeg * Math.PI) / 180;
  const floorLevel = opts?.floor ?? 1;
  g.traverse((o) => {
    o.userData = { ...o.userData, furnitureId: item.id, floorLevel };
  });
  return g;
}

export function buildHouseMesh(design: HouseDesign, opts: HouseBuildOptions = {}): BuiltHouseHandle {
  const roofMode = opts.roofMode ?? 'show';
  const showYardBase = opts.showYardBase ?? true;
  const trackGeo: THREE.BufferGeometry[] = [];
  const trackMat: THREE.Material[] = [];

  const root = new THREE.Group();
  const slabH = HOUSE_LIMITS.floorSlabHeightM;

  // Shared materials for this house build
  const extSwatch = getSwatchById(EXTERIOR_WALL_MATERIALS, design.exteriorWallMat);
  const intSwatch = getSwatchById(INTERIOR_WALL_MATERIALS, design.interiorWallMat);
  const roofSwatch = getSwatchById(ROOF_MATERIALS, design.roofMat);
  const floorSwatch = getSwatchById(FLOOR_MATERIALS, design.floorMat);

  // Procedural facade & roof color textures: white base color so the swatch color inside the texture is not squared/darkened.
  const extMat = new THREE.MeshStandardNodeMaterial({
    color: 0xffffff,
    map: getExteriorWallTexture(design.exteriorWallMat),
    roughness: extSwatch.roughness,
    metalness: 0.02,
  });
  const intMat = makeStd(intSwatch.color, intSwatch.roughness, 0.02);
  const roofMat = new THREE.MeshStandardNodeMaterial({
    color: 0xffffff,
    map: getRoofTexture(design.roofMat),
    roughness: roofSwatch.roughness,
    metalness: 0.05,
  });
  const trimMat = makeStd('#ece4d4', 0.65, 0.02);
  const stoneMat = makeStd('#c7bfb0', 0.88, 0.02);
  const doorWoodMat = makeStd('#7d5538', 0.58, 0.04);
  const shutterMat = makeStd('#4f7a6c', 0.66, 0.04);
  const brassMat = makeStd('#d6b468', 0.3, 0.72);
  const glassMat = makeStd('#e6f4fa', 0.08, 0.06, { transparent: true, opacity: 0.14 });
  glassMat.depthWrite = false;

  const floorTex = getFloorTexture(design.floorMat);
  const floorMat = new THREE.MeshStandardNodeMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: floorSwatch.roughness,
    metalness: 0.02,
  });
  trackMat.push(extMat, intMat, roofMat, trimMat, stoneMat, doorWoodMat, shutterMat, brassMat, glassMat, floorMat);

  // Per-wall-face interior material cache (`02-21`) — shared instances disposed with the handle.
  const intMatCache = new Map<InteriorWallMaterialId, THREE.MeshStandardNodeMaterial>();
  const getIntFaceMat = (faceKey: string): THREE.Material => {
    const floorHint: 1 | 2 = faceKey.startsWith('u') ? 2 : 1;
    const matId = getWallFaceMaterial(design, faceKey, floorHint);
    if (matId === design.interiorWallMat) return intMat;
    const cached = intMatCache.get(matId);
    if (cached) return cached;
    const swatch = getSwatchById(INTERIOR_WALL_MATERIALS, matId);
    const mat = new THREE.MeshStandardNodeMaterial({
      color: swatch.color,
      roughness: swatch.roughness,
      metalness: 0.02,
    });
    intMatCache.set(matId, mat);
    trackMat.push(mat);
    return mat;
  };

  // Subtle green yard pad with stone edging for city placement harmony
  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const edges = getFootprintEdges(poly);
  const rects = decomposeOrthogonalPolygonToRects(poly);
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;

  if (showYardBase) {
    buildHouseYard({
      parent: root,
      design,
      yardStyle: design.yardStyle ?? 'meadow',
      poly,
      stoneMat,
      trimMat,
      doorWoodMat,
      trackGeo,
      trackMat,
    });
  }

  // Interior root sits on top of foundation slab (Y = slabH)
  const houseGroup = new THREE.Group();
  houseGroup.position.y = slabH;
  root.add(houseGroup);

  // Raised stone foundation plinth & finished floor matching exact orthogonal polygon (zero overhang into courtyards!)
  if (rects.length === 1) {
    const r = rects[0]!;
    const rw = r.x1 - r.x0;
    const rd = r.z1 - r.z0;
    const rx = (r.x0 + r.x1) * 0.5;
    const rz = (r.z0 + r.z1) * 0.5;
    addBox(houseGroup, rw + 0.24, slabH, rd + 0.24, rx, -slabH * 0.5, rz, stoneMat, trackGeo, true, true);
    const floorSlab = addBox(houseGroup, rw - 0.16, 0.04, rd - 0.16, rx, -0.015, rz, floorMat, trackGeo, false, true);
    floorSlab.userData = { ...floorSlab.userData, isFloor: true, floorLevel: 1 };
  } else {
    const plinthShape = makePolygonShapeXZ(poly);
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: slabH, bevelEnabled: false });
    plinthGeo.rotateX(-Math.PI * 0.5);
    plinthGeo.translate(0, -slabH, 0);
    trackGeo.push(plinthGeo);
    const plinthMesh = new THREE.Mesh(plinthGeo, stoneMat);
    plinthMesh.castShadow = true;
    plinthMesh.receiveShadow = true;
    houseGroup.add(plinthMesh);

    const floorGeo = new THREE.ExtrudeGeometry(plinthShape, { depth: 0.025, bevelEnabled: false });
    floorGeo.rotateX(-Math.PI * 0.5);
    // Normalize UVs to world-meter repeat so planks/tiles flow seamlessly across L/U wings!
    const posAttr = floorGeo.getAttribute('position');
    const uvAttr = floorGeo.getAttribute('uv');
    for (let i = 0; i < posAttr.count; i++) {
      uvAttr.setXY(i, posAttr.getX(i) * 0.32, posAttr.getZ(i) * 0.32);
    }
    uvAttr.needsUpdate = true;
    floorGeo.translate(0, -0.02, 0);
    trackGeo.push(floorGeo);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.receiveShadow = true;
    floorMesh.userData = { ...floorMesh.userData, isFloor: true, floorLevel: 1 };
    houseGroup.add(floorMesh);
  }

  // Exterior walls along every polygon edge with real cut-out front door & windows
  const byEdge = new Map<number, WallOpening[]>();
  const registerOpening = (o: WallOpening) => {
    const res = resolveOpeningOnFootprint(design, o);
    if (!res.onEdge) return;
    const list = byEdge.get(res.edge.index) ?? [];
    list.push(o);
    byEdge.set(res.edge.index, list);
  };
  registerOpening(design.frontDoor);
  for (const win of design.windows) registerOpening(win);
  const baysByEdge = new Map<number, ResolvedBayWindowGeometry[]>();
  for (const bay of design.bayWindows ?? []) {
    const geom = resolveBayWindowGeometry(design, bay);
    if (!geom.onEdge) continue;
    const list = baysByEdge.get(geom.edge.index) ?? [];
    list.push(geom);
    baysByEdge.set(geom.edge.index, list);
  }

  let doorLeafRef: THREE.Group | null = null;
  for (const edge of edges) {
    const concaveStart = isConcaveCorner(poly, edge.index);
    const concaveEnd = isConcaveCorner(poly, (edge.index + 1) % poly.length);
    const leaf = buildExteriorEdgeWithOpenings(
      houseGroup,
      edge,
      concaveStart,
      concaveEnd,
      design,
      byEdge.get(edge.index) ?? [],
      extMat,
      intMat,
      trimMat,
      glassMat,
      doorWoodMat,
      stoneMat,
      brassMat,
      shutterMat,
      trackGeo,
      trackMat,
      baysByEdge.get(edge.index) ?? [],
      roofMat,
      opts.selectedItemId,
      opts.conflictItemIds,
      'ext',
      1,
      getIntFaceMat,
    );
    if (leaf) doorLeafRef = leaf;
  }

  // Interior partition walls with true walk-through doorways, split into two half-thickness
  // faces so each side can carry its own interior wall material (`02-21`).
  const iwT = HOUSE_LIMITS.interiorWallThicknessM;
  const buildInteriorPartitionWall = (
    parent: THREE.Object3D,
    w: InteriorWall,
    wallHeight: number,
    prefix: 'int' | 'uint',
    floor: 1 | 2,
  ) => {
    const segs = getInteriorWallSolidSegments(w);
    const isConflict = opts.conflictItemIds?.has(w.id) ?? false;
    let conflictMat: THREE.Material | null = null;
    if (isConflict) {
      conflictMat = makeStd('#e0574d', 0.72, 0);
      trackMat.push(conflictMat);
    }
    const posKey = `${prefix}:${w.id}:pos`;
    const negKey = `${prefix}:${w.id}:neg`;
    const posMat = conflictMat ?? getIntFaceMat(posKey);
    const negMat = conflictMat ?? getIntFaceMat(negKey);
    const halfDepth = iwT * 0.25; // center of each half-thickness slab
    for (const seg of segs) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.04) continue;
      const cx = (seg.x1 + seg.x2) * 0.5;
      const cz = (seg.z1 + seg.z2) * 0.5;
      const angle = Math.atan2(dz, dx);
      // Local +Z after rotation.y = -angle points along pos normal (-dz/len, dx/len)
      const posNx = -dz / len;
      const posNz = dx / len;
      const posMesh = addBox(
        parent,
        len,
        wallHeight,
        iwT * 0.5,
        cx + posNx * halfDepth,
        wallHeight * 0.5,
        cz + posNz * halfDepth,
        posMat,
        trackGeo,
        true,
        true,
      );
      posMesh.rotation.y = -angle;
      posMesh.userData = { ...posMesh.userData, wallFaceKey: posKey, floorLevel: floor };
      const negMesh = addBox(
        parent,
        len,
        wallHeight,
        iwT * 0.5,
        cx - posNx * halfDepth,
        wallHeight * 0.5,
        cz - posNz * halfDepth,
        negMat,
        trackGeo,
        true,
        true,
      );
      negMesh.rotation.y = -angle;
      negMesh.userData = { ...negMesh.userData, wallFaceKey: negKey, floorLevel: floor };
      const bb = addBox(parent, len, 0.12, iwT + 0.03, cx, 0.06, cz, trimMat, trackGeo, false, true);
      bb.rotation.y = -angle;
    }
    if (w.hasDoor) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const totalLen = Math.hypot(dx, dz);
      if (totalLen >= 0.75) {
        const ratio = Math.max(0.18, Math.min(0.82, w.doorOffsetRatio));
        const dcx = w.x1 + dx * ratio;
        const dcz = w.z1 + dz * ratio;
        const dw = Math.min(w.doorWidthM, totalLen - 0.35);
        const angle = Math.atan2(dz, dx);
        const lintelH = Math.max(0.18, wallHeight - 2.12);
        const lintel = addBox(parent, dw + 0.08, lintelH, iwT, dcx, 2.12 + lintelH * 0.5, dcz, posMat, trackGeo, true, true);
        lintel.rotation.y = -angle;
        lintel.userData = { ...lintel.userData, wallFaceKey: posKey, floorLevel: floor };
      }
    }
  };

  for (const w of design.interiorWalls) {
    buildInteriorPartitionWall(houseGroup, w, design.wallHeightM, 'int', 1);
  }

  // Entry clearance zone marker (editor mode only)
  if (opts.isEditor && opts.showEntryZone) {
    const dp = getOpeningWorldPos(design, design.frontDoor);
    const zx = dp.x + dp.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);
    const zz = dp.z + dp.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 0.55);
    const zMat = new THREE.MeshBasicNodeMaterial({
      color: opts.entranceClear === false ? 0xe04f45 : 0x2ca383,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    trackMat.push(zMat);
    addBox(houseGroup, 1.05, 0.03, 1.05, zx, 0.02, zz, zMat, trackGeo, false, false);
  }

  // Furniture items + resident keepsake accents + selection/conflict halos
  const floor1ById = new Map(design.furniture.map((it) => [it.id, it]));
  for (const item of design.furniture) {
    const host = item.parentId ? floor1ById.get(item.parentId) : undefined;
    const fg = buildFurnitureMesh(item, trackGeo, trackMat, { floor: 1, host });
    houseGroup.add(fg);

    // Subtle warm brass keepsake marker on furniture bought by residents (`02-09`)
    if (item.addedByResidentId !== undefined) {
      const def = FURNITURE_DEFS[item.defId];
      const keepMat = makeStd('#d6a84f', 0.32, 0.72, { emissive: '#b5842a', emissiveIntensity: 0.25 });
      trackMat.push(keepMat);
      if (def.wallMounted) {
        const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), keepMat);
        trackGeo.push(pin.geometry);
        pin.position.set(item.x, 1.55 + def.heightM * 0.5 + 0.08, item.z);
        houseGroup.add(pin);
      } else {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.135, 16), keepMat);
        trackGeo.push(ring.geometry);
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.set(item.x + def.widthM * 0.35, 0.024, item.z + def.depthM * 0.35);
        houseGroup.add(ring);
      }
    }

    const isSelected = opts.selectedItemId === item.id;
    const isConflict = opts.conflictItemIds?.has(item.id) ?? false;
    if (isSelected || isConflict) {
      const def = FURNITURE_DEFS[item.defId];
      const haloMat = new THREE.MeshBasicNodeMaterial({
        color: isConflict ? 0xe04f45 : 0x2c9e82,
        transparent: true,
        opacity: isConflict ? 0.36 : 0.28,
        depthWrite: false,
      });
      trackMat.push(haloMat);
      const pose = host ? resolvePropWorldPose(item, host) : { x: item.x, y: 0, z: item.z, rotDeg: item.rotDeg };
      const isProp = Boolean(def.surfaceProp);
      const halo = addBox(
        houseGroup,
        def.widthM + (isProp ? 0.05 : 0.14),
        isProp ? 0.02 : 0.035,
        def.depthM + (isProp ? 0.05 : 0.14),
        pose.x,
        pose.y + (isProp ? 0.012 : 0.022),
        pose.z,
        haloMat,
        trackGeo,
        false,
        false,
      );
      halo.rotation.y = (pose.rotDeg * Math.PI) / 180;
    }
  }

  // Build a crisp wooden staircase with individual treads, risers, stringers, and handrails (`02-13`)
  const buildStairMesh = (parent: THREE.Object3D, stair: HouseStaircase) => {
    const g = getStairGeometry(design, stair);
    const sg = new THREE.Group();
    sg.position.set(stair.startX, 0, stair.startZ);
    // Align local +X with climb direction `(g.ux, g.uz)`
    sg.rotation.y = -Math.atan2(g.uz, g.ux);

    const isConflict = opts.conflictItemIds?.has(stair.id) ?? false;
    const isSel = opts.selectedItemId === stair.id;
    const treadMat = makeStd(isConflict ? '#d9534f' : isSel ? '#3e9f84' : '#b88c5e', 0.56, 0.02);
    const stringerMat = makeStd('#6e4e35', 0.6, 0.04);
    const railMat = makeStd('#ece4d4', 0.58, 0.04);
    trackMat.push(treadMat, stringerMat, railMat);

    // Individual treads + risers
    for (let i = 0; i < g.stepCount; i++) {
      const yTop = (i + 1) * g.stepRiseM;
      const xCenter = (i + 0.5) * g.stepRunM;
      addBox(sg, g.stepRunM + 0.03, 0.05, stair.widthM, xCenter, yTop - 0.025, 0, treadMat, trackGeo, true, true);
      addBox(sg, 0.04, g.stepRiseM, stair.widthM - 0.02, i * g.stepRunM + 0.02, yTop - g.stepRiseM * 0.5, 0, railMat, trackGeo, false, true);
    }
    // Side stringer beams + handrails
    const slopeLen = Math.hypot(stair.runLengthM, g.totalRiseM);
    for (const side of [-1, 1]) {
      const sz = side * (stair.widthM * 0.5 + 0.035);
      const beam = addBox(sg, slopeLen + 0.1, 0.22, 0.07, stair.runLengthM * 0.5, g.totalRiseM * 0.5 - 0.08, sz, stringerMat, trackGeo, true, true);
      beam.rotation.z = g.slopeAngleRad;
      const rail = addBox(sg, slopeLen + 0.06, 0.06, 0.07, stair.runLengthM * 0.5, g.totalRiseM * 0.5 + 0.88, sz, stringerMat, trackGeo, true, false);
      rail.rotation.z = g.slopeAngleRad;
      // Vertical balustrade posts
      const postCount = Math.max(4, Math.floor(g.stepCount / 3));
      for (let p = 0; p <= postCount; p++) {
        const t = p / postCount;
        const px = t * stair.runLengthM;
        const py = t * g.totalRiseM;
        addBox(sg, 0.055, 0.9, 0.055, px, py + 0.45, sz, railMat, trackGeo, false, true);
      }
    }
    parent.add(sg);
  };

  // Build a structurally grounded balcony with deck, railings, support posts/corbels & planters (`02-13`)
  const buildBalconyMesh = (parent: THREE.Object3D, balc: HouseBalcony, upperY: number) => {
    const bg = getBalconyGeometry(design, balc);
    if (!bg) return;
    const isConflict = opts.conflictItemIds?.has(balc.id) ?? false;
    const isSel = opts.selectedItemId === balc.id;
    const deckMat = makeStd(isConflict ? '#d9534f' : isSel ? '#3e9f84' : '#9c7856', 0.62, 0.02);
    const railWoodMat = makeStd('#f0e9db', 0.55, 0.03);
    const postMat = makeStd('#73533b', 0.64, 0.04);
    trackMat.push(deckMat, railWoodMat, postMat);

    const w = bg.deckRect.x1 - bg.deckRect.x0;
    const d = bg.deckRect.z1 - bg.deckRect.z0;
    const cx = (bg.deckRect.x0 + bg.deckRect.x1) * 0.5;
    const cz = (bg.deckRect.z0 + bg.deckRect.z1) * 0.5;

    // Deck slab & fascia trim
    addBox(parent, w, BALCONY_SLAB_THICKNESS_M, d, cx, upperY - BALCONY_SLAB_THICKNESS_M * 0.5, cz, deckMat, trackGeo, true, true);
    addBox(parent, w + 0.08, 0.08, d + 0.08, cx, upperY - BALCONY_SLAB_THICKNESS_M + 0.02, cz, trimMat, trackGeo, false, true);

    // Continuous 3-sided balustrade matching Rapier railing collider!
    for (const seg of bg.railings) {
      const len = Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1);
      if (len < 0.05) continue;
      const sx = (seg.x1 + seg.x2) * 0.5;
      const sz = (seg.z1 + seg.z2) * 0.5;
      const ang = -Math.atan2(seg.z2 - seg.z1, seg.x2 - seg.x1);
      // Top handrail + bottom curb
      const topBar = addBox(parent, len + 0.08, 0.075, 0.09, sx, upperY + BALCONY_RAILING_HEIGHT_M, sz, postMat, trackGeo, true, false);
      topBar.rotation.y = ang;
      const botBar = addBox(parent, len + 0.04, 0.07, 0.06, sx, upperY + 0.08, sz, railWoodMat, trackGeo, false, true);
      botBar.rotation.y = ang;
      // Spindles spaced evenly (~0.24m)
      const count = Math.max(3, Math.floor(len / 0.24));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const bx = seg.x1 + (seg.x2 - seg.x1) * t;
        const bz = seg.z1 + (seg.z2 - seg.z1) * t;
        const isEnd = i === 0 || i === count;
        addBox(
          parent,
          isEnd ? 0.085 : 0.04,
          BALCONY_RAILING_HEIGHT_M,
          isEnd ? 0.085 : 0.04,
          bx,
          upperY + BALCONY_RAILING_HEIGHT_M * 0.5,
          bz,
          isEnd ? postMat : railWoodMat,
          trackGeo,
          false,
          true,
        );
      }
    }

    // Credible structural support columns down to ground y=0 or lower roof terrace!
    for (const post of bg.supportPosts) {
      const bottomY = post.hitsGroundRoof ? design.wallHeightM : -slabH;
      const topY = upperY - BALCONY_SLAB_THICKNESS_M;
      const colH = Math.max(0.25, topY - bottomY);
      addBox(parent, 0.14, colH, 0.14, post.x, bottomY + colH * 0.5, post.z, postMat, trackGeo, true, true);
      // Stone footing plinth when grounded on yard
      if (!post.hitsGroundRoof) {
        addBox(parent, 0.24, 0.22, 0.24, post.x, -slabH + 0.11, post.z, stoneMat, trackGeo, false, true);
      }
    }

    // Optional sunlit flower planter box on outer railing
    if (balc.hasPlanters) {
      const outer = bg.railings[1];
      if (outer) {
        const len = Math.hypot(outer.x2 - outer.x1, outer.z2 - outer.z1);
        const px = (outer.x1 + outer.x2) * 0.5;
        const pz = (outer.z1 + outer.z2) * 0.5;
        const ang = -Math.atan2(outer.z2 - outer.z1, outer.x2 - outer.x1);
        const planMat = makeStd('#b8684b', 0.72, 0);
        const folMat = makeStd('#5c914d', 0.85, 0);
        const bloMat = makeStd('#f0a2b8', 0.7, 0);
        trackMat.push(planMat, folMat, bloMat);
        const box = addBox(parent, Math.min(1.15, len * 0.55), 0.18, 0.22, px, upperY + BALCONY_RAILING_HEIGHT_M - 0.12, pz, planMat, trackGeo, false, true);
        box.rotation.y = ang;
        const fol = addBox(parent, Math.min(1.05, len * 0.5), 0.14, 0.24, px, upperY + BALCONY_RAILING_HEIGHT_M + 0.06, pz, folMat, trackGeo, false, false);
        fol.rotation.y = ang;
        for (const off of [-0.28, 0.0, 0.28]) {
          const ux = (outer.x2 - outer.x1) / Math.max(0.1, len);
          const uz = (outer.z2 - outer.z1) / Math.max(0.1, len);
          const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.065, 0), bloMat);
          trackGeo.push(bloom.geometry);
          bloom.position.set(px + ux * off, upperY + BALCONY_RAILING_HEIGHT_M + 0.15, pz + uz * off);
          parent.add(bloom);
        }
      }
    }
  };

  // Optional 2nd story, staircases, balconies & lower-floor terrace roof (`02-13`)
  const hasUpperFloor = Boolean(design.upperFloor && getUpperFloorPolygon(design));
  const activeFloor = opts.activeFloor ?? 'all';
  const showFloor2 = hasUpperFloor && activeFloor !== 1;
  const upperY = getUpperFloorElevationM(design);
  const upperGroup = new THREE.Group();
  upperGroup.position.y = upperY;
  if (hasUpperFloor && activeFloor === 2) {
    // Dim floor 1 slightly when editing floor 2 so it acts as a crisp positioning reference!
    extMat.opacity = 0.55;
    extMat.transparent = true;
    intMat.opacity = 0.5;
    intMat.transparent = true;
  }

  // Soft warm interior lighting: active immediately in editor, lazily mounted/disposed when entering from street!
  let activeLights: THREE.PointLight[] = [];
  const mountInteriorLights = () => {
    if (activeLights.length > 0) return;
    const warmLight1 = new THREE.PointLight('#ffebd0', 9.5, 18, 1.25);
    warmLight1.position.set(centerX - bounds.widthM * 0.22, design.wallHeightM - 0.9, centerZ - bounds.depthM * 0.02);
    houseGroup.add(warmLight1);
    const warmLight2 = new THREE.PointLight('#ffe5c2', 8.5, 16, 1.25);
    warmLight2.position.set(centerX + bounds.widthM * 0.26, design.wallHeightM - 0.9, centerZ - bounds.depthM * 0.02);
    houseGroup.add(warmLight2);
    const porchLight = new THREE.PointLight('#ffdca0', 5.5, 9, 1.5);
    const dp = getOpeningWorldPos(design, design.frontDoor);
    porchLight.position.set(dp.x - dp.nx * 0.9, 2.25, dp.z - dp.nz * 0.9);
    houseGroup.add(porchLight);
    activeLights = [warmLight1, warmLight2, porchLight];
    if (hasUpperFloor && design.upperFloor) {
      const ub = computeFootprintBounds(design.upperFloor.footprint);
      const upperLight = new THREE.PointLight('#ffecd1', 8.5, 15, 1.3);
      upperLight.position.set((ub.minX + ub.maxX) * 0.5, upperY + design.upperFloor.wallHeightM - 0.85, (ub.minZ + ub.maxZ) * 0.5);
      houseGroup.add(upperLight);
      activeLights.push(upperLight);
    }
  };
  const unmountInteriorLights = () => {
    if (activeLights.length === 0) return;
    for (const l of activeLights) {
      houseGroup.remove(l);
      l.dispose();
    }
    activeLights = [];
  };
  if (opts.isEditor) {
    mountInteriorLights();
  }

  if (hasUpperFloor && design.upperFloor) {
    // 1. Always render staircases connecting floor 1 -> floor 2 when visible
    for (const st of design.stairs ?? []) {
      buildStairMesh(houseGroup, st);
    }

    // 2. Watertight lower-floor roof/terrace cap covering the ground area OUTSIDE the upper-floor footprint
    const exposedRects = getGroundExposedRoofRects(design);
    if (activeFloor !== 1 || !opts.isEditor) {
      const lowCapMat = makeStd('#ece4d4', 0.72, 0.02);
      const lowCeilMat = makeStd('#f8f3ea', 0.94, 0, { emissive: '#f4ead8', emissiveIntensity: 0.14 });
      trackMat.push(lowCapMat, lowCeilMat);
      for (const er of exposedRects) {
        const w = er.x1 - er.x0;
        const d = er.z1 - er.z0;
        const cx = (er.x0 + er.x1) * 0.5;
        const cz = (er.z0 + er.z1) * 0.5;
        // Ceiling soffit sealing ground floor below
        addBox(houseGroup, w + 0.06, 0.1, d + 0.06, cx, design.wallHeightM + 0.03, cz, lowCeilMat, trackGeo, false, true);
        // Shingled terrace deck & subtle low cornice cap on top
        addBox(houseGroup, w + 0.16, 0.14, d + 0.16, cx, design.wallHeightM + 0.15, cz, roofMat, trackGeo, true, true);
      }
    }

    // 3. Upper-floor holed slab, walls, balcony French doors, partitions, furniture, balconies & roof
    if (showFloor2) {
      const upperPoly = getUpperFloorPolygon(design)!;
      const upperEdges = getFootprintEdges(upperPoly);
      const upperBounds = computeFootprintBounds(upperPoly);
      const upperProxy = { ...design, widthM: upperBounds.widthM, depthM: upperBounds.depthM, footprint: upperPoly };
      const upperRects = getUpperFloorSolidRects(design);
      const ceilMat2 = makeStd('#f8f3ea', 0.94, 0, { emissive: '#f4ead8', emissiveIntensity: 0.15 });
      trackMat.push(ceilMat2);

      // Exact holed upper slab matching Rapier colliders (stairwell opening completely clear!)
      for (const ur of upperRects) {
        const w = ur.x1 - ur.x0;
        const d = ur.z1 - ur.z0;
        const cx = (ur.x0 + ur.x1) * 0.5;
        const cz = (ur.z0 + ur.z1) * 0.5;
        addBox(houseGroup, w, HOUSE_LIMITS.upperFloorSlabThicknessM - 0.04, d, cx, upperY - HOUSE_LIMITS.upperFloorSlabThicknessM * 0.5 - 0.02, cz, ceilMat2, trackGeo, true, true);
        const upperFloorTile = addBox(houseGroup, w, 0.04, d, cx, upperY - 0.02, cz, floorMat, trackGeo, false, true);
        upperFloorTile.userData = { ...upperFloorTile.userData, isFloor: true, floorLevel: 2 };
      }

      // Upper exterior walls (windows + balcony French doors!)
      const uByEdge = new Map<number, WallOpening[]>();
      const registerUOp = (o: WallOpening) => {
        const res = resolveOpeningOnFootprint(upperProxy, o);
        if (!res.onEdge) return;
        const list = uByEdge.get(res.edge.index) ?? [];
        list.push(o);
        uByEdge.set(res.edge.index, list);
      };
      for (const w of design.upperFloor.windows) registerUOp(w);
      for (const balc of design.balconies ?? []) {
        const bg = getBalconyGeometry(design, balc);
        if (bg) registerUOp(bg.door);
      }

      const upperDesignShell: HouseDesign = {
        ...upperProxy,
        wallHeightM: design.upperFloor.wallHeightM,
      };
      for (const edge of upperEdges) {
        const concaveStart = isConcaveCorner(upperPoly, edge.index);
        const concaveEnd = isConcaveCorner(upperPoly, (edge.index + 1) % upperPoly.length);
        const leaf = buildExteriorEdgeWithOpenings(
          upperGroup,
          edge,
          concaveStart,
          concaveEnd,
          upperDesignShell,
          uByEdge.get(edge.index) ?? [],
          extMat,
          intMat,
          trimMat,
          glassMat,
          doorWoodMat,
          stoneMat,
          brassMat,
          shutterMat,
          trackGeo,
          trackMat,
          [],
          roofMat,
          opts.selectedItemId,
          opts.conflictItemIds,
          'uext',
          2,
          getIntFaceMat,
        );
        // Keep balcony doors swung gently open so players immediately see out onto the balcony!
        if (leaf) leaf.rotation.y = Math.PI * 0.44;
      }

      // Upper interior walls (split per face, same as 1F)
      for (const w of design.upperFloor.interiorWalls) {
        buildInteriorPartitionWall(upperGroup, w, design.upperFloor.wallHeightM, 'uint', 2);
      }

      // Upper furniture
      const floor2ById = new Map(design.upperFloor.furniture.map((it) => [it.id, it]));
      for (const item of design.upperFloor.furniture) {
        const host = item.parentId ? floor2ById.get(item.parentId) : undefined;
        const fg = buildFurnitureMesh(item, trackGeo, trackMat, { floor: 2, host });
        upperGroup.add(fg);
        const isSel = opts.selectedItemId === item.id;
        const isConf = opts.conflictItemIds?.has(item.id) ?? false;
        if (isSel || isConf) {
          const def = FURNITURE_DEFS[item.defId];
          const hm = new THREE.MeshBasicNodeMaterial({
            color: isConf ? 0xe04f45 : 0x2c9e82,
            transparent: true,
            opacity: isConf ? 0.36 : 0.28,
            depthWrite: false,
          });
          trackMat.push(hm);
          const pose = host ? resolvePropWorldPose(item, host) : { x: item.x, y: 0, z: item.z, rotDeg: item.rotDeg };
          const isProp = Boolean(def.surfaceProp);
          const halo = addBox(
            upperGroup,
            def.widthM + (isProp ? 0.05 : 0.14),
            isProp ? 0.02 : 0.035,
            def.depthM + (isProp ? 0.05 : 0.14),
            pose.x,
            pose.y + (isProp ? 0.012 : 0.022),
            pose.z,
            hm,
            trackGeo,
            false,
            false,
          );
          halo.rotation.y = (pose.rotDeg * Math.PI) / 180;
        }
      }

      houseGroup.add(upperGroup);

      // Balconies with continuous railings & credible ground supports
      for (const balc of design.balconies ?? []) {
        buildBalconyMesh(houseGroup, balc, upperY);
      }

      // Upper roof sitting atop floor 2
      const upperRoof = buildRoof(upperDesignShell, roofMat, trimMat, roofMode, trackGeo, trackMat);
      if (upperRoof) upperGroup.add(upperRoof);
    }
  } else {
    // Classic single-story house roof (unchanged!)
    const roof = buildRoof(design, roofMat, trimMat, roofMode, trackGeo, trackMat);
    if (roof) houseGroup.add(roof);
  }

  return {
    group: root,
    setDoorOpen: (openAmount: number) => {
      if (!doorLeafRef) return;
      const t = Math.max(0, Math.min(1, openAmount));
      // Local +Z points outward, so positive Y rotation swings +X (right edge) inward into -Z room!
      doorLeafRef.rotation.y = t * (Math.PI * 0.46);
    },
    applyControls: (lightsOn, open) => {
      houseGroup.traverse(obj => {
        if (obj.userData.lamp) (obj as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.emissiveIntensity = lightsOn ? 0.9 : 0;
        if (obj.userData.windowId) {
          let parent = obj.parent;
          while (parent && parent !== upperGroup && parent !== houseGroup) parent = parent.parent;
          obj.rotation.y = open.includes(`${parent === upperGroup ? 2 : 1}:${obj.userData.windowId}`) ? 1.18 : 0;
        }
      });
    },
    setInteriorLightsActive: (active: boolean) => {
      if (active) mountInteriorLights();
      else unmountInteriorLights();
    },
    getInteriorLightsCount: () => activeLights.length,
    dispose: () => {
      unmountInteriorLights();
      for (const g of trackGeo) g.dispose();
      for (const m of trackMat) m.dispose();
    },
  };
}

/**
 * Simple circle-vs-wall/furniture collision in local house coordinates so first-person
 * eye-level preview inside the house matches the exact 2D plan and 3D geometry.
 */
export function resolveHouseLocalCollision(
  design: HouseDesign,
  nx: number,
  nz: number,
  radius = 0.28,
): { x: number; z: number } {
  const poly = getHouseFootprint(design);
  const bounds = computeFootprintBounds(poly);
  const padExt = HOUSE_LIMITS.exteriorWallThicknessM + radius;
  let x = Math.max(bounds.minX + padExt, Math.min(bounds.maxX - padExt, nx));
  let z = Math.max(bounds.minZ + padExt, Math.min(bounds.maxZ - padExt, nz));

  // Keep player smoothly inside orthogonal polygon wings (prevents slipping into concave courtyard walls)
  if (!isPointInFootprint(poly, x, z, padExt * 0.85) || distToFootprintBoundary(poly, x, z) < padExt * 0.85) {
    const edges = getFootprintEdges(poly);
    for (const e of edges) {
      const dx = e.x2 - e.x1;
      const dz = e.z2 - e.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - e.x1) * dx + (z - e.z1) * dz) / len2));
      const cx = e.x1 + t * dx;
      const cz = e.z1 + t * dz;
      const dist = Math.hypot(x - cx, z - cz);
      const signedIn = (x - cx) * e.inNx + (z - cz) * e.inNz;
      if (dist < padExt * 0.9 && signedIn < padExt * 0.9 && Math.abs((x - cx) * (dx / Math.sqrt(len2)) + (z - cz) * (dz / Math.sqrt(len2))) < 0.05) {
        const push = padExt * 0.9 - signedIn;
        x += e.inNx * push;
        z += e.inNz * push;
      }
    }
  }

  // Push out of interior partition solid segments (doorways remain open!)
  const pad = HOUSE_LIMITS.interiorWallThicknessM * 0.5 + radius;
  for (const w of design.interiorWalls) {
    for (const s of getInteriorWallSolidSegments(w)) {
      const dx = s.x2 - s.x1;
      const dz = s.z2 - s.z1;
      const len2 = dx * dx + dz * dz;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (z - s.z1) * dz) / len2));
      const cx = s.x1 + t * dx;
      const cz = s.z1 + t * dz;
      const vx = x - cx;
      const vz = z - cz;
      const dist = Math.hypot(vx, vz);
      if (dist < pad && dist > 1e-4) {
        const push = pad - dist;
        x += (vx / dist) * push;
        z += (vz / dist) * push;
      }
    }
  }

  // Softly push out of solid furniture OBBs
  for (const item of design.furniture) {
    const def = FURNITURE_DEFS[item.defId];
    if (def.walkable || def.wallMounted) continue;
    const r = getFurnitureOrientedRect(item);
    const c = Math.cos(-r.rotRad);
    const s = Math.sin(-r.rotRad);
    const dx = x - r.cx;
    const dz = z - r.cz;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const ex = r.hx + radius * 0.72;
    const ez = r.hz + radius * 0.72;
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      const px = ex - Math.abs(lx);
      const pz = ez - Math.abs(lz);
      let nlx = lx;
      let nlz = lz;
      if (px < pz) nlx = lx >= 0 ? ex : -ex;
      else nlz = lz >= 0 ? ez : -ez;
      const ic = Math.cos(r.rotRad);
      const is = Math.sin(r.rotRad);
      x = r.cx + nlx * ic - nlz * is;
      z = r.cz + nlx * is + nlz * ic;
    }
  }

  return { x, z };
}
