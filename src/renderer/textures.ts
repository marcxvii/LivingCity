import * as THREE from 'three/webgpu';
import type { RoadStyleId } from '../world/roadStyles';

export type RoadShapeKey = 'straight' | 'corner' | 'tJunction' | 'cross' | 'deadEnd' | 'isolated';

export type RoadStyleTextureSet = Record<RoadShapeKey, THREE.CanvasTexture>;
export type AllRoadTextures = Record<RoadStyleId, RoadStyleTextureSet>;

interface StylePalette {
  sidewalk: string;
  sidewalkSpeckA: string;
  sidewalkSpeckB: string;
  roadbed: string;
  roadSpeckA: string;
  roadSpeckB: string;
  curb: string;
  marking?: string;
  pad: number;
  kind: 'modern' | 'pedestrian' | 'cobble' | 'avenue' | 'boardwalk' | 'park_path' | 'gravel' | 'driveway';
}

const STYLE_PALETTES: Record<RoadStyleId, StylePalette> = {
  modern: {
    sidewalk: '#ddd4c3',
    sidewalkSpeckA: 'rgba(255,252,245,0.22)',
    sidewalkSpeckB: 'rgba(130,118,100,0.12)',
    roadbed: '#737b80',
    roadSpeckA: 'rgba(235,232,224,0.08)',
    roadSpeckB: 'rgba(55,60,64,0.12)',
    curb: '#efe8d9',
    marking: 'rgba(246, 240, 224, 0.72)',
    pad: 42,
    kind: 'modern',
  },
  avenue: {
    sidewalk: '#b8c897',
    sidewalkSpeckA: 'rgba(236,246,214,0.28)',
    sidewalkSpeckB: 'rgba(92,118,68,0.16)',
    roadbed: '#8a8f88',
    roadSpeckA: 'rgba(240,238,228,0.1)',
    roadSpeckB: 'rgba(72,78,68,0.12)',
    curb: '#ece5d2',
    marking: 'rgba(246, 242, 228, 0.42)',
    pad: 42,
    kind: 'avenue',
  },
  pedestrian: {
    sidewalk: '#e3d6c1',
    sidewalkSpeckA: 'rgba(255,250,240,0.25)',
    sidewalkSpeckB: 'rgba(165,142,114,0.14)',
    roadbed: '#d4c3aa',
    roadSpeckA: 'rgba(255,248,236,0.2)',
    roadSpeckB: 'rgba(138,116,90,0.16)',
    curb: '#f2eadb',
    pad: 26,
    kind: 'pedestrian',
  },
  cobble: {
    sidewalk: '#dcd3c3',
    sidewalkSpeckA: 'rgba(255,252,245,0.22)',
    sidewalkSpeckB: 'rgba(130,118,100,0.13)',
    roadbed: '#a99f92',
    roadSpeckA: 'rgba(235,226,214,0.22)',
    roadSpeckB: 'rgba(84,76,68,0.14)',
    curb: '#eee6d6',
    pad: 40,
    kind: 'cobble',
  },
  boardwalk: {
    sidewalk: '#9fb07e',
    sidewalkSpeckA: 'rgba(220,235,190,0.22)',
    sidewalkSpeckB: 'rgba(72,94,54,0.14)',
    roadbed: '#b6895d',
    roadSpeckA: 'rgba(242,214,174,0.2)',
    roadSpeckB: 'rgba(92,62,36,0.2)',
    curb: '#875f3d',
    pad: 28,
    kind: 'boardwalk',
  },
  park_path: {
    sidewalk: '#9ec073',
    sidewalkSpeckA: 'rgba(225,240,192,0.24)',
    sidewalkSpeckB: 'rgba(84,112,56,0.18)',
    roadbed: '#d4c4a1',
    roadSpeckA: 'rgba(250,242,218,0.26)',
    roadSpeckB: 'rgba(146,126,90,0.18)',
    curb: '#e9dfc2',
    pad: 60,
    kind: 'park_path',
  },
  gravel: {
    sidewalk: '#a6ba7a',
    sidewalkSpeckA: 'rgba(224,238,188,0.24)',
    sidewalkSpeckB: 'rgba(92,110,58,0.18)',
    roadbed: '#b8a488',
    roadSpeckA: 'rgba(238,224,198,0.26)',
    roadSpeckB: 'rgba(110,92,68,0.22)',
    curb: '#9c8a6c',
    pad: 52,
    kind: 'gravel',
  },
  driveway: {
    sidewalk: '#a8c27d',
    sidewalkSpeckA: 'rgba(230,244,196,0.26)',
    sidewalkSpeckB: 'rgba(86,112,58,0.16)',
    roadbed: '#c8bfb0',
    roadSpeckA: 'rgba(248,242,232,0.24)',
    roadSpeckB: 'rgba(122,112,96,0.18)',
    curb: '#e7e0d2',
    pad: 58,
    kind: 'driveway',
  },
};

function traceRoadShapePath(
  ctx: CanvasRenderingContext2D,
  size: number,
  pad: number,
  n: boolean,
  e: boolean,
  s: boolean,
  w: boolean,
): void {
  const r = size - pad;
  const connections = [n, e, s, w].filter(Boolean).length;
  const isCorner = connections === 2 && !((n && s) || (e && w));
  const isDeadEnd = connections === 1;
  const half = size * 0.5;
  const capRadius = half - pad;
  ctx.beginPath();

  if (isCorner) {
    // Smooth quarter-circle curved fillet for N+E (all other corners rotate via mesh rotY!)
    const outerR = size - pad;
    const innerR = pad;
    ctx.moveTo(size - innerR, 0);
    ctx.arc(size, 0, innerR, Math.PI, Math.PI * 0.5, true);
    ctx.lineTo(size, outerR);
    ctx.arc(size, 0, outerR, Math.PI * 0.5, Math.PI, false);
    ctx.closePath();
    return;
  }

  if (isDeadEnd) {
    // Rounded cul-de-sac / forecourt end cap instead of an abrupt cut-off rectangle.
    ctx.arc(half, half, capRadius, 0, Math.PI * 2);
    if (n) ctx.rect(pad, 0, r - pad, half);
    if (s) ctx.rect(pad, half, r - pad, half);
    if (w) ctx.rect(0, pad, half, r - pad);
    if (e) ctx.rect(half, pad, half, r - pad);
    return;
  }

  ctx.rect(pad, pad, r - pad, r - pad);
  if (n) ctx.rect(pad, 0, r - pad, pad + 2);
  if (s) ctx.rect(pad, r - 2, r - pad, pad + 2);
  if (w) ctx.rect(0, pad, pad + 2, r - pad);
  if (e) ctx.rect(r - 2, pad, pad + 2, r - pad);
}

function makeStyleTile(
  style: RoadStyleId,
  n: boolean,
  e: boolean,
  s: boolean,
  w: boolean,
): THREE.CanvasTexture {
  const pal = STYLE_PALETTES[style];
  const size = 256;
  const pad = pal.pad;
  const roadW = size - pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const connections = [n, e, s, w].filter(Boolean).length;
  const isCorner = connections === 2 && !((n && s) || (e && w));
  const isDeadEnd = connections === 1;

  // Base sidewalk / verge
  ctx.fillStyle = pal.sidewalk;
  ctx.fillRect(0, 0, size, size);

  if (pal.kind === 'pedestrian' || pal.kind === 'cobble') {
    // Warm interlocking brick grid on sidewalks
    ctx.strokeStyle = pal.kind === 'pedestrian' ? 'rgba(155,132,102,0.18)' : 'rgba(110,100,86,0.18)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
      const offset = (y / 16) % 2 === 0 ? 0 : 12;
      for (let x = offset; x < size; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 16);
        ctx.stroke();
      }
    }
  } else {
    for (let i = 0; i < 620; i++) {
      const px = (i * 73) % size;
      const py = (i * 137) % size;
      ctx.fillStyle = i % 2 === 0 ? pal.sidewalkSpeckA : pal.sidewalkSpeckB;
      ctx.fillRect(px, py, 6, 4);
    }
  }

  // Avenue grass border pinstripe
  if (pal.kind === 'avenue') {
    ctx.fillStyle = '#ddd4c2';
    const sp = pad - 16;
    if (isCorner) {
      ctx.beginPath();
      ctx.arc(size, 0, size - sp, Math.PI * 0.5, Math.PI, false);
      ctx.arc(size, 0, sp, Math.PI, Math.PI * 0.5, true);
      ctx.closePath();
      ctx.fill();
    } else if (isDeadEnd) {
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, size * 0.5 - sp, 0, Math.PI * 2);
      ctx.fill();
      if (n) ctx.fillRect(sp, 0, size - sp * 2, size * 0.5);
      if (s) ctx.fillRect(sp, size * 0.5, size - sp * 2, size * 0.5);
      if (w) ctx.fillRect(0, sp, size * 0.5, size - sp * 2);
      if (e) ctx.fillRect(size * 0.5, sp, size * 0.5, size - sp * 2);
    } else {
      ctx.fillRect(sp, sp, size - sp * 2, size - sp * 2);
      if (n) ctx.fillRect(sp, 0, size - sp * 2, sp + 2);
      if (s) ctx.fillRect(sp, size - sp - 2, size - sp * 2, sp + 2);
      if (w) ctx.fillRect(0, sp, sp + 2, size - sp * 2);
      if (e) ctx.fillRect(size - sp - 2, sp, sp + 2, size - sp * 2);
    }
  }

  // Clip to road shape and paint surface pattern
  ctx.save();
  traceRoadShapePath(ctx, size, pad, n, e, s, w);
  ctx.clip();

  ctx.fillStyle = pal.roadbed;
  ctx.fillRect(0, 0, size, size);

  if (pal.kind === 'boardwalk') {
    // Rich timber decking planks + subtle nail lines
    const horizontal = (e || w) && !(n || s);
    for (let p = 0; p < size; p += 14) {
      ctx.fillStyle = (p / 14) % 3 === 0 ? 'rgba(246,216,174,0.16)' : (p / 14) % 3 === 1 ? 'rgba(92,62,32,0.14)' : 'rgba(180,136,88,0.08)';
      if (horizontal) ctx.fillRect(p, 0, 12, size);
      else ctx.fillRect(0, p, size, 12);
      ctx.fillStyle = 'rgba(66,42,22,0.34)';
      if (horizontal) ctx.fillRect(p + 12, 0, 2, size);
      else ctx.fillRect(0, p + 12, size, 2);
    }
  } else if (pal.kind === 'pedestrian') {
    // Sunlit European brick promenade with central runner
    const cellW = 24;
    const cellH = 16;
    for (let row = 0; row * cellH < size; row++) {
      const y = row * cellH;
      const off = row % 2 === 0 ? 0 : cellW * 0.5;
      for (let col = -1; col * cellW < size; col++) {
        const x = col * cellW + off;
        const hash = (row * 31 + col * 17) & 7;
        ctx.fillStyle = hash < 2 ? '#deceb6' : hash < 5 ? '#d0be9f' : '#c6b090';
        ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);
      }
    }
    // Decorative terracotta/stone inlay band along center
    ctx.strokeStyle = 'rgba(184, 114, 82, 0.36)';
    ctx.lineWidth = 6;
    if (isCorner) {
      ctx.beginPath();
      ctx.arc(size, 0, size * 0.5, Math.PI * 0.5, Math.PI, false);
      ctx.stroke();
    } else {
      if (n) { ctx.beginPath(); ctx.moveTo(size * 0.5, 0); ctx.lineTo(size * 0.5, size * 0.5); ctx.stroke(); }
      if (s) { ctx.beginPath(); ctx.moveTo(size * 0.5, size * 0.5); ctx.lineTo(size * 0.5, size); ctx.stroke(); }
      if (w) { ctx.beginPath(); ctx.moveTo(0, size * 0.5); ctx.lineTo(size * 0.5, size * 0.5); ctx.stroke(); }
      if (e) { ctx.beginPath(); ctx.moveTo(size * 0.5, size * 0.5); ctx.lineTo(size, size * 0.5); ctx.stroke(); }
    }
  } else if (pal.kind === 'cobble') {
    for (let y = 0; y < size; y += 14) {
      const off = (y / 14) % 2 === 0 ? 0 : 7;
      for (let x = -7; x < size; x += 14) {
        const tone = (x * 13 + y * 29) & 15;
        ctx.fillStyle = tone < 4 ? '#bcb2a4' : tone < 10 ? '#a99f91' : '#968d80';
        ctx.beginPath();
        ctx.roundRect(x + off + 1, y + 1, 12, 12, 3.5);
        ctx.fill();
      }
    }
    if (isDeadEnd) {
      // Subtle circular courtyard stone medallion at dead-end forecourt
      ctx.strokeStyle = 'rgba(238, 230, 214, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, Math.max(16, (size * 0.5 - pad) * 0.48), 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (pal.kind === 'park_path') {
    for (let i = 0; i < 420; i++) {
      const px = (i * 89 + 19) % size;
      const py = (i * 151 + 43) % size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,248,224,0.28)' : 'rgba(132,110,76,0.18)';
      ctx.beginPath();
      ctx.arc(px, py, 2 + (i % 4), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pal.kind === 'driveway') {
    // Grass center strip with twin stone wheel tracks capped neatly at the house apron!
    ctx.fillStyle = '#9db574';
    ctx.fillRect(0, 0, size, size);
    const track = 24;
    const half = size * 0.5;
    ctx.fillStyle = '#d3cbbd';
    if (n) {
      ctx.fillRect(pad + 6, 0, track, half + 8);
      ctx.fillRect(size - pad - 6 - track, 0, track, half + 8);
    }
    if (s) {
      ctx.fillRect(pad + 6, half - 8, track, half + 8);
      ctx.fillRect(size - pad - 6 - track, half - 8, track, half + 8);
    }
    if (w) {
      ctx.fillRect(0, pad + 6, half + 8, track);
      ctx.fillRect(0, size - pad - 6 - track, half + 8, track);
    }
    if (e) {
      ctx.fillRect(half - 8, pad + 6, half + 8, track);
      ctx.fillRect(half - 8, size - pad - 6 - track, half + 8, track);
    }
    if (isDeadEnd || connections === 0) {
      ctx.fillStyle = '#dad1c2';
      ctx.beginPath();
      ctx.arc(half, half, Math.max(20, half - pad - 4), 0, Math.PI * 2);
      ctx.fill();
    }
    if (isCorner) {
      ctx.fillStyle = pal.roadbed;
      ctx.fillRect(0, 0, size, size);
    }
  } else {
    for (let i = 0; i < 520; i++) {
      const px = (i * 97 + 13) % size;
      const py = (i * 179 + 29) % size;
      ctx.fillStyle = i % 2 === 0 ? pal.roadSpeckA : pal.roadSpeckB;
      ctx.fillRect(px, py, 4, 4);
    }
  }
  ctx.restore();

  // Crisp curbs (rounded arcs on corners & cul-de-sacs!)
  ctx.strokeStyle = pal.curb;
  ctx.lineWidth = pal.kind === 'boardwalk' ? 6 : 4;
  if (isCorner) {
    ctx.beginPath();
    ctx.arc(size, 0, pad, Math.PI * 0.5, Math.PI, false);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(size, 0, size - pad, Math.PI * 0.5, Math.PI, false);
    ctx.stroke();
  } else if (isDeadEnd) {
    const half = size * 0.5;
    const capR = half - pad;
    if (s) {
      ctx.beginPath();
      ctx.arc(half, half, capR, Math.PI, 0, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, half);
      ctx.lineTo(pad, size);
      ctx.moveTo(size - pad, half);
      ctx.lineTo(size - pad, size);
      ctx.stroke();
    } else if (n) {
      ctx.beginPath();
      ctx.arc(half, half, capR, 0, Math.PI, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, 0);
      ctx.lineTo(pad, half);
      ctx.moveTo(size - pad, 0);
      ctx.lineTo(size - pad, half);
      ctx.stroke();
    } else if (e) {
      ctx.beginPath();
      ctx.arc(half, half, capR, Math.PI * 0.5, Math.PI * 1.5, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(half, pad);
      ctx.lineTo(size, pad);
      ctx.moveTo(half, size - pad);
      ctx.lineTo(size, size - pad);
      ctx.stroke();
    } else if (w) {
      ctx.beginPath();
      ctx.arc(half, half, capR, -Math.PI * 0.5, Math.PI * 0.5, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, pad);
      ctx.lineTo(half, pad);
      ctx.moveTo(0, size - pad);
      ctx.lineTo(half, size - pad);
      ctx.stroke();
    }
  } else {
    if (!n) { ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(size - pad, pad); ctx.stroke(); }
    if (!s) { ctx.beginPath(); ctx.moveTo(pad, size - pad); ctx.lineTo(size - pad, size - pad); ctx.stroke(); }
    if (!w) { ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(pad, size - pad); ctx.stroke(); }
    if (!e) { ctx.beginPath(); ctx.moveTo(size - pad, pad); ctx.lineTo(size - pad, size - pad); ctx.stroke(); }
  }

  // Lane markings & crosswalks (modern & avenue)
  if (pal.marking) {
    ctx.fillStyle = pal.marking;
    ctx.strokeStyle = pal.marking;
    if (isCorner) {
      ctx.save();
      ctx.lineWidth = 5;
      ctx.setLineDash([20, 18]);
      ctx.beginPath();
      ctx.arc(size, 0, size * 0.5, Math.PI * 0.5, Math.PI, false);
      ctx.stroke();
      ctx.restore();
    } else {
      if (n) {
        ctx.fillRect(size * 0.5 - 3, 10, 6, 24);
        if (connections <= 2) ctx.fillRect(size * 0.5 - 3, 52, 6, 26);
      }
      if (s) {
        ctx.fillRect(size * 0.5 - 3, size - 34, 6, 24);
        if (connections <= 2) ctx.fillRect(size * 0.5 - 3, size - 78, 6, 26);
      }
      if (w) {
        ctx.fillRect(10, size * 0.5 - 3, 24, 6);
        if (connections <= 2) ctx.fillRect(52, size * 0.5 - 3, 26, 6);
      }
      if (e) {
        ctx.fillRect(size - 34, size * 0.5 - 3, 24, 6);
        if (connections <= 2) ctx.fillRect(size - 78, size * 0.5 - 3, 26, 6);
      }
    }

    if (isDeadEnd && (pal.kind === 'modern' || pal.kind === 'avenue')) {
      // Subtle painted cul-de-sac turnaround ring so dead ends read as intentional street endings
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 240, 224, 0.36)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, Math.max(18, (size * 0.5 - pad) * 0.34), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = pal.kind === 'avenue' ? '#95b26e' : '#ddd4c3';
      ctx.beginPath();
      ctx.arc(size * 0.5, size * 0.5, Math.max(10, (size * 0.5 - pad) * 0.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (pal.kind === 'modern' && connections >= 3) {
      ctx.fillStyle = 'rgba(248, 244, 234, 0.78)';
      for (let i = 0; i < 4; i++) {
        const off = pad + 18 + i * Math.max(24, (roadW - 36) / 3.6);
        if (n) ctx.fillRect(off, pad - 18, 22, 11);
        if (s) ctx.fillRect(off, size - pad + 7, 22, 11);
        if (w) ctx.fillRect(pad - 18, off, 11, 22);
        if (e) ctx.fillRect(size - pad + 7, off, 11, 22);
      }
    }
  }

  // Boardwalk plank side caps
  if (pal.kind === 'boardwalk') {
    ctx.strokeStyle = '#6f4c2f';
    ctx.lineWidth = 5;
    if (isCorner) {
      ctx.beginPath();
      ctx.arc(size, 0, pad + 3, Math.PI * 0.5, Math.PI, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(size, 0, size - pad - 3, Math.PI * 0.5, Math.PI, false);
      ctx.stroke();
    }
  }

  // Soft edge chamfer shading on dead-ends / isolated nodes
  if (connections === 0 && pal.kind === 'park_path') {
    ctx.fillStyle = pal.roadbed;
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, roadW * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createAllRoadTextures(): AllRoadTextures {
  const styles: RoadStyleId[] = [
    'modern',
    'avenue',
    'pedestrian',
    'cobble',
    'boardwalk',
    'park_path',
    'gravel',
    'driveway',
  ];
  const out = {} as AllRoadTextures;
  for (const style of styles) {
    out[style] = {
      straight: makeStyleTile(style, true, false, true, false),
      corner: makeStyleTile(style, true, true, false, false),
      tJunction: makeStyleTile(style, true, true, true, false),
      cross: makeStyleTile(style, true, true, true, true),
      deadEnd: makeStyleTile(style, false, false, true, false),
      isolated: makeStyleTile(style, false, false, false, false),
    };
  }
  return out;
}

/** Legacy helper kept for compatibility. */
export function createRoadTextures(): RoadStyleTextureSet {
  const all = createAllRoadTextures();
  return all.modern;
}

/** Soft circular contact shadow disc for walking residents (super fast & crisp!). */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(32, 34, 30, 0.42)');
  grad.addColorStop(0.55, 'rgba(32, 34, 30, 0.18)');
  grad.addColorStop(1, 'rgba(32, 34, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
