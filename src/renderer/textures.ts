import * as THREE from 'three/webgpu';

/**
 * Procedural CanvasTexture generators for cohesive sunlit diorama roads & sidewalks.
 * Eliminates harsh flat colors & keeps zero external texture network dependencies!
 */
export function createRoadTextures(): {
  straight: THREE.CanvasTexture;
  corner: THREE.CanvasTexture;
  tJunction: THREE.CanvasTexture;
  cross: THREE.CanvasTexture;
  deadEnd: THREE.CanvasTexture;
  isolated: THREE.CanvasTexture;
} {
  const make = (n: boolean, e: boolean, s: boolean, w: boolean) => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Warm cream stone sidewalk slab base
    ctx.fillStyle = '#ddd4c3';
    ctx.fillRect(0, 0, size, size);

    // Subtle cobblestone / paver speckle texture
    for (let i = 0; i < 650; i++) {
      const px = (i * 73) % size;
      const py = (i * 137) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,245,0.22)' : 'rgba(130,118,100,0.12)';
      ctx.fillRect(px, py, 6, 4);
    }

    // Asphalt / warm slate-grey roadbed (cohesive Town-to-City warm stone hue, NOT harsh black!)
    const pad = 42;
    const roadW = size - pad * 2;
    ctx.fillStyle = '#737b80';
    // Center junction hub
    ctx.fillRect(pad, pad, roadW, roadW);
    if (n) ctx.fillRect(pad, 0, roadW, pad + 2);
    if (s) ctx.fillRect(pad, size - pad - 2, roadW, pad + 2);
    if (w) ctx.fillRect(0, pad, pad + 2, roadW);
    if (e) ctx.fillRect(size - pad - 2, pad, pad + 2, roadW);

    // Soft stone grain on road surface
    for (let i = 0; i < 500; i++) {
      const px = (i * 97 + 13) % size;
      const py = (i * 179 + 29) % size;
      const onRoad =
        (px >= pad && px <= size - pad && py >= pad && py <= size - pad) ||
        (n && px >= pad && px <= size - pad && py < pad) ||
        (s && px >= pad && px <= size - pad && py > size - pad) ||
        (w && py >= pad && py <= size - pad && px < pad) ||
        (e && py >= pad && py <= size - pad && px > size - pad);
      if (onRoad) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(235,232,224,0.08)' : 'rgba(55,60,64,0.12)';
        ctx.fillRect(px, py, 4, 4);
      }
    }

    // Crisp curb highlight bevels
    ctx.strokeStyle = '#efe8d9';
    ctx.lineWidth = 4;
    if (!n) { ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(size - pad, pad); ctx.stroke(); }
    if (!s) { ctx.beginPath(); ctx.moveTo(pad, size - pad); ctx.lineTo(size - pad, size - pad); ctx.stroke(); }
    if (!w) { ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(pad, size - pad); ctx.stroke(); }
    if (!e) { ctx.beginPath(); ctx.moveTo(size - pad, pad); ctx.lineTo(size - pad, size - pad); ctx.stroke(); }

    // Warm ivory dashed center lane markings
    ctx.fillStyle = 'rgba(246, 240, 224, 0.72)';
    const connections = [n, e, s, w].filter(Boolean).length;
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

    // Subtle zebra crosswalk bars at T-junctions & crossroads!
    if (connections >= 3) {
      ctx.fillStyle = 'rgba(248, 244, 234, 0.78)';
      for (let i = 0; i < 4; i++) {
        const off = pad + 18 + i * 38;
        if (n) ctx.fillRect(off, pad - 18, 22, 11);
        if (s) ctx.fillRect(off, size - pad + 7, 22, 11);
        if (w) ctx.fillRect(pad - 18, off, 11, 22);
        if (e) ctx.fillRect(size - pad + 7, off, 11, 22);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  return {
    straight: make(true, false, true, false),
    corner: make(true, true, false, false),
    tJunction: make(true, true, true, false),
    cross: make(true, true, true, true),
    deadEnd: make(false, false, true, false),
    isolated: make(false, false, false, false),
  };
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
