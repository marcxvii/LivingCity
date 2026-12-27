import * as THREE from 'three/webgpu';
import {
  SEASON_DEFS,
  type FestivalKind,
  type SeasonId,
} from '../content/seasonsAndCivic';

const PARTICLE_COUNT = 180;

interface ParticleSeed {
  ox: number;
  oy: number;
  oz: number;
  phase: number;
  speed: number;
  drift: number;
  scale: number;
}

/**
 * Lightweight camera-relative seasonal particle field (petals, fireflies, maple leaves, snow)
 * rendered via a single WebGPU-safe InstancedMesh.
 */
export class SeasonalAtmosphere {
  public readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicNodeMaterial;
  private seeds: ParticleSeed[] = [];
  private dummy = new THREE.Object3D();
  private activeSeason: SeasonId = 'spring';
  private elapsed = 0;

  constructor() {
    const geo = new THREE.SphereGeometry(0.18, 4, 3);
    this.mat = new THREE.MeshBasicNodeMaterial({
      color: 0xffd1de,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, PARTICLE_COUNT);
    this.mesh.frustumCulled = false;

    const c1 = new THREE.Color(SEASON_DEFS.spring.palette.particleColor);
    const c2 = new THREE.Color(SEASON_DEFS.spring.palette.particleSecondary);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Deterministic pseudo-random distribution
      const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
      const r1 = s - Math.floor(s);
      const r2 = ((i * 73) % 97) / 97;
      const r3 = ((i * 41) % 89) / 89;
      this.seeds.push({
        ox: (r1 - 0.5) * 165,
        oy: 1.5 + r2 * 44,
        oz: (r3 - 0.5) * 165,
        phase: r1 * Math.PI * 2,
        speed: 0.55 + r2 * 0.9,
        drift: 0.6 + r3 * 1.1,
        scale: 0.55 + r1 * 0.75,
      });
      this.mesh.setColorAt(i, i % 2 === 0 ? c1 : c2);
    }
    this.group.add(this.mesh);
    this.setSeason('spring');
  }

  public setSeason(season: SeasonId): void {
    if (this.activeSeason === season) return;
    this.activeSeason = season;
    const p = SEASON_DEFS[season].palette;
    const c1 = new THREE.Color(p.particleColor);
    const c2 = new THREE.Color(p.particleSecondary);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.mesh.setColorAt(i, i % 3 === 0 ? c2 : c1);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mat.opacity =
      p.particleMode === 'snow'
        ? 0.88
        : p.particleMode === 'fireflies'
          ? 0.52
          : 0.76;
  }

  public update(dt: number, anchorX: number, anchorZ: number, nightWeight: number): void {
    this.elapsed += dt;
    const mode = SEASON_DEFS[this.activeSeason].palette.particleMode;
    const t = this.elapsed;

    if (mode === 'fireflies') {
      this.mat.opacity = 0.24 + nightWeight * 0.72;
    }

    const baseScale = mode === 'leaves' ? 1.15 : mode === 'snow' ? 0.72 : mode === 'fireflies' ? 0.62 : 0.85;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const sd = this.seeds[i]!;
      let px = anchorX + sd.ox;
      let pz = anchorZ + sd.oz;
      let py = sd.oy;

      if (mode === 'snow') {
        py = 46 - ((t * 3.8 * sd.speed + sd.oy) % 45);
        px += Math.sin(t * 0.8 + sd.phase) * 3.6 * sd.drift;
        pz += Math.cos(t * 0.7 + sd.phase) * 2.8;
      } else if (mode === 'leaves') {
        py = 44 - ((t * 2.8 * sd.speed + sd.oy) % 43);
        px += Math.sin(t * 1.4 + sd.phase) * 5.2 * sd.drift;
        pz += Math.cos(t * 0.9 + sd.phase) * 3.4;
      } else if (mode === 'fireflies') {
        py = 1.6 + (sd.oy % 12) + Math.sin(t * 1.2 * sd.speed + sd.phase) * 1.4;
        px += Math.sin(t * 0.45 + sd.phase) * 4.0;
        pz += Math.cos(t * 0.38 + sd.phase) * 4.0;
      } else {
        // Spring cherry petals drifting gently on diagonal breeze
        py = 44 - ((t * 2.2 * sd.speed + sd.oy) % 43);
        px += ((t * 2.8 + sd.ox + 82.5) % 165) - 82.5 - sd.ox;
        pz += Math.sin(t * 1.1 + sd.phase) * 4.2;
      }

      this.dummy.position.set(px, Math.max(0.6, py), pz);
      this.dummy.rotation.set(
        t * (mode === 'fireflies' ? 0.2 : 1.4 * sd.speed),
        t * 0.9 + sd.phase,
        Math.sin(t + sd.phase) * 0.6,
      );
      const pulse = mode === 'fireflies' ? 0.75 + 0.45 * Math.sin(t * 2.8 + sd.phase) : 1;
      const sx = sd.scale * baseScale * pulse * (mode === 'leaves' ? 1.55 : mode === 'petals' ? 1.35 : 1);
      const sy = sd.scale * baseScale * pulse * (mode === 'leaves' ? 0.32 : mode === 'petals' ? 0.42 : 1);
      const sz = sd.scale * baseScale * pulse * (mode === 'leaves' ? 0.85 : mode === 'petals' ? 0.95 : 1);
      this.dummy.scale.set(sx, sy, sz);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

export interface FestivalVenueDecorHandle {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds celebratory street-level decorations mounted beside/in front of the real active festival venue.
 * Automatically disposed when the festival ends.
 */
export function buildFestivalVenueDecor(kind: FestivalKind, frontZ: number): FestivalVenueDecorHandle {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const timber = trackMat(new THREE.MeshStandardNodeMaterial({ color: '#8f653e', roughness: 0.85 }));
  const cream = trackMat(new THREE.MeshStandardNodeMaterial({ color: '#f6eedc', roughness: 0.82 }));
  const brass = trackMat(new THREE.MeshStandardNodeMaterial({ color: '#d8a54a', roughness: 0.35, metalness: 0.68 }));
  const warmGlow = trackMat(
    new THREE.MeshBasicNodeMaterial({ color: kind === 'winter_lantern' ? '#ffda88' : '#ffe8a8' }),
  );
  const accent = trackMat(
    new THREE.MeshStandardNodeMaterial({
      color:
        kind === 'spring_market'
          ? '#e07a96'
          : kind === 'summer_concert'
            ? '#338c7e'
            : kind === 'autumn_art_fair'
              ? '#cc7d38'
              : '#d99e32',
      roughness: 0.72,
    }),
  );

  // Corner warm string-light poles framing the festival apron
  const zLine = frontZ + 1.8;
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.13, 4.4, 8));
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.24, 10, 10));
  for (const px of [-6.4, -2.2, 2.2, 6.4]) {
    const pole = new THREE.Mesh(poleGeo, timber);
    pole.position.set(px, 2.2, zLine);
    pole.castShadow = true;
    group.add(pole);

    const bulb = new THREE.Mesh(lanternGeo, warmGlow);
    bulb.position.set(px, 4.45, zLine);
    group.add(bulb);
  }
  // Overhead garland bulbs between poles
  const smallBulbGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 8));
  for (let i = 0; i < 16; i++) {
    const u = i / 15;
    const x = -6.4 + u * 12.8;
    const sag = Math.sin(((u * 3) % 1) * Math.PI) * 0.42;
    const b = new THREE.Mesh(smallBulbGeo, i % 2 === 0 ? warmGlow : accent);
    b.position.set(x, 4.28 - sag, zLine);
    group.add(b);
  }

  if (kind === 'spring_market') {
    // 3 cheerful flower & pastry market stalls
    for (const sx of [-4.2, 0, 4.2]) {
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.9, 1.2)), timber);
      counter.position.set(sx, 0.45, zLine - 0.1);
      counter.castShadow = true;
      group.add(counter);

      const cloth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.14, 1.3)), cream);
      cloth.position.set(sx, 0.94, zLine - 0.1);
      group.add(cloth);

      const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.9, 0.22, 1.85)), accent);
      canopy.position.set(sx, 2.55, zLine - 0.1);
      canopy.rotation.x = 0.16;
      canopy.castShadow = true;
      group.add(canopy);

      for (const dx of [-1.15, 1.15]) {
        const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 2.5, 0.1)), timber);
        post.position.set(sx + dx, 1.25, zLine - 0.1);
        group.add(post);
      }
      // Colorful flower bouquets on top
      const bouquetMat = trackMat(new THREE.MeshStandardNodeMaterial({ color: sx === 0 ? '#f6d67a' : '#f29eb6', roughness: 0.85 }));
      for (const dx of [-0.65, 0.65]) {
        const fl = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(0.32, 0)), bouquetMat);
        fl.position.set(sx + dx, 1.26, zLine - 0.05);
        group.add(fl);
      }
    }
  } else if (kind === 'summer_concert') {
    // Timber stage deck + acoustic arch + benches
    const stage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 0.55, 3.2)), timber);
    stage.position.set(0, 0.28, zLine - 0.3);
    stage.castShadow = true;
    stage.receiveShadow = true;
    group.add(stage);

    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.9, 0.24, 10, 24, Math.PI)), accent);
    arch.position.set(0, 0.55, zLine - 1.5);
    group.add(arch);

    const micStand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8)), brass);
    micStand.position.set(0, 1.25, zLine + 0.4);
    group.add(micStand);

    for (const side of [-1, 1]) {
      const spk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.75, 1.45, 0.65)), timber);
      spk.position.set(side * 2.6, 1.28, zLine - 0.8);
      group.add(spk);
    }
  } else if (kind === 'autumn_art_fair') {
    // 4 gallery easels with miniature paintings + sculpture plinth
    const paints = ['#e2944a', '#5b8fb2', '#c85c48', '#83a86b'];
    for (let i = 0; i < 4; i++) {
      const ex = -4.6 + i * 3.05;
      const easel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.0, 0.14)), timber);
      easel.position.set(ex, 1.0, zLine - 0.2);
      group.add(easel);

      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 1.05, 0.1)), cream);
      frame.position.set(ex, 1.65, zLine);
      frame.rotation.x = -0.14;
      frame.castShadow = true;
      group.add(frame);

      const canvas = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.08, 0.78, 0.12)),
        trackMat(new THREE.MeshStandardNodeMaterial({ color: paints[i]!, roughness: 0.75 })),
      );
      canvas.position.set(ex, 1.65, zLine + 0.01);
      canvas.rotation.x = -0.14;
      group.add(canvas);
    }
  } else {
    // Winter lantern wish tree + glowing lantern archways
    const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.1, 0.2, 8, 24, Math.PI)), accent);
    arch.position.set(0, 0.2, zLine + 0.4);
    group.add(arch);

    const trunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 2.0, 8)), timber);
    trunk.position.set(0, 1.0, zLine - 0.4);
    group.add(trunk);

    const pineMat = trackMat(new THREE.MeshStandardNodeMaterial({ color: '#466f5e', roughness: 0.9 }));
    const snowMat = trackMat(new THREE.MeshStandardNodeMaterial({ color: '#eef4fa', roughness: 0.9 }));
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.9 - i * 0.42, 1.6, 10)), pineMat);
      cone.position.set(0, 2.0 + i * 1.15, zLine - 0.4);
      cone.castShadow = true;
      group.add(cone);

      const frost = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.5 - i * 0.36, 0.42, 10)), snowMat);
      frost.position.set(0, 2.6 + i * 1.15, zLine - 0.4);
      group.add(frost);
    }
    // Glowing hanging lanterns around the wish tree
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = 1.25 + (i % 2) * 0.35;
      const lt = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 8, 8)), warmGlow);
      lt.position.set(Math.cos(a) * r, 2.2 + (i % 3) * 0.72, zLine - 0.4 + Math.sin(a) * r);
      group.add(lt);
    }
    const star = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.32, 0)), brass);
    star.position.set(0, 5.1, zLine - 0.4);
    group.add(star);
  }

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
