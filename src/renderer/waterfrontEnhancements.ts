import * as THREE from 'three/webgpu';
import type { BuildingDefId } from '../content/buildings';

export type EnhancedLandscapeDefId =
  | 'plaza_paver'
  | 'garden_bed'
  | 'waterfront_deck'
  | 'courtyard_hedge';

export interface LandscapeObstacleBox {
  /** Local center X/Z in meters (relative to 8x8m tile center). */
  cx: number;
  cz: number;
  /** Local half extents X/Z in meters. */
  hx: number;
  hz: number;
  /** Obstacle height above `surfaceY` in meters. */
  height: number;
}

export interface LandscapeWalkSurface {
  /** Walkable top surface Y height above world Y=0 (exact match with rendered mesh!). */
  surfaceY: number;
  /** Solid obstacle boxes on this tile (benches, planter walls, hedge sides) so player cannot walk through them. */
  obstacles: ReadonlyArray<LandscapeObstacleBox>;
}

const PLAZA_UMBRELLA: LandscapeObstacleBox = {
  cx: -2.2,
  cz: -1.9,
  hx: 1.08,
  hz: 1.0,
  height: 1.0,
};

const PLAZA_PLANTER: LandscapeObstacleBox = {
  cx: 2.6,
  cz: -2.5,
  hx: 0.6,
  hz: 0.6,
  height: 0.98,
};

const DECK_OBSTACLES: ReadonlyArray<LandscapeObstacleBox> = [
  { cx: -2.25, cz: 0.55, hx: 1.12, hz: 0.4, height: 0.88 },
  { cx: -2.65, cz: 3.05, hx: 0.78, hz: 0.46, height: 0.68 },
  { cx: 2.65, cz: 3.05, hx: 0.78, hz: 0.46, height: 0.68 },
  { cx: -3.35, cz: -3.35, hx: 0.22, hz: 0.22, height: 0.85 },
  { cx: 3.35, cz: -3.35, hx: 0.22, hz: 0.22, height: 0.85 },
  { cx: -2.8, cz: -3.52, hx: 0.16, hz: 0.16, height: 2.25 },
  { cx: 2.8, cz: -3.52, hx: 0.16, hz: 0.16, height: 2.25 },
];

const GARDEN_OBSTACLES: ReadonlyArray<LandscapeObstacleBox> = [
  { cx: 0, cz: -1.65, hx: 2.8, hz: 1.1, height: 0.62 },
  { cx: 0, cz: 1.15, hx: 1.32, hz: 0.36, height: 0.84 },
];

const COURTYARD_OBSTACLES: ReadonlyArray<LandscapeObstacleBox> = [
  { cx: -2.54, cz: 0, hx: 1.46, hz: 3.72, height: 1.2 },
  { cx: 2.54, cz: 0, hx: 1.46, hz: 3.72, height: 1.2 },
  { cx: -1.32, cz: 0, hx: 0.24, hz: 0.36, height: 2.55 },
  { cx: 1.32, cz: 0, hx: 0.24, hz: 0.36, height: 2.55 },
];

/**
 * Pure data-only query. It intentionally does not touch Three.js resources or DOM APIs.
 * Passing the same seed used by buildEnhancedLandscapeMesh also synchronizes plaza props.
 */
export function getLandscapeWalkSurface(
  defId: BuildingDefId,
  seed?: number,
): LandscapeWalkSurface | null {
  switch (defId) {
    case 'plaza_paver': {
      const obstacles: LandscapeObstacleBox[] = [];
      if (seed !== undefined) {
        const mode = Math.abs(normalizeSeed(seed)) % 3;
        if (mode === 0) obstacles.push({ ...PLAZA_UMBRELLA });
        if (mode === 1) obstacles.push({ ...PLAZA_PLANTER });
      }
      return { surfaceY: 0.14, obstacles };
    }
    case 'garden_bed':
      return { surfaceY: 0.14, obstacles: GARDEN_OBSTACLES.map((o) => ({ ...o })) };
    case 'waterfront_deck':
      return { surfaceY: 0.22, obstacles: DECK_OBSTACLES.map((o) => ({ ...o })) };
    case 'courtyard_hedge':
      return { surfaceY: 0.08, obstacles: COURTYARD_OBSTACLES.map((o) => ({ ...o })) };
    default:
      return null;
  }
}

interface MaterialOptions {
  color: string | number;
  roughness?: number;
  metalness?: number;
  map?: THREE.CanvasTexture;
  emissive?: string | number;
  emissiveIntensity?: number;
  side?: THREE.Side;
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
  rx?: number;
  rz?: number;
}

const textureCache = new Map<string, THREE.CanvasTexture>();
const materialCache = new Map<string, THREE.MeshStandardNodeMaterial>();
const geometryCache = new Map<string, THREE.BufferGeometry>();
const umbrellaWedgeGeometry = createUmbrellaWedgeGeometry();
const archCurve = createArchCurve();
const archTubeGeometry = new THREE.TubeGeometry(archCurve, 40, 0.17, 7, false);
const unitSphereGeometry = new THREE.SphereGeometry(1, 10, 7);
const flowerGeometry = new THREE.IcosahedronGeometry(1, 0);

function normalizeSeed(seed: number | undefined): number {
  if (seed === undefined || !Number.isFinite(seed)) return 0;
  return Math.trunc(seed);
}

function hashSeed(seed: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function createRng(seed: number, salt = 0): () => number {
  let state = hashSeed(seed, salt) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(size: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Landscape procedural texture requires CanvasRenderingContext2D.');
  return { canvas, ctx };
}

function finishTexture(key: string, canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.needsUpdate = true;
  textureCache.set(key, texture);
  return texture;
}

function getPaverTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('paver-warm-sandstone-v2');
  if (cached) return cached;

  const { canvas, ctx } = createCanvas(512);
  const rng = createRng(41731, 9);
  ctx.fillStyle = '#b8ae9c';
  ctx.fillRect(0, 0, 512, 512);

  const brickW = 64;
  const brickH = 32;
  const palette = ['#d9ceb9', '#d2c5ae', '#ddd3c1', '#cbbda5', '#e2d9c8', '#d6c9b2', '#c8bba5'];
  for (let row = -1; row < 17; row++) {
    const offset = (row & 1) * (brickW * 0.5);
    for (let col = -2; col < 10; col++) {
      const x = col * brickW + offset;
      const y = row * brickH;
      const color = palette[Math.floor(rng() * palette.length)]!;
      ctx.fillStyle = color;
      ctx.fillRect(x + 1.5, y + 1.5, brickW - 3, brickH - 3);

      ctx.fillStyle = `rgba(255,248,232,${0.045 + rng() * 0.055})`;
      ctx.fillRect(x + 3, y + 3, brickW - 7, 2);
      ctx.fillStyle = `rgba(110,94,72,${0.025 + rng() * 0.035})`;
      ctx.fillRect(x + 3, y + brickH - 5, brickW - 6, 2);
    }
  }

  for (let i = 0; i < 2400; i++) {
    const light = rng() > 0.48;
    ctx.fillStyle = light ? 'rgba(255,250,238,0.08)' : 'rgba(101,88,69,0.065)';
    const s = 0.5 + rng() * 1.3;
    ctx.fillRect(rng() * 512, rng() * 512, s, s);
  }

  ctx.strokeStyle = 'rgba(241,234,219,0.42)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 508, 508);
  return finishTexture('paver-warm-sandstone-v2', canvas);
}

function getWoodTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('deck-teak-cedar-v2');
  if (cached) return cached;

  const { canvas, ctx } = createCanvas(512);
  const rng = createRng(91357, 21);
  ctx.fillStyle = '#4d3422';
  ctx.fillRect(0, 0, 512, 512);
  const plankH = 25.6;
  const colors = ['#a97545', '#b98250', '#98673c', '#c08b58', '#ad7948', '#936039', '#b47d4b'];

  for (let row = 0; row < 20; row++) {
    const y = row * plankH;
    const base = colors[Math.floor(rng() * colors.length)]!;
    ctx.fillStyle = base;
    ctx.fillRect(0, y + 1.5, 512, plankH - 3);

    const joint = ((row * 193) % 390) + 50;
    ctx.fillStyle = 'rgba(67,42,25,0.72)';
    ctx.fillRect(joint, y + 2, 2, plankH - 4);

    for (let g = 0; g < 13; g++) {
      const gy = y + 4 + rng() * (plankH - 8);
      ctx.strokeStyle = rng() > 0.35 ? 'rgba(78,46,24,0.16)' : 'rgba(239,190,128,0.11)';
      ctx.lineWidth = 0.6 + rng() * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 32; x <= 512; x += 32) {
        ctx.lineTo(x, gy + Math.sin(x * 0.025 + row + g) * 0.8);
      }
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,219,167,0.10)';
    ctx.fillRect(0, y + 2, 512, 1);
  }

  return finishTexture('deck-teak-cedar-v2', canvas);
}

function getGrassTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('courtyard-lawn-v2');
  if (cached) return cached;

  const { canvas, ctx } = createCanvas(512);
  const rng = createRng(77123, 4);
  ctx.fillStyle = '#78965c';
  ctx.fillRect(0, 0, 512, 512);
  const greens = ['#6f8d53', '#829f65', '#88a66b', '#67854d', '#91aa74', '#78955c'];
  for (let i = 0; i < 12500; i++) {
    ctx.fillStyle = greens[Math.floor(rng() * greens.length)]!;
    const x = rng() * 512;
    const y = rng() * 512;
    ctx.fillRect(x, y, 1 + rng() * 2.2, 1 + rng() * 3.5);
  }
  return finishTexture('courtyard-lawn-v2', canvas);
}

function getHedgeTexture(): THREE.CanvasTexture {
  const cached = textureCache.get('boxwood-leaf-v2');
  if (cached) return cached;

  const { canvas, ctx } = createCanvas(256);
  const rng = createRng(38191, 7);
  ctx.fillStyle = '#4f733e';
  ctx.fillRect(0, 0, 256, 256);
  const colors = ['#426535', '#5f834b', '#6c9054', '#537a40', '#78975d'];
  for (let i = 0; i < 4600; i++) {
    ctx.fillStyle = colors[Math.floor(rng() * colors.length)]!;
    ctx.beginPath();
    ctx.ellipse(rng() * 256, rng() * 256, 1.2 + rng() * 2.2, 0.8 + rng() * 1.6, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture('boxwood-leaf-v2', canvas, 3, 3);
}

function material(key: string, options: MaterialOptions): THREE.MeshStandardNodeMaterial {
  const cached = materialCache.get(key);
  if (cached) return cached;
  const created = new THREE.MeshStandardNodeMaterial({
    color: options.color,
    roughness: options.roughness ?? 0.86,
    metalness: options.metalness ?? 0,
    map: options.map,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 0,
    side: options.side ?? THREE.FrontSide,
  });
  materialCache.set(key, created);
  return created;
}

const M = {
  paver: () => material('paver-shared', { color: 0xffffff, map: getPaverTexture(), roughness: 0.93 }),
  paverTrim: () => material('paver-trim', { color: '#ded5c4', roughness: 0.9 }),
  wood: () => material('deck-wood-shared', { color: 0xffffff, map: getWoodTexture(), roughness: 0.84 }),
  darkWood: () => material('dark-treated-wood', { color: '#65472f', roughness: 0.9 }),
  benchWood: () => material('warm-bench-wood', { color: '#9b683e', roughness: 0.78 }),
  lightWood: () => material('table-warm-wood', { color: '#b88758', roughness: 0.8 }),
  iron: () => material('cast-iron', { color: '#343833', roughness: 0.58, metalness: 0.55 }),
  copper: () => material('aged-copper', { color: '#9a6944', roughness: 0.42, metalness: 0.72 }),
  rope: () => material('hemp-rope', { color: '#b89b68', roughness: 1 }),
  lampGlow: () =>
    material('lamp-warm-glow-065', {
      color: '#ffe1a3',
      emissive: '#ffb85c',
      emissiveIntensity: 0.65,
      roughness: 0.38,
    }),
  stone: () => material('garden-stone', { color: '#cbbfa9', roughness: 0.94 }),
  stoneCap: () => material('garden-stone-cap', { color: '#ddd3c0', roughness: 0.91 }),
  granite: () => material('granite-pier', { color: '#aaa79f', roughness: 0.88 }),
  graniteCap: () => material('granite-cap', { color: '#c3bfb5', roughness: 0.84 }),
  soil: () => material('rich-garden-soil', { color: '#544331', roughness: 1 }),
  terracotta: () => material('terracotta-pot', { color: '#b96847', roughness: 0.88 }),
  terracottaDark: () => material('terracotta-rim', { color: '#995235', roughness: 0.9 }),
  cream: () => material('umbrella-cream', { color: '#efe4c8', roughness: 0.88, side: THREE.DoubleSide }),
  sage: () => material('umbrella-sage', { color: '#91a68b', roughness: 0.88, side: THREE.DoubleSide }),
  coral: () => material('umbrella-terracotta', { color: '#c87b61', roughness: 0.88, side: THREE.DoubleSide }),
  ceramic: () => material('coffee-ceramic', { color: '#f2ede2', roughness: 0.48 }),
  coffee: () => material('coffee-liquid', { color: '#4b2e1e', roughness: 0.45 }),
  grass: () => material('lawn-shared', { color: 0xffffff, map: getGrassTexture(), roughness: 1 }),
  hedge: () => material('boxwood-shared', { color: '#b7c7a4', map: getHedgeTexture(), roughness: 0.96 }),
  hedgeTop: () => material('boxwood-top', { color: '#698b50', roughness: 0.97 }),
  leafDark: () => material('leaf-dark', { color: '#4c713f', roughness: 0.95 }),
  leafMid: () => material('leaf-mid', { color: '#638b4d', roughness: 0.95 }),
  leafLight: () => material('leaf-light', { color: '#7ea061', roughness: 0.94 }),
  leafSage: () => material('leaf-sage', { color: '#86a070', roughness: 0.95 }),
  flowerCoral: () => material('flower-coral', { color: '#e58f87', roughness: 0.84 }),
  flowerYellow: () => material('flower-yellow', { color: '#f0d576', roughness: 0.84 }),
  flowerLavender: () => material('flower-lavender', { color: '#ae9bd2', roughness: 0.84 }),
  flowerCream: () => material('flower-cream', { color: '#f4ecd9', roughness: 0.84 }),
  flowerPink: () => material('flower-vine-pink', { color: '#edb7c2', roughness: 0.84 }),
  flowerWhite: () => material('flower-vine-white', { color: '#f5eee3', roughness: 0.84 }),
};

function boxGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `b:${w.toFixed(4)}:${h.toFixed(4)}:${d.toFixed(4)}`;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geometryCache.set(key, geo);
  }
  return geo;
}

function cylinderGeometry(rt: number, rb: number, h: number, segments = 12): THREE.BufferGeometry {
  const key = `c:${rt.toFixed(4)}:${rb.toFixed(4)}:${h.toFixed(4)}:${segments}`;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.CylinderGeometry(rt, rb, h, segments);
    geometryCache.set(key, geo);
  }
  return geo;
}

function coneGeometry(r: number, h: number, segments = 12): THREE.BufferGeometry {
  return cylinderGeometry(0.001, r, h, segments);
}

function torusGeometry(radius: number, tube: number): THREE.BufferGeometry {
  const key = `t:${radius}:${tube}`;
  let geo = geometryCache.get(key);
  if (!geo) {
    geo = new THREE.TorusGeometry(radius, tube, 7, 20);
    geometryCache.set(key, geo);
  }
  return geo;
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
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
): THREE.Mesh {
  return addMesh(parent, boxGeometry(w, h, d), mat, x, y, z);
}

function addCylinder(
  parent: THREE.Object3D,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  segments = 12,
): THREE.Mesh {
  return addMesh(parent, cylinderGeometry(rt, rb, h, segments), mat, x, y, z);
}

function addInstances(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  transforms: ReadonlyArray<InstanceTransform>,
): THREE.InstancedMesh | null {
  if (transforms.length === 0) return null;
  const instanced = new THREE.InstancedMesh(geometry, mat, transforms.length);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < transforms.length; i++) {
    const t = transforms[i]!;
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0);
    dummy.scale.set(t.sx, t.sy, t.sz);
    dummy.updateMatrix();
    instanced.setMatrixAt(i, dummy.matrix);
  }
  instanced.instanceMatrix.needsUpdate = true;
  instanced.castShadow = true;
  instanced.receiveShadow = true;
  instanced.computeBoundingSphere();
  parent.add(instanced);
  return instanced;
}

function createUmbrellaWedgeGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const r = 1.18;
  const a = Math.PI / 4;
  const positions = new Float32Array([
    0, 0.39, 0,
    r * Math.cos(a), 0, r * Math.sin(a),
    r, 0, 0,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createArchCurve(): THREE.CatmullRomCurve3 {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const theta = Math.PI - (i / 16) * Math.PI;
    points.push(new THREE.Vector3(1.28 * Math.cos(theta), 2.62 + 0.95 * Math.sin(theta), 0));
  }
  return new THREE.CatmullRomCurve3(points);
}

function addShrubCluster(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  rng: () => number,
  materials: ReadonlyArray<THREE.Material> = [M.leafDark(), M.leafMid(), M.leafLight()],
): void {
  const count = 4 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.7;
    const distance = i === 0 ? 0 : radius * (0.28 + rng() * 0.35);
    const sx = radius * (0.58 + rng() * 0.3);
    const sy = radius * (0.38 + rng() * 0.25);
    const sz = radius * (0.56 + rng() * 0.3);
    const mesh = addMesh(
      parent,
      unitSphereGeometry,
      materials[Math.floor(rng() * materials.length)]!,
      x + Math.cos(angle) * distance,
      y + sy * 0.58 + (i === 0 ? radius * 0.13 : 0),
      z + Math.sin(angle) * distance,
    );
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set((rng() - 0.5) * 0.22, rng() * Math.PI, (rng() - 0.5) * 0.22);
  }
}

function addFlowerSpikes(
  parent: THREE.Object3D,
  positions: ReadonlyArray<{ x: number; y: number; z: number; scale?: number }>,
  mat: THREE.Material,
  seed: number,
  salt: number,
): void {
  const rng = createRng(seed, salt);
  const transforms: InstanceTransform[] = [];
  for (const p of positions) {
    const s = p.scale ?? 1;
    for (let k = 0; k < 3; k++) {
      transforms.push({
        x: p.x + (rng() - 0.5) * 0.07 * s,
        y: p.y + k * 0.075 * s,
        z: p.z + (rng() - 0.5) * 0.07 * s,
        sx: (0.075 - k * 0.012) * s,
        sy: 0.085 * s,
        sz: (0.075 - k * 0.012) * s,
        ry: rng() * Math.PI,
      });
    }
  }
  addInstances(parent, flowerGeometry, mat, transforms);
}

function buildCoffeeChair(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotationY: number,
): void {
  const chair = new THREE.Group();
  chair.position.set(x, y, z);
  chair.rotation.y = rotationY;
  parent.add(chair);

  addBox(chair, 0.48, 0.055, 0.45, 0, 0.43, 0, M.lightWood());
  for (const sx of [-0.2, 0.2]) {
    for (const sz of [-0.18, 0.18]) {
      const leg = addCylinder(chair, 0.021, 0.025, 0.43, sx, 0.215, sz, M.iron(), 8);
      leg.rotation.z = sx * 0.12;
    }
    addCylinder(chair, 0.019, 0.019, 0.53, sx, 0.68, -0.2, M.iron(), 8).rotation.x = -0.12;
  }
  for (let i = 0; i < 4; i++) {
    const slat = addBox(chair, 0.47, 0.065, 0.035, 0, 0.63 + i * 0.1, -0.205 - i * 0.014, M.lightWood());
    slat.rotation.x = -0.12;
  }
  for (const sx of [-0.25, 0.25]) {
    const arm = addBox(chair, 0.035, 0.035, 0.4, sx, 0.64, -0.01, M.iron());
    arm.rotation.x = -0.08;
  }
}

function buildCoffeeSet(parent: THREE.Object3D): void {
  const cx = -2.2;
  const cz = -1.9;
  const y = 0.14;
  const group = new THREE.Group();
  group.position.set(cx, y, cz);
  parent.add(group);

  addCylinder(group, 0.3, 0.36, 0.045, 0, 0.0225, 0, M.iron(), 16);
  addCylinder(group, 0.055, 0.075, 0.69, 0, 0.37, 0, M.iron(), 12);
  addCylinder(group, 0.53, 0.53, 0.065, 0, 0.72, 0, M.lightWood(), 28);
  addCylinder(group, 0.55, 0.55, 0.025, 0, 0.695, 0, M.darkWood(), 28);

  buildCoffeeChair(group, -0.79, 0, 0.04, -Math.PI * 0.5);
  buildCoffeeChair(group, 0.79, 0, -0.04, Math.PI * 0.5);

  for (const cupX of [-0.2, 0.21]) {
    addCylinder(group, 0.085, 0.085, 0.012, cupX, 0.761, 0.08, M.ceramic(), 14);
    addCylinder(group, 0.047, 0.039, 0.09, cupX, 0.81, 0.08, M.ceramic(), 14);
    addCylinder(group, 0.039, 0.039, 0.006, cupX, 0.856, 0.08, M.coffee(), 12);
  }
  addCylinder(group, 0.1, 0.075, 0.15, 0.02, 0.828, -0.18, M.terracotta(), 12);

  addCylinder(group, 0.032, 0.038, 2.46, 0, 1.23, 0, M.darkWood(), 10);
  const canopy = new THREE.Group();
  canopy.position.set(0, 2.34, 0);
  canopy.rotation.y = Math.PI / 8;
  group.add(canopy);
  const stripes = [M.cream(), M.sage(), M.cream(), M.coral()];
  for (let i = 0; i < 8; i++) {
    const wedge = new THREE.Mesh(umbrellaWedgeGeometry, stripes[i % stripes.length]);
    wedge.rotation.y = (i * Math.PI) / 4;
    wedge.castShadow = true;
    wedge.receiveShadow = true;
    canopy.add(wedge);
  }
  addCylinder(group, 0.055, 0.055, 0.1, 0, 2.77, 0, M.copper(), 10);
  addMesh(group, coneGeometry(0.07, 0.11, 10), M.copper(), 0, 2.86, 0);
}

function buildTieredPlanter(parent: THREE.Object3D, seed: number): void {
  const cx = 2.6;
  const cz = -2.5;
  const y = 0.14;
  const group = new THREE.Group();
  group.position.set(cx, y, cz);
  parent.add(group);

  addCylinder(group, 0.42, 0.34, 0.08, 0, 0.04, 0, M.terracottaDark(), 18);
  addCylinder(group, 0.53, 0.4, 0.46, 0, 0.31, 0, M.terracotta(), 20);
  addCylinder(group, 0.57, 0.57, 0.075, 0, 0.55, 0, M.terracottaDark(), 20);
  addCylinder(group, 0.49, 0.49, 0.025, 0, 0.595, 0, M.soil(), 20);
  addCylinder(group, 0.11, 0.15, 0.24, 0, 0.7, 0, M.terracottaDark(), 14);
  addCylinder(group, 0.34, 0.22, 0.3, 0, 0.91, 0, M.terracotta(), 18);
  addCylinder(group, 0.38, 0.38, 0.06, 0, 1.07, 0, M.terracottaDark(), 18);
  addCylinder(group, 0.31, 0.31, 0.02, 0, 1.105, 0, M.soil(), 18);

  const rng = createRng(seed, 52);
  addShrubCluster(group, 0, 0.59, 0, 0.54, rng);
  addShrubCluster(group, 0, 1.1, 0, 0.38, rng, [M.leafMid(), M.leafLight(), M.leafSage()]);

  const blooms: Array<{ x: number; y: number; z: number; scale: number }> = [];
  for (let i = 0; i < 18; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.15 + rng() * 0.3;
    blooms.push({ x: Math.cos(a) * r, y: 0.92 + rng() * 0.2, z: Math.sin(a) * r, scale: 0.85 });
  }
  addFlowerSpikes(group, blooms, M.flowerYellow(), seed, 53);
}

function buildPlaza(parent: THREE.Group, seed: number): void {
  addBox(parent, 8, 0.14, 8, 0, 0.07, 0, M.paver());

  const mode = Math.abs(normalizeSeed(seed)) % 3;
  if (mode === 0) buildCoffeeSet(parent);
  else if (mode === 1) buildTieredPlanter(parent, seed);
}

function buildRopeCoil(parent: THREE.Object3D, x: number, y: number, z: number): void {
  for (let i = 0; i < 3; i++) {
    const ring = addMesh(parent, torusGeometry(0.165 + i * 0.008, 0.027), M.rope(), x, y + i * 0.055, z);
    ring.rotation.x = Math.PI * 0.5;
  }
}

function buildBollard(parent: THREE.Object3D, x: number, z: number): void {
  addCylinder(parent, 0.19, 0.23, 0.12, x, 0.28, z, M.darkWood(), 12);
  addCylinder(parent, 0.135, 0.155, 0.67, x, 0.64, z, M.darkWood(), 12);
  addCylinder(parent, 0.2, 0.16, 0.1, x, 0.99, z, M.darkWood(), 12);
  buildRopeCoil(parent, x, 0.48, z);
}

function buildDeckLamp(parent: THREE.Object3D, x: number, z: number): void {
  addBox(parent, 0.34, 0.1, 0.34, x, 0.27, z, M.darkWood());
  addCylinder(parent, 0.07, 0.09, 1.92, x, 1.28, z, M.darkWood(), 10);
  addBox(parent, 0.36, 0.06, 0.36, x, 2.25, z, M.copper());
  addCylinder(parent, 0.15, 0.15, 0.34, x, 2.43, z, M.lampGlow(), 8);
  for (const dx of [-0.17, 0.17]) {
    for (const dz of [-0.17, 0.17]) {
      addBox(parent, 0.028, 0.36, 0.028, x + dx, 2.43, z + dz, M.copper());
    }
  }
  addBox(parent, 0.42, 0.055, 0.42, x, 2.62, z, M.copper());
  addMesh(parent, coneGeometry(0.31, 0.2, 4), M.copper(), x, 2.74, z).rotation.y = Math.PI * 0.25;
  addCylinder(parent, 0.035, 0.035, 0.12, x, 2.89, z, M.copper(), 8);
}

function buildPlanterBox(
  parent: THREE.Object3D,
  cx: number,
  cz: number,
  seed: number,
): void {
  const y = 0.22;
  addBox(parent, 1.52, 0.42, 0.88, cx, y + 0.21, cz, M.benchWood());
  addBox(parent, 1.62, 0.075, 0.98, cx, y + 0.43, cz, M.darkWood());
  addBox(parent, 1.4, 0.035, 0.76, cx, y + 0.48, cz, M.soil());
  for (const dx of [-0.62, 0.62]) {
    addBox(parent, 0.075, 0.44, 0.95, cx + dx, y + 0.22, cz, M.darkWood());
  }

  const rng = createRng(seed, Math.round((cx + 5) * 31 + cz * 17));
  for (const dx of [-0.43, 0, 0.43]) {
    addShrubCluster(parent, cx + dx, y + 0.48, cz + (rng() - 0.5) * 0.12, 0.34, rng, [
      M.leafDark(),
      M.leafMid(),
      M.leafSage(),
    ]);
  }
  const flowers: Array<{ x: number; y: number; z: number; scale: number }> = [];
  for (let i = 0; i < 16; i++) {
    flowers.push({
      x: cx + (rng() - 0.5) * 1.15,
      y: y + 0.83 + rng() * 0.12,
      z: cz + (rng() - 0.5) * 0.55,
      scale: 0.78,
    });
  }
  addFlowerSpikes(parent, flowers, M.flowerCoral(), seed, 61);
}

function buildBench(
  parent: THREE.Object3D,
  cx: number,
  surfaceY: number,
  cz: number,
  length: number,
  facingZ: 1 | -1,
  ornateIron: boolean,
): void {
  const group = new THREE.Group();
  group.position.set(cx, surfaceY, cz);
  parent.add(group);
  const backZ = -facingZ * 0.25;

  for (let i = 0; i < 5; i++) {
    addBox(group, length, 0.055, 0.085, 0, 0.45, -0.2 + i * 0.1, M.benchWood());
  }
  for (let i = 0; i < 4; i++) {
    const slat = addBox(group, length, 0.075, 0.045, 0, 0.62 + i * 0.105, backZ - facingZ * i * 0.018, M.benchWood());
    slat.rotation.x = -facingZ * 0.12;
  }

  const legXs = [-length * 0.41, length * 0.41];
  for (const lx of legXs) {
    for (const lz of [-0.2, 0.2]) {
      addCylinder(group, 0.035, 0.045, 0.44, lx, 0.22, lz, M.iron(), 8);
    }
    addBox(group, 0.075, 0.075, 0.58, lx, 0.4, 0, M.iron());
    const backPost = addCylinder(group, 0.03, 0.035, 0.92, lx, 0.47, backZ, M.iron(), 8);
    backPost.rotation.x = -facingZ * 0.11;
    addBox(group, 0.055, 0.055, 0.48, lx, 0.67, backZ * 0.35, M.iron());
    if (ornateIron) {
      const scroll = addMesh(group, torusGeometry(0.115, 0.022), M.iron(), lx, 0.27, 0);
      scroll.rotation.y = Math.PI * 0.5;
      const armCurl = addMesh(group, torusGeometry(0.085, 0.018), M.iron(), lx, 0.65, 0.12);
      armCurl.rotation.y = Math.PI * 0.5;
    }
  }
  addBox(group, length * 0.88, 0.045, 0.045, 0, 0.22, 0, M.iron());
}

function buildDeck(parent: THREE.Group, seed: number): void {
  addBox(parent, 8, 0.22, 8, 0, 0.11, 0, M.wood());

  // Perimeter fascia and transverse/longitudinal bearers remain below the walking plane.
  addBox(parent, 7.96, 0.16, 0.12, 0, -0.02, -3.96, M.darkWood());
  addBox(parent, 7.96, 0.16, 0.12, 0, -0.02, 3.96, M.darkWood());
  addBox(parent, 0.12, 0.16, 7.96, -3.96, -0.02, 0, M.darkWood());
  addBox(parent, 0.12, 0.16, 7.96, 3.96, -0.02, 0, M.darkWood());

  for (const z of [-3.4, 0, 3.4]) {
    addBox(parent, 7.5, 0.2, 0.24, 0, -0.12, z, M.darkWood());
  }
  for (const x of [-3.4, 0, 3.4]) {
    addBox(parent, 0.24, 0.18, 7.5, x, -0.11, 0, M.darkWood());
  }

  const pilePositions: ReadonlyArray<readonly [number, number]> = [
    [-3.4, -3.4],
    [0, -3.4],
    [3.4, -3.4],
    [-3.4, 3.4],
    [0, 3.4],
    [3.4, 3.4],
    [-3.4, 0],
    [3.4, 0],
  ];
  for (const [x, z] of pilePositions) {
    addCylinder(parent, 0.16, 0.2, 1.9, x, -0.9, z, M.darkWood(), 10);
    addCylinder(parent, 0.175, 0.175, 0.06, x, 0.01, z, M.copper(), 10);
  }

  buildBollard(parent, -3.35, -3.35);
  buildBollard(parent, 3.35, -3.35);
  buildDeckLamp(parent, -2.8, -3.52);
  buildDeckLamp(parent, 2.8, -3.52);

  buildPlanterBox(parent, -2.65, 3.05, seed);
  buildPlanterBox(parent, 2.65, 3.05, seed + 101);

  // River-facing bench on the west side: back is on +Z, view opens toward -Z.
  buildBench(parent, -2.25, 0.22, 0.55, 2.12, -1, false);

  // A low rope swag visually ties the front mooring hardware together without crossing the walkway.
  const ropeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.35, 0.73, -3.35),
    new THREE.Vector3(-3.05, 0.52, -3.42),
    new THREE.Vector3(-2.8, 0.61, -3.52),
  ]);
  const ropeGeo = new THREE.TubeGeometry(ropeCurve, 12, 0.022, 6, false);
  addMesh(parent, ropeGeo, M.rope(), 0, 0, 0);
}

function buildMiniStoneLamp(parent: THREE.Object3D, x: number, y: number, z: number): void {
  addBox(parent, 0.28, 0.09, 0.28, x, y + 0.045, z, M.stone());
  addCylinder(parent, 0.09, 0.11, 0.18, x, y + 0.18, z, M.stoneCap(), 8);
  addBox(parent, 0.2, 0.19, 0.2, x, y + 0.36, z, M.lampGlow());
  addBox(parent, 0.31, 0.065, 0.31, x, y + 0.49, z, M.stoneCap());
  addMesh(parent, coneGeometry(0.2, 0.13, 4), M.stone(), x, y + 0.585, z).rotation.y = Math.PI * 0.25;
}

function buildGardenBed(parent: THREE.Group, seed: number): void {
  // Exact same cached paver material and surface height as plaza_paver.
  addBox(parent, 8, 0.14, 8, 0, 0.07, 0, M.paver());

  const cx = 0;
  const cz = -1.65;
  const y = 0.14;
  const w = 5.6;
  const d = 2.2;
  const wallH = 0.46;
  const wallT = 0.23;

  // Four separate stone walls keep the planter visually hollow and sharply dimensioned.
  addBox(parent, w, wallH, wallT, cx, y + wallH * 0.5, cz - d * 0.5 + wallT * 0.5, M.stone());
  addBox(parent, w, wallH, wallT, cx, y + wallH * 0.5, cz + d * 0.5 - wallT * 0.5, M.stone());
  addBox(parent, wallT, wallH, d - wallT * 2, cx - w * 0.5 + wallT * 0.5, y + wallH * 0.5, cz, M.stone());
  addBox(parent, wallT, wallH, d - wallT * 2, cx + w * 0.5 - wallT * 0.5, y + wallH * 0.5, cz, M.stone());

  addBox(parent, w + 0.08, 0.085, 0.31, cx, y + wallH + 0.025, cz - d * 0.5 + wallT * 0.5, M.stoneCap());
  addBox(parent, w + 0.08, 0.085, 0.31, cx, y + wallH + 0.025, cz + d * 0.5 - wallT * 0.5, M.stoneCap());
  addBox(parent, 0.31, 0.085, d - 0.22, cx - w * 0.5 + wallT * 0.5, y + wallH + 0.025, cz, M.stoneCap());
  addBox(parent, 0.31, 0.085, d - 0.22, cx + w * 0.5 - wallT * 0.5, y + wallH + 0.025, cz, M.stoneCap());

  // Subtle coursed-stone joints and a recessed base plinth.
  addBox(parent, w + 0.06, 0.075, d + 0.06, cx, y + 0.0375, cz, M.stoneCap());
  for (let i = -3; i <= 3; i++) {
    addBox(parent, 0.018, 0.31, 0.012, i * 0.72, y + 0.25, cz + d * 0.5 + 0.004, M.stoneCap());
  }

  addBox(parent, 5.12, 0.11, 1.72, cx, y + 0.46, cz, M.soil());
  const rng = createRng(seed, 302);
  const shrubPositions: ReadonlyArray<readonly [number, number, number]> = [
    [-2.05, -1.9, 0.44],
    [-1.35, -1.35, 0.39],
    [-0.75, -1.95, 0.5],
    [-0.15, -1.35, 0.38],
    [0.45, -1.92, 0.52],
    [1.12, -1.32, 0.4],
    [1.75, -1.92, 0.47],
    [2.18, -1.25, 0.34],
    [-1.85, -1.2, 0.31],
    [0.1, -2.2, 0.32],
    [1.55, -2.18, 0.33],
  ];
  for (const [sx, sz, r] of shrubPositions) {
    addShrubCluster(parent, sx, y + 0.5, sz, r, rng, [M.leafDark(), M.leafMid(), M.leafLight(), M.leafSage()]);
  }

  const colorBuckets = [[], [], [], []] as Array<Array<{ x: number; y: number; z: number; scale: number }>>;
  for (let i = 0; i < 88; i++) {
    const px = -2.35 + rng() * 4.7;
    const pz = cz - 0.72 + rng() * 1.44;
    const bucket = i % 4;
    colorBuckets[bucket]!.push({ x: px, y: y + 0.83 + rng() * 0.24, z: pz, scale: 0.82 + rng() * 0.35 });
  }
  addFlowerSpikes(parent, colorBuckets[0]!, M.flowerCoral(), seed, 310);
  addFlowerSpikes(parent, colorBuckets[1]!, M.flowerYellow(), seed, 311);
  addFlowerSpikes(parent, colorBuckets[2]!, M.flowerLavender(), seed, 312);
  addFlowerSpikes(parent, colorBuckets[3]!, M.flowerCream(), seed, 313);

  buildMiniStoneLamp(parent, -2.32, y + 0.51, -0.92);
  buildMiniStoneLamp(parent, 2.32, y + 0.51, -0.92);

  buildBench(parent, 0, 0.14, 1.15, 2.55, 1, true);
}

function buildHedgeSide(parent: THREE.Object3D, side: -1 | 1): void {
  const cx = side * 2.54;
  const baseY = 0.08;

  // Two inset boxwood tiers create a tailored double hedge profile.
  addBox(parent, 2.86, 0.7, 7.38, cx, baseY + 0.35, 0, M.hedge());
  addBox(parent, 2.54, 0.48, 7.22, cx + side * 0.04, baseY + 0.9, 0, M.hedge());

  const rng = createRng(side < 0 ? 5119 : 6203, 77);
  const topPads: InstanceTransform[] = [];
  for (let i = 0; i < 24; i++) {
    const z = -3.45 + (i / 23) * 6.9;
    topPads.push({
      x: cx + (rng() - 0.5) * 1.25,
      y: baseY + 1.12 + rng() * 0.035,
      z,
      sx: 0.47 + rng() * 0.12,
      sy: 0.14 + rng() * 0.04,
      sz: 0.31 + rng() * 0.08,
      ry: (rng() - 0.5) * 0.35,
    });
  }
  addInstances(parent, unitSphereGeometry, M.hedgeTop(), topPads);

  // Low stone curb grounds both hedges.
  addBox(parent, 2.92, 0.1, 7.46, cx, baseY + 0.05, 0, M.graniteCap());
}

function buildArchPier(parent: THREE.Object3D, x: number): void {
  addBox(parent, 0.56, 0.14, 0.72, x, 0.15, 0, M.graniteCap());
  addBox(parent, 0.48, 2.34, 0.64, x, 1.32, 0, M.granite());
  addBox(parent, 0.62, 0.12, 0.78, x, 2.55, 0, M.graniteCap());
  addCylinder(parent, 0.13, 0.18, 0.12, x, 2.67, 0, M.graniteCap(), 10);
}

function buildCourtyardHedge(parent: THREE.Group, seed: number): void {
  // Grass top is y=.08; stepping stones are inset so their top is also exactly y=.08.
  addBox(parent, 8, 0.08, 8, 0, 0.04, 0, M.grass());
  const rng = createRng(seed, 404);
  for (let i = 0; i < 9; i++) {
    const z = -3.48 + i * 0.87;
    const w = 1.04 + (rng() - 0.5) * 0.16;
    const d = 0.64 + (rng() - 0.5) * 0.1;
    const stone = addBox(parent, w, 0.014, d, (rng() - 0.5) * 0.08, 0.073, z, i % 2 ? M.stoneCap() : M.paverTrim());
    stone.rotation.y = (rng() - 0.5) * 0.045;
  }

  buildHedgeSide(parent, -1);
  buildHedgeSide(parent, 1);
  buildArchPier(parent, -1.32);
  buildArchPier(parent, 1.32);

  // Stone ball finials at the outer hedge entrances, kept clear of the walkway.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * 1.55;
      const z = sz * 3.64;
      addBox(parent, 0.46, 0.28, 0.46, x, 1.3, z, M.granite());
      addBox(parent, 0.55, 0.08, 0.55, x, 1.48, z, M.graniteCap());
      const ball = addMesh(parent, unitSphereGeometry, M.graniteCap(), x, 1.73, z);
      ball.scale.set(0.2, 0.2, 0.2);
    }
  }

  // Inner leg faces sit at x=±1.11, leaving the full [-1.08,+1.08] path unobstructed.
  for (const side of [-1, 1]) {
    addCylinder(parent, 0.16, 0.19, 2.53, side * 1.28, 1.34, 0, M.hedge(), 10);
  }

  const arch = addMesh(parent, archTubeGeometry, M.hedge(), 0, 0, 0);
  arch.castShadow = true;

  const archLeaves: InstanceTransform[] = [];
  const pinkFlowers: Array<{ x: number; y: number; z: number; scale: number }> = [];
  const whiteFlowers: Array<{ x: number; y: number; z: number; scale: number }> = [];
  const vineRng = createRng(seed, 409);
  for (let i = 0; i < 44; i++) {
    const t = i / 43;
    const p = archCurve.getPoint(t);
    const sideOffset = (vineRng() - 0.5) * 0.34;
    archLeaves.push({
      x: p.x,
      y: p.y + 0.08 + (vineRng() - 0.5) * 0.12,
      z: sideOffset,
      sx: 0.25 + vineRng() * 0.12,
      sy: 0.18 + vineRng() * 0.07,
      sz: 0.23 + vineRng() * 0.11,
      ry: vineRng() * Math.PI,
      rz: (vineRng() - 0.5) * 0.4,
    });
    if (i % 2 === 0) {
      const target = i % 4 === 0 ? pinkFlowers : whiteFlowers;
      target.push({
        x: p.x + (vineRng() - 0.5) * 0.22,
        y: p.y + 0.22,
        z: sideOffset + (vineRng() - 0.5) * 0.25,
        scale: 0.85,
      });
    }
  }
  addInstances(parent, unitSphereGeometry, M.leafMid(), archLeaves);
  addFlowerSpikes(parent, pinkFlowers, M.flowerPink(), seed, 411);
  addFlowerSpikes(parent, whiteFlowers, M.flowerWhite(), seed, 412);
}

/**
 * Builds a deterministic 8 × 8 m enhanced landscape group with cached geometry,
 * materials, and procedural textures. All solid layouts correspond to the SSOT query.
 */
export function buildEnhancedLandscapeMesh(
  defId: EnhancedLandscapeDefId,
  seed?: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `enhanced-landscape-${defId}`;
  const resolvedSeed = normalizeSeed(seed);
  group.userData.landscapeDefId = defId;
  group.userData.seed = resolvedSeed;

  switch (defId) {
    case 'plaza_paver':
      buildPlaza(group, resolvedSeed);
      break;
    case 'waterfront_deck':
      buildDeck(group, resolvedSeed);
      break;
    case 'garden_bed':
      buildGardenBed(group, resolvedSeed);
      break;
    case 'courtyard_hedge':
      buildCourtyardHedge(group, resolvedSeed);
      break;
  }

  const walk = getLandscapeWalkSurface(defId, resolvedSeed);
  if (walk) group.userData.walkSurface = walk;
  return group;
}
