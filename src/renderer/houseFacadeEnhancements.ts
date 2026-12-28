import * as THREE from 'three/webgpu';
import {
  EXTERIOR_WALL_MATERIALS,
  ROOF_MATERIALS,
  getSwatchById,
  type WallMaterialId,
  type RoofMaterialId,
  type PorchStyle,
  type YardStyle,
} from '../content/furniture';
import { HOUSE_LIMITS, type HouseDesign, type FootprintPoint } from '../house/houseTypes';
import {
  computeFootprintBounds,
  getHouseFootprint,
  isPointInFootprint,
  resolveOpeningOnFootprint,
} from '../house/houseFootprint';
import { computePorchGeometry, type PorchGeometryPlan } from '../house/houseShapes';
import { getOpeningWorldPos } from '../house/houseValidation';
import { buildArchedPorchMesh } from './houseShapeBuilders';

export interface PorchBuildParams {
  parent: THREE.Group;
  porchStyle: PorchStyle;
  ox: number;
  sMinX: number;
  sMaxX: number;
  ow: number;
  top: number;
  halfT: number;
  trimMat: THREE.Material;
  stoneMat: THREE.Material;
  doorWoodMat: THREE.Material;
  shutterMat: THREE.Material;
  brassMat: THREE.Material;
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
  edgeLen?: number;
  doorDistFromMid?: number;
  roofMat?: THREE.Material;
}

export interface YardBuildParams {
  parent: THREE.Group;
  design: HouseDesign;
  yardStyle: YardStyle;
  poly: readonly FootprintPoint[];
  stoneMat: THREE.Material;
  trimMat: THREE.Material;
  doorWoodMat: THREE.Material;
  trackGeo: THREE.BufferGeometry[];
  trackMat: THREE.Material[];
}

const wallTextureCache = new Map<WallMaterialId, THREE.CanvasTexture>();
const roofTextureCache = new Map<RoofMaterialId, THREE.CanvasTexture>();
const utilityTextureCache = new Map<string, THREE.CanvasTexture>();

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shiftedColor(hex: string, lightness: number, saturation = 0): string {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, saturation, lightness);
  return `#${c.getHexString()}`;
}

function createCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is required for house facade textures');
  draw(ctx, canvas.width);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function addSpeckle(
  ctx: CanvasRenderingContext2D,
  size: number,
  count: number,
  seed: number,
  lightAlpha: number,
  darkAlpha: number,
): void {
  const rng = makeRng(seed);
  for (let i = 0; i < count; i++) {
    const light = rng() > 0.48;
    ctx.fillStyle = light
      ? `rgba(255,250,238,${lightAlpha * (0.4 + rng() * 0.6)})`
      : `rgba(77,62,48,${darkAlpha * (0.4 + rng() * 0.6)})`;
    const s = 0.5 + rng() * 1.8;
    ctx.fillRect(rng() * size, rng() * size, s, s);
  }
}

function drawStucco(ctx: CanvasRenderingContext2D, size: number, base: string, seed: number): void {
  const rng = makeRng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 170; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 12 + rng() * 48;
    const h = 2 + rng() * 10;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.18);
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,240,0.035)' : 'rgba(105,88,67,0.026)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }
  addSpeckle(ctx, size, 4200, seed + 19, 0.12, 0.075);
  const weather = ctx.createLinearGradient(0, 0, 0, size);
  weather.addColorStop(0, 'rgba(255,250,238,0.025)');
  weather.addColorStop(0.72, 'rgba(255,250,238,0)');
  weather.addColorStop(1, 'rgba(106,89,67,0.055)');
  ctx.fillStyle = weather;
  ctx.fillRect(0, 0, size, size);
}

function drawBrick(ctx: CanvasRenderingContext2D, size: number, base: string): void {
  ctx.fillStyle = '#c7bba8';
  ctx.fillRect(0, 0, size, size);
  const rng = makeRng(4017);
  const rows = 8;
  const brickH = size / rows;
  const brickW = 64;
  const offsets = [0, 7, -5, 11, 2, -9, 5, -3];
  for (let row = 0; row < rows; row++) {
    const y = row * brickH;
    const offset = (row % 2) * (brickW * 0.5) + offsets[row]!;
    for (let col = -1; col < 6; col++) {
      const x = col * brickW + offset;
      const delta = (rng() - 0.5) * 0.13;
      const warm = rng() > 0.66 ? shiftedColor(base, delta + 0.025, 0.025) : shiftedColor(base, delta, -0.01);
      ctx.fillStyle = warm;
      ctx.fillRect(x + 2, y + 2, brickW - 4, brickH - 4);
      ctx.fillStyle = 'rgba(255,224,197,0.19)';
      ctx.fillRect(x + 3, y + 2.5, brickW - 6, 1.5);
      ctx.fillStyle = 'rgba(84,46,35,0.17)';
      ctx.fillRect(x + 3, y + brickH - 4.5, brickW - 6, 1.8);
      for (let k = 0; k < 5; k++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(255,229,204,0.07)' : 'rgba(80,38,28,0.07)';
        ctx.fillRect(x + 5 + rng() * (brickW - 14), y + 5 + rng() * (brickH - 11), 3 + rng() * 9, 1.2);
      }
    }
  }
  addSpeckle(ctx, size, 1500, 992, 0.09, 0.08);
}

function drawSandstone(ctx: CanvasRenderingContext2D, size: number, base: string): void {
  ctx.fillStyle = '#c4b8a4';
  ctx.fillRect(0, 0, size, size);
  const rng = makeRng(7331);
  const rows = 6;
  const h = size / rows;
  const widths = [92, 118, 76, 104, 84, 128, 96];
  for (let row = 0; row < rows; row++) {
    let x = -((row * 47) % 103);
    let index = row;
    while (x < size) {
      const w = widths[index % widths.length]! * (0.9 + rng() * 0.18);
      const delta = (rng() - 0.5) * 0.095;
      ctx.fillStyle = shiftedColor(base, delta, -0.015);
      ctx.fillRect(x + 2.5, row * h + 2.5, w - 5, h - 5);
      ctx.fillStyle = 'rgba(255,251,234,0.2)';
      ctx.fillRect(x + 4, row * h + 3, w - 8, 2);
      ctx.fillStyle = 'rgba(103,89,72,0.15)';
      ctx.fillRect(x + 4, (row + 1) * h - 5, w - 8, 2);
      for (let s = 0; s < 9; s++) {
        ctx.fillStyle = rng() > 0.45 ? 'rgba(255,250,232,0.08)' : 'rgba(99,84,66,0.06)';
        ctx.fillRect(x + 7 + rng() * Math.max(4, w - 22), row * h + 7 + rng() * (h - 16), 4 + rng() * 14, 1.5);
      }
      x += w;
      index++;
    }
  }
  addSpeckle(ctx, size, 2100, 51, 0.11, 0.065);
}

function drawClapboard(ctx: CanvasRenderingContext2D, size: number, base: string): void {
  const rng = makeRng(2029);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  const boardH = 16;
  for (let y = 0; y < size; y += boardH) {
    const delta = (rng() - 0.5) * 0.035;
    ctx.fillStyle = shiftedColor(base, delta, 0);
    ctx.fillRect(0, y, size, boardH - 2);
    const gradient = ctx.createLinearGradient(0, y, 0, y + boardH);
    gradient.addColorStop(0, 'rgba(255,255,250,0.16)');
    gradient.addColorStop(0.65, 'rgba(255,255,250,0)');
    gradient.addColorStop(1, 'rgba(92,79,62,0.14)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, y, size, boardH - 1);
    ctx.fillStyle = 'rgba(91,77,60,0.2)';
    ctx.fillRect(0, y + boardH - 2, size, 2);
    ctx.fillStyle = 'rgba(255,255,248,0.2)';
    ctx.fillRect(0, y + 1, size, 1);
    for (let g = 0; g < 12; g++) {
      ctx.fillStyle = 'rgba(105,90,70,0.035)';
      ctx.fillRect(rng() * size, y + 3 + rng() * 8, 8 + rng() * 30, 0.8);
    }
  }
  addSpeckle(ctx, size, 1200, 303, 0.06, 0.035);
}

export function getExteriorWallTexture(matId: WallMaterialId): THREE.CanvasTexture {
  const cached = wallTextureCache.get(matId);
  if (cached) return cached;
  const swatch = getSwatchById(EXTERIOR_WALL_MATERIALS, matId);
  let tex: THREE.CanvasTexture;
  if (matId === 'brick_warm') {
    tex = createCanvasTexture((ctx, size) => drawBrick(ctx, size, swatch.color), 2.2, 1.4);
  } else if (matId === 'stone_sand') {
    tex = createCanvasTexture((ctx, size) => drawSandstone(ctx, size, swatch.color), 2.2, 1.4);
  } else if (matId === 'timber_white') {
    tex = createCanvasTexture((ctx, size) => drawClapboard(ctx, size, swatch.color), 2.2, 1.4);
  } else {
    tex = createCanvasTexture((ctx, size) => drawStucco(ctx, size, swatch.color, matId === 'stucco_sage' ? 88 : 42), 2.2, 1.4);
  }
  wallTextureCache.set(matId, tex);
  return tex;
}

function drawTerracottaRoof(ctx: CanvasRenderingContext2D, size: number, base: string): void {
  const rng = makeRng(812);
  ctx.fillStyle = shiftedColor(base, -0.14);
  ctx.fillRect(0, 0, size, size);
  const tileW = 32;
  const tileH = 64;
  for (let row = -1; row < 5; row++) {
    const y = row * tileH;
    const shift = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 10; col++) {
      const x = col * tileW + shift;
      const c = shiftedColor(base, (rng() - 0.5) * 0.14, (rng() - 0.5) * 0.03);
      const grad = ctx.createLinearGradient(x, 0, x + tileW, 0);
      grad.addColorStop(0, shiftedColor(c, -0.1));
      grad.addColorStop(0.25, shiftedColor(c, -0.015));
      grad.addColorStop(0.46, shiftedColor(c, 0.095));
      grad.addColorStop(0.68, shiftedColor(c, 0.025));
      grad.addColorStop(1, shiftedColor(c, -0.11));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 4);
      ctx.lineTo(x + tileW - 1, y + 4);
      ctx.lineTo(x + tileW - 3, y + tileH);
      ctx.quadraticCurveTo(x + tileW * 0.5, y + tileH + 8, x + 3, y + tileH);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(78,37,27,0.17)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x + 2, y + tileH - 1);
      ctx.quadraticCurveTo(x + tileW * 0.5, y + tileH + 6, x + tileW - 2, y + tileH - 1);
      ctx.stroke();
    }
  }
  addSpeckle(ctx, size, 1200, 89, 0.07, 0.07);
}

function drawScaleRoof(
  ctx: CanvasRenderingContext2D,
  size: number,
  base: string,
  seed: number,
  wood: boolean,
): void {
  const rng = makeRng(seed);
  ctx.fillStyle = shiftedColor(base, -0.15);
  ctx.fillRect(0, 0, size, size);
  const w = wood ? 32 : 32;
  const h = wood ? 52 : 42;
  const rows = Math.ceil(size / (h * 0.68)) + 3;
  for (let row = 0; row < rows; row++) {
    const y = row * h * 0.68 - h * 0.25;
    const shift = row % 2 ? w * 0.5 : 0;
    for (let col = -2; col < 11; col++) {
      const x = col * w + shift + (rng() - 0.5) * (wood ? 2 : 1);
      const shade = (rng() - 0.5) * (wood ? 0.15 : 0.12);
      ctx.fillStyle = shiftedColor(base, shade, wood ? (rng() - 0.5) * 0.04 : -0.01);
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + w - 1, y);
      ctx.lineTo(x + w - 1.5, y + h * 0.78);
      ctx.quadraticCurveTo(x + w * 0.5, y + h * 1.07, x + 1.5, y + h * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = wood ? 'rgba(70,42,25,0.28)' : 'rgba(27,38,48,0.3)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.strokeStyle = wood ? 'rgba(244,209,161,0.12)' : 'rgba(221,232,238,0.13)';
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 3);
      ctx.lineTo(x + 4, y + h * 0.72);
      ctx.stroke();
      if (wood) {
        for (let g = 0; g < 3; g++) {
          ctx.strokeStyle = 'rgba(65,38,22,0.13)';
          ctx.beginPath();
          const gx = x + 8 + g * 7 + rng() * 2;
          ctx.moveTo(gx, y + 4);
          ctx.bezierCurveTo(gx - 2, y + 18, gx + 2, y + 29, gx, y + h * 0.75);
          ctx.stroke();
        }
      }
    }
  }
  addSpeckle(ctx, size, 1100, seed + 2, 0.055, 0.06);
}

function drawStandingSeam(ctx: CanvasRenderingContext2D, size: number, base: string): void {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 32) {
    const grad = ctx.createLinearGradient(x, 0, x + 32, 0);
    grad.addColorStop(0, shiftedColor(base, -0.075));
    grad.addColorStop(0.16, shiftedColor(base, 0.045));
    grad.addColorStop(0.28, base);
    grad.addColorStop(0.92, shiftedColor(base, 0.015));
    grad.addColorStop(1, shiftedColor(base, -0.09));
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 32, size);
    ctx.fillStyle = 'rgba(235,248,236,0.28)';
    ctx.fillRect(x + 3, 0, 2, size);
    ctx.fillStyle = 'rgba(24,49,43,0.32)';
    ctx.fillRect(x + 1, 0, 2, size);
  }
  addSpeckle(ctx, size, 900, 601, 0.035, 0.035);
}

export function getRoofTexture(matId: RoofMaterialId): THREE.CanvasTexture {
  const cached = roofTextureCache.get(matId);
  if (cached) return cached;
  const swatch = getSwatchById(ROOF_MATERIALS, matId);
  const tex = createCanvasTexture(
    (ctx, size) => {
      if (matId === 'terracotta') drawTerracottaRoof(ctx, size, swatch.color);
      else if (matId === 'slate_blue') drawScaleRoof(ctx, size, swatch.color, 441, false);
      else if (matId === 'cedar_brown') drawScaleRoof(ctx, size, swatch.color, 977, true);
      else drawStandingSeam(ctx, size, swatch.color);
    },
    2.5,
    1.6,
  );
  roofTextureCache.set(matId, tex);
  return tex;
}

function getUtilityTexture(kind: 'awning' | 'pavers' | 'wood'): THREE.CanvasTexture {
  const cached = utilityTextureCache.get(kind);
  if (cached) return cached;
  let tex: THREE.CanvasTexture;
  if (kind === 'awning') {
    tex = createCanvasTexture((ctx, size) => {
      ctx.fillStyle = '#f2ecdc';
      ctx.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 32) {
        ctx.fillStyle = '#88a796';
        ctx.fillRect(x, 0, 16, size);
        ctx.fillStyle = 'rgba(255,255,245,0.16)';
        ctx.fillRect(x + 2, 0, 2, size);
        ctx.fillStyle = 'rgba(52,77,66,0.08)';
        ctx.fillRect(x + 14, 0, 2, size);
      }
      addSpeckle(ctx, size, 1300, 712, 0.045, 0.04);
    }, 2.4, 1);
  } else if (kind === 'pavers') {
    tex = createCanvasTexture((ctx, size) => {
      ctx.fillStyle = '#c4b69f';
      ctx.fillRect(0, 0, size, size);
      const rng = makeRng(6004);
      for (let row = 0; row < 8; row++) {
        const y = row * 32;
        const shift = row % 2 ? 32 : 0;
        for (let col = -1; col < 5; col++) {
          const x = col * 64 + shift;
          ctx.fillStyle = shiftedColor('#d9ccb5', (rng() - 0.5) * 0.08, 0);
          ctx.fillRect(x + 2, y + 2, 60, 28);
          ctx.fillStyle = 'rgba(255,250,235,0.17)';
          ctx.fillRect(x + 4, y + 3, 56, 2);
        }
      }
      addSpeckle(ctx, size, 1800, 99, 0.08, 0.07);
    }, 3, 3);
  } else {
    tex = createCanvasTexture((ctx, size) => {
      ctx.fillStyle = '#ad8158';
      ctx.fillRect(0, 0, size, size);
      const rng = makeRng(1701);
      for (let y = 0; y < size; y += 32) {
        ctx.fillStyle = shiftedColor('#ad8158', (rng() - 0.5) * 0.1, 0);
        ctx.fillRect(0, y + 2, size, 28);
        ctx.fillStyle = 'rgba(63,40,25,0.32)';
        ctx.fillRect(0, y, size, 2);
        ctx.fillStyle = 'rgba(255,229,192,0.12)';
        ctx.fillRect(0, y + 3, size, 1);
        for (let g = 0; g < 14; g++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(65,40,22,0.09)' : 'rgba(255,224,184,0.07)';
          ctx.fillRect(rng() * size, y + 5 + rng() * 20, 18 + rng() * 50, 1);
        }
      }
    }, 2.5, 2.5);
  }
  utilityTextureCache.set(kind, tex);
  return tex;
}

type TrackGeo = THREE.BufferGeometry[];
type TrackMat = THREE.Material[];

function nodeMat(
  trackMat: TrackMat,
  options: {
    color?: THREE.ColorRepresentation;
    roughness?: number;
    metalness?: number;
    map?: THREE.Texture | null;
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
  },
): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({
    color: options.color ?? 0xffffff,
    roughness: options.roughness ?? 0.8,
    metalness: options.metalness ?? 0,
    ...(options.map ? { map: options.map } : {}),
    ...(options.emissive !== undefined ? { emissive: options.emissive } : {}),
    ...(options.emissiveIntensity !== undefined ? { emissiveIntensity: options.emissiveIntensity } : {}),
  });
  trackMat.push(m);
  return m;
}

function registerMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  trackGeo: TrackGeo,
  x: number,
  y: number,
  z: number,
  castShadow = true,
): THREE.Mesh {
  trackGeo.push(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addBox(
  parent: THREE.Object3D,
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  trackGeo: TrackGeo,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): THREE.Mesh {
  const mesh = registerMesh(parent, new THREE.BoxGeometry(w, h, d), mat, trackGeo, x, y, z);
  mesh.rotation.set(rotX, rotY, rotZ);
  return mesh;
}

function addCylinder(
  parent: THREE.Object3D,
  mat: THREE.Material,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  trackGeo: TrackGeo,
  segments = 12,
): THREE.Mesh {
  return registerMesh(parent, new THREE.CylinderGeometry(rt, rb, h, segments), mat, trackGeo, x, y, z);
}

function addBlob(
  parent: THREE.Object3D,
  mat: THREE.Material,
  radius: number,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  trackGeo: TrackGeo,
  detail = 1,
  rotation = 0,
): THREE.Mesh {
  const mesh = registerMesh(
    parent,
    new THREE.IcosahedronGeometry(radius, detail),
    mat,
    trackGeo,
    x,
    y,
    z,
    radius > 0.12,
  );
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.set(rotation * 0.23, rotation, rotation * 0.14);
  return mesh;
}

function addBeamBetween(
  parent: THREE.Object3D,
  mat: THREE.Material,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radius: number,
  trackGeo: TrackGeo,
): THREE.Mesh {
  const a = new THREE.Vector3(ax, ay, az);
  const b = new THREE.Vector3(bx, by, bz);
  const direction = b.clone().sub(a);
  const length = direction.length();
  const mesh = addCylinder(
    parent,
    mat,
    radius,
    radius,
    Math.max(0.001, length),
    (ax + bx) * 0.5,
    (ay + by) * 0.5,
    (az + bz) * 0.5,
    trackGeo,
    8,
  );
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

function addWallLamp(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  ironMat: THREE.Material,
  glowMat: THREE.Material,
  brassMat: THREE.Material,
  trackGeo: TrackGeo,
): void {
  addBox(parent, ironMat, 0.11, 0.2, 0.035, x, y, z + 0.012, trackGeo);
  addBeamBetween(parent, ironMat, x, y + 0.03, z + 0.02, x, y + 0.04, z + 0.16, 0.012, trackGeo);
  addCylinder(parent, brassMat, 0.075, 0.055, 0.045, x, y + 0.02, z + 0.17, trackGeo, 12);
  addBlob(parent, glowMat, 0.085, 1, 1.12, 1, x, y - 0.055, z + 0.17, trackGeo, 2);
  addCylinder(parent, ironMat, 0.045, 0.075, 0.035, x, y - 0.15, z + 0.17, trackGeo, 12);
}

function addPotPlant(
  parent: THREE.Object3D,
  x: number,
  baseY: number,
  z: number,
  scale: number,
  potMat: THREE.Material,
  soilMat: THREE.Material,
  leafMats: THREE.Material[],
  flowerMat: THREE.Material | null,
  trackGeo: TrackGeo,
  topiary = false,
): void {
  addCylinder(parent, potMat, 0.2 * scale, 0.145 * scale, 0.32 * scale, x, baseY + 0.16 * scale, z, trackGeo, 14);
  addCylinder(parent, potMat, 0.225 * scale, 0.225 * scale, 0.055 * scale, x, baseY + 0.315 * scale, z, trackGeo, 14);
  addCylinder(parent, soilMat, 0.19 * scale, 0.19 * scale, 0.018 * scale, x, baseY + 0.345 * scale, z, trackGeo, 12);
  if (topiary) {
    addCylinder(parent, soilMat, 0.022 * scale, 0.028 * scale, 0.27 * scale, x, baseY + 0.46 * scale, z, trackGeo, 8);
    addBlob(parent, leafMats[0]!, 0.24 * scale, 1, 1.05, 1, x, baseY + 0.68 * scale, z, trackGeo, 2, x + z);
    addBlob(parent, leafMats[1 % leafMats.length]!, 0.14 * scale, 1.1, 0.65, 1, x - 0.04, baseY + 0.84 * scale, z, trackGeo, 1, z);
    return;
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + x;
    const r = (0.08 + (i % 3) * 0.035) * scale;
    const lx = x + Math.cos(a) * r;
    const lz = z + Math.sin(a) * r;
    const ly = baseY + (0.47 + (i % 2) * 0.08) * scale;
    addBlob(parent, leafMats[i % leafMats.length]!, 0.17 * scale, 1.05, 0.8, 1, lx, ly, lz, trackGeo, 1, a);
    if (flowerMat && i % 2 === 0) {
      addBlob(parent, flowerMat, 0.035 * scale, 1.2, 0.75, 1.1, lx, ly + 0.11 * scale, lz, trackGeo, 0, a);
    }
  }
}

function addPorchSteps(
  parent: THREE.Object3D,
  centerX: number,
  wallZ: number,
  width: number,
  depth: number,
  slabH: number,
  stoneMat: THREE.Material,
  trackGeo: TrackGeo,
  count = 2,
): void {
  const platformDepth = Math.max(0.75, depth - count * 0.26);
  addBox(
    parent,
    stoneMat,
    width,
    slabH,
    platformDepth,
    centerX,
    -slabH * 0.5,
    wallZ + platformDepth * 0.5,
    trackGeo,
  );
  const riser = slabH / (count + 1);
  for (let i = 0; i < count; i++) {
    const top = -slabH + riser * (i + 1);
    const h = top + slabH;
    const d = 0.28;
    const z = wallZ + platformDepth + d * (i + 0.5);
    addBox(parent, stoneMat, width - i * 0.03, h, d + 0.015, centerX, -slabH + h * 0.5, z, trackGeo);
  }
}

function buildAwningPorch(p: PorchBuildParams, ironMat: THREE.Material, glowMat: THREE.Material, plan: PorchGeometryPlan): void {
  const { parent, ox, ow, top, halfT, trimMat, stoneMat, doorWoodMat, brassMat, trackGeo, trackMat } = p;
  const slabH = HOUSE_LIMITS.floorSlabHeightM;
  const width = Math.min(Math.max(ow + 1.15, p.sMaxX - p.sMinX + 0.7), plan.widthM);
  const stripeTex = getUtilityTexture('awning');
  const stripeMat = nodeMat(trackMat, { color: 0xffffff, roughness: 0.88, map: stripeTex });
  const creamMat = nodeMat(trackMat, { color: '#efe7d6', roughness: 0.86 });
  const sageMat = nodeMat(trackMat, { color: '#83a291', roughness: 0.86 });
  // Raised canopy keeps the lowest scalloped valance strictly above the door head.
  const canopyY = top + 0.42;
  const canopyDepth = 1.12;
  const centerZ = halfT + 0.53;
  addBox(parent, stripeMat, width, 0.055, canopyDepth, ox, canopyY, centerZ, trackGeo, 0.25);
  addBox(parent, ironMat, width + 0.04, 0.035, 0.035, ox, canopyY - 0.14, halfT + 1.075, trackGeo);
  const segments = 18;
  const segW = width / segments;
  for (let i = 0; i < segments; i++) {
    const x = ox - width * 0.5 + segW * (i + 0.5);
    const mat = i % 2 === 0 ? sageMat : creamMat;
    addBox(parent, mat, segW - 0.008, 0.16, 0.025, x, canopyY - 0.2, halfT + 1.085, trackGeo);
    addBlob(parent, mat, segW * 0.52, 1, 0.52, 0.32, x, canopyY - 0.27, halfT + 1.087, trackGeo, 1, i);
  }
  addBox(parent, trimMat, width + 0.05, 0.065, 0.055, ox, top + 0.43, halfT + 0.02, trackGeo);
  for (const side of [-1, 1]) {
    const x = ox + side * (width * 0.5 - 0.18);
    addBeamBetween(parent, ironMat, x, top - 0.22, halfT + 0.03, x, canopyY - 0.19, halfT + 0.88, 0.018, trackGeo);
    addBeamBetween(parent, ironMat, x, top + 0.22, halfT + 0.03, x, top + 0.08, halfT + 0.64, 0.014, trackGeo);
    addBeamBetween(parent, ironMat, x, top - 0.22, halfT + 0.03, x, top + 0.08, halfT + 0.64, 0.011, trackGeo);
  }
  addPorchSteps(parent, ox, halfT, width * 0.82, 1.35, slabH, stoneMat, trackGeo, 2);
  addWallLamp(parent, ox + ow * 0.5 + 0.3, top * 0.76, halfT + 0.005, ironMat, glowMat, brassMat, trackGeo);
  const potMat = nodeMat(trackMat, { color: '#bd7556', roughness: 0.88 });
  const soilMat = nodeMat(trackMat, { color: '#594638', roughness: 0.94 });
  const leaf1 = nodeMat(trackMat, { color: '#5f8554', roughness: 0.9 });
  const leaf2 = nodeMat(trackMat, { color: '#789966', roughness: 0.9 });
  const flower = nodeMat(trackMat, { color: '#e9c9b6', roughness: 0.86 });
  for (const side of [-1, 1]) {
    const x = ox + side * (width * 0.5 + 0.1);
    addPotPlant(parent, x, -slabH, halfT + 0.52, 0.78, potMat, soilMat, [leaf1, leaf2], flower, trackGeo);
  }
  addBox(parent, doorWoodMat, 0.32, 0.06, 0.18, ox - ow * 0.5 - 0.23, 0.58, halfT + 0.13, trackGeo);
}

function buildGabledPorch(p: PorchBuildParams, ironMat: THREE.Material, glowMat: THREE.Material, plan: PorchGeometryPlan): void {
  const { parent, ox, ow, top, halfT, trimMat, stoneMat, doorWoodMat, brassMat, trackGeo, trackMat } = p;
  const slabH = HOUSE_LIMITS.floorSlabHeightM;
  const width = Math.min(Math.max(ow + 1.5, 2.9), plan.widthM);
  const depth = 1.72;
  const roofMat = nodeMat(trackMat, { color: 0xffffff, roughness: 0.79, map: getRoofTexture('terracotta') });
  const soffitMat = nodeMat(trackMat, { color: '#6e4f38', roughness: 0.82 });
  addPorchSteps(parent, ox, halfT, width + 0.2, 1.72, slabH, stoneMat, trackGeo, 2);
  const frontZ = halfT + 1.28;
  const eaveY = top + 0.38;
  const ridgeY = eaveY + 0.68;
  for (const side of [-1, 1]) {
    const x = ox + side * (width * 0.5 - 0.22);
    addBox(parent, stoneMat, 0.38, 0.34, 0.38, x, 0.17, frontZ, trackGeo);
    addBox(parent, stoneMat, 0.43, 0.055, 0.43, x, 0.36, frontZ, trackGeo);
    addBox(parent, doorWoodMat, 0.18, eaveY - 0.38, 0.18, x, 0.38 + (eaveY - 0.38) * 0.5, frontZ, trackGeo);
    addBox(parent, trimMat, 0.27, 0.075, 0.27, x, eaveY - 0.04, frontZ, trackGeo);
    addBox(parent, doorWoodMat, 0.11, 0.38, 0.12, x - side * 0.16, eaveY - 0.2, frontZ, trackGeo, 0, 0, side * 0.66);
  }
  const halfSpan = width * 0.5 + 0.18;
  const rise = ridgeY - eaveY;
  const slopeLength = Math.hypot(halfSpan, rise);
  const angle = Math.atan2(rise, halfSpan);
  const roofCenterZ = halfT + depth * 0.5;
  for (const side of [-1, 1]) {
    addBox(
      parent,
      roofMat,
      slopeLength,
      0.085,
      depth + 0.24,
      ox + side * halfSpan * 0.5,
      eaveY + rise * 0.5 + 0.04,
      roofCenterZ,
      trackGeo,
      0,
      0,
      -side * angle,
    );
    addBox(
      parent,
      trimMat,
      0.085,
      0.13,
      depth + 0.27,
      ox + side * halfSpan,
      eaveY + 0.01,
      roofCenterZ,
      trackGeo,
    );
  }
  const shape = new THREE.Shape();
  shape.moveTo(-halfSpan, 0);
  shape.lineTo(halfSpan, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.065, bevelEnabled: false });
  const gable = registerMesh(parent, gableGeo, trimMat, trackGeo, ox, eaveY, frontZ + 0.11);
  addBox(parent, soffitMat, width + 0.1, 0.09, 0.11, ox, eaveY - 0.045, frontZ + 0.14, trackGeo);
  addBeamBetween(parent, soffitMat, ox - halfSpan, eaveY + 0.03, frontZ + 0.19, ox, ridgeY, frontZ + 0.19, 0.035, trackGeo);
  addBeamBetween(parent, soffitMat, ox + halfSpan, eaveY + 0.03, frontZ + 0.19, ox, ridgeY, frontZ + 0.19, 0.035, trackGeo);
  addBox(parent, doorWoodMat, width - 0.3, 0.11, 0.12, ox, eaveY - 0.13, frontZ, trackGeo);
  addBeamBetween(parent, ironMat, ox, ridgeY - 0.16, frontZ - 0.05, ox, ridgeY - 0.42, frontZ - 0.05, 0.01, trackGeo);
  addCylinder(parent, brassMat, 0.11, 0.06, 0.06, ox, ridgeY - 0.43, frontZ - 0.05, trackGeo, 12);
  addBlob(parent, glowMat, 0.085, 1, 1.15, 1, ox, ridgeY - 0.52, frontZ - 0.05, trackGeo, 2);
  addBox(parent, trimMat, 0.13, rise * 0.48, 0.035, ox, eaveY + rise * 0.36, frontZ + 0.19, trackGeo, 0, 0, 0);
  void gable;
}

function buildPergolaPorch(p: PorchBuildParams, ironMat: THREE.Material, glowMat: THREE.Material, plan: PorchGeometryPlan): void {
  void ironMat;
  void glowMat;
  const { parent, ox, ow, top, halfT, stoneMat, doorWoodMat, trackGeo, trackMat } = p;
  const slabH = HOUSE_LIMITS.floorSlabHeightM;
  const width = Math.min(Math.max(ow + 1.35, 2.75), plan.widthM);
  const frontZ = halfT + 1.52;
  const beamY = Math.max(2.42, top + 0.27);
  addPorchSteps(parent, ox, halfT, width + 0.25, 1.92, slabH, stoneMat, trackGeo, 1);
  const leafA = nodeMat(trackMat, { color: '#648a58', roughness: 0.91 });
  const leafB = nodeMat(trackMat, { color: '#83a36c', roughness: 0.91 });
  const flowerPink = nodeMat(trackMat, { color: '#e5b9b0', roughness: 0.87 });
  const flowerCream = nodeMat(trackMat, { color: '#f3ead8', roughness: 0.87 });
  const ceramicA = nodeMat(trackMat, { color: '#d8d1c0', roughness: 0.68 });
  const ceramicB = nodeMat(trackMat, { color: '#819b91', roughness: 0.64 });
  const soilMat = nodeMat(trackMat, { color: '#594638', roughness: 0.94 });
  for (const side of [-1, 1]) {
    const x = ox + side * (width * 0.5 - 0.2);
    addBox(parent, stoneMat, 0.38, 0.28, 0.38, x, 0.14, frontZ, trackGeo);
    addBox(parent, doorWoodMat, 0.17, beamY - 0.28, 0.17, x, 0.28 + (beamY - 0.28) * 0.5, frontZ, trackGeo);
    addBox(parent, doorWoodMat, 0.25, 0.08, 0.25, x, beamY - 0.03, frontZ, trackGeo);
    addBeamBetween(parent, doorWoodMat, x, beamY - 0.45, frontZ, x - side * 0.36, beamY - 0.08, frontZ, 0.035, trackGeo);
  }
  for (const z of [halfT + 0.18, frontZ]) {
    addBox(parent, doorWoodMat, width + 0.34, 0.16, 0.14, ox, beamY + 0.04, z, trackGeo);
  }
  for (const side of [-1, 1]) {
    const x = ox + side * (width * 0.5 - 0.2);
    addBox(parent, doorWoodMat, 0.13, 0.15, 1.78, x, beamY + 0.05, halfT + 0.85, trackGeo);
  }
  const rafterCount = 11;
  for (let i = 0; i < rafterCount; i++) {
    const x = ox - width * 0.5 - 0.05 + (i / (rafterCount - 1)) * (width + 0.1);
    addBox(parent, doorWoodMat, 0.075, 0.11, 1.95, x, beamY + 0.17, halfT + 0.85, trackGeo);
    addBox(parent, doorWoodMat, 0.075, 0.11, 0.14, x, beamY + 0.13, halfT + 1.84, trackGeo, 0.45);
  }
  for (let i = 0; i < 25; i++) {
    const u = ((i * 37) % 101) / 100;
    const v = ((i * 61 + 17) % 103) / 102;
    const x = ox - width * 0.48 + u * width * 0.96;
    const z = halfT + 0.12 + v * 1.67;
    const y = beamY + 0.25 + (i % 3) * 0.025;
    addBlob(parent, i % 2 ? leafA : leafB, 0.2, 1.2, 0.55, 0.95, x, y, z, trackGeo, 1, i * 0.7);
    if (i % 3 === 0) {
      addBlob(parent, i % 2 ? flowerPink : flowerCream, 0.048, 1.2, 0.8, 1.1, x + 0.06, y + 0.09, z, trackGeo, 0, i);
    }
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const z = halfT + 0.45 + j * 0.34;
      addBlob(parent, j % 2 ? leafA : leafB, 0.19, 0.75, 1.1, 1.15, ox + side * (width * 0.5 - 0.16), beamY - 0.25 - (j % 2) * 0.17, z, trackGeo, 1, j + side);
    }
    addPotPlant(
      parent,
      ox + side * (width * 0.5 + 0.18),
      -slabH,
      halfT + 1.22,
      1.05,
      side < 0 ? ceramicA : ceramicB,
      soilMat,
      [leafA, leafB],
      side < 0 ? flowerPink : flowerCream,
      trackGeo,
    );
  }
}

function buildStoopPorch(p: PorchBuildParams, ironMat: THREE.Material, glowMat: THREE.Material, plan: PorchGeometryPlan): void {
  const { parent, ox, ow, top, halfT, stoneMat, brassMat, trimMat, trackGeo, trackMat } = p;
  const slabH = HOUSE_LIMITS.floorSlabHeightM;
  const width = Math.min(Math.max(ow + 1.65, 3.15), plan.widthM);
  const platformDepth = 1.15;
  addBox(parent, stoneMat, width, slabH, platformDepth, ox, -slabH * 0.5, halfT + platformDepth * 0.5, trackGeo);
  addBox(parent, trimMat, width + 0.1, 0.055, platformDepth + 0.06, ox, -0.012, halfT + platformDepth * 0.5, trackGeo);
  const stepDepth = 0.28;
  for (let i = 0; i < 2; i++) {
    const topY = -slabH + ((i + 1) * slabH) / 3;
    const h = topY + slabH;
    addBox(parent, stoneMat, width - 0.2 + i * 0.08, h, stepDepth + 0.02, ox, -slabH + h * 0.5, halfT + platformDepth + stepDepth * (i + 0.5), trackGeo);
  }
  const corniceY = top + 0.14;
  addBox(parent, trimMat, width * 0.82, 0.11, 0.26, ox, corniceY, halfT + 0.12, trackGeo);
  addBox(parent, stoneMat, width * 0.86, 0.075, 0.33, ox, corniceY + 0.085, halfT + 0.16, trackGeo);
  addBox(parent, trimMat, width * 0.76, 0.07, 0.2, ox, corniceY - 0.085, halfT + 0.1, trackGeo);
  for (const side of [-1, 1]) {
    const railX = ox + side * (width * 0.5 - 0.12);
    const railZ0 = halfT + 0.13;
    const railZ1 = halfT + platformDepth + stepDepth * 2;
    const postPositions: Array<[number, number]> = [
      [railZ0, 0],
      [halfT + platformDepth * 0.62, 0],
      [halfT + platformDepth + 0.08, -slabH / 3],
      [railZ1, -slabH * 0.68],
    ];
    for (const [z, base] of postPositions) {
      addBox(parent, ironMat, 0.035, 0.82, 0.035, railX, base + 0.41, z, trackGeo);
      addBlob(parent, brassMat, 0.035, 1, 1.1, 1, railX, base + 0.84, z, trackGeo, 1);
    }
    addBeamBetween(parent, ironMat, railX, 0.84, railZ0, railX, 0.84 - slabH * 0.7, railZ1, 0.025, trackGeo);
    addBeamBetween(parent, ironMat, railX, 0.42, railZ0, railX, 0.42 - slabH * 0.7, railZ1, 0.012, trackGeo);
  }
  const lampX = ow * 0.5 + 0.36;
  addWallLamp(parent, ox - lampX, top * 0.74, halfT + 0.005, ironMat, glowMat, brassMat, trackGeo);
  addWallLamp(parent, ox + lampX, top * 0.74, halfT + 0.005, ironMat, glowMat, brassMat, trackGeo);
  const potMat = nodeMat(trackMat, { color: '#c6bba8', roughness: 0.78 });
  const soilMat = nodeMat(trackMat, { color: '#594638', roughness: 0.94 });
  const leafA = nodeMat(trackMat, { color: '#5c7d50', roughness: 0.91 });
  const leafB = nodeMat(trackMat, { color: '#769264', roughness: 0.91 });
  for (const side of [-1, 1]) {
    addPotPlant(
      parent,
      ox + side * (width * 0.5 - 0.42),
      0,
      halfT + platformDepth - 0.27,
      1.05,
      potMat,
      soilMat,
      [leafA, leafB],
      null,
      trackGeo,
      true,
    );
  }
}

export function buildFrontPorch(params: PorchBuildParams): void {
  const ironMat = nodeMat(params.trackMat, { color: '#4f463d', roughness: 0.61, metalness: 0.42 });
  const glowMat = nodeMat(params.trackMat, {
    color: '#fff0cb',
    roughness: 0.62,
    emissive: '#ffd58a',
    emissiveIntensity: 0.86,
  });
  const wallLen =
    params.edgeLen ?? Math.max(params.ow + 1.0, params.sMaxX - params.sMinX + 2.4, 3.0);
  const doorCenterX = params.doorDistFromMid ?? params.ox;
  const plan = computePorchGeometry(
    params.porchStyle,
    wallLen,
    doorCenterX,
    params.ow,
    params.top,
    params.halfT,
  );
  const fitted: PorchBuildParams = { ...params, ox: plan.centerX, edgeLen: wallLen, doorDistFromMid: doorCenterX };
  switch (fitted.porchStyle) {
    case 'awning':
      buildAwningPorch(fitted, ironMat, glowMat, plan);
      break;
    case 'gabled':
      buildGabledPorch(fitted, ironMat, glowMat, plan);
      break;
    case 'pergola':
      buildPergolaPorch(fitted, ironMat, glowMat, plan);
      break;
    case 'stoop':
      buildStoopPorch(fitted, ironMat, glowMat, plan);
      break;
    case 'arched': {
      const roofMat =
        fitted.roofMat ??
        nodeMat(fitted.trackMat, { color: 0xffffff, roughness: 0.78, map: getRoofTexture('terracotta') });
      buildArchedPorchMesh({
        parent: fitted.parent,
        plan,
        halfT: fitted.halfT,
        trimMat: fitted.trimMat,
        stoneMat: fitted.stoneMat,
        doorWoodMat: fitted.doorWoodMat,
        shutterMat: fitted.shutterMat,
        brassMat: fitted.brassMat,
        roofMat,
        trackGeo: fitted.trackGeo,
        trackMat: fitted.trackMat,
      });
      break;
    }
  }
}

interface YardMats {
  grass: THREE.MeshStandardNodeMaterial;
  gravel: THREE.MeshStandardNodeMaterial;
  path: THREE.MeshStandardNodeMaterial;
  pathAlt: THREE.MeshStandardNodeMaterial;
  paver: THREE.MeshStandardNodeMaterial;
  wood: THREE.MeshStandardNodeMaterial;
  woodDark: THREE.MeshStandardNodeMaterial;
  fence: THREE.MeshStandardNodeMaterial;
  hedgeA: THREE.MeshStandardNodeMaterial;
  hedgeB: THREE.MeshStandardNodeMaterial;
  leafA: THREE.MeshStandardNodeMaterial;
  leafB: THREE.MeshStandardNodeMaterial;
  leafC: THREE.MeshStandardNodeMaterial;
  olive: THREE.MeshStandardNodeMaterial;
  terracotta: THREE.MeshStandardNodeMaterial;
  ceramic: THREE.MeshStandardNodeMaterial;
  soil: THREE.MeshStandardNodeMaterial;
  iron: THREE.MeshStandardNodeMaterial;
  bronze: THREE.MeshStandardNodeMaterial;
  glow: THREE.MeshStandardNodeMaterial;
  pink: THREE.MeshStandardNodeMaterial;
  blue: THREE.MeshStandardNodeMaterial;
  cream: THREE.MeshStandardNodeMaterial;
  coral: THREE.MeshStandardNodeMaterial;
  lavender: THREE.MeshStandardNodeMaterial;
}

function makeYardMats(trackMat: TrackMat): YardMats {
  return {
    grass: nodeMat(trackMat, { color: '#91aa72', roughness: 0.94 }),
    gravel: nodeMat(trackMat, { color: '#c7bea9', roughness: 0.94 }),
    path: nodeMat(trackMat, { color: '#d8cbb5', roughness: 0.88 }),
    pathAlt: nodeMat(trackMat, { color: '#cbbca5', roughness: 0.89 }),
    paver: nodeMat(trackMat, { color: 0xffffff, roughness: 0.87, map: getUtilityTexture('pavers') }),
    wood: nodeMat(trackMat, { color: 0xffffff, roughness: 0.82, map: getUtilityTexture('wood') }),
    woodDark: nodeMat(trackMat, { color: '#8b6547', roughness: 0.86 }),
    fence: nodeMat(trackMat, { color: '#e8e1d1', roughness: 0.84 }),
    hedgeA: nodeMat(trackMat, { color: '#5f7e50', roughness: 0.92 }),
    hedgeB: nodeMat(trackMat, { color: '#769361', roughness: 0.92 }),
    leafA: nodeMat(trackMat, { color: '#5e8757', roughness: 0.91 }),
    leafB: nodeMat(trackMat, { color: '#7ca068', roughness: 0.91 }),
    leafC: nodeMat(trackMat, { color: '#4f7350', roughness: 0.92 }),
    olive: nodeMat(trackMat, { color: '#879b79', roughness: 0.9 }),
    terracotta: nodeMat(trackMat, { color: '#bc7355', roughness: 0.87 }),
    ceramic: nodeMat(trackMat, { color: '#d8cfbc', roughness: 0.66 }),
    soil: nodeMat(trackMat, { color: '#59483b', roughness: 0.94 }),
    iron: nodeMat(trackMat, { color: '#343b39', roughness: 0.62, metalness: 0.38 }),
    bronze: nodeMat(trackMat, { color: '#80664a', roughness: 0.58, metalness: 0.45 }),
    glow: nodeMat(trackMat, { color: '#fff0cd', roughness: 0.62, emissive: '#ffd78f', emissiveIntensity: 0.84 }),
    pink: nodeMat(trackMat, { color: '#dfb2b1', roughness: 0.88 }),
    blue: nodeMat(trackMat, { color: '#a8c5d4', roughness: 0.88 }),
    cream: nodeMat(trackMat, { color: '#eee3c8', roughness: 0.88 }),
    coral: nodeMat(trackMat, { color: '#dc9278', roughness: 0.88 }),
    lavender: nodeMat(trackMat, { color: '#b8aec9', roughness: 0.88 }),
  };
}

function addShrub(
  parent: THREE.Object3D,
  m: YardMats,
  x: number,
  z: number,
  scale: number,
  flowerMats: THREE.Material[],
  trackGeo: TrackGeo,
  seed = 1,
): void {
  const leaves = [m.hedgeA, m.hedgeB, m.leafB];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.399 + seed;
    const r = i === 0 ? 0 : 0.2 * scale;
    const bx = x + Math.cos(a) * r;
    const bz = z + Math.sin(a) * r;
    const by = (0.2 + (i === 0 ? 0.1 : 0)) * scale;
    addBlob(parent, leaves[i % leaves.length]!, 0.3 * scale, 1.18, 0.74, 1.05, bx, by, bz, trackGeo, 1, seed + i);
    if (flowerMats.length > 0 && i % 2 === 0) {
      for (let k = 0; k < 3; k++) {
        const fa = a + k * 2.1;
        addBlob(
          parent,
          flowerMats[(i + k) % flowerMats.length]!,
          0.042 * scale,
          1.15,
          0.8,
          1,
          bx + Math.cos(fa) * 0.16 * scale,
          by + 0.18 * scale + k * 0.012,
          bz + Math.sin(fa) * 0.16 * scale,
          trackGeo,
          0,
          fa,
        );
      }
    }
  }
}

function addHydrangea(
  parent: THREE.Object3D,
  m: YardMats,
  x: number,
  z: number,
  scale: number,
  flowerMat: THREE.Material,
  trackGeo: TrackGeo,
  seed: number,
): void {
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + seed;
    const bx = x + Math.cos(a) * 0.18 * scale;
    const bz = z + Math.sin(a) * 0.18 * scale;
    addBlob(parent, i % 2 ? m.leafA : m.leafB, 0.28 * scale, 1.15, 0.8, 1.05, bx, 0.23 * scale, bz, trackGeo, 1, a);
    addBlob(parent, flowerMat, 0.13 * scale, 1.18, 0.82, 1.1, bx, 0.44 * scale + (i % 2) * 0.05, bz, trackGeo, 1, a + 1);
    addBlob(parent, flowerMat, 0.09 * scale, 1.1, 0.85, 1, bx + 0.1, 0.46 * scale, bz - 0.06, trackGeo, 1, a);
  }
}

function addOliveTree(
  parent: THREE.Object3D,
  m: YardMats,
  x: number,
  z: number,
  scale: number,
  trackGeo: TrackGeo,
): void {
  addCylinder(parent, m.terracotta, 0.3 * scale, 0.21 * scale, 0.46 * scale, x, 0.23 * scale, z, trackGeo, 16);
  addCylinder(parent, m.terracotta, 0.32 * scale, 0.32 * scale, 0.055 * scale, x, 0.45 * scale, z, trackGeo, 16);
  addCylinder(parent, m.soil, 0.27 * scale, 0.27 * scale, 0.02, x, 0.48 * scale, z, trackGeo, 12);
  addCylinder(parent, m.woodDark, 0.038 * scale, 0.055 * scale, 0.85 * scale, x, 0.88 * scale, z, trackGeo, 8);
  addBeamBetween(parent, m.woodDark, x, 1.05 * scale, z, x - 0.25 * scale, 1.4 * scale, z + 0.08, 0.025 * scale, trackGeo);
  addBeamBetween(parent, m.woodDark, x, 1.05 * scale, z, x + 0.27 * scale, 1.45 * scale, z - 0.08, 0.025 * scale, trackGeo);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4;
    addBlob(
      parent,
      i % 2 ? m.olive : m.leafB,
      0.29 * scale,
      1.25,
      0.68,
      0.95,
      x + Math.cos(a) * 0.24 * scale,
      (1.42 + (i % 3) * 0.12) * scale,
      z + Math.sin(a) * 0.22 * scale,
      trackGeo,
      1,
      a,
    );
  }
}

function addLowPathLight(
  parent: THREE.Object3D,
  m: YardMats,
  x: number,
  z: number,
  height: number,
  trackGeo: TrackGeo,
  wooden = false,
): void {
  if (wooden) {
    addBox(parent, m.woodDark, 0.11, height, 0.11, x, height * 0.5, z, trackGeo);
    addBox(parent, m.wood, 0.2, 0.055, 0.2, x, height + 0.02, z, trackGeo);
    addBox(parent, m.glow, 0.13, 0.19, 0.13, x, height + 0.13, z, trackGeo);
    addBox(parent, m.woodDark, 0.22, 0.055, 0.22, x, height + 0.25, z, trackGeo);
  } else {
    addCylinder(parent, m.bronze, 0.045, 0.06, height, x, height * 0.5, z, trackGeo, 10);
    addCylinder(parent, m.glow, 0.075, 0.065, 0.15, x, height + 0.06, z, trackGeo, 12);
    addCylinder(parent, m.bronze, 0.03, 0.11, 0.07, x, height + 0.16, z, trackGeo, 12);
  }
}

function addFenceRun(
  parent: THREE.Object3D,
  m: YardMats,
  x1: number,
  x2: number,
  z: number,
  trackGeo: TrackGeo,
): void {
  const length = Math.abs(x2 - x1);
  if (length < 0.2) return;
  const center = (x1 + x2) * 0.5;
  addBox(parent, m.fence, length, 0.055, 0.055, center, 0.24, z, trackGeo);
  addBox(parent, m.fence, length, 0.055, 0.055, center, 0.52, z, trackGeo);
  const count = Math.max(2, Math.floor(length / 0.24));
  for (let i = 0; i <= count; i++) {
    const x = x1 + ((x2 - x1) * i) / count;
    addBox(parent, m.fence, 0.065, 0.62, 0.045, x, 0.31, z + 0.01, trackGeo);
    addBlob(parent, m.fence, 0.045, 0.9, 0.7, 0.6, x, 0.63, z + 0.01, trackGeo, 0, i);
  }
  for (const x of [x1, x2]) {
    addBox(parent, m.fence, 0.11, 0.76, 0.11, x, 0.38, z, trackGeo);
    addBox(parent, m.fence, 0.14, 0.045, 0.14, x, 0.78, z, trackGeo);
  }
}

function addTeaSet(parent: THREE.Object3D, m: YardMats, x: number, z: number, trackGeo: TrackGeo): void {
  addCylinder(parent, m.iron, 0.46, 0.46, 0.045, x, 0.7, z, trackGeo, 24);
  addCylinder(parent, m.ceramic, 0.42, 0.42, 0.025, x, 0.73, z, trackGeo, 24);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    addBeamBetween(parent, m.iron, x + Math.cos(a) * 0.27, 0.02, z + Math.sin(a) * 0.27, x + Math.cos(a) * 0.18, 0.69, z + Math.sin(a) * 0.18, 0.018, trackGeo);
  }
  addCylinder(parent, m.ceramic, 0.1, 0.085, 0.13, x - 0.11, 0.81, z, trackGeo, 12);
  addCylinder(parent, m.terracotta, 0.055, 0.04, 0.07, x + 0.13, 0.78, z + 0.08, trackGeo, 12);
  const chairs: Array<[number, number, number]> = [
    [x - 0.8, z, Math.PI * 0.5],
    [x + 0.8, z, -Math.PI * 0.5],
  ];
  for (const [cx, cz, rot] of chairs) {
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = rot;
    parent.add(g);
    addBox(g, m.iron, 0.43, 0.035, 0.42, 0, 0.42, 0, trackGeo);
    for (const lx of [-0.18, 0.18]) {
      for (const lz of [-0.17, 0.17]) addBox(g, m.iron, 0.028, 0.42, 0.028, lx, 0.21, lz, trackGeo);
    }
    addBox(g, m.iron, 0.42, 0.04, 0.035, 0, 0.82, -0.19, trackGeo);
    for (const lx of [-0.18, -0.06, 0.06, 0.18]) addBox(g, m.iron, 0.018, 0.38, 0.022, lx, 0.63, -0.19, trackGeo);
  }
}

function addGardenBench(parent: THREE.Object3D, m: YardMats, x: number, z: number, rotY: number, trackGeo: TrackGeo): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  for (const lx of [-0.68, 0.68]) {
    addBox(g, m.iron, 0.055, 0.43, 0.05, lx, 0.215, -0.17, trackGeo);
    addBox(g, m.iron, 0.055, 0.43, 0.05, lx, 0.215, 0.17, trackGeo);
    addBeamBetween(g, m.iron, lx, 0.4, -0.18, lx, 0.88, -0.28, 0.025, trackGeo);
    addBox(g, m.woodDark, 0.06, 0.05, 0.52, lx, 0.62, -0.02, trackGeo);
  }
  for (let i = 0; i < 5; i++) {
    addBox(g, m.wood, 1.58, 0.045, 0.075, 0, 0.44, -0.17 + i * 0.085, trackGeo);
  }
  for (let i = 0; i < 4; i++) {
    addBox(g, m.wood, 1.58, 0.075, 0.04, 0, 0.59 + i * 0.085, -0.24 - i * 0.01, trackGeo, -0.12);
  }
}

function addOutdoorWoodChair(parent: THREE.Object3D, m: YardMats, x: number, z: number, rotY: number, trackGeo: TrackGeo): void {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  parent.add(g);
  for (const lx of [-0.31, 0.31]) {
    addBox(g, m.woodDark, 0.065, 0.44, 0.065, lx, 0.22, -0.24, trackGeo);
    addBox(g, m.woodDark, 0.065, 0.42, 0.065, lx, 0.21, 0.25, trackGeo, -0.12);
    addBox(g, m.wood, 0.09, 0.055, 0.62, lx, 0.62, 0, trackGeo);
  }
  for (let i = 0; i < 6; i++) {
    addBox(g, m.wood, 0.115, 0.045, 0.58, -0.3 + i * 0.12, 0.4 - i * 0.004, 0, trackGeo, -0.08);
  }
  for (let i = 0; i < 6; i++) {
    addBox(g, m.wood, 0.105, 0.58, 0.035, -0.3 + i * 0.12, 0.69, 0.25, trackGeo, -0.23);
  }
  addBox(g, m.woodDark, 0.78, 0.065, 0.065, 0, 0.96, 0.31, trackGeo);
}

function addLongPlanter(
  parent: THREE.Object3D,
  m: YardMats,
  x: number,
  z: number,
  length: number,
  flowerMats: THREE.Material[],
  trackGeo: TrackGeo,
): void {
  addBox(parent, m.woodDark, length, 0.38, 0.5, x, 0.19, z, trackGeo);
  addBox(parent, m.wood, length + 0.06, 0.055, 0.56, x, 0.4, z, trackGeo);
  addBox(parent, m.soil, length - 0.12, 0.025, 0.39, x, 0.43, z, trackGeo);
  const count = Math.max(2, Math.floor(length / 0.55));
  for (let i = 0; i < count; i++) {
    const px = x - length * 0.42 + (i / Math.max(1, count - 1)) * length * 0.84;
    addShrub(parent, m, px, z, 0.56, [flowerMats[i % flowerMats.length]!], trackGeo, i + x);
  }
}

function getDoorFrame(design: HouseDesign): {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
} {
  const res = resolveOpeningOnFootprint(design, design.frontDoor);
  return {
    x: res.x,
    z: res.z,
    dirX: res.outNx === 0 ? 0 : res.outNx,
    dirZ: res.outNz === 0 ? 0 : res.outNz,
  };
}

export function buildHouseYard(params: YardBuildParams): void {
  const { parent, design, yardStyle, poly, stoneMat, trimMat, trackGeo, trackMat } = params;
  void getOpeningWorldPos;
  const derivedPoly = getHouseFootprint(design);
  void derivedPoly;
  const bounds = computeFootprintBounds(poly);
  void bounds;

  const m = makeYardMats(trackMat);
  const slabH = HOUSE_LIMITS.floorSlabHeightM;
  void slabH;
  addBox(parent, m.grass, 14.8, 0.06, 14.8, 0, -0.03, 0, trackGeo);

  const door = getDoorFrame(design);
  const angle = Math.atan2(door.dirX, door.dirZ);
  const tg = new THREE.Group();
  tg.position.set(door.x, 0, door.z);
  tg.rotation.y = angle;
  parent.add(tg);

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toWorldX = (u: number, t: number) => door.x + u * cos + t * sin;
  const toWorldZ = (u: number, t: number) => door.z - u * sin + t * cos;

  let tMax = 7.05;
  const startWorld = { x: door.x, z: door.z };
  for (let t = 0; t < 12; t += 0.05) {
    const wx = startWorld.x + door.dirX * t;
    const wz = startWorld.z + door.dirZ * t;
    if (Math.abs(wx) > 7.05 || Math.abs(wz) > 7.05) {
      tMax = Math.max(1.25, t - 0.05);
      break;
    }
  }

  const canPlace = (u: number, t: number, radius: number, corridorMargin = 0): boolean => {
    if (Math.abs(u) < 1.02 + radius * 0.65 + corridorMargin && t > -0.25 && t < 3.05) return false;
    const offsets: Array<[number, number]> = [
      [0, 0],
      [radius * 0.65, 0],
      [-radius * 0.65, 0],
      [0, radius * 0.65],
      [0, -radius * 0.65],
    ];
    for (const [du, dt] of offsets) {
      const wx = toWorldX(u + du, t + dt);
      const wz = toWorldZ(u + du, t + dt);
      if (Math.abs(wx) > 7.2 || Math.abs(wz) > 7.2) return false;
      if (isPointInFootprint(poly, wx, wz, -0.45)) return false;
    }
    return true;
  };

  const addCheckedShrub = (
    u: number,
    t: number,
    scale: number,
    flowers: THREE.Material[],
    seed: number,
  ): void => {
    if (canPlace(u, t, 0.42 * scale)) addShrub(tg, m, u, t, scale, flowers, trackGeo, seed);
  };

  if (yardStyle !== 'courtyard_stone') {
    const pathLength = Math.max(1, tMax - 0.2);
    const count = Math.max(3, Math.floor(pathLength / 0.52));
    for (let i = 0; i < count; i++) {
      const t = 0.24 + ((i + 0.5) / count) * (tMax - 0.32);
      const u = (i % 2 === 0 ? -1 : 1) * 0.055;
      const w = i % 3 === 0 ? 1.32 : 1.2;
      const d = Math.min(0.46, pathLength / count - 0.055);
      addBox(tg, i % 2 ? m.path : m.pathAlt, w, 0.055, Math.max(0.25, d), u, 0.022, t, trackGeo, 0, (i % 3 - 1) * 0.025);
    }
  }

  if (yardStyle === 'meadow') {
    addBox(tg, m.pathAlt, 1.5, 0.03, Math.max(0.8, tMax), 0, 0.005, tMax * 0.5, trackGeo);

    const flowerSets = [
      [m.cream, m.coral],
      [m.lavender, m.cream],
      [m.pink, m.cream],
      [m.coral, m.lavender],
    ];
    let seed = 3;
    for (let t = 1.25; t < Math.min(tMax - 0.35, 5.8); t += 1.05) {
      for (const side of [-1, 1]) {
        const u = side * (2.25 + ((seed * 17) % 5) * 0.2);
        addCheckedShrub(u, t, 0.85 + (seed % 3) * 0.12, flowerSets[seed % flowerSets.length]!, seed);
        if (seed % 2 === 0) addCheckedShrub(u + side * 0.85, t + 0.42, 0.65, [m.cream], seed + 9);
        seed++;
      }
    }
    for (let u = -6.3; u <= 6.3; u += 1.35) {
      if (Math.abs(u) < 2.3) continue;
      addCheckedShrub(u, tMax - 0.38, 0.92, flowerSets[Math.abs(Math.round(u)) % flowerSets.length]!, Math.round(u * 10));
    }

    const fenceZ = Math.max(2.4, tMax - 0.15);
    const leftEnd = -1.75;
    const rightStart = 1.75;
    const runs: Array<[number, number]> = [
      [-6.95, -4.8],
      [-4.8, -3.15],
      [-3.15, leftEnd],
      [rightStart, 3.15],
      [3.15, 4.8],
      [4.8, 6.95],
    ];
    for (const [x1, x2] of runs) {
      const mid = (x1 + x2) * 0.5;
      const w0 = toWorldX(x1, fenceZ);
      const w1 = toWorldX(x2, fenceZ);
      const z0 = toWorldZ(x1, fenceZ);
      const z1 = toWorldZ(x2, fenceZ);
      if (
        Math.abs(w0) < 7.3 && Math.abs(w1) < 7.3 &&
        Math.abs(z0) < 7.3 && Math.abs(z1) < 7.3 &&
        !isPointInFootprint(poly, toWorldX(mid, fenceZ), toWorldZ(mid, fenceZ), -0.45)
      ) {
        addFenceRun(tg, m, x1, x2, fenceZ, trackGeo);
      }
    }

    const mailboxU = -1.72;
    const mailboxT = Math.min(2.2, tMax - 0.8);
    if (canPlace(mailboxU, mailboxT, 0.2, 0.1)) {
      addBox(tg, trimMat, 0.075, 0.96, 0.075, mailboxU, 0.48, mailboxT, trackGeo);
      addBox(tg, m.fence, 0.34, 0.25, 0.42, mailboxU, 1.01, mailboxT, trackGeo);
      const arch = new THREE.CylinderGeometry(0.17, 0.17, 0.42, 16, 1, false, 0, Math.PI);
      arch.rotateZ(Math.PI * 0.5);
      arch.rotateX(Math.PI * 0.5);
      registerMesh(tg, arch, m.fence, trackGeo, mailboxU, 1.13, mailboxT);
      addBox(tg, m.coral, 0.025, 0.2, 0.06, mailboxU + 0.185, 1.08, mailboxT + 0.08, trackGeo);
      addBox(tg, m.woodDark, 0.62, 0.24, 0.3, mailboxU, 0.55, mailboxT + 0.12, trackGeo);
      addShrub(tg, m, mailboxU, mailboxT + 0.12, 0.45, [m.cream, m.coral], trackGeo, 19);
    }
  } else if (yardStyle === 'courtyard_stone') {
    for (let t = 0.3, row = 0; t < tMax; t += 0.46, row++) {
      const shift = row % 2 ? 0.31 : 0;
      for (let u = -4.5 + shift; u <= 4.5; u += 0.62) {
        if (Math.abs(u) > 4.45) continue;
        const wx = toWorldX(u, t);
        const wz = toWorldZ(u, t);
        if (Math.abs(wx) > 7.08 || Math.abs(wz) > 7.08) continue;
        if (isPointInFootprint(poly, wx, wz, -0.28)) continue;
        addBox(tg, (row + Math.round(u * 2)) % 3 === 0 ? m.pathAlt : m.paver, 0.585, 0.045, 0.425, u, 0.016, t, trackGeo);
      }
    }
    for (let t = 0.5; t < tMax - 0.2; t += 0.85) {
      for (const side of [-1, 1]) {
        const u = side * 4.62;
        if (canPlace(u, t, 0.42)) {
          addBox(tg, stoneMat, 0.46, 0.38, 0.8, u, 0.19, t, trackGeo);
          addBox(tg, trimMat, 0.53, 0.055, 0.86, u, 0.405, t, trackGeo);
        }
      }
    }
    const potPositions: Array<[number, number, number]> = [
      [-2.35, 1.15, 1.1],
      [2.45, 0.95, 1.0],
      [-3.6, Math.min(3.4, tMax - 0.7), 0.95],
      [3.85, Math.min(4.3, tMax - 0.65), 1.12],
    ];
    for (const [u, t, s] of potPositions) {
      if (canPlace(u, t, 0.4 * s)) addOliveTree(tg, m, u, t, s, trackGeo);
    }
    const teaU = 2.65;
    const teaT = Math.min(2.65, tMax - 1.1);
    if (teaT > 1.65 && canPlace(teaU, teaT, 1.2, 0.2)) addTeaSet(tg, m, teaU, teaT, trackGeo);
    else {
      const altU = -2.7;
      if (canPlace(altU, teaT, 1.2, 0.2)) addTeaSet(tg, m, altU, teaT, trackGeo);
    }
    for (const side of [-1, 1]) {
      for (const t of [2.3, Math.max(3.2, tMax - 0.75)]) {
        const u = side * 1.48;
        if (t < tMax - 0.15 && canPlace(u, t, 0.15)) addLowPathLight(tg, m, u, t, 0.56, trackGeo);
      }
    }
  } else if (yardStyle === 'hedge_garden') {
    addBox(tg, m.gravel, 1.72, 0.028, Math.max(1, tMax), 0, 0.009, tMax * 0.5, trackGeo);
    const slabs = Math.max(3, Math.floor(tMax / 0.65));
    for (let i = 0; i < slabs; i++) {
      const t = 0.38 + (i / slabs) * Math.max(0.5, tMax - 0.45);
      addBox(tg, i % 2 ? m.pathAlt : m.path, 1.24, 0.055, 0.46, (i % 2 ? 1 : -1) * 0.045, 0.026, t, trackGeo, 0, (i % 3 - 1) * 0.03);
    }
    const gateT = Math.max(2.3, Math.min(4.3, tMax - 0.3));
    for (const side of [-1, 1]) {
      const u = side * 1.78;
      if (canPlace(u, gateT, 0.32, 0.1)) {
        addBox(tg, stoneMat, 0.5, 1.24, 0.5, u, 0.62, gateT, trackGeo);
        addBox(tg, trimMat, 0.62, 0.09, 0.62, u, 1.27, gateT, trackGeo);
        addBlob(tg, stoneMat, 0.19, 1, 0.9, 1, u, 1.46, gateT, trackGeo, 2);
        addBox(tg, m.glow, 0.14, 0.2, 0.14, u, 1.1, gateT + 0.27, trackGeo);
      }
    }
    for (let t = 0.85; t < tMax - 0.2; t += 0.72) {
      for (const side of [-1, 1]) {
        const u = side * 5.45;
        if (Math.abs(t - gateT) < 0.4 || !canPlace(u, t, 0.45)) continue;
        addBlob(tg, (Math.round(t * 10) + side) % 2 ? m.hedgeA : m.hedgeB, 0.48, 1.25, 0.83, 0.82, u, 0.35, t, trackGeo, 1, t);
        addBlob(tg, m.hedgeB, 0.38, 1.3, 0.48, 0.78, u, 0.62, t, trackGeo, 1, t + 1);
      }
    }
    for (let u = -5.1; u <= 5.1; u += 0.78) {
      if (Math.abs(u) < 2.35) continue;
      if (!canPlace(u, gateT, 0.42)) continue;
      addBlob(tg, Math.round(u) % 2 ? m.hedgeA : m.hedgeB, 0.48, 0.92, 0.86, 1.2, u, 0.35, gateT, trackGeo, 1, u);
      addBlob(tg, m.hedgeB, 0.35, 0.95, 0.5, 1.25, u, 0.62, gateT, trackGeo, 1, u + 2);
    }
    const hydrangeas: Array<[number, number, THREE.Material]> = [
      [-2.65, 1.35, m.pink],
      [2.65, 1.65, m.blue],
      [-3.25, 3.25, m.cream],
      [3.35, 3.55, m.pink],
      [-2.85, Math.max(4.3, tMax - 0.65), m.blue],
      [2.85, Math.max(4.5, tMax - 0.6), m.cream],
    ];
    for (const [u, t, fm] of hydrangeas) {
      if (canPlace(u, t, 0.5)) addHydrangea(tg, m, u, t, 1.05, fm, trackGeo, u + t);
    }
    const benchU = -3.35;
    const benchT = Math.min(3.1, tMax - 1.05);
    if (benchT > 1.6 && canPlace(benchU, benchT, 0.9)) addGardenBench(tg, m, benchU, benchT, Math.PI * 0.5, trackGeo);
  } else {
    const deckHalfWidth = 2.65;
    const deckEnd = Math.min(3.15, Math.max(1.5, tMax - 0.85));
    const boardStep = 0.145;
    for (let t = 0.22, row = 0; t < deckEnd; t += boardStep, row++) {
      for (let u = -deckHalfWidth + 0.55; u < deckHalfWidth; u += 1.1) {
        const cx = u + 0.02;
        const wx = toWorldX(cx, t);
        const wz = toWorldZ(cx, t);
        if (Math.abs(wx) > 7.05 || Math.abs(wz) > 7.05) continue;
        if (isPointInFootprint(poly, wx, wz, -0.2)) continue;
        addBox(tg, m.wood, 1.075, 0.12, boardStep - 0.012, cx, 0.06, t, trackGeo);
      }
      void row;
    }
    for (const side of [-1, 1]) {
      addBox(tg, m.woodDark, 0.09, 0.14, Math.max(0.2, deckEnd), side * deckHalfWidth, 0.07, deckEnd * 0.5, trackGeo);
    }
    addBox(tg, m.woodDark, deckHalfWidth * 2 + 0.1, 0.14, 0.09, 0, 0.07, deckEnd, trackGeo);
    const stepT = deckEnd + 0.2;
    addBox(tg, m.wood, deckHalfWidth * 1.65, 0.075, 0.34, 0, 0.037, stepT, trackGeo);
    for (let t = stepT + 0.32, i = 0; t < tMax; t += 0.34, i++) {
      addBox(tg, i % 2 ? m.wood : m.woodDark, 1.38, 0.06, 0.27, 0, 0.025, t, trackGeo);
    }
    const planterPositions: Array<[number, number, number]> = [
      [-3.05, 1.2, 1.65],
      [3.05, 1.55, 1.75],
      [-3.5, Math.min(3.45, tMax - 0.6), 1.45],
    ];
    for (const [u, t, len] of planterPositions) {
      if (canPlace(u, t, 0.7)) addLongPlanter(tg, m, u, t, len, [m.cream, m.coral, m.pink], trackGeo);
    }
    const lampPositions: Array<[number, number]> = [
      [-2.35, Math.min(deckEnd + 0.55, tMax - 0.5)],
      [2.35, Math.min(deckEnd + 0.55, tMax - 0.5)],
    ];
    for (const [u, t] of lampPositions) {
      if (canPlace(u, t, 0.18, 0.08)) addLowPathLight(tg, m, u, t, 1.55, trackGeo, true);
    }
    const chairU = -1.95;
    const chairT = Math.min(1.55, deckEnd - 0.35);
    if (canPlace(chairU, chairT, 0.55, 0.05)) addOutdoorWoodChair(tg, m, chairU, chairT, -Math.PI * 0.34, trackGeo);
    addCheckedShrub(4.3, Math.min(3.1, tMax - 0.7), 1.05, [m.cream, m.pink], 71);
    addCheckedShrub(-4.5, Math.min(4.2, tMax - 0.7), 1.0, [m.lavender, m.cream], 73);
  }
}
