import * as THREE from 'three/webgpu';

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Rich Gothic Stained-Glass Lancet Texture (Chartres x Sagrada Familia):
 * Deep jeweled gradient with dark leadlight cames, diamond quarry grids, and upper rosette glow.
 */
export function createStainedGlassLancetTexture(kind: 'warm' | 'cool' | 'rose'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(kind === 'warm' ? 101 : kind === 'cool' ? 202 : 303);

  const palettes = {
    warm: ['#ffcf70', '#f49d4a', '#e86f51', '#c74f68', '#9c4e7e', '#ffe9a8'],
    cool: ['#5cb8e4', '#3d7cc4', '#50c4a8', '#686cd4', '#9e72cf', '#b5ecff'],
    rose: ['#ffad7a', '#f2729c', '#b669c4', '#ffd88a', '#6ea4e8', '#ffe3ec'],
  };
  const pal = palettes[kind];

  // Vertical luminous base gradient (brighter golden/celestial toward upper sky!)
  const grad = ctx.createLinearGradient(0, 0, 0, 1024);
  if (kind === 'warm') {
    grad.addColorStop(0.0, '#fff0b8');
    grad.addColorStop(0.32, '#ffb65c');
    grad.addColorStop(0.68, '#d95d54');
    grad.addColorStop(1.0, '#6a2e5a');
  } else if (kind === 'cool') {
    grad.addColorStop(0.0, '#d8f6ff');
    grad.addColorStop(0.30, '#5ec4e8');
    grad.addColorStop(0.66, '#3870c2');
    grad.addColorStop(1.0, '#2a2f72');
  } else {
    grad.addColorStop(0.0, '#ffefd2');
    grad.addColorStop(0.28, '#ff98b6');
    grad.addColorStop(0.62, '#965cc4');
    grad.addColorStop(1.0, '#3e428c');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 1024);

  // Jewelled stained-glass diamond quarry panes
  const tileW = 64;
  const tileH = 64;
  for (let y = -tileH; y < 1024 + tileH; y += tileH) {
    for (let x = -tileW; x < 512 + tileW; x += tileW) {
      const col = pal[Math.floor(rand() * pal.length)] ?? '#ffcf70';
      ctx.save();
      ctx.translate(x + tileW * 0.5, y + tileH * 0.5);
      ctx.beginPath();
      ctx.moveTo(0, -tileH * 0.5);
      ctx.lineTo(tileW * 0.5, 0);
      ctx.lineTo(0, tileH * 0.5);
      ctx.lineTo(-tileW * 0.5, 0);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.28 + rand() * 0.44;
      ctx.fill();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#19141d';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Ornamental vertical stained medallions running up the lancet center!
  for (let i = 0; i < 4; i++) {
    const cy = 200 + i * 210;
    const rad = i === 0 ? 74 : 58;
    ctx.save();
    ctx.beginPath();
    ctx.arc(256, cy, rad, 0, Math.PI * 2);
    ctx.fillStyle = (i % 2 === 0 ? '#fff0bd' : pal[i % pal.length]) ?? '#fff0bd';
    ctx.globalAlpha = 0.82;
    ctx.fill();
    ctx.strokeStyle = '#1a1520';
    ctx.lineWidth = 7;
    ctx.stroke();

    // Inner petal star
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256, cy);
      ctx.lineTo(256 + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      ctx.strokeStyle = '#1a1520';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(256 + Math.cos(a + 0.39) * rad * 0.62, cy + Math.sin(a + 0.39) * rad * 0.62, rad * 0.19, 0, Math.PI * 2);
      ctx.fillStyle = pal[(k + i) % pal.length] ?? '#ffcf70';
      ctx.globalAlpha = 0.88;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Ornate border frame band
  ctx.strokeStyle = '#1a1420';
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, 492, 1004);
  ctx.strokeStyle = kind === 'cool' ? '#8ce0ff' : '#ffd884';
  ctx.lineWidth = 5;
  ctx.strokeRect(24, 24, 464, 976);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Radial Gothic Rose Window mandala texture matching 12-petal tracery.
 */
export function createRoseWindowTexture(kind: 'apse' | 'west' | 'warm' | 'cool'): THREE.CanvasTexture {
  const size = 1024;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const pal =
    kind === 'apse'
      ? ['#fff5d2', '#ffdc8a', '#a8d8ff', '#ffd09c', '#f5a8c0', '#8bb6f2']
      : kind === 'west'
        ? ['#ffeaad', '#f4a259', '#e06c64', '#9452a6', '#4a7ec4', '#ffd884']
        : kind === 'warm'
          ? ['#fff0ba', '#ffab5e', '#ea625c', '#c85086', '#7e48a4', '#ffe194']
          : ['#d8f6ff', '#5cc4ee', '#3c7ed4', '#6c5cd0', '#50c8a8', '#b0e8ff'];

  ctx.fillStyle = '#16111c';
  ctx.fillRect(0, 0, size, size);

  const rad = size * 0.48;
  const g = ctx.createRadialGradient(cx, cy, 18, cx, cy, rad);
  g.addColorStop(0.0, '#fff9e6');
  g.addColorStop(0.28, pal[0] ?? '#fff5d2');
  g.addColorStop(0.58, pal[1] ?? '#ffdc8a');
  g.addColorStop(0.84, pal[2] ?? '#a8d8ff');
  g.addColorStop(1.0, pal[3] ?? '#ffd09c');
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  // Concentric Gothic leadlight petal rings
  for (let ring = 0; ring < 3; ring++) {
    const n = ring === 0 ? 12 : 24;
    const r0 = ring === 0 ? rad * 0.22 : ring === 1 ? rad * 0.48 : rad * 0.74;
    const r1 = ring === 0 ? rad * 0.46 : ring === 1 ? rad * 0.72 : rad * 0.96;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r1, a0 + 0.02, a1 - 0.02);
      ctx.arc(cx, cy, r0, a1 - 0.02, a0 + 0.02, true);
      ctx.closePath();
      ctx.fillStyle = pal[(i + ring * 2) % pal.length] ?? '#fff5d2';
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1.0;
      ctx.strokeStyle = '#18121f';
      ctx.lineWidth = ring === 0 ? 8 : 6;
      ctx.stroke();

      // Jewel medallion dot
      ctx.beginPath();
      ctx.arc(cx + Math.cos(am) * (r0 + r1) * 0.5, cy + Math.sin(am) * (r0 + r1) * 0.5, (r1 - r0) * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = '#fff3cf';
      ctx.globalAlpha = 0.7;
      ctx.fill();
      ctx.globalAlpha = 1.0;
    }
  }

  // Radiant center sunburst
  ctx.beginPath();
  ctx.arc(cx, cy, rad * 0.21, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8dc';
  ctx.fill();
  ctx.strokeStyle = '#18121f';
  ctx.lineWidth = 10;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft blurred Stained-Glass Floor Caustic / Light Projection Decal texture!
 */
export function createProjectedCausticTexture(kind: 'warm' | 'cool' | 'rose'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  // Soft Gothic lancet silhouette projected diagonally on limestone floor
  const patches =
    kind === 'warm'
      ? [
          { x: 160, y: 256, rx: 68, ry: 170, col: 'rgba(255, 194, 102, 0.52)' },
          { x: 256, y: 256, rx: 72, ry: 196, col: 'rgba(244, 134, 148, 0.44)' },
          { x: 352, y: 256, rx: 68, ry: 170, col: 'rgba(255, 224, 138, 0.50)' },
        ]
      : kind === 'cool'
        ? [
            { x: 160, y: 256, rx: 68, ry: 170, col: 'rgba(98, 192, 255, 0.44)' },
            { x: 256, y: 256, rx: 72, ry: 196, col: 'rgba(138, 128, 252, 0.40)' },
            { x: 352, y: 256, rx: 68, ry: 170, col: 'rgba(90, 220, 198, 0.36)' },
          ]
        : [
            { x: 256, y: 256, rx: 165, ry: 165, col: 'rgba(255, 226, 152, 0.46)' },
            { x: 256, y: 256, rx: 105, ry: 105, col: 'rgba(255, 244, 212, 0.52)' },
          ];

  ctx.filter = 'blur(18px)';
  for (const p of patches) {
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = p.col;
    ctx.fill();
  }
  ctx.filter = 'none';

  // Soft dark mullion streaks hinting at window tracery shadows!
  if (kind !== 'rose') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.filter = 'blur(5px)';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    for (const mx of [205, 305]) ctx.fillRect(mx, 40, 14, 430);
    ctx.fillRect(70, 245, 372, 12);
    ctx.globalCompositeOperation = 'source-over';
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Woven slate-indigo & tarnished gold processional runner carpet texture.
 */
export function createRunnerCarpetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#202a40';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle woven linen noise
  const rand = mulberry32(4242);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 1800; i++) {
    ctx.fillRect(rand() * 512, rand() * 1024, 3 + rand() * 8, 1.5);
  }

  // Gold embroidered border bands
  ctx.fillStyle = '#c89e5a';
  ctx.fillRect(18, 0, 14, 1024);
  ctx.fillRect(480, 0, 14, 1024);
  ctx.fillStyle = '#8b6c3c';
  ctx.fillRect(42, 0, 6, 1024);
  ctx.fillRect(464, 0, 6, 1024);

  // Repeating minimalist Gothic diamond medallion motif down spine
  ctx.strokeStyle = 'rgba(208, 168, 98, 0.42)';
  ctx.lineWidth = 4;
  for (let y = 128; y < 1024; y += 256) {
    ctx.beginPath();
    ctx.moveTo(256, y - 82);
    ctx.lineTo(338, y);
    ctx.lineTo(256, y + 82);
    ctx.lineTo(174, y);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(256, y - 38);
    ctx.lineTo(294, y);
    ctx.lineTo(256, y + 38);
    ctx.lineTo(218, y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(208, 168, 98, 0.16)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 10);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Soft radial particle sprite texture for sunlit dust motes floating in the nave.
 */
export function createDustSpriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255, 246, 224, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 232, 186, 0.48)');
  g.addColorStop(1.0, 'rgba(255, 220, 160, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
