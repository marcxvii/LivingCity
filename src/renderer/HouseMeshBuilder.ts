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
} from '../content/furniture';
import { HOUSE_LIMITS, type FurnitureItem, type HouseDesign, type WallOpening, type WallSide } from '../house/houseTypes';
import { getFurnitureOrientedRect, getInteriorWallSolidSegments, getOpeningWorldPos } from '../house/houseValidation';

export type RoofDisplayMode = 'show' | 'cutaway' | 'hide';

export interface HouseBuildOptions {
  roofMode?: RoofDisplayMode;
  showYardBase?: boolean;
  isEditor?: boolean;
  selectedItemId?: string | null;
  conflictItemIds?: ReadonlySet<string>;
  entranceClear?: boolean;
  showEntryZone?: boolean;
}

export interface BuiltHouseHandle {
  group: THREE.Group;
  /** Open/close the front door leaf (0 = closed, 1 = open inward ~80°). */
  setDoorOpen: (openAmount: number) => void;
  /** Lazily mount or dispose warm interior point lights (saves GPU/memory when far away). */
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

function buildExteriorWallWithOpenings(
  parent: THREE.Group,
  wall: WallSide,
  design: HouseDesign,
  openings: WallOpening[],
  extMat: THREE.Material,
  intMat: THREE.Material,
  trimMat: THREE.Material,
  glassMat: THREE.Material,
  doorWoodMat: THREE.Material,
  brassMat: THREE.Material,
  shutterMat: THREE.Material,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
): THREE.Group | null {
  const wallLen = wall === 'north' || wall === 'south' ? design.widthM : design.depthM;
  let capturedDoorLeaf: THREE.Group | null = null;
  const h = design.wallHeightM;
  const t = HOUSE_LIMITS.exteriorWallThicknessM;
  const halfT = t * 0.5;
  const halfW = design.widthM * 0.5;
  const halfD = design.depthM * 0.5;

  const wg = new THREE.Group();
  switch (wall) {
    case 'south':
      wg.position.set(0, 0, halfD - halfT);
      break;
    case 'north':
      wg.position.set(0, 0, -halfD + halfT);
      wg.rotation.y = Math.PI;
      break;
    case 'east':
      wg.position.set(halfW - halfT, 0, 0);
      wg.rotation.y = Math.PI * 0.5;
      break;
    case 'west':
      wg.position.set(-halfW + halfT, 0, 0);
      wg.rotation.y = -Math.PI * 0.5;
      break;
  }

  // Convert global wall offset into local X axis of wg (+Z points OUTWARD!)
  const toLocalX = (o: WallOpening) => {
    if (wall === 'south') return o.offsetM;
    if (wall === 'north') return -o.offsetM;
    if (wall === 'east') return -o.offsetM;
    return o.offsetM;
  };

  const sorted = openings
    .map((o) => {
      const lx = toLocalX(o);
      const minX = Math.max(-wallLen * 0.5 + 0.12, lx - o.widthM * 0.5);
      const maxX = Math.min(wallLen * 0.5 - 0.12, lx + o.widthM * 0.5);
      return { o, lx, minX, maxX };
    })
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
    // Interior half (-Z inward)
    addBox(wg, sw, sh, halfT, cx, cy, -halfT * 0.5, intMat, trackGeo, false, true);
  };

  let cursor = -wallLen * 0.5;
  for (const s of sorted) {
    if (s.minX > cursor + 0.02) {
      addWallSeg(cursor, s.minX, 0, h);
    }
    const sill = Math.max(0, s.o.sillM);
    const top = Math.min(h - 0.12, sill + s.o.heightM);
    // Below opening (for windows)
    if (sill > 0.02) addWallSeg(s.minX, s.maxX, 0, sill);
    // Above opening (lintel)
    if (h > top + 0.02) addWallSeg(s.minX, s.maxX, top, h);

    const ow = s.maxX - s.minX;
    const oh = top - sill;
    const ox = (s.minX + s.maxX) * 0.5;
    const oy = (sill + top) * 0.5;

    // Frame trim
    const ft = 0.07;
    addBox(wg, ow + 0.08, ft, t + 0.04, ox, top - ft * 0.35, 0, trimMat, trackGeo);
    addBox(wg, ft, oh, t + 0.04, s.minX + ft * 0.35, oy, 0, trimMat, trackGeo);
    addBox(wg, ft, oh, t + 0.04, s.maxX - ft * 0.35, oy, 0, trimMat, trackGeo);

    if (s.o.kind === 'window') {
      // Window sill projecting slightly outward
      addBox(wg, ow + 0.18, 0.07, t + 0.14, ox, sill + 0.02, 0.04, trimMat, trackGeo);
      // Cross mullions
      addBox(wg, 0.04, oh - 0.08, 0.05, ox, oy, 0, trimMat, trackGeo, false);
      addBox(wg, ow - 0.08, 0.04, 0.05, ox, oy, 0, trimMat, trackGeo, false);
      // Subtle translucent glass pane (see right out to the city!)
      addBox(wg, ow - 0.1, oh - 0.1, 0.02, ox, oy, 0, glassMat, trackGeo, false, false);
      // Exterior wooden shutters on wider windows
      if (ow >= 1.1) {
        addBox(wg, 0.28, oh, 0.04, s.minX - 0.18, oy, halfT + 0.02, shutterMat, trackGeo);
        addBox(wg, 0.28, oh, 0.04, s.maxX + 0.18, oy, halfT + 0.02, shutterMat, trackGeo);
      }
    } else {
      // Front door leaf pivoted at left jamb so `setDoorOpen(0..1)` swings cleanly inward!
      const doorLeaf = new THREE.Group();
      doorLeaf.position.set(s.minX + 0.05, sill, 0);
      doorLeaf.rotation.y = 0.0;
      capturedDoorLeaf = doorLeaf;
      const leafGeo = new THREE.BoxGeometry(ow - 0.1, oh - 0.05, 0.06);
      trackGeo.push(leafGeo);
      const leafMesh = new THREE.Mesh(leafGeo, doorWoodMat);
      leafMesh.position.set((ow - 0.1) * 0.5, (oh - 0.05) * 0.5, 0);
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      doorLeaf.add(leafMesh);
      // Brass handles on both sides
      const knobGeo = new THREE.SphereGeometry(0.04, 8, 8);
      trackGeo.push(knobGeo);
      const kOut = new THREE.Mesh(knobGeo, brassMat);
      kOut.position.set(ow - 0.22, 0.98, 0.06);
      doorLeaf.add(kOut);
      const kIn = new THREE.Mesh(knobGeo, brassMat);
      kIn.position.set(ow - 0.22, 0.98, -0.06);
      doorLeaf.add(kIn);
      // Small glazed transom window on top of front door
      const winGeo = new THREE.BoxGeometry(ow * 0.55, 0.42, 0.075);
      trackGeo.push(winGeo);
      const winMesh = new THREE.Mesh(winGeo, glassMat);
      winMesh.position.set((ow - 0.1) * 0.5, oh - 0.48, 0);
      doorLeaf.add(winMesh);
      wg.add(doorLeaf);

      // Cute stone stoop + porch canopy outside front door
      addBox(wg, ow + 0.65, 0.14, 0.95, ox, -0.06, halfT + 0.46, trimMat, trackGeo, false, true);
      addBox(wg, ow + 0.85, 0.12, 0.82, ox, top + 0.16, halfT + 0.36, shutterMat, trackGeo, true, false);
      // Porch light warm globe
      const lampMat = makeStd('#fff2cc', 0.3, 0, { emissive: '#ffcf78', emissiveIntensity: 1.1 });
      trackMat.push(lampMat);
      const globeGeo = new THREE.SphereGeometry(0.09, 10, 10);
      trackGeo.push(globeGeo);
      const globe = new THREE.Mesh(globeGeo, lampMat);
      globe.position.set(s.maxX + 0.22, top - 0.3, halfT + 0.14);
      wg.add(globe);
    }

    cursor = s.maxX;
  }

  if (cursor < wallLen * 0.5 - 0.02) {
    addWallSeg(cursor, wallLen * 0.5, 0, h);
  }

  // Interior baseboard along wall floor edge
  addBox(wg, wallLen - 0.06, 0.12, 0.04, 0, 0.06, -halfT - 0.015, trimMat, trackGeo, false, true);
  parent.add(wg);
  return capturedDoorLeaf;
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
    ? makeStd((roofMat as THREE.MeshStandardNodeMaterial).color.getHex(), 0.7, 0, { transparent: true, opacity: 0.24 })
    : roofMat;
  if (isCutaway) trackMat.push(mat);

  const w = design.widthM;
  const d = design.depthM;
  const h = design.wallHeightM;
  const ov = 0.42; // overhang
  const hw = w * 0.5 + ov;
  const hd = d * 0.5 + ov;

  if (design.roofStyle === 'flat') {
    addBox(group, w + 0.45, 0.22, d + 0.45, 0, h + 0.11, 0, trimMat, trackGeo, !isCutaway, true);
    // Parapet rim
    addBox(group, w + 0.45, 0.32, 0.18, 0, h + 0.36, d * 0.5 + 0.13, mat, trackGeo, !isCutaway);
    addBox(group, w + 0.45, 0.32, 0.18, 0, h + 0.36, -d * 0.5 - 0.13, mat, trackGeo, !isCutaway);
    addBox(group, 0.18, 0.32, d + 0.45, w * 0.5 + 0.13, h + 0.36, 0, mat, trackGeo, !isCutaway);
    addBox(group, 0.18, 0.32, d + 0.45, -w * 0.5 - 0.13, h + 0.36, 0, mat, trackGeo, !isCutaway);
  } else if (design.roofStyle === 'gable') {
    const ridgeH = Math.min(2.6, Math.max(1.5, Math.min(w, d) * 0.34));
    const ridgeAlongX = w >= d;
    if (ridgeAlongX) {
      const slopeLen = Math.hypot(hd, ridgeH);
      const slopeAngle = Math.atan2(ridgeH, hd);
      const p1 = addBox(group, hw * 2, 0.18, slopeLen + 0.1, 0, h + ridgeH * 0.5, hd * 0.5, mat, trackGeo, !isCutaway);
      p1.rotation.x = slopeAngle;
      const p2 = addBox(group, hw * 2, 0.18, slopeLen + 0.1, 0, h + ridgeH * 0.5, -hd * 0.5, mat, trackGeo, !isCutaway);
      p2.rotation.x = -slopeAngle;
      addBox(group, hw * 2 + 0.08, 0.18, 0.2, 0, h + ridgeH + 0.06, 0, trimMat, trackGeo, !isCutaway);
      // Gable triangular end walls
      const shape = new THREE.Shape();
      shape.moveTo(-d * 0.5, 0);
      shape.lineTo(d * 0.5, 0);
      shape.lineTo(0, ridgeH);
      shape.closePath();
      const gGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
      gGeo.rotateY(Math.PI * 0.5);
      gGeo.translate(-w * 0.5, h, 0);
      trackGeo.push(gGeo);
      const extColor = getSwatchById(EXTERIOR_WALL_MATERIALS, design.exteriorWallMat).color;
      const gMat = isCutaway
        ? makeStd(extColor, 0.85, 0, { transparent: true, opacity: 0.2 })
        : makeStd(extColor, 0.85, 0);
      trackMat.push(gMat);
      const gableMesh = new THREE.Mesh(gGeo, gMat);
      gableMesh.castShadow = !isCutaway;
      gableMesh.receiveShadow = true;
      group.add(gableMesh);
    } else {
      const slopeLen = Math.hypot(hw, ridgeH);
      const slopeAngle = Math.atan2(ridgeH, hw);
      const p1 = addBox(group, slopeLen + 0.1, 0.18, hd * 2, hw * 0.5, h + ridgeH * 0.5, 0, mat, trackGeo, !isCutaway);
      p1.rotation.z = -slopeAngle;
      const p2 = addBox(group, slopeLen + 0.1, 0.18, hd * 2, -hw * 0.5, h + ridgeH * 0.5, 0, mat, trackGeo, !isCutaway);
      p2.rotation.z = slopeAngle;
      addBox(group, 0.2, 0.18, hd * 2 + 0.08, 0, h + ridgeH + 0.06, 0, trimMat, trackGeo, !isCutaway);
      const shape = new THREE.Shape();
      shape.moveTo(-w * 0.5, 0);
      shape.lineTo(w * 0.5, 0);
      shape.lineTo(0, ridgeH);
      shape.closePath();
      const gGeo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
      gGeo.translate(0, h, -d * 0.5);
      trackGeo.push(gGeo);
      const extColor = getSwatchById(EXTERIOR_WALL_MATERIALS, design.exteriorWallMat).color;
      const gMat = isCutaway
        ? makeStd(extColor, 0.85, 0, { transparent: true, opacity: 0.2 })
        : makeStd(extColor, 0.85, 0);
      trackMat.push(gMat);
      const gableMesh = new THREE.Mesh(gGeo, gMat);
      gableMesh.castShadow = !isCutaway;
      gableMesh.receiveShadow = true;
      group.add(gableMesh);
    }
  } else if (design.roofStyle === 'hip') {
    const ridgeH = Math.min(2.5, Math.max(1.5, Math.min(w, d) * 0.34));
    const pyGeo = new THREE.ConeGeometry(1, ridgeH, 4);
    pyGeo.rotateY(Math.PI * 0.25);
    pyGeo.scale(hw * Math.SQRT2, 1, hd * Math.SQRT2);
    pyGeo.translate(0, h + ridgeH * 0.5, 0);
    trackGeo.push(pyGeo);
    const hipMesh = new THREE.Mesh(pyGeo, mat);
    hipMesh.castShadow = !isCutaway;
    hipMesh.receiveShadow = true;
    group.add(hipMesh);
  } else {
    // Mansard classical double-slope roof
    const skirtH = 1.25;
    const mGeo = new THREE.CylinderGeometry(Math.max(hw, hd) * 0.78, Math.max(hw, hd), skirtH, 4);
    mGeo.rotateY(Math.PI * 0.25);
    const sx = (hw * Math.SQRT2) / Math.max(hw, hd);
    const sz = (hd * Math.SQRT2) / Math.max(hw, hd);
    mGeo.scale(sx, 1, sz);
    mGeo.translate(0, h + skirtH * 0.5, 0);
    trackGeo.push(mGeo);
    const mMesh = new THREE.Mesh(mGeo, mat);
    mMesh.castShadow = !isCutaway;
    group.add(mMesh);
    addBox(group, w * 0.78 + 0.25, 0.16, d * 0.78 + 0.25, 0, h + skirtH + 0.08, 0, trimMat, trackGeo, !isCutaway);
  }

  // Cute stone chimney (non-flat)
  if (!isCutaway && design.roofStyle !== 'flat') {
    const chimMat = makeStd('#b57762', 0.88, 0);
    trackMat.push(chimMat);
    addBox(group, 0.62, 1.8, 0.62, w * 0.26, h + 1.55, -d * 0.2, chimMat, trackGeo);
    addBox(group, 0.78, 0.14, 0.78, w * 0.26, h + 2.48, -d * 0.2, trimMat, trackGeo);
  }

  // Subtle warm interior ceiling visible from eye-level preview (gentle bounce to avoid dark rim)
  if (!isCutaway) {
    const ceilMat = makeStd('#f8f3ea', 0.94, 0, { emissive: '#f4ead8', emissiveIntensity: 0.16 });
    trackMat.push(ceilMat);
    const cGeo = new THREE.PlaneGeometry(w - 0.1, d - 0.1);
    cGeo.rotateX(Math.PI * 0.5);
    trackGeo.push(cGeo);
    const cMesh = new THREE.Mesh(cGeo, ceilMat);
    cMesh.position.y = h - 0.01;
    group.add(cMesh);
  }

  return group;
}

function buildFurnitureMesh(
  item: FurnitureItem,
  trackGeo: THREE.BufferGeometry[],
  trackMat: THREE.Material[],
): THREE.Group {
  const def = FURNITURE_DEFS[item.defId];
  const g = new THREE.Group();
  const primary = makeStd(item.colorOverride ?? def.primaryColor, 0.68, 0.04);
  const accent = makeStd(def.accentColor, 0.62, 0.08);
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
      // Mattress
      addBox(g, w - 0.12, 0.24, d - 0.18, 0, 0.38, 0.04, primary, trackGeo);
      // Folded quilt blanket
      addBox(g, w - 0.08, 0.26, d * 0.62, 0, 0.4, d * 0.16, accent, trackGeo);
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
    case 'painting': {
      addBox(g, w, h, 0.05, 0, 1.55, 0, primary, trackGeo, false);
      addBox(g, w - 0.12, h - 0.12, 0.06, 0, 1.55, 0.008, accent, trackGeo, false);
      const sunMat = makeStd('#f4d28b', 0.6, 0);
      trackMat.push(sunMat);
      addBox(g, 0.22, 0.22, 0.07, w * 0.18, 1.65, 0.01, sunMat, trackGeo, false);
      break;
    }
  }

  g.position.set(item.x, 0, item.z);
  g.rotation.y = (item.rotDeg * Math.PI) / 180;
  g.traverse((o) => {
    o.userData = { ...o.userData, furnitureId: item.id };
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

  const extMat = makeStd(extSwatch.color, extSwatch.roughness, 0.02);
  const intMat = makeStd(intSwatch.color, intSwatch.roughness, 0.02);
  const roofMat = makeStd(roofSwatch.color, roofSwatch.roughness, 0.05);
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

  // Subtle green yard pad with stone edging for city placement harmony
  if (showYardBase) {
    const yardW = Math.max(design.widthM + 3.2, 13.6);
    const yardD = Math.max(design.depthM + 3.2, 13.6);
    const lawnMat = makeStd('#8bb46f', 0.94, 0);
    trackMat.push(lawnMat);
    addBox(root, Math.min(15.2, yardW), 0.05, Math.min(15.2, yardD), 0, 0.025, 0, lawnMat, trackGeo, false, true);

    // Stepping stone path leading from front door straight outward
    const fp = getOpeningWorldPos(design, design.frontDoor);
    for (let i = 1; i <= 2; i++) {
      const sx = fp.x - fp.nx * (0.95 + i * 1.15);
      const sz = fp.z - fp.nz * (0.95 + i * 1.15);
      if (Math.abs(sx) < 7.2 && Math.abs(sz) < 7.2) {
        addBox(root, 0.9, 0.07, 0.62, sx, 0.035, sz, stoneMat, trackGeo, false, true);
      }
    }

    // Two tiny sunlit corner garden shrubs
    const bushMat = makeStd('#669454', 0.88, 0);
    trackMat.push(bushMat);
    for (const [bx, bz] of [
      [-design.widthM * 0.5 - 1.1, design.depthM * 0.5 + 0.5],
      [design.widthM * 0.5 + 1.1, design.depthM * 0.5 + 0.5],
      [-design.widthM * 0.5 - 1.0, -design.depthM * 0.5 - 0.8],
      [design.widthM * 0.5 + 1.0, -design.depthM * 0.5 - 0.8],
    ] as Array<[number, number]>) {
      if (Math.abs(bx) > 7.2 || Math.abs(bz) > 7.2) continue;
      const bGeo = new THREE.DodecahedronGeometry(0.68, 0);
      trackGeo.push(bGeo);
      const bm = new THREE.Mesh(bGeo, bushMat);
      bm.position.set(bx, 0.55, bz);
      bm.castShadow = true;
      bm.receiveShadow = true;
      root.add(bm);
    }
  }

  // Interior root sits on top of foundation slab (Y = slabH)
  const houseGroup = new THREE.Group();
  houseGroup.position.y = slabH;
  root.add(houseGroup);

  // Raised stone foundation plinth
  addBox(houseGroup, design.widthM + 0.24, slabH, design.depthM + 0.24, 0, -slabH * 0.5, 0, stoneMat, trackGeo, true, true);
  // Finished interior floor
  addBox(houseGroup, design.widthM - 0.16, 0.04, design.depthM - 0.16, 0, -0.015, 0, floorMat, trackGeo, false, true);

  // Exterior walls with real cut-out front door & windows
  const byWall: Record<WallSide, WallOpening[]> = { north: [], south: [], east: [], west: [] };
  byWall[design.frontDoor.wall].push(design.frontDoor);
  for (const win of design.windows) byWall[win.wall].push(win);
  let doorLeafRef: THREE.Group | null = null;
  for (const side of ['south', 'north', 'east', 'west'] as WallSide[]) {
    const leaf = buildExteriorWallWithOpenings(
      houseGroup,
      side,
      design,
      byWall[side],
      extMat,
      intMat,
      trimMat,
      glassMat,
      doorWoodMat,
      brassMat,
      shutterMat,
      trackGeo,
      trackMat,
    );
    if (leaf) doorLeafRef = leaf;
  }

  // Interior partition walls with true walk-through doorways!
  const iwT = HOUSE_LIMITS.interiorWallThicknessM;
  for (const w of design.interiorWalls) {
    const segs = getInteriorWallSolidSegments(w);
    const isConflict = opts.conflictItemIds?.has(w.id) ?? false;
    const wm = isConflict ? makeStd('#e0574d', 0.72, 0) : intMat;
    if (isConflict) trackMat.push(wm);
    for (const s of segs) {
      const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1);
      if (len < 0.04) continue;
      const cx = (s.x1 + s.x2) * 0.5;
      const cz = (s.z1 + s.z2) * 0.5;
      const angle = Math.atan2(s.z2 - s.z1, s.x2 - s.x1);
      const wallMesh = addBox(houseGroup, len, design.wallHeightM, iwT, cx, design.wallHeightM * 0.5, cz, wm, trackGeo, true, true);
      wallMesh.rotation.y = -angle;
      const bb = addBox(houseGroup, len, 0.12, iwT + 0.03, cx, 0.06, cz, trimMat, trackGeo, false, true);
      bb.rotation.y = -angle;
    }
    // Lintel above interior doorway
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
        const lintelH = Math.max(0.18, design.wallHeightM - 2.12);
        const lintel = addBox(houseGroup, dw + 0.08, lintelH, iwT, dcx, 2.12 + lintelH * 0.5, dcz, wm, trackGeo, true, true);
        lintel.rotation.y = -angle;
      }
    }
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
  for (const item of design.furniture) {
    const fg = buildFurnitureMesh(item, trackGeo, trackMat);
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
      const halo = addBox(
        houseGroup,
        def.widthM + 0.14,
        0.035,
        def.depthM + 0.14,
        item.x,
        0.022,
        item.z,
        haloMat,
        trackGeo,
        false,
        false,
      );
      halo.rotation.y = (item.rotDeg * Math.PI) / 180;
    }
  }

  // Soft warm interior lighting: active immediately in editor, lazily mounted/disposed when entering from street!
  // Hang lights lower than the ceiling slab so there is no blown-out hotspot overhead.
  let activeLights: THREE.PointLight[] = [];
  const mountInteriorLights = () => {
    if (activeLights.length > 0) return;
    const warmLight1 = new THREE.PointLight('#ffebd0', 9.5, 18, 1.25);
    warmLight1.position.set(-design.widthM * 0.22, design.wallHeightM - 0.9, -design.depthM * 0.02);
    houseGroup.add(warmLight1);
    const warmLight2 = new THREE.PointLight('#ffe5c2', 8.5, 16, 1.25);
    warmLight2.position.set(design.widthM * 0.26, design.wallHeightM - 0.9, -design.depthM * 0.02);
    houseGroup.add(warmLight2);
    const porchLight = new THREE.PointLight('#ffdca0', 5.5, 9, 1.5);
    const dp = getOpeningWorldPos(design, design.frontDoor);
    porchLight.position.set(dp.x - dp.nx * 0.9, 2.25, dp.z - dp.nz * 0.9);
    houseGroup.add(porchLight);
    activeLights = [warmLight1, warmLight2, porchLight];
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

  // Roof
  const roof = buildRoof(design, roofMat, trimMat, roofMode, trackGeo, trackMat);
  if (roof) houseGroup.add(roof);

  return {
    group: root,
    setDoorOpen: (openAmount: number) => {
      if (!doorLeafRef) return;
      const t = Math.max(0, Math.min(1, openAmount));
      // Local +Z points outward, so positive Y rotation swings +X (right edge) inward into -Z room!
      doorLeafRef.rotation.y = t * (Math.PI * 0.46);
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
  const halfW = design.widthM * 0.5 - HOUSE_LIMITS.exteriorWallThicknessM - radius;
  const halfD = design.depthM * 0.5 - HOUSE_LIMITS.exteriorWallThicknessM - radius;
  let x = Math.max(-halfW, Math.min(halfW, nx));
  let z = Math.max(-halfD, Math.min(halfD, nz));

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
