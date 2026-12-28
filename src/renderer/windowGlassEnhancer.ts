import * as THREE from 'three/webgpu';
import { attribute, clamp, float, mix, texture, uv } from 'three/tsl';
import type { uniform } from 'three/tsl';

export interface WindowGlassTextures {
  glassMap: THREE.CanvasTexture;
  litMap: THREE.CanvasTexture;
}

let cachedWindowTextures: WindowGlassTextures | null = null;

function configureTexture(tex: THREE.CanvasTexture): THREE.CanvasTexture {
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createCanvasContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  return canvas.getContext('2d');
}

function textureFromContext(
  ctx: CanvasRenderingContext2D | null,
): THREE.CanvasTexture {
  if (ctx) {
    return configureTexture(new THREE.CanvasTexture(ctx.canvas));
  }
  const placeholder = { width: 256, height: 256 } as unknown as HTMLCanvasElement;
  return configureTexture(new THREE.CanvasTexture(placeholder));
}

function drawCurtainPanel(
  ctx: CanvasRenderingContext2D,
  side: 'left' | 'right',
  stops: Array<[number, string]>,
  baseAlpha: number,
): void {
  const x0 = side === 'left' ? 12 : 208;
  const innerX = side === 'left' ? 48 : 208;
  const outerX = side === 'left' ? 8 : 248;

  ctx.save();
  ctx.globalAlpha = baseAlpha;
  ctx.beginPath();
  ctx.moveTo(outerX, 18);
  ctx.lineTo(innerX, 22);
  ctx.bezierCurveTo(
    side === 'left' ? 43 : 213,
    92,
    side === 'left' ? 40 : 216,
    174,
    side === 'left' ? 44 : 212,
    236,
  );
  ctx.lineTo(side === 'left' ? 10 : 246, 236);
  ctx.closePath();

  const gradient = ctx.createLinearGradient(x0, 0, side === 'left' ? 50 : 206, 0);
  for (const [offset, color] of stops) {
    gradient.addColorStop(offset, color);
  }
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.clip();

  for (let i = 0; i < 6; i += 1) {
    const foldX = side === 'left' ? 12 + i * 6 : 244 - i * 6;
    ctx.strokeStyle = i % 2 === 0
      ? 'rgba(255,255,255,0.28)'
      : 'rgba(73,61,52,0.14)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(foldX, 20);
    ctx.bezierCurveTo(
      foldX + (side === 'left' ? 3 : -3),
      85,
      foldX - (side === 'left' ? 2 : -2),
      170,
      foldX + (side === 'left' ? 1 : -1),
      236,
    );
    ctx.stroke();
  }
  ctx.restore();
}

function drawFrameShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
}

function drawGlassMap(ctx: CanvasRenderingContext2D): void {
  const sky = ctx.createLinearGradient(26, 18, 232, 244);
  sky.addColorStop(0, '#8fb0c7');
  sky.addColorStop(0.42, '#7697ae');
  sky.addColorStop(0.72, '#5d7d96');
  sky.addColorStop(1, '#3b5064');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 256);

  const horizonGlow = ctx.createRadialGradient(164, 170, 4, 164, 170, 145);
  horizonGlow.addColorStop(0, 'rgba(245,231,203,0.24)');
  horizonGlow.addColorStop(0.55, 'rgba(196,216,224,0.10)');
  horizonGlow.addColorStop(1, 'rgba(60,83,104,0)');
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, 0, 256, 256);

  ctx.save();
  ctx.translate(128, 80);
  ctx.rotate(-0.24);
  const reflection = ctx.createLinearGradient(0, -34, 0, 34);
  reflection.addColorStop(0, 'rgba(255,255,255,0)');
  reflection.addColorStop(0.28, 'rgba(255,255,255,0.10)');
  reflection.addColorStop(0.52, 'rgba(255,255,255,0.30)');
  reflection.addColorStop(0.72, 'rgba(255,255,255,0.11)');
  reflection.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = reflection;
  ctx.fillRect(-190, -34, 380, 68);
  ctx.restore();

  ctx.save();
  ctx.translate(112, 150);
  ctx.rotate(-0.24);
  const secondaryReflection = ctx.createLinearGradient(0, -10, 0, 10);
  secondaryReflection.addColorStop(0, 'rgba(255,255,255,0)');
  secondaryReflection.addColorStop(0.5, 'rgba(238,247,250,0.13)');
  secondaryReflection.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = secondaryReflection;
  ctx.fillRect(-170, -10, 340, 20);
  ctx.restore();

  const curtainStops: Array<[number, string]> = [
    [0, '#d8d5cd'],
    [0.28, '#f1ede4'],
    [0.58, '#dedbd3'],
    [0.82, '#f3efe7'],
    [1, '#c9c7c1'],
  ];
  drawCurtainPanel(ctx, 'left', curtainStops, 0.58);
  drawCurtainPanel(ctx, 'right', curtainStops, 0.58);

  const edgeShade = ctx.createLinearGradient(0, 0, 256, 0);
  edgeShade.addColorStop(0, 'rgba(27,40,53,0.24)');
  edgeShade.addColorStop(0.08, 'rgba(27,40,53,0)');
  edgeShade.addColorStop(0.92, 'rgba(27,40,53,0)');
  edgeShade.addColorStop(1, 'rgba(27,40,53,0.24)');
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, 256, 256);

  const frameLight = '#e7e3da';
  const frameMid = '#d6d2c9';
  drawFrameShadow(ctx, 7, 7, 10, 242, 'rgba(38,49,59,0.42)');
  drawFrameShadow(ctx, 239, 7, 10, 242, 'rgba(38,49,59,0.42)');
  drawFrameShadow(ctx, 7, 7, 242, 10, 'rgba(38,49,59,0.42)');
  drawFrameShadow(ctx, 7, 239, 242, 10, 'rgba(38,49,59,0.42)');

  ctx.fillStyle = frameLight;
  ctx.fillRect(8, 8, 9, 240);
  ctx.fillRect(239, 8, 9, 240);
  ctx.fillRect(8, 8, 240, 9);
  ctx.fillRect(8, 239, 240, 9);

  drawFrameShadow(ctx, 123, 15, 10, 119, 'rgba(37,47,55,0.36)');
  drawFrameShadow(ctx, 15, 126, 226, 11, 'rgba(37,47,55,0.38)');
  ctx.fillStyle = frameLight;
  ctx.fillRect(124, 16, 8, 119);
  ctx.fillRect(16, 127, 224, 9);
  ctx.fillStyle = frameMid;
  ctx.fillRect(130, 17, 2, 117);
  ctx.fillRect(17, 135, 222, 2);

  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(18, 18, 104, 107);
  ctx.strokeRect(134, 18, 104, 107);

  const sill = ctx.createLinearGradient(0, 237, 0, 256);
  sill.addColorStop(0, '#f0ece3');
  sill.addColorStop(0.48, '#d8d2c7');
  sill.addColorStop(1, '#9b968e');
  ctx.fillStyle = sill;
  ctx.fillRect(2, 239, 252, 17);
}

function drawWarmPlant(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-12, 0);
  ctx.lineTo(12, 0);
  ctx.lineTo(8, 22);
  ctx.lineTo(-8, 22);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-3, -25, -14, -38);
  ctx.moveTo(1, 0);
  ctx.quadraticCurveTo(8, -28, 19, -34);
  ctx.moveTo(0, -8);
  ctx.quadraticCurveTo(0, -34, 3, -50);
  ctx.stroke();

  for (const [lx, ly, angle] of [
    [-15, -38, -0.5],
    [-8, -27, -0.8],
    [20, -35, 0.55],
    [12, -24, 0.7],
    [4, -49, 0.2],
  ] as Array<[number, number, number]>) {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawLitMap(ctx: CanvasRenderingContext2D): void {
  const base = ctx.createLinearGradient(34, 12, 224, 250);
  base.addColorStop(0, '#d99b52');
  base.addColorStop(0.48, '#f4b968');
  base.addColorStop(1, '#b9773a');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  const lampGlow = ctx.createRadialGradient(142, 91, 4, 142, 91, 164);
  lampGlow.addColorStop(0, '#fff3cf');
  lampGlow.addColorStop(0.18, '#ffe8b2');
  lampGlow.addColorStop(0.48, 'rgba(250,196,107,0.88)');
  lampGlow.addColorStop(0.8, 'rgba(210,139,65,0.42)');
  lampGlow.addColorStop(1, 'rgba(174,104,49,0)');
  ctx.fillStyle = lampGlow;
  ctx.fillRect(0, 0, 256, 256);

  const upperWarmth = ctx.createRadialGradient(80, 48, 2, 80, 48, 90);
  upperWarmth.addColorStop(0, 'rgba(255,241,201,0.42)');
  upperWarmth.addColorStop(1, 'rgba(255,230,172,0)');
  ctx.fillStyle = upperWarmth;
  ctx.fillRect(0, 0, 256, 256);

  // Soft bookcase silhouette on the left interior wall.
  ctx.fillStyle = 'rgba(104,60,31,0.22)';
  ctx.fillRect(38, 69, 55, 147);
  ctx.fillStyle = 'rgba(255,218,151,0.17)';
  for (let shelf = 0; shelf < 4; shelf += 1) {
    const sy = 91 + shelf * 31;
    ctx.fillRect(41, sy, 49, 3);
    for (let book = 0; book < 5; book += 1) {
      const bh = 14 + ((book * 7 + shelf * 5) % 11);
      ctx.fillRect(44 + book * 8, sy - bh, 5, bh);
    }
  }

  // Subtle plant and cabinet silhouettes add depth behind the curtains.
  drawWarmPlant(ctx, 73, 203, 0.72, 'rgba(105,67,37,0.28)');
  ctx.fillStyle = 'rgba(112,63,31,0.20)';
  ctx.fillRect(154, 197, 58, 34);
  ctx.fillStyle = 'rgba(255,224,165,0.14)';
  ctx.fillRect(158, 202, 23, 25);
  ctx.fillRect(185, 202, 23, 25);

  // Right-side table lamp and its local halo.
  const smallGlow = ctx.createRadialGradient(190, 169, 2, 190, 169, 58);
  smallGlow.addColorStop(0, 'rgba(255,249,214,0.92)');
  smallGlow.addColorStop(0.38, 'rgba(255,222,143,0.48)');
  smallGlow.addColorStop(1, 'rgba(255,195,102,0)');
  ctx.fillStyle = smallGlow;
  ctx.fillRect(124, 103, 132, 132);

  ctx.fillStyle = 'rgba(117,64,30,0.44)';
  ctx.fillRect(187, 177, 5, 25);
  ctx.fillRect(177, 201, 25, 4);
  ctx.fillStyle = 'rgba(255,239,187,0.78)';
  ctx.beginPath();
  ctx.moveTo(174, 178);
  ctx.lineTo(182, 153);
  ctx.lineTo(198, 153);
  ctx.lineTo(207, 178);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(154,92,43,0.32)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // A second, softer lamp glow on the opposite side balances the room.
  const leftGlow = ctx.createRadialGradient(65, 166, 2, 65, 166, 45);
  leftGlow.addColorStop(0, 'rgba(255,238,186,0.42)');
  leftGlow.addColorStop(1, 'rgba(255,210,124,0)');
  ctx.fillStyle = leftGlow;
  ctx.fillRect(16, 117, 100, 100);

  drawCurtainPanel(ctx, 'left', [
    [0, '#c77f43'],
    [0.25, '#f7c77f'],
    [0.52, '#ffe0a2'],
    [0.78, '#e9ad64'],
    [1, '#bf7540'],
  ], 0.76);
  drawCurtainPanel(ctx, 'right', [
    [0, '#c77f43'],
    [0.25, '#f7c77f'],
    [0.52, '#ffe0a2'],
    [0.78, '#e9ad64'],
    [1, '#bf7540'],
  ], 0.76);

  // Dark walnut mullions with warm bevel highlights.
  drawFrameShadow(ctx, 6, 6, 12, 244, 'rgba(59,32,20,0.55)');
  drawFrameShadow(ctx, 238, 6, 12, 244, 'rgba(59,32,20,0.55)');
  drawFrameShadow(ctx, 6, 6, 244, 12, 'rgba(59,32,20,0.55)');
  drawFrameShadow(ctx, 6, 238, 244, 12, 'rgba(59,32,20,0.55)');

  ctx.fillStyle = '#5c3827';
  ctx.fillRect(8, 8, 9, 240);
  ctx.fillRect(239, 8, 9, 240);
  ctx.fillRect(8, 8, 240, 9);
  ctx.fillRect(8, 239, 240, 9);

  drawFrameShadow(ctx, 122, 15, 12, 120, 'rgba(66,36,22,0.48)');
  drawFrameShadow(ctx, 15, 125, 226, 13, 'rgba(66,36,22,0.48)');
  ctx.fillStyle = '#68412d';
  ctx.fillRect(124, 16, 8, 119);
  ctx.fillRect(16, 127, 224, 9);
  ctx.fillStyle = '#9a6a43';
  ctx.fillRect(124, 17, 2, 116);
  ctx.fillRect(17, 127, 222, 2);

  ctx.strokeStyle = 'rgba(255,220,159,0.28)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(18, 18, 104, 107);
  ctx.strokeRect(134, 18, 104, 107);

  const sill = ctx.createLinearGradient(0, 237, 0, 256);
  sill.addColorStop(0, '#825338');
  sill.addColorStop(0.45, '#603b2a');
  sill.addColorStop(1, '#3e271d');
  ctx.fillStyle = sill;
  ctx.fillRect(2, 239, 252, 17);
}

export function createWindowTextures(): WindowGlassTextures {
  if (cachedWindowTextures) {
    return cachedWindowTextures;
  }

  const glassContext = createCanvasContext();
  const litContext = createCanvasContext();

  if (glassContext) {
    drawGlassMap(glassContext);
  }
  if (litContext) {
    drawLitMap(litContext);
  }

  cachedWindowTextures = {
    glassMap: textureFromContext(glassContext),
    litMap: textureFromContext(litContext),
  };
  return cachedWindowTextures;
}

export function ensurePaneBoxUvs(
  geometry: THREE.BufferGeometry,
  startVertex: number,
): void {
  const position = geometry.getAttribute('position');
  if (!position) {
    return;
  }

  const positionCount = position.count;
  let uvAttr = geometry.getAttribute('uv');
  if (!uvAttr) {
    uvAttr = new THREE.BufferAttribute(
      new Float32Array(positionCount * 2),
      2,
    );
    geometry.setAttribute('uv', uvAttr);
  }

  let modified = false;
  const vertexCount = Math.min(24, Math.max(0, positionCount - startVertex));
  if (vertexCount === 0) {
    return;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < vertexCount; i += 1) {
    const index = startVertex + i;
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const normalAttr = geometry.getAttribute('normal');

  for (let i = 0; i < vertexCount; i += 1) {
    const index = startVertex + i;
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    let u = 0.5;
    let v = 0.5;

    if (normalAttr) {
      const nx = Math.abs(normalAttr.getX(index));
      const ny = Math.abs(normalAttr.getY(index));
      const nz = Math.abs(normalAttr.getZ(index));
      if (ny >= nx && ny >= nz) {
        u = spanX > 1e-6 ? (x - minX) / spanX : 0.5;
        v = spanZ > 1e-6 ? (z - minZ) / spanZ : 0.5;
      } else if (nx >= ny && nx >= nz) {
        u = spanZ > 1e-6 ? (z - minZ) / spanZ : 0.5;
        v = spanY > 1e-6 ? (y - minY) / spanY : 0.5;
      } else {
        u = spanX > 1e-6 ? (x - minX) / spanX : 0.5;
        v = spanY > 1e-6 ? (y - minY) / spanY : 0.5;
      }
    } else {
      // Fallback for unbaked boxes: derive orientation from the face spans.
      const quadBase = startVertex + Math.floor(i / 4) * 4;
      let qMinX = Infinity;
      let qMaxX = -Infinity;
      let qMinY = Infinity;
      let qMaxY = -Infinity;
      let qMinZ = Infinity;
      let qMaxZ = -Infinity;
      for (let j = 0; j < 4 && quadBase + j < positionCount; j += 1) {
        const qx = position.getX(quadBase + j);
        const qy = position.getY(quadBase + j);
        const qz = position.getZ(quadBase + j);
        qMinX = Math.min(qMinX, qx);
        qMaxX = Math.max(qMaxX, qx);
        qMinY = Math.min(qMinY, qy);
        qMaxY = Math.max(qMaxY, qy);
        qMinZ = Math.min(qMinZ, qz);
        qMaxZ = Math.max(qMaxZ, qz);
      }
      const qSpanX = qMaxX - qMinX;
      const qSpanY = qMaxY - qMinY;
      const qSpanZ = qMaxZ - qMinZ;
      if (qSpanY <= qSpanX && qSpanY <= qSpanZ) {
        u = qSpanX > 1e-6 ? (x - qMinX) / qSpanX : 0.5;
        v = qSpanZ > 1e-6 ? (z - qMinZ) / qSpanZ : 0.5;
      } else if (qSpanZ <= qSpanX && qSpanZ <= qSpanY) {
        u = qSpanX > 1e-6 ? (x - qMinX) / qSpanX : 0.5;
        v = qSpanY > 1e-6 ? (y - qMinY) / qSpanY : 0.5;
      } else {
        u = qSpanZ > 1e-6 ? (z - qMinZ) / qSpanZ : 0.5;
        v = qSpanY > 1e-6 ? (y - qMinY) / qSpanY : 0.5;
      }
    }

    uvAttr.setXY(index, u, v);
    modified = true;
  }

  if (modified) {
    uvAttr.needsUpdate = true;
  }
}

export function createHomeWindowMaterial(
  strength: ReturnType<typeof uniform<'float'>>,
  opts?: { transparent?: boolean; opacity?: number },
): THREE.MeshStandardNodeMaterial {
  const { glassMap, litMap } = createWindowTextures();
  const material = new THREE.MeshStandardNodeMaterial({
    roughness: 0.28,
    metalness: 0.14,
  });

  const lightAttr = clamp(attribute('homeLight', 'float'), float(0), float(1));
  const uvNode = uv();
  const unlitTex = texture(glassMap, uvNode);
  const litTex = texture(litMap, uvNode);

  material.colorNode = mix(
    unlitTex.rgb,
    litTex.rgb.mul(float(1.08)),
    lightAttr,
  );
  material.emissiveNode = litTex.rgb
    .mul(lightAttr)
    .mul(strength)
    .add(
      unlitTex.rgb
        .mul(float(0.08))
        .mul(float(1).sub(lightAttr)),
    );

  if (opts?.transparent === true) {
    material.transparent = true;
    material.opacity = opts.opacity ?? 0.92;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
  }

  material.userData.sharedWindowTex = true;
  return material;
}
