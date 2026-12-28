import * as THREE from 'three/webgpu';
import type { BuildingDefId } from '../content/buildings';
import type { BuildingInstance } from '../simulation/types';

const textureCache = new Map<string, THREE.CanvasTexture>();

type MaterialOptions = {
  map?: THREE.Texture;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  emissiveMap?: THREE.Texture;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
};

function material(color: THREE.ColorRepresentation, options: MaterialOptions = {}): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.color.set(color);
  mat.roughness = options.roughness ?? 0.82;
  mat.metalness = options.metalness ?? 0;
  if (options.map) mat.map = options.map;
  if (options.emissive !== undefined) mat.emissive.set(options.emissive);
  if (options.emissiveIntensity !== undefined) mat.emissiveIntensity = options.emissiveIntensity;
  if (options.emissiveMap) mat.emissiveMap = options.emissiveMap;
  if (options.transparent) mat.transparent = true;
  if (options.opacity !== undefined) mat.opacity = options.opacity;
  if (options.side !== undefined) mat.side = options.side;
  return mat;
}

function canvasTexture(
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const cacheKey = `${key}|${repeatX}|${repeatY}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable');
  draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  textureCache.set(cacheKey, tex);
  return tex;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function plasterTexture(): THREE.CanvasTexture {
  return canvasTexture('hostel-warm-plaster', 256, 256, (ctx, w, h) => {
    const random = seededRandom(17);
    ctx.fillStyle = '#ead5a6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) {
      const value = 195 + Math.floor(random() * 48);
      ctx.fillStyle = `rgba(${value + 15},${value},${value - 35},${0.035 + random() * 0.06})`;
      const size = 1 + random() * 3;
      ctx.fillRect(random() * w, random() * h, size, size);
    }
    for (let i = 0; i < 28; i++) {
      const x = random() * w;
      const y = random() * h;
      const radius = 8 + random() * 28;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, 'rgba(176,137,83,0.055)');
      gradient.addColorStop(1, 'rgba(176,137,83,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }, 3, 2);
}

function ivoryPlasterTexture(): THREE.CanvasTexture {
  return canvasTexture('hotel-ivory-plaster', 256, 256, (ctx, w, h) => {
    const random = seededRandom(91);
    ctx.fillStyle = '#eee9dc';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 5500; i++) {
      const alpha = 0.025 + random() * 0.04;
      ctx.fillStyle = random() > 0.5 ? `rgba(180,169,145,${alpha})` : `rgba(255,255,248,${alpha})`;
      ctx.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3);
    }
  }, 3, 3);
}

function stoneTexture(): THREE.CanvasTexture {
  return canvasTexture('limestone-ashlar', 256, 256, (ctx, w, h) => {
    const random = seededRandom(32);
    ctx.fillStyle = '#d9ccb0';
    ctx.fillRect(0, 0, w, h);
    const rowHeight = 42;
    for (let row = 0; row < 7; row++) {
      const offset = row % 2 === 0 ? 0 : 36;
      for (let x = -72; x < w + 72; x += 72) {
        const shade = 205 + Math.floor(random() * 23);
        ctx.fillStyle = `rgb(${shade + 10},${shade + 1},${shade - 19})`;
        ctx.fillRect(x + offset + 2, row * rowHeight + 2, 68, rowHeight - 4);
      }
    }
    ctx.strokeStyle = 'rgba(127,111,86,0.34)';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += rowHeight) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }, 3, 2);
}

function brickTexture(): THREE.CanvasTexture {
  return canvasTexture('warm-red-brick', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#b8a38a';
    ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) {
      const offset = row % 2 === 0 ? 0 : 16;
      for (let col = -1; col < 5; col++) {
        const x = col * 32 + offset;
        ctx.fillStyle = (row + col) % 3 === 0 ? '#a9533c' : '#bd6247';
        ctx.fillRect(x + 2, row * 16 + 2, 28, 12);
      }
    }
  }, 2, 3);
}

function roofTileTexture(): THREE.CanvasTexture {
  return canvasTexture('terracotta-barrel-tiles', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b85835';
    ctx.fillRect(0, 0, w, h);
    const tileW = 24;
    const tileH = 34;
    for (let row = -1; row < 9; row++) {
      const offset = row % 2 === 0 ? 0 : tileW * 0.5;
      for (let col = -1; col < 13; col++) {
        const x = col * tileW + offset;
        const y = row * tileH;
        const gradient = ctx.createLinearGradient(x, y, x + tileW, y);
        gradient.addColorStop(0, '#873c27');
        gradient.addColorStop(0.35, '#d36d43');
        gradient.addColorStop(0.72, '#c25a37');
        gradient.addColorStop(1, '#853824');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + tileW, y);
        ctx.lineTo(x + tileW, y + tileH - 4);
        ctx.quadraticCurveTo(x + tileW * 0.5, y + tileH + 5, x, y + tileH - 4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(91,39,25,0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }, 5, 3);
}

function copperRoofTexture(): THREE.CanvasTexture {
  return canvasTexture('verdigris-copper-seams', 256, 256, (ctx, w, h) => {
    const random = seededRandom(208);
    ctx.fillStyle = '#779b8f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = random() > 0.5 ? 'rgba(180,210,189,0.09)' : 'rgba(65,111,103,0.08)';
      ctx.fillRect(random() * w, random() * h, 2 + random() * 10, 2 + random() * 14);
    }
    ctx.strokeStyle = 'rgba(56,91,85,0.42)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, 4, 3);
}

function woodTexture(): THREE.CanvasTexture {
  return canvasTexture('warm-cedar-planks', 256, 128, (ctx, w, h) => {
    const random = seededRandom(63);
    ctx.fillStyle = '#815237';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 21) {
      ctx.fillStyle = y % 42 === 0 ? '#8d5c3e' : '#774b33';
      ctx.fillRect(0, y, w, 19);
      ctx.fillStyle = 'rgba(48,27,18,0.32)';
      ctx.fillRect(0, y + 19, w, 2);
    }
    for (let i = 0; i < 150; i++) {
      ctx.strokeStyle = `rgba(53,29,19,${0.05 + random() * 0.1})`;
      ctx.beginPath();
      const y = random() * h;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + random() * 5, w * 0.7, y - random() * 5, w, y);
      ctx.stroke();
    }
  }, 2, 2);
}

function awningTexture(): THREE.CanvasTexture {
  return canvasTexture('hostel-teal-cream-awning', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f5ecd7';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = '#4f9188';
      ctx.fillRect(x, 0, 16, h);
    }
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(255,255,255,0.18)');
    shade.addColorStop(1, 'rgba(35,70,66,0.12)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  }, 3, 1);
}

function pavingTexture(): THREE.CanvasTexture {
  return canvasTexture('champagne-paving-stones', 256, 256, (ctx, w, h) => {
    const random = seededRandom(771);
    ctx.fillStyle = '#cdbd9f';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        const v = 214 + Math.floor(random() * 18);
        ctx.fillStyle = `rgb(${v + 8},${v},${v - 19})`;
        ctx.fillRect(x + 2, y + 2, 28, 28);
      }
    }
  }, 4, 4);
}

function signTexture(
  key: string,
  title: string,
  subtitle: string,
  background: string,
  foreground: string,
  border: string,
): THREE.CanvasTexture {
  return canvasTexture(key, 1024, 256, (ctx, w, h) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border;
    ctx.lineWidth = 18;
    ctx.strokeRect(15, 15, w - 30, h - 30);
    ctx.strokeStyle = foreground;
    ctx.lineWidth = 3;
    ctx.strokeRect(31, 31, w - 62, h - 62);
    ctx.fillStyle = foreground;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 112px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif';
    ctx.fillText(title, w * 0.5, h * 0.43);
    ctx.font = '600 30px Georgia, serif';
    ctx.fillText(subtitle, w * 0.5, h * 0.82);
  });
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  parent: THREE.Object3D,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  segments = 12,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function sphere(
  parent: THREE.Object3D,
  radius: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  detail = 1,
): THREE.Mesh {
  const geometry = detail === 0
    ? new THREE.SphereGeometry(radius, 12, 8)
    : new THREE.IcosahedronGeometry(radius, detail);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function beamBetween(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  segments = 6,
): THREE.Mesh {
  const direction = new THREE.Vector3().subVectors(to, from);
  const length = direction.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, segments), mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function quad(
  positions: number[],
  uvs: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  positions.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
}

function triangle(
  positions: number[],
  uvs: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  uvs.push(0, 0, 1, 0, 0.5, 1);
}

function geometryFromArrays(positions: number[], uvs: number[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function gableRoofGeometry(width: number, depth: number, rise: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const p = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  quad(positions, uvs, p(-width / 2, 0, depth / 2), p(width / 2, 0, depth / 2), p(width / 2, rise, 0), p(-width / 2, rise, 0));
  quad(positions, uvs, p(width / 2, 0, -depth / 2), p(-width / 2, 0, -depth / 2), p(-width / 2, rise, 0), p(width / 2, rise, 0));
  triangle(positions, uvs, p(-width / 2, 0, -depth / 2), p(-width / 2, 0, depth / 2), p(-width / 2, rise, 0));
  triangle(positions, uvs, p(width / 2, 0, depth / 2), p(width / 2, 0, -depth / 2), p(width / 2, rise, 0));
  return geometryFromArrays(positions, uvs);
}

function gableWallGeometry(width: number, rise: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  triangle(
    positions,
    uvs,
    new THREE.Vector3(-width / 2, 0, 0),
    new THREE.Vector3(width / 2, 0, 0),
    new THREE.Vector3(0, rise, 0),
  );
  return geometryFromArrays(positions, uvs);
}

function mansardGeometry(
  bottomWidth: number,
  bottomDepth: number,
  topWidth: number,
  topDepth: number,
  height: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const p = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  quad(positions, uvs, p(-bottomWidth / 2, 0, bottomDepth / 2), p(bottomWidth / 2, 0, bottomDepth / 2), p(topWidth / 2, height, topDepth / 2), p(-topWidth / 2, height, topDepth / 2));
  quad(positions, uvs, p(bottomWidth / 2, 0, -bottomDepth / 2), p(-bottomWidth / 2, 0, -bottomDepth / 2), p(-topWidth / 2, height, -topDepth / 2), p(topWidth / 2, height, -topDepth / 2));
  quad(positions, uvs, p(bottomWidth / 2, 0, bottomDepth / 2), p(bottomWidth / 2, 0, -bottomDepth / 2), p(topWidth / 2, height, -topDepth / 2), p(topWidth / 2, height, topDepth / 2));
  quad(positions, uvs, p(-bottomWidth / 2, 0, -bottomDepth / 2), p(-bottomWidth / 2, 0, bottomDepth / 2), p(-topWidth / 2, height, topDepth / 2), p(-topWidth / 2, height, -topDepth / 2));
  quad(positions, uvs, p(-topWidth / 2, height, topDepth / 2), p(topWidth / 2, height, topDepth / 2), p(topWidth / 2, height, -topDepth / 2), p(-topWidth / 2, height, -topDepth / 2));
  return geometryFromArrays(positions, uvs);
}

function addSign(
  parent: THREE.Object3D,
  title: string,
  subtitle: string,
  background: string,
  foreground: string,
  border: string,
  frameColor: number,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  emissiveAtNight: boolean,
): void {
  const frame = material(frameColor, { roughness: 0.58, metalness: 0.25 });
  const tex = signTexture(`sign-${title}`, title, subtitle, background, foreground, border);
  const face = material('#ffffff', {
    map: tex,
    roughness: 0.62,
    emissive: emissiveAtNight ? 0xffffff : 0x000000,
    emissiveMap: emissiveAtNight ? tex : undefined,
    emissiveIntensity: emissiveAtNight ? 0.2 : 0,
  });
  box(parent, width + 0.24, height + 0.22, 0.18, frame, x, y, z);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), face);
  plane.position.set(x, y, z + 0.096);
  parent.add(plane);
}

function addFlowerBox(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  wood: THREE.Material,
  leaf: THREE.Material,
  flowerA: THREE.Material,
  flowerB: THREE.Material,
): void {
  box(parent, width, 0.28, 0.38, wood, x, y, z);
  for (let i = 0; i < 7; i++) {
    const px = x - width * 0.42 + (width * 0.84 * i) / 6;
    sphere(parent, 0.2, leaf, px, y + 0.2, z + (i % 2) * 0.05, 0);
    sphere(parent, 0.075, i % 2 === 0 ? flowerA : flowerB, px, y + 0.37, z + 0.08, 0);
  }
}

function addOrdinaryWindow(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  rotationY: number,
  width: number,
  height: number,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  shutterMat?: THREE.Material,
): void {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotationY;
  parent.add(group);
  box(group, width + 0.22, height + 0.22, 0.12, frameMat, 0, 0, 0);
  box(group, width, height, 0.15, glassMat, 0, 0, 0.03);
  box(group, 0.065, height, 0.18, frameMat, 0, 0, 0.06);
  box(group, width, 0.065, 0.18, frameMat, 0, height * 0.1, 0.06);
  box(group, width + 0.38, 0.14, 0.36, frameMat, 0, -height / 2 - 0.09, 0.12);
  if (shutterMat) {
    box(group, width * 0.4, height, 0.09, shutterMat, -width * 0.74, 0, 0.03, 0, -0.12, 0);
    box(group, width * 0.4, height, 0.09, shutterMat, width * 0.74, 0, 0.03, 0, 0.12, 0);
  }
}

function addHostelHomeWindow(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  frameMat: THREE.Material,
  shutterMat: THREE.Material,
  sillMat: THREE.Material,
  flowerWood: THREE.Material,
  leafMat: THREE.Material,
  flowerRed: THREE.Material,
  flowerWhite: THREE.Material,
  w: number,
  h: number,
): void {
  const paneMat = material('#9ec5c6', {
    roughness: 0.2,
    metalness: 0.08,
    emissive: 0xffb866,
    emissiveIntensity: 0.22,
  });
  const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), paneMat);
  pane.position.set(x, y, z);
  pane.userData.homePane = true;
  pane.castShadow = false;
  pane.receiveShadow = false;
  root.add(pane);

  const border = 0.11;
  box(root, border, h + 0.26, 0.22, frameMat, x - w / 2 - border * 0.4, y, z + 0.02);
  box(root, border, h + 0.26, 0.22, frameMat, x + w / 2 + border * 0.4, y, z + 0.02);
  box(root, w + 0.3, border, 0.22, frameMat, x, y + h / 2 + border * 0.4, z + 0.02);
  box(root, w + 0.3, border, 0.22, frameMat, x, y - h / 2 - border * 0.4, z + 0.02);
  box(root, 0.065, h, 0.19, frameMat, x, y, z + 0.05);
  box(root, w, 0.065, 0.19, frameMat, x, y + 0.1, z + 0.05);
  box(root, w + 0.52, 0.15, 0.42, sillMat, x, y - h / 2 - 0.13, z + 0.12);

  box(root, w * 0.42, h * 0.96, 0.09, shutterMat, x - w * 0.77, y, z + 0.02, 0, -0.18, 0);
  box(root, w * 0.42, h * 0.96, 0.09, shutterMat, x + w * 0.77, y, z + 0.02, 0, 0.18, 0);
  for (const side of [-1, 1]) {
    for (let j = -2; j <= 2; j++) {
      box(root, w * 0.34, 0.035, 0.11, frameMat, x + side * w * 0.77, y + j * h * 0.15, z + 0.07);
    }
  }
  addFlowerBox(root, x, y - h / 2 - 0.31, z + 0.29, w + 0.25, flowerWood, leafMat, flowerRed, flowerWhite);
}

function addTree(
  root: THREE.Group,
  x: number,
  z: number,
  scale: number,
  trunkMat: THREE.Material,
  leafMats: THREE.Material[],
  potMat?: THREE.Material,
  flowering = false,
): void {
  let baseY = 0.12;
  if (potMat) {
    cylinder(root, 0.58 * scale, 0.44 * scale, 0.68 * scale, potMat, x, 0.42 * scale, z, 14);
    baseY = 0.7 * scale;
  }
  cylinder(root, 0.11 * scale, 0.17 * scale, 1.85 * scale, trunkMat, x, baseY + 0.9 * scale, z, 8);
  const clusters: Array<[number, number, number, number]> = [
    [-0.5, 1.95, 0.05, 0.72],
    [0.45, 2.05, 0.15, 0.76],
    [0, 2.55, -0.08, 0.86],
    [-0.18, 2.05, -0.52, 0.66],
    [0.22, 2.12, 0.52, 0.64],
  ];
  clusters.forEach((entry, index) => {
    sphere(
      root,
      entry[3] * scale,
      leafMats[index % leafMats.length]!,
      x + entry[0] * scale,
      baseY + entry[1] * scale,
      z + entry[2] * scale,
      1,
    );
  });
  if (flowering) {
    const blossom = material('#f4c8c5', { roughness: 0.85 });
    for (let i = 0; i < 14; i++) {
      const angle = i * 2.399;
      sphere(
        root,
        0.1 * scale,
        blossom,
        x + Math.cos(angle) * 0.8 * scale,
        baseY + (2.2 + (i % 4) * 0.2) * scale,
        z + Math.sin(angle) * 0.75 * scale,
        0,
      );
    }
  }
}

function buildBicycle(
  root: THREE.Group,
  x: number,
  z: number,
  color: number,
  darkMetal: THREE.Material,
): void {
  const frameMat = material(color, { roughness: 0.52, metalness: 0.25 });
  const rubber = material('#35393a', { roughness: 0.85 });
  const wheelY = 0.67;
  for (const dx of [-0.58, 0.58]) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 24), rubber);
    tire.position.set(x + dx, wheelY, z);
    tire.castShadow = true;
    root.add(tire);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.012, 6, 20), darkMetal);
    rim.position.copy(tire.position);
    root.add(rim);
  }
  const p = (dx: number, y: number): THREE.Vector3 => new THREE.Vector3(x + dx, y, z);
  beamBetween(root, p(-0.58, wheelY), p(-0.05, 1.24), 0.025, frameMat);
  beamBetween(root, p(-0.05, 1.24), p(0.2, 0.67), 0.025, frameMat);
  beamBetween(root, p(0.2, 0.67), p(-0.58, wheelY), 0.025, frameMat);
  beamBetween(root, p(-0.05, 1.24), p(0.46, 1.25), 0.025, frameMat);
  beamBetween(root, p(0.46, 1.25), p(0.2, 0.67), 0.025, frameMat);
  beamBetween(root, p(0.46, 1.25), p(0.58, wheelY), 0.025, darkMetal);
  beamBetween(root, p(0.46, 1.25), p(0.43, 1.48), 0.022, darkMetal);
  beamBetween(root, p(0.28, 1.48, ), p(0.59, 1.48), 0.022, darkMetal);
  box(root, 0.3, 0.07, 0.16, darkMetal, x - 0.1, 1.31, z);
}

function addStringLights(
  root: THREE.Group,
  startX: number,
  endX: number,
  y: number,
  z: number,
  isNight: boolean,
): void {
  const wireMat = material('#3f342c', { roughness: 0.9 });
  const bulbMat = material(isNight ? '#fff0c2' : '#fff8e8', {
    roughness: 0.35,
    emissive: 0xffb94f,
    emissiveIntensity: isNight ? 3.2 : 0.22,
  });
  const points: THREE.Vector3[] = [];
  const count = 20;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    points.push(new THREE.Vector3(
      startX + (endX - startX) * t,
      y - Math.sin(t * Math.PI) * 0.34 - (i % 2) * 0.025,
      z,
    ));
  }
  for (let i = 0; i < points.length - 1; i++) {
    beamBetween(root, points[i]!, points[i + 1]!, 0.012, wireMat, 5);
  }
  for (let i = 1; i < points.length; i += 2) {
    const point = points[i]!;
    beamBetween(root, point, point.clone().add(new THREE.Vector3(0, -0.12, 0)), 0.01, wireMat, 5);
    sphere(root, 0.065, bulbMat, point.x, point.y - 0.17, point.z, 0);
  }
}

function buildHostel(isNight: boolean): THREE.Group {
  const root = new THREE.Group();
  root.name = 'lodging_hostel';

  const plaster = material('#ffffff', { map: plasterTexture(), roughness: 0.94 });
  const stone = material('#ffffff', { map: stoneTexture(), roughness: 0.92 });
  const timber = material('#4f3022', { roughness: 0.83 });
  const cedar = material('#ffffff', { map: woodTexture(), roughness: 0.8 });
  const darkWood = material('#593723', { roughness: 0.78 });
  const roofMat = material('#ffffff', {
    map: roofTileTexture(),
    roughness: 0.86,
    side: THREE.DoubleSide,
  });
  const gableMat = material('#ffffff', {
    map: plasterTexture(),
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const teal = material('#4f8f87', { roughness: 0.77 });
  const cream = material('#f4e7cb', { roughness: 0.86 });
  const brick = material('#ffffff', { map: brickTexture(), roughness: 0.9 });
  const iron = material('#3f4846', { roughness: 0.5, metalness: 0.45 });
  const glass = material('#8eb2b2', {
    roughness: 0.2,
    metalness: 0.1,
    emissive: 0xffbd6b,
    emissiveIntensity: isNight ? 1.25 : 0.3,
  });
  const darkGlass = material('#7f9b98', {
    roughness: 0.25,
    emissive: 0xffb45c,
    emissiveIntensity: isNight ? 0.65 : 0.12,
  });
  const leaf = material('#66845b', { roughness: 0.92 });
  const leafLight = material('#819c69', { roughness: 0.92 });
  const flowerRed = material('#c94c42', { roughness: 0.8 });
  const flowerWhite = material('#fff4dc', { roughness: 0.8 });
  const terracotta = material('#bd6b48', { roughness: 0.88 });

  box(root, 15.4, 0.18, 7.4, stone, 0, 0.09, 0);
  box(root, 13.7, 0.68, 5.8, stone, 0, 0.52, 0);
  box(root, 13.4, 5.65, 5.4, plaster, 0, 3.62, 0);

  for (const x of [-6.68, 6.68]) {
    for (let y = 1.05; y < 6.2; y += 0.52) {
      box(root, 0.42, 0.32, 0.24, stone, x, y, 2.69);
    }
  }

  const frontZ = 2.71;
  for (const x of [-6.45, -3.3, 0, 3.3, 6.45]) {
    box(root, 0.2, 5.45, 0.2, timber, x, 3.65, frontZ);
  }
  box(root, 13.5, 0.22, 0.24, timber, 0, 0.9, frontZ);
  box(root, 13.6, 0.24, 0.25, timber, 0, 3.25, frontZ);
  box(root, 13.65, 0.25, 0.28, timber, 0, 6.37, frontZ);
  for (const x of [-4.88, -1.65, 1.65, 4.88]) {
    beamBetween(root, new THREE.Vector3(x - 1.1, 3.35, frontZ + 0.01), new THREE.Vector3(x - 0.2, 4.1, frontZ + 0.01), 0.085, timber);
    beamBetween(root, new THREE.Vector3(x + 1.1, 3.35, frontZ + 0.01), new THREE.Vector3(x + 0.2, 4.1, frontZ + 0.01), 0.085, timber);
  }

  for (const side of [-1, 1]) {
    const x = side * 6.71;
    box(root, 0.2, 5.4, 0.2, timber, x, 3.65, -2.45);
    box(root, 0.2, 5.4, 0.2, timber, x, 3.65, 0);
    box(root, 0.2, 5.4, 0.2, timber, x, 3.65, 2.45);
    box(root, 0.24, 0.22, 5.45, timber, x, 3.25, 0);
    box(root, 0.24, 0.24, 5.5, timber, x, 6.36, 0);
    for (const z of [-1.35, 1.35]) {
      addOrdinaryWindow(root, x + side * 0.03, 4.65, z, side * Math.PI / 2, 1.05, 1.3, darkWood, darkGlass, teal);
    }
  }
  for (const x of [-4.5, -1.5, 1.5, 4.5]) {
    addOrdinaryWindow(root, x, 4.65, -2.71, Math.PI, 1.05, 1.3, darkWood, darkGlass, teal);
  }

  const roofWidth = 14.7;
  const roofDepth = 6.65;
  const roofRise = 2.85;
  const roof = new THREE.Mesh(gableRoofGeometry(roofWidth, roofDepth, roofRise), roofMat);
  roof.position.set(0, 6.43, 0);
  roof.castShadow = true;
  roof.receiveShadow = true;
  root.add(roof);

  for (const x of [-6.7, 6.7]) {
    const gable = new THREE.Mesh(gableWallGeometry(5.4, 2.55), gableMat);
    gable.position.set(x, 6.4, 0);
    gable.rotation.y = x < 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(gable);
  }

  box(root, 14.95, 0.2, 0.24, darkWood, 0, 6.43, 3.34);
  box(root, 14.95, 0.2, 0.24, darkWood, 0, 6.43, -3.34);
  const ridge = cylinder(root, 0.14, 0.14, 14.85, roofMat, 0, 9.31, 0, 10);
  ridge.rotation.z = Math.PI / 2;

  const chimney = new THREE.Group();
  chimney.position.set(-4.65, 8.2, -0.85);
  root.add(chimney);
  box(chimney, 0.95, 2.5, 0.9, brick, 0, 0.5, 0);
  box(chimney, 1.18, 0.2, 1.12, stone, 0, 1.82, 0);
  box(chimney, 1.28, 0.16, 1.2, roofMat, 0, 2.06, 0);

  box(root, 2.25, 1.75, 1.7, plaster, 0, 7.63, 2.45);
  const dormerRoof = new THREE.Mesh(gableRoofGeometry(2.85, 2.35, 1.12), roofMat);
  dormerRoof.position.set(0, 8.48, 2.43);
  dormerRoof.castShadow = true;
  root.add(dormerRoof);
  addOrdinaryWindow(root, 0, 7.63, 3.32, 0, 1.05, 1.1, darkWood, glass);
  box(root, 2.5, 0.14, 0.2, darkWood, 0, 8.48, 3.33);

  addHostelHomeWindow(root, -4.85, 4.72, 2.78, darkWood, teal, stone, cedar, leaf, flowerRed, flowerWhite, 1.08, 1.48);
  addHostelHomeWindow(root, -1.62, 4.72, 2.78, darkWood, teal, stone, cedar, leaf, flowerRed, flowerWhite, 1.08, 1.48);
  addHostelHomeWindow(root, 1.62, 4.72, 2.78, darkWood, teal, stone, cedar, leaf, flowerRed, flowerWhite, 1.08, 1.48);
  addHostelHomeWindow(root, 4.85, 4.72, 2.78, darkWood, teal, stone, cedar, leaf, flowerRed, flowerWhite, 1.08, 1.48);

  box(root, 1.75, 2.45, 0.18, darkWood, 0, 1.78, 2.76);
  box(root, 1.36, 1.05, 0.2, glass, 0, 2.15, 2.78);
  box(root, 0.09, 2.3, 0.23, cedar, 0, 1.78, 2.81);
  box(root, 0.12, 0.18, 0.12, material('#c49b50', { metalness: 0.65, roughness: 0.32 }), 0.45, 1.48, 2.91);

  for (const x of [-4.25, -2.55, 2.55, 4.25]) {
    addOrdinaryWindow(root, x, 1.85, 2.74, 0, 1.18, 1.38, darkWood, glass);
  }

  const awningMat = material('#ffffff', { map: awningTexture(), roughness: 0.9, side: THREE.DoubleSide });
  box(root, 11.6, 0.09, 1.2, awningMat, 0, 3.14, 3.15, 0.26);
  for (let i = 0; i < 24; i++) {
    const x = -5.55 + i * 0.485;
    box(root, 0.46, 0.26, 0.07, i % 2 === 0 ? teal : cream, x, 2.91, 3.7);
  }
  for (const x of [-5.45, 5.45]) {
    beamBetween(root, new THREE.Vector3(x, 3.28, 2.72), new THREE.Vector3(x, 2.95, 3.65), 0.035, iron);
  }

  addSign(
    root,
    '青年旅社',
    'SUNLIT HOSTEL · 4 BEDS',
    '#397c75',
    '#fff3d4',
    '#d6b978',
    0x583820,
    4.7,
    1.02,
    0,
    3.87,
    2.91,
    isNight,
  );

  addStringLights(root, -6.2, 6.2, 6.18, 3.07, isNight);

  box(root, 12.7, 0.2, 1.05, cedar, 0, 0.29, 3.12);
  for (let x = -6; x <= 6; x += 0.5) {
    box(root, 0.025, 0.015, 1.02, darkWood, x, 0.398, 3.12);
  }

  box(root, 2.7, 0.13, 0.78, cedar, -4.3, 0.98, 3.15);
  for (const dx of [-1.05, 1.05]) {
    box(root, 0.13, 0.62, 0.13, darkWood, -4.3 + dx, 0.67, 3.15, 0, 0, dx * 0.1);
  }
  for (const dz of [-0.62, 0.62]) {
    box(root, 2.85, 0.11, 0.31, cedar, -4.3, 0.68, 3.15 + dz);
    for (const dx of [-1, 1]) {
      box(root, 0.1, 0.42, 0.1, darkWood, -4.3 + dx, 0.48, 3.15 + dz);
    }
  }
  cylinder(root, 0.14, 0.11, 0.26, terracotta, -4.6, 1.17, 3.12, 10);
  sphere(root, 0.14, flowerRed, -4.6, 1.35, 3.12, 0);

  const luggageMatA = material('#b87643', { roughness: 0.76 });
  const luggageMatB = material('#6d8d83', { roughness: 0.76 });
  box(root, 0.62, 0.43, 0.34, luggageMatA, -2.55, 0.61, 3.2, 0, 0.2, 0);
  box(root, 0.52, 0.34, 0.31, luggageMatB, -2.12, 0.56, 3.28, 0, -0.15, 0);
  box(root, 0.26, 0.05, 0.06, iron, -2.55, 0.85, 3.2);

  for (const x of [2.45, 3.85, 5.25]) {
    cylinder(root, 0.04, 0.04, 0.75, iron, x, 0.75, 3.47, 8);
  }
  beamBetween(root, new THREE.Vector3(2.45, 1.1, 3.47), new THREE.Vector3(5.25, 1.1, 3.47), 0.04, iron);
  buildBicycle(root, 2.85, 3.18, 0xc85e45, iron);
  buildBicycle(root, 4.65, 3.31, 0x4f8f96, iron);

  addTree(root, -6.85, 2.72, 0.78, timber, [leaf, leafLight], terracotta);
  addTree(root, 6.88, 2.45, 0.82, timber, [leafLight, leaf], terracotta);
  for (const [x, z] of [[-6.2, 3.15], [6.15, 3.18], [-2.0, 3.3]] as Array<[number, number]>) {
    cylinder(root, 0.3, 0.22, 0.4, terracotta, x, 0.57, z, 10);
    sphere(root, 0.4, leafLight, x, 0.98, z, 1);
  }

  return root;
}

function addHotelHomeSuite(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  paneMat: THREE.Material,
  frameMat: THREE.Material,
  stoneMat: THREE.Material,
  ironMat: THREE.Material,
  flowerWood: THREE.Material,
  leafMat: THREE.Material,
  flowerRed: THREE.Material,
  flowerWhite: THREE.Material,
): void {
  const w = 1.55;
  const h = 2.05;
  const pane = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.05, 0.14), paneMat);
  pane.position.set(x, y, z);
  pane.userData.homePane = true;
  pane.castShadow = false;
  root.add(pane);

  box(root, 0.14, h + 0.3, 0.25, frameMat, x - w / 2 - 0.05, y, z + 0.02);
  box(root, 0.14, h + 0.3, 0.25, frameMat, x + w / 2 + 0.05, y, z + 0.02);
  box(root, w + 0.3, 0.15, 0.25, frameMat, x, y + h / 2 + 0.05, z + 0.02);
  box(root, 0.075, h, 0.2, frameMat, x, y, z + 0.05);
  box(root, w, 0.065, 0.2, frameMat, x, y + 0.28, z + 0.05);
  box(root, w, 0.065, 0.2, frameMat, x, y - 0.4, z + 0.05);

  const arch = new THREE.Mesh(new THREE.TorusGeometry(w * 0.53, 0.13, 8, 28, Math.PI), stoneMat);
  arch.position.set(x, y + h / 2 + 0.12, z + 0.05);
  arch.castShadow = true;
  root.add(arch);
  box(root, w + 0.65, 0.18, 0.42, stoneMat, x, y - h / 2 - 0.12, z + 0.12);

  const balconyY = y - h / 2 - 0.22;
  box(root, w + 0.95, 0.22, 1.02, stoneMat, x, balconyY, z + 0.48);
  box(root, w + 0.75, 0.07, 0.07, ironMat, x, balconyY + 0.82, z + 0.94);
  for (let i = 0; i < 13; i++) {
    const rx = x - w * 0.64 + (w * 1.28 * i) / 12;
    box(root, 0.035, 0.8, 0.035, ironMat, rx, balconyY + 0.42, z + 0.94);
  }
  for (const side of [-1, 1]) {
    box(root, 0.05, 0.8, 0.85, ironMat, x + side * (w * 0.66), balconyY + 0.42, z + 0.5);
  }
  addFlowerBox(root, x, balconyY + 0.25, z + 1.01, w + 0.25, flowerWood, leafMat, flowerRed, flowerWhite);
}

function addArchedLobbyWindow(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  glassMat: THREE.Material,
  stoneMat: THREE.Material,
  darkMetal: THREE.Material,
): void {
  box(root, width, height, 0.14, glassMat, x, y, z);
  box(root, 0.11, height, 0.22, stoneMat, x - width / 2 - 0.04, y, z + 0.03);
  box(root, 0.11, height, 0.22, stoneMat, x + width / 2 + 0.04, y, z + 0.03);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(width * 0.52, 0.15, 8, 28, Math.PI), stoneMat);
  arch.position.set(x, y + height / 2, z + 0.04);
  root.add(arch);
  box(root, 0.06, height, 0.18, darkMetal, x, y, z + 0.07);
  box(root, width, 0.06, 0.18, darkMetal, x, y + 0.1, z + 0.07);
  box(root, width + 0.45, 0.15, 0.34, stoneMat, x, y - height / 2 - 0.1, z + 0.1);
}

function addWallSconce(
  root: THREE.Group,
  x: number,
  y: number,
  z: number,
  brass: THREE.Material,
  isNight: boolean,
): void {
  box(root, 0.2, 0.38, 0.1, brass, x, y, z);
  beamBetween(root, new THREE.Vector3(x, y, z + 0.05), new THREE.Vector3(x, y - 0.1, z + 0.32), 0.035, brass);
  const glow = material('#fff0c2', {
    roughness: 0.3,
    emissive: 0xffb64c,
    emissiveIntensity: isNight ? 3.2 : 0.3,
  });
  box(root, 0.24, 0.38, 0.24, glow, x, y - 0.2, z + 0.34);
  box(root, 0.3, 0.07, 0.3, brass, x, y, z + 0.34);
  box(root, 0.3, 0.07, 0.3, brass, x, y - 0.42, z + 0.34);
}

function addFountain(
  root: THREE.Group,
  x: number,
  z: number,
  stoneMat: THREE.Material,
  brassMat: THREE.Material,
  waterMat: THREE.Material,
): void {
  cylinder(root, 1.12, 1.2, 0.34, stoneMat, x, 0.32, z, 24);
  cylinder(root, 0.98, 0.98, 0.04, waterMat, x, 0.5, z, 24);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.11, 8, 32), stoneMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, 0.53, z);
  root.add(rim);
  cylinder(root, 0.2, 0.3, 0.72, stoneMat, x, 0.8, z, 12);
  cylinder(root, 0.58, 0.25, 0.18, stoneMat, x, 1.16, z, 20);
  cylinder(root, 0.1, 0.15, 0.45, brassMat, x, 1.42, z, 10);
  sphere(root, 0.14, brassMat, x, 1.7, z, 1);
  const jetMat = material('#dff6ef', {
    transparent: true,
    opacity: 0.72,
    emissive: 0xa8dfd8,
    emissiveIntensity: 0.18,
    roughness: 0.15,
  });
  cylinder(root, 0.035, 0.055, 0.48, jetMat, x, 1.98, z, 8);
}

function buildHotel(isNight: boolean): THREE.Group {
  const root = new THREE.Group();
  root.name = 'lodging_hotel';

  const limestone = material('#ffffff', { map: stoneTexture(), roughness: 0.86 });
  const ivory = material('#ffffff', { map: ivoryPlasterTexture(), roughness: 0.88 });
  const sage = material('#b9cbc5', { roughness: 0.82 });
  const trim = material('#f5eedf', { roughness: 0.8 });
  const copper = material('#ffffff', { map: copperRoofTexture(), roughness: 0.66, metalness: 0.2, side: THREE.DoubleSide });
  const paving = material('#ffffff', { map: pavingTexture(), roughness: 0.94 });
  const brass = material('#b89650', { roughness: 0.34, metalness: 0.72 });
  const iron = material('#354643', { roughness: 0.48, metalness: 0.58 });
  const wood = material('#ffffff', { map: woodTexture(), roughness: 0.78 });
  const glass = material('#8eb7b4', {
    roughness: 0.18,
    metalness: 0.12,
    emissive: 0xffc470,
    emissiveIntensity: isNight ? 1.5 : 0.36,
  });
  const suiteGlass = material('#9ac3c2', {
    roughness: 0.18,
    metalness: 0.1,
    emissive: 0xffbf64,
    emissiveIntensity: 0.2,
  });
  const sideGlass = material('#88aaa7', {
    roughness: 0.22,
    emissive: 0xffbd65,
    emissiveIntensity: isNight ? 0.9 : 0.2,
  });
  const hedgeMat = material('#688d5f', { roughness: 0.94 });
  const leafMat = material('#5f8b62', { roughness: 0.9 });
  const leafLight = material('#86a978', { roughness: 0.9 });
  const flowerRed = material('#cf6359', { roughness: 0.84 });
  const flowerWhite = material('#fff2dc', { roughness: 0.84 });
  const burgundy = material('#6f2f3b', { roughness: 0.65 });
  const waterMat = material('#72b9bd', {
    transparent: true,
    opacity: 0.82,
    roughness: 0.14,
    metalness: 0.08,
  });
  const trunkMat = material('#77553d', { roughness: 0.92 });

  box(root, 15.4, 0.16, 15.4, paving, 0, 0.08, 0);
  box(root, 13.55, 0.36, 12.05, limestone, 0, 0.3, -0.72);

  box(root, 13.2, 3.25, 11.6, limestone, 0, 1.94, -0.75);
  box(root, 13.05, 7.05, 11.5, ivory, 0, 7.08, -0.75);

  for (const y of [3.46, 6.95, 10.42]) {
    box(root, 13.48, 0.22, 11.9, trim, 0, y, -0.75);
  }
  for (let x = -6.35; x <= 6.36; x += 0.38) {
    box(root, 0.2, 0.24, 0.36, trim, x, 10.2, 5.04);
    box(root, 0.2, 0.24, 0.36, trim, x, 10.2, -6.54);
  }
  for (const x of [-6.5, -2.35, 2.35, 6.5]) {
    box(root, 0.22, 6.7, 0.24, trim, x, 6.95, 5.03);
  }

  addArchedLobbyWindow(root, -4.35, 1.95, 5.08, 1.72, 1.85, glass, limestone, iron);
  addArchedLobbyWindow(root, 4.35, 1.95, 5.08, 1.72, 1.85, glass, limestone, iron);
  addArchedLobbyWindow(root, -2.75, 1.8, 5.08, 1.05, 1.7, glass, limestone, iron);
  addArchedLobbyWindow(root, 2.75, 1.8, 5.08, 1.05, 1.7, glass, limestone, iron);

  for (const x of [-6.25, -4.35, -2.45, 2.45, 4.35, 6.25]) {
    box(root, 0.28, 2.75, 0.32, limestone, x, 1.88, 5.15);
  }

  box(root, 2.35, 2.85, 0.2, brass, 0, 1.85, 5.1);
  box(root, 1.0, 2.5, 0.24, glass, -0.52, 1.83, 5.14);
  box(root, 1.0, 2.5, 0.24, glass, 0.52, 1.83, 5.14);
  box(root, 0.08, 2.5, 0.28, iron, 0, 1.83, 5.2);

  for (const side of [-1, 1]) {
    const x = side * 6.54;
    for (const z of [-4.65, -2.0, 0.65, 3.25]) {
      addOrdinaryWindow(root, x, 5.18, z, side * Math.PI / 2, 1.2, 1.85, trim, sideGlass);
      addOrdinaryWindow(root, x, 8.62, z, side * Math.PI / 2, 1.1, 1.7, trim, sideGlass);
    }
  }
  for (const x of [-4.6, -1.55, 1.55, 4.6]) {
    addOrdinaryWindow(root, x, 5.18, -6.53, Math.PI, 1.2, 1.85, trim, sideGlass);
    addOrdinaryWindow(root, x, 8.62, -6.53, Math.PI, 1.1, 1.7, trim, sideGlass);
  }

  addHotelHomeSuite(root, -4.2, 5.18, 5.08, suiteGlass, trim, limestone, iron, wood, leafMat, flowerRed, flowerWhite);
  addHotelHomeSuite(root, 0, 5.18, 5.08, suiteGlass, trim, limestone, iron, wood, leafMat, flowerRed, flowerWhite);
  addHotelHomeSuite(root, 4.2, 5.18, 5.08, suiteGlass, trim, limestone, iron, wood, leafMat, flowerRed, flowerWhite);

  for (const x of [-5.3, -3.55, -1.2, 1.2, 3.55, 5.3]) {
    addOrdinaryWindow(root, x, 8.62, 5.04, 0, 0.95, 1.62, trim, sideGlass);
  }
  box(root, 12.4, 0.16, 0.38, sage, 0, 7.25, 5.1);

  const mansard = new THREE.Mesh(mansardGeometry(14.35, 12.75, 10.6, 9.0, 2.05), copper);
  mansard.position.set(0, 10.54, -0.75);
  mansard.castShadow = true;
  mansard.receiveShadow = true;
  root.add(mansard);

  box(root, 10.9, 0.22, 9.3, copper, 0, 12.66, -0.75);
  box(root, 8.7, 0.12, 6.9, limestone, 0, 12.82, -0.75);

  for (const x of [-4.15, 0, 4.15]) {
    box(root, 1.72, 1.48, 1.05, ivory, x, 11.55, 4.37);
    const cap = new THREE.Mesh(gableRoofGeometry(2.05, 1.45, 0.66), copper);
    cap.position.set(x, 12.29, 4.37);
    root.add(cap);
    addOrdinaryWindow(root, x, 11.53, 4.92, 0, 0.96, 1.05, trim, glass);
  }

  box(root, 0.72, 2.0, 0.72, limestone, -4.4, 12.35, -3.3);
  box(root, 0.9, 0.18, 0.9, trim, -4.4, 13.38, -3.3);
  box(root, 0.72, 1.8, 0.72, limestone, 4.4, 12.3, -3.3);
  box(root, 0.9, 0.18, 0.9, trim, 4.4, 13.22, -3.3);

  const pergolaY = 12.88;
  for (const x of [-3.35, 3.35]) {
    for (const z of [-3.1, 1.6]) {
      box(root, 0.2, 2.15, 0.2, wood, x, pergolaY + 1.05, z);
    }
  }
  for (const z of [-3.1, 1.6]) {
    box(root, 7.1, 0.2, 0.24, wood, 0, pergolaY + 2.12, z);
  }
  for (let x = -3.35; x <= 3.36; x += 0.48) {
    box(root, 0.12, 0.14, 5.25, wood, x, pergolaY + 2.28, -0.75);
  }
  for (let i = 0; i < 18; i++) {
    sphere(root, 0.28, i % 2 === 0 ? leafMat : leafLight, -3.25 + (i % 6) * 1.3, pergolaY + 2.38, -3 + Math.floor(i / 6) * 2.1, 0);
  }
  addStringLights(root, -3.2, 3.2, pergolaY + 1.95, 1.5, isNight);

  for (let i = 0; i < 4; i++) {
    box(root, 5.5 - i * 0.35, 0.16, 0.56, limestone, 0, 0.2 + i * 0.14, 7.42 - i * 0.48);
  }
  box(root, 4.85, 0.12, 0.08, burgundy, 0, 0.72, 6.15);

  for (const x of [-2.15, 2.15]) {
    cylinder(root, 0.23, 0.28, 3.15, limestone, x, 2.08, 6.62, 16);
    box(root, 0.68, 0.2, 0.68, trim, x, 0.55, 6.62);
    box(root, 0.72, 0.2, 0.72, trim, x, 3.68, 6.62);
  }
  box(root, 5.25, 0.48, 2.85, limestone, 0, 3.85, 6.15);
  const porticoRoof = new THREE.Mesh(gableRoofGeometry(5.65, 3.15, 0.95), copper);
  porticoRoof.position.set(0, 4.1, 6.15);
  porticoRoof.castShadow = true;
  root.add(porticoRoof);

  addSign(
    root,
    '精品旅馆',
    'MAISON LUMIERE · BOUTIQUE HOTEL',
    '#6d2938',
    '#f5d995',
    '#c5a15b',
    0xb89752,
    4.25,
    0.9,
    0,
    3.85,
    7.61,
    isNight,
  );

  addWallSconce(root, -1.55, 3.0, 5.12, brass, isNight);
  addWallSconce(root, 1.55, 3.0, 5.12, brass, isNight);
  addWallSconce(root, -5.65, 2.85, 5.12, brass, isNight);
  addWallSconce(root, 5.65, 2.85, 5.12, brass, isNight);

  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const angle = (t - 0.5) * 0.72;
    const x = Math.sin(angle) * 3.6;
    const z = 7.45 - Math.cos(angle) * 1.15 + i * 0.02;
    box(root, 0.72, 0.035, 0.58, trim, x, 0.18, z, 0, -angle * 0.65, 0);
  }

  for (const side of [-1, 1]) {
    const x = side * 4.6;
    sphere(root, 0.72, hedgeMat, x, 0.78, 6.65, 2);
    cylinder(root, 0.48, 0.4, 0.3, limestone, x, 0.29, 6.65, 14);
    sphere(root, 0.55, hedgeMat, side * 6.7, 0.72, 3.85, 2);
    box(root, 0.8, 0.42, 3.1, hedgeMat, side * 7.05, 0.42, 1.4);
  }

  addFountain(root, -3.95, 6.85, limestone, brass, waterMat);
  addFountain(root, 3.95, 6.85, limestone, brass, waterMat);

  addTree(root, -6.2, 5.45, 1.18, trunkMat, [leafMat, leafLight], undefined, true);
  addTree(root, 6.2, 5.45, 1.18, trunkMat, [leafMat, leafLight], undefined, true);

  return root;
}

export function isLodgingDef(defId: BuildingDefId): boolean {
  return defId === 'lodging_hostel' || defId === 'lodging_hotel';
}

export function buildLodgingMesh(b: BuildingInstance, isNight: boolean): THREE.Group {
  if (b.defId === 'lodging_hostel') return buildHostel(isNight);
  return buildHotel(isNight);
}

export function disposeLodgingGroup(group: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  group.traverse((object) => {
    const renderable = object as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (renderable.geometry) geometries.add(renderable.geometry);
    if (Array.isArray(renderable.material)) {
      for (const mat of renderable.material) materials.add(mat);
    } else if (renderable.material) {
      materials.add(renderable.material);
    }
  });

  for (const geometry of geometries) geometry.dispose();
  for (const mat of materials) mat.dispose();
  group.clear();
}
