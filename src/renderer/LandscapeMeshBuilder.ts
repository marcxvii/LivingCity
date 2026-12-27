import * as THREE from 'three/webgpu';
import type { BuildingDefId } from '../content/buildings';

export type LandscapeItemDefId = 'plaza_paver' | 'garden_bed' | 'waterfront_deck' | 'courtyard_hedge';

export function isProceduralLandscapeDef(defId: BuildingDefId): defId is LandscapeItemDefId {
  return (
    defId === 'plaza_paver' ||
    defId === 'garden_bed' ||
    defId === 'waterfront_deck' ||
    defId === 'courtyard_hedge'
  );
}

interface SharedLandscapeMats {
  stoneWarm: THREE.MeshStandardNodeMaterial;
  stoneTrim: THREE.MeshStandardNodeMaterial;
  inlayTerracotta: THREE.MeshStandardNodeMaterial;
  timber: THREE.MeshStandardNodeMaterial;
  timberDark: THREE.MeshStandardNodeMaterial;
  hedge: THREE.MeshStandardNodeMaterial;
  foliageLight: THREE.MeshStandardNodeMaterial;
  bloomCoral: THREE.MeshStandardNodeMaterial;
  bloomGold: THREE.MeshStandardNodeMaterial;
  bloomLilac: THREE.MeshStandardNodeMaterial;
  lawn: THREE.MeshStandardNodeMaterial;
  brass: THREE.MeshStandardNodeMaterial;
  lanternGlow: THREE.MeshStandardNodeMaterial;
  plazaTex: THREE.CanvasTexture;
  deckTex: THREE.CanvasTexture;
}

let cachedMats: SharedLandscapeMats | null = null;

function createPlazaPaverTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ddd0bc';
  ctx.fillRect(0, 0, size, size);

  // Warm interlocking brick pavers matching the pedestrian promenade seamlessly
  const cw = 32;
  const ch = 21.33;
  for (let row = 0; row < 12; row++) {
    const y = row * ch;
    const off = row % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col < 9; col++) {
      const x = col * cw + off;
      const hash = (row * 19 + col * 37) & 7;
      ctx.fillStyle = hash < 2 ? '#e3d4be' : hash < 5 ? '#d5c4aa' : '#cbb697';
      ctx.fillRect(x + 1, y + 1, cw - 2, ch - 2);
      ctx.fillStyle = 'rgba(255,250,242,0.16)';
      ctx.fillRect(x + 2, y + 2, cw - 4, 2.5);
    }
  }
  // Subtle compass border frame inside the pavers
  ctx.strokeStyle = 'rgba(182, 118, 86, 0.24)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createTimberDeckTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b4865b';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 16) {
    const shade = (y / 16) % 3;
    ctx.fillStyle = shade === 0 ? '#be9165' : shade === 1 ? '#ad7f54' : '#b7895f';
    ctx.fillRect(0, y, size, 14);
    ctx.fillStyle = 'rgba(72,46,24,0.38)';
    ctx.fillRect(0, y + 14, size, 2);
  }
  for (let x = 64; x < size; x += 128) {
    ctx.fillStyle = 'rgba(62,38,18,0.28)';
    ctx.fillRect(x, 0, 2, size);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function getMats(): SharedLandscapeMats {
  if (cachedMats) return cachedMats;
  const plazaTex = createPlazaPaverTexture();
  const deckTex = createTimberDeckTexture();
  cachedMats = {
    plazaTex,
    deckTex,
    stoneWarm: new THREE.MeshStandardNodeMaterial({ map: plazaTex, roughness: 0.9, metalness: 0.0 }),
    stoneTrim: new THREE.MeshStandardNodeMaterial({ color: 0xeae1d0, roughness: 0.85 }),
    inlayTerracotta: new THREE.MeshStandardNodeMaterial({ color: 0xc97b5f, roughness: 0.88 }),
    timber: new THREE.MeshStandardNodeMaterial({ map: deckTex, roughness: 0.82 }),
    timberDark: new THREE.MeshStandardNodeMaterial({ color: 0x7a5436, roughness: 0.78 }),
    hedge: new THREE.MeshStandardNodeMaterial({ color: 0x618d50, roughness: 0.9 }),
    foliageLight: new THREE.MeshStandardNodeMaterial({ color: 0x86b35e, roughness: 0.88 }),
    bloomCoral: new THREE.MeshStandardNodeMaterial({ color: 0xef8c7c, roughness: 0.75 }),
    bloomGold: new THREE.MeshStandardNodeMaterial({ color: 0xf7cf64, roughness: 0.75 }),
    bloomLilac: new THREE.MeshStandardNodeMaterial({ color: 0xc29fdf, roughness: 0.75 }),
    lawn: new THREE.MeshStandardNodeMaterial({ color: 0x90ba6c, roughness: 0.96 }),
    brass: new THREE.MeshStandardNodeMaterial({ color: 0x4b5358, roughness: 0.48, metalness: 0.55 }),
    lanternGlow: new THREE.MeshStandardNodeMaterial({
      color: 0xfff0c8,
      emissive: new THREE.Color(0xffd07a),
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }),
  };
  return cachedMats;
}

/**
 * Build lush, cohesive courtyard & waterfront outdoor tiles (8 × 8 m, grounded at Y = 0).
 * All meshes share cached materials so placing dozens of plaza/deck tiles stays ultra fast.
 */
export function buildLandscapeMesh(defId: LandscapeItemDefId): THREE.Group {
  const m = getMats();
  const group = new THREE.Group();

  if (defId === 'plaza_paver') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.14, 8.0), m.stoneWarm);
    base.position.set(0, 0.07, 0);
    base.receiveShadow = true;
    group.add(base);

    // Thin outer edge stone kerbs leaving the warm brick pattern completely visible
    for (const sz of [-3.91, 3.91]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.03, 0.18), m.stoneTrim);
      curb.position.set(0, 0.145, sz);
      curb.receiveShadow = true;
      group.add(curb);
    }
    for (const sx of [-3.91, 3.91]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 7.64), m.stoneTrim);
      curb.position.set(sx, 0.145, 0);
      curb.receiveShadow = true;
      group.add(curb);
    }

    // Subtle framed terracotta medallion diamond flush with the pavers
    const rim = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.022, 1.75), m.stoneTrim);
    rim.position.set(0, 0.14, 0);
    rim.rotation.y = Math.PI * 0.25;
    rim.receiveShadow = true;
    group.add(rim);

    const inlay = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.028, 1.38), m.inlayTerracotta);
    inlay.position.set(0, 0.142, 0);
    inlay.rotation.y = Math.PI * 0.25;
    inlay.receiveShadow = true;
    group.add(inlay);
    return group;
  }

  if (defId === 'waterfront_deck') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.22, 8.0), m.timber);
    deck.position.set(0, 0.11, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    group.add(deck);

    // Corner support bollards & warm pier lanterns along front edge
    for (const sx of [-3.4, 3.4]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 0.32), m.timberDark);
      post.position.set(sx, 0.59, 3.45);
      post.castShadow = true;
      group.add(post);

      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), m.lanternGlow);
      cap.position.set(sx, 1.15, 3.45);
      group.add(cap);
    }
    // Cafe-ready pair of low planter tubs on rear corners
    for (const sx of [-3.0, 3.0]) {
      const tub = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.8), m.timberDark);
      tub.position.set(sx, 0.42, -2.9);
      tub.castShadow = true;
      group.add(tub);

      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), m.foliageLight);
      bush.position.set(sx, 0.78, -2.9);
      bush.scale.set(1.15, 0.72, 0.8);
      bush.castShadow = true;
      group.add(bush);
    }
    return group;
  }

  if (defId === 'garden_bed') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(7.98, 0.14, 7.98), m.stoneWarm);
    base.position.set(0, 0.07, 0);
    base.receiveShadow = true;
    group.add(base);

    // Raised stone planter bed on north half
    const planterFrame = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.46, 2.3), m.stoneTrim);
    planterFrame.position.set(0, 0.35, -1.6);
    planterFrame.castShadow = true;
    planterFrame.receiveShadow = true;
    group.add(planterFrame);

    const soil = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.16, 1.75), m.lawn);
    soil.position.set(0, 0.56, -1.6);
    group.add(soil);

    // Layered flowering shrubs
    const bloomMats = [m.bloomCoral, m.bloomGold, m.bloomLilac];
    for (let i = 0; i < 5; i++) {
      const px = -1.9 + i * 0.95;
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.54, 1), i % 2 === 0 ? m.hedge : m.foliageLight);
      bush.position.set(px, 0.84, -1.6 + (i % 2 === 0 ? -0.18 : 0.18));
      bush.scale.set(1.05, 0.76, 0.95);
      bush.castShadow = true;
      group.add(bush);

      for (let f = 0; f < 3; f++) {
        const fl = new THREE.Mesh(
          new THREE.IcosahedronGeometry(0.16, 0),
          bloomMats[(i + f) % bloomMats.length]!,
        );
        fl.position.set(
          px + (f - 1) * 0.25,
          1.16 + (f === 1 ? 0.08 : -0.04),
          -1.6 + (f === 1 ? 0.16 : -0.12),
        );
        group.add(fl);
      }
    }

    // Slatted timber park bench facing the street (+Z)
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.74), m.timber);
    seat.position.set(0, 0.54, 1.25);
    seat.castShadow = true;
    group.add(seat);

    const back = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.52, 0.1), m.timber);
    back.position.set(0, 0.86, 0.94);
    back.rotation.x = -0.18;
    back.castShadow = true;
    group.add(back);

    for (const lx of [-1.1, 1.1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.66), m.brass);
      leg.position.set(lx, 0.3, 1.25);
      leg.castShadow = true;
      group.add(leg);
    }
    return group;
  }

  // courtyard_hedge: sculpted garden arch + stone stepping path (walkable center!)
  const lawn = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.08, 7.9), m.lawn);
  lawn.position.set(0, 0.04, 0);
  lawn.receiveShadow = true;
  group.add(lawn);

  // Stepping stones leading straight through the arch
  for (let i = -2; i <= 2; i++) {
    const stone = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.95), m.stoneTrim);
    stone.position.set(i % 2 === 0 ? 0.08 : -0.08, 0.09, i * 1.45);
    stone.receiveShadow = true;
    group.add(stone);
  }

  // Left & right low boxwood hedges
  for (const sx of [-2.45, 2.45]) {
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 0.95), m.hedge);
    hedge.position.set(sx, 0.56, 0);
    hedge.castShadow = true;
    hedge.receiveShadow = true;
    group.add(hedge);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.45, 0.55), m.stoneTrim);
    post.position.set(sx > 0 ? 1.15 : -1.15, 0.76, 0);
    post.castShadow = true;
    group.add(post);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.14, 0.66), m.stoneWarm);
    cap.position.set(sx > 0 ? 1.15 : -1.15, 1.54, 0);
    group.add(cap);
  }

  // Soft floral arch overhead (2.5m clearance so players walk smoothly underneath!)
  const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.25, 0.36), m.hedge);
  archLeft.position.set(-1.15, 2.15, 0);
  archLeft.castShadow = true;
  const archRight = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.25, 0.36), m.hedge);
  archRight.position.set(1.15, 2.15, 0);
  archRight.castShadow = true;
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.42, 0.58), m.foliageLight);
  archTop.position.set(0, 2.86, 0);
  archTop.castShadow = true;
  group.add(archLeft, archRight, archTop);

  for (let i = -2; i <= 2; i++) {
    const bl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), i % 2 === 0 ? m.bloomCoral : m.bloomGold);
    bl.position.set(i * 0.52, 2.95, i % 2 === 0 ? 0.25 : -0.24);
    group.add(bl);
  }

  return group;
}
