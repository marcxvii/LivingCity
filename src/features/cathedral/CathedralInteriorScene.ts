import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  createTwilightSkyDomeMaterial,
  createVolumetricRayMaterial,
  createStainedGlassMaterial,
  createMirrorWaterMaterial,
  createWetPlazaMaterial,
  createCathedralCandleFlameMaterial,
} from './cathedralShaders';
import {
  createStainedGlassLancetTexture,
  createRoseWindowTexture,
  createProjectedCausticTexture,
  createRunnerCarpetTexture,
  createDustSpriteTexture,
} from './cathedralTextures';
import { CathedralPhysics } from './CathedralPhysics';
import { CathedralNPCManager } from './CathedralNPCs';
import { CathedralAudio } from './CathedralAudio';
import { CATHEDRAL_PRESETS, type CathedralPreset } from './cathedralConstants';

export interface CathedralMeta {
  naveFloorY: number;
  sanctuaryFloorY: number;
  vaultPeakY: number;
  crossingPeakY: number;
  facadeZ: number;
  portalThresholdZ: number;
  spawnPlaza: [number, number, number];
  spawnPlazaTarget: [number, number, number];
  pewSeats: Array<{ pos: [number, number, number]; eyePos: [number, number, number]; lookTarget: [number, number, number]; side: string }>;
  candleSpots: Array<{ pos: [number, number, number]; lit: boolean; stand: number }>;
  stainedGlassShafts: Array<{ origin: [number, number, number]; target: [number, number, number]; color: string; intensity: number }>;
  plazaLamps: Array<[number, number, number]>;
  plazaBenches: Array<{ pos: [number, number, number]; rotY: number }>;
  plazaTrees: Array<[number, number, number]>;
  sisterSerenePos: [number, number, number];
  caretakerWaypoints: Array<[number, number, number]>;
  visitorWaypoints: Array<[number, number, number]>;
  plazaWalkers: Array<[number, number, number]>;
  plazaTalkPair: Array<{ pos: [number, number, number]; rotY: number }>;
  candleVisitorSpot: { pos: [number, number, number]; rotY: number };
}

export interface CathedralInteractionState {
  seated: boolean;
  nearPew: boolean;
  nearCandle: boolean;
  nearSister: boolean;
  nearExit: boolean;
  talking: boolean;
  candlesLit: number;
  candlesTotal: number;
  insideNave: boolean;
}

function loadTex(loader: THREE.TextureLoader, url: string, rx = 1, ry = 1, srgb = true): THREE.Texture {
  const t = loader.load(url);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

function groundObjectToY(obj: THREE.Object3D, targetY: number): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (Number.isFinite(box.min.y)) obj.position.y += targetY - box.min.y;
}

function setShadows(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Decoupled Full Cathedral of Sacred Light Interior Scene for Living City Phase 5.
 * Faithfully preserves EmberCity's Sagrada Familia × Notre-Dame interior, rose windows,
 * volumetric light shafts, 56 votive candles, 16 walnut pews, Bach BWV 639 organ,
 * Gregorian chant, 5.2s convolution reverb, Rocketbox NPCs & Rapier 3D collision!
 * ZERO coupling to EmberCity apartment / delivery / quest story flags.
 * Implements complete GPU / Texture / Audio / Rapier / Mixer disposal.
 */
export class CathedralInteriorScene {
  public readonly scene = new THREE.Scene();
  public readonly physics = new CathedralPhysics();
  public readonly npcs = new CathedralNPCManager();
  public readonly audio = new CathedralAudio();
  public meta!: CathedralMeta;

  private loaded = false;
  private candleFlames: Array<{ mesh: THREE.Mesh; lit: boolean; pos: THREE.Vector3 }> = [];
  private dustPoints: Array<{ sprite: THREE.Sprite; base: THREE.Vector3; phase: number; speed: number }> = [];
  private candleAccentLight: THREE.PointLight | null = null;
  private keyDirLight: THREE.DirectionalLight | null = null;
  private texturesToDispose: THREE.Texture[] = [];

  public async load(
    cityVisitors: Array<{ id: number; name: string; outfitColor: number }>,
    onProgress?: (label: string, pct: number) => void,
  ): Promise<void> {
    if (this.loaded) return;

    onProgress?.('正在读取圣光大教堂空间数据…', 15);
    const metaRes = await fetch('/models/cathedral_meta.json');
    this.meta = (await metaRes.json()) as CathedralMeta;

    // Luminous serene twilight atmosphere echoing EmberCity Cathedral visual acceptance standard!
    this.scene.background = new THREE.Color(0x0c1632);
    this.scene.fog = new THREE.FogExp2(0x162244, 0.0024);
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(460, 36, 24), createTwilightSkyDomeMaterial()));

    onProgress?.('正在加载圣光大教堂完整中殿与建筑群…', 35);
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    const cathGltf = await gltfLoader.loadAsync('/models/cathedral_full.glb');
    this.upgradeCathedralMaterials(cathGltf.scene, texLoader);
    setShadows(cathGltf.scene, true, true);
    this.scene.add(cathGltf.scene);

    this.addRoseWindowMandalaOverlays();
    this.addFloorRunnerAndCaustics();
    this.addVolumetricLightShafts();
    this.addDustMotes();
    this.addSurroundingHills();
    this.setupLighting();
    this.addVotiveCandles();

    onProgress?.('正在陈设雕塑、路灯、长椅与白桦树…', 65);
    await this.loadCuratedProps(gltfLoader);

    onProgress?.('正在加载守灯人瑟琳与教堂访客…', 82);
    await this.npcs.load(
      gltfLoader,
      this.meta.pewSeats,
      this.meta.sisterSerenePos,
      this.meta.caretakerWaypoints,
      this.meta.visitorWaypoints,
      this.meta.plazaWalkers,
      this.meta.plazaTalkPair,
      this.meta.candleVisitorSpot,
    );
    this.npcs.syncCityVisitors(cityVisitors);
    this.scene.add(this.npcs.group);

    onProgress?.('正在构建圣光大教堂 Rapier 物理碰撞…', 92);
    await this.physics.init(...this.meta.spawnPlaza);

    this.loaded = true;
    onProgress?.('圣光大教堂已就绪', 100);
  }

  private trackTex(t: THREE.Texture): THREE.Texture {
    this.texturesToDispose.push(t);
    return t;
  }

  private upgradeCathedralMaterials(root: THREE.Object3D, loader: THREE.TextureLoader): void {
    const extStoneMap = this.trackTex(loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/diffuse.jpg', 1, 1, true));
    const extStoneRough = this.trackTex(loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/rough.jpg', 1, 1, false));
    const extStoneNor = this.trackTex(loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/nor_gl.jpg', 1, 1, false));

    const intStoneMap = this.trackTex(loadTex(loader, '/textures/cathedral/sandstone_blocks_04/diffuse.jpg', 1, 1, true));
    const intStoneRough = this.trackTex(loadTex(loader, '/textures/cathedral/sandstone_blocks_04/rough.jpg', 1, 1, false));
    const intStoneNor = this.trackTex(loadTex(loader, '/textures/cathedral/sandstone_blocks_04/nor_gl.jpg', 1, 1, false));

    const marbleMap = this.trackTex(loadTex(loader, '/textures/cathedral/marble_01/diffuse.jpg', 1, 1, true));
    const marbleRough = this.trackTex(loadTex(loader, '/textures/cathedral/marble_01/rough.jpg', 1, 1, false));
    const marbleNor = this.trackTex(loadTex(loader, '/textures/cathedral/marble_01/nor_gl.jpg', 1, 1, false));

    const slateMap = this.trackTex(loadTex(loader, '/textures/cathedral/slate_floor/diffuse.jpg', 1, 1, true));
    const slateRough = this.trackTex(loadTex(loader, '/textures/cathedral/slate_floor/rough.jpg', 1, 1, false));
    const slateNor = this.trackTex(loadTex(loader, '/textures/cathedral/slate_floor/nor_gl.jpg', 1, 1, false));

    const roofMap = this.trackTex(loadTex(loader, '/textures/cathedral/roof_slates_02/diffuse.jpg', 1.4, 1.4, true));
    const roofRough = this.trackTex(loadTex(loader, '/textures/cathedral/roof_slates_02/rough.jpg', 1.4, 1.4, false));
    const roofNor = this.trackTex(loadTex(loader, '/textures/cathedral/roof_slates_02/nor_gl.jpg', 1.4, 1.4, false));

    const plazaMap = this.trackTex(loadTex(loader, '/textures/cathedral/granite_tile/diffuse.jpg', 1, 1, true));
    const plazaRough = this.trackTex(loadTex(loader, '/textures/cathedral/granite_tile/rough.jpg', 1, 1, false));
    const plazaNor = this.trackTex(loadTex(loader, '/textures/cathedral/granite_tile/nor_gl.jpg', 1, 1, false));

    const woodMap = this.trackTex(loadTex(loader, '/textures/cathedral/dark_wood/diffuse.jpg', 1.4, 1.4, true));
    const woodRough = this.trackTex(loadTex(loader, '/textures/cathedral/dark_wood/rough.jpg', 1.4, 1.4, false));
    const woodNor = this.trackTex(loadTex(loader, '/textures/cathedral/dark_wood/nor_gl.jpg', 1.4, 1.4, false));

    const texGlassWarm = this.trackTex(createStainedGlassLancetTexture('warm'));
    const texGlassCool = this.trackTex(createStainedGlassLancetTexture('cool'));
    const texGlassRose = this.trackTex(createStainedGlassLancetTexture('rose'));

    const matWater = createMirrorWaterMaterial();
    const matPlaza = createWetPlazaMaterial(plazaMap, plazaRough, plazaNor);
    const matGlassWarm = createStainedGlassMaterial(texGlassWarm, 0xffe4b8, 1.45);
    const matGlassCool = createStainedGlassMaterial(texGlassCool, 0xbbe8ff, 1.42);
    const matGlassRose = createStainedGlassMaterial(texGlassRose, 0xffd0e8, 1.48);
    const matGlassApse = createStainedGlassMaterial(texGlassWarm, 0xfff0c8, 1.75);

    const matExtStone = new THREE.MeshStandardNodeMaterial({ map: extStoneMap, color: 0xdccdb6, roughnessMap: extStoneRough, roughness: 0.80, normalMap: extStoneNor, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide });
    const matIntStone = new THREE.MeshStandardNodeMaterial({ map: intStoneMap, color: 0xcabca6, roughnessMap: intStoneRough, roughness: 0.82, normalMap: intStoneNor, normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.DoubleSide });
    const matIvory = new THREE.MeshStandardNodeMaterial({ map: marbleMap, color: 0xe6dccb, roughnessMap: marbleRough, roughness: 0.56, normalMap: marbleNor, normalScale: new THREE.Vector2(0.28, 0.28), side: THREE.DoubleSide });
    const matSlateFloor = new THREE.MeshStandardNodeMaterial({ map: slateMap, color: 0x62708a, roughnessMap: slateRough, roughness: 0.34, normalMap: slateNor, normalScale: new THREE.Vector2(0.32, 0.32), metalness: 0.08 });
    const matRoof = new THREE.MeshStandardNodeMaterial({ map: roofMap, color: 0x3b4860, roughnessMap: roofRough, roughness: 0.62, normalMap: roofNor, normalScale: new THREE.Vector2(0.5, 0.5) });
    const matGold = new THREE.MeshStandardNodeMaterial({ color: 0xd4ad62, roughness: 0.30, metalness: 0.86 });
    const matTin = new THREE.MeshStandardNodeMaterial({ color: 0xc8ccd4, roughness: 0.28, metalness: 0.90 });
    const matIron = new THREE.MeshStandardNodeMaterial({ color: 0x262a34, roughness: 0.46, metalness: 0.78 });
    const matWood = new THREE.MeshStandardNodeMaterial({ map: woodMap, color: 0x8d5c3b, roughnessMap: woodRough, roughness: 0.56, normalMap: woodNor, normalScale: new THREE.Vector2(0.38, 0.38) });
    const matCushion = new THREE.MeshPhysicalNodeMaterial({ color: 0x344464, roughness: 0.92, sheen: 0.5, sheenColor: new THREE.Color(0x6e84ad) });
    const matBannerIndigo = new THREE.MeshPhysicalNodeMaterial({ color: 0x243866, roughness: 0.88, sheen: 0.45, side: THREE.DoubleSide });
    const matBannerCrimson = new THREE.MeshPhysicalNodeMaterial({ color: 0x762b38, roughness: 0.88, sheen: 0.45, side: THREE.DoubleSide });
    const matGlowWarm = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffe0a6).multiplyScalar(2.2) });

    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const nm = ((m.material as THREE.MeshStandardMaterial)?.name || '');
      if (nm.includes('WaterMirror')) { m.material = matWater; m.castShadow = false; }
      else if (nm.includes('PlazaGranite')) { m.material = matPlaza; m.castShadow = false; }
      else if (nm.includes('GlassWarm')) { m.material = matGlassWarm; m.castShadow = false; m.receiveShadow = false; }
      else if (nm.includes('GlassCool')) { m.material = matGlassCool; m.castShadow = false; m.receiveShadow = false; }
      else if (nm.includes('GlassRose')) { m.material = matGlassRose; m.castShadow = false; m.receiveShadow = false; }
      else if (nm.includes('GlassApse')) { m.material = matGlassApse; m.castShadow = false; m.receiveShadow = false; }
      else if (nm.includes('GlowWarm')) { m.material = matGlowWarm; m.castShadow = false; }
      else if (nm.includes('StoneExt')) m.material = matExtStone;
      else if (nm.includes('StoneInt')) m.material = matIntStone;
      else if (nm.includes('Ivory')) m.material = matIvory;
      else if (nm.includes('SlateFloor')) m.material = matSlateFloor;
      else if (nm.includes('RoofSlate')) m.material = matRoof;
      else if (nm.includes('Gold')) m.material = matGold;
      else if (nm.includes('OrganMetal')) m.material = matTin;
      else if (nm.includes('Iron')) m.material = matIron;
      else if (nm.includes('Walnut')) m.material = matWood;
      else if (nm.includes('Cushion')) m.material = matCushion;
      else if (nm.includes('BannerIndigo')) m.material = matBannerIndigo;
      else if (nm.includes('BannerCrimson')) m.material = matBannerCrimson;
    });
  }

  private addRoseWindowMandalaOverlays(): void {
    const addRose = (pos: [number, number, number], rotY: number, radius: number, kind: 'apse' | 'west' | 'warm' | 'cool', strength: number) => {
      const tex = this.trackTex(createRoseWindowTexture(kind));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), createStainedGlassMaterial(tex, 0xffffff, strength));
      disc.position.set(...pos);
      disc.rotation.y = rotY;
      this.scene.add(disc);
    };
    addRose([0.0, 2.8 + 14.5, -63.02], 0, 4.22, 'apse', 1.82);
    addRose([0.0, 1.4 + 23.6, 24.30], 0, 5.10, 'west', 1.68);
    addRose([0.0, 1.4 + 23.6, 21.82], Math.PI, 4.95, 'west', 1.88);
    addRose([-23.18, 1.4 + 16.5, -40.0], Math.PI * 0.5, 4.78, 'warm', 1.55);
    addRose([23.18, 1.4 + 16.5, -40.0], -Math.PI * 0.5, 4.78, 'cool', 1.55);
  }

  private addFloorRunnerAndCaustics(): void {
    const runnerTex = this.trackTex(createRunnerCarpetTexture());
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 58.0), new THREE.MeshStandardNodeMaterial({ map: runnerTex, roughness: 0.94 }));
    runner.rotation.x = -Math.PI * 0.5;
    runner.position.set(0.0, this.meta.naveFloorY + 0.014, -10.5);
    runner.receiveShadow = true;
    this.scene.add(runner);

    const texWarm = this.trackTex(createProjectedCausticTexture('warm'));
    const texCool = this.trackTex(createProjectedCausticTexture('cool'));
    const texRose = this.trackTex(createProjectedCausticTexture('rose'));

    const addCaustic = (tex: THREE.Texture, x: number, y: number, z: number, sx: number, sz: number, rotZ: number, op: number) => {
      const m = new THREE.MeshBasicNodeMaterial({ map: tex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), m);
      p.rotation.x = -Math.PI * 0.5;
      p.rotation.z = rotZ;
      p.position.set(x, y, z);
      this.scene.add(p);
    };

    const fy = this.meta.naveFloorY + 0.025;
    for (const z of [10.0, 2.0, -6.0, -14.0, -22.0, -30.0]) {
      addCaustic(texWarm, -2.0, fy, z, 9.2, 6.6, -0.18, 0.58);
      addCaustic(texWarm, -10.6, fy, z + 1.0, 6.6, 5.4, -0.12, 0.46);
    }
    for (const z of [6.0, -4.0, -12.0, -20.0, -28.0]) {
      addCaustic(texCool, 2.4, fy, z, 8.8, 6.2, 0.16, 0.48);
      addCaustic(texCool, 10.6, fy, z + 0.5, 6.2, 5.2, 0.10, 0.42);
    }
    addCaustic(texRose, 0.0, fy + 0.008, -40.0, 13.0, 13.0, 0.0, 0.52);
  }

  private addVolumetricLightShafts(): void {
    const up = new THREE.Vector3(0, 1, 0);
    for (const s of this.meta.stainedGlassShafts) {
      const origin = new THREE.Vector3(...s.origin);
      const target = new THREE.Vector3(...s.target);
      const dir = new THREE.Vector3().subVectors(origin, target);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(origin, target).multiplyScalar(0.5);
      const isApse = s.origin[2] < -50;
      const geo = new THREE.CylinderGeometry(isApse ? 3.4 : 2.1, isApse ? 6.8 : 4.2, len, 22, 1, true);
      const mat = createVolumetricRayMaterial(s.color, isApse ? 0.28 * s.intensity : 0.19 * s.intensity);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(mid);
      mesh.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      this.scene.add(mesh);
    }

    // Serene Sanctuary Light Pillars echoing EmberCity Cathedral acceptance standard!
    const pillarMat = createVolumetricRayMaterial('#ffe4b0', 0.26);
    const beam1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 7.2, 85, 24, 1, true), pillarMat);
    beam1.position.set(0, 38, -40);
    const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 5.2, 72, 20, 1, true), pillarMat);
    beam2.position.set(0, 32, -52);
    this.scene.add(beam1, beam2);
  }

  private addDustMotes(): void {
    const tex = this.trackTex(createDustSpriteTexture());
    const rand = mulberry32(9901);
    for (let i = 0; i < 200; i++) {
      const isWarm = rand() > 0.38;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: isWarm ? 0xffe0a8 : 0xa8d4ff,
        transparent: true,
        opacity: 0.25 + rand() * 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const base = new THREE.Vector3((rand() - 0.5) * 18.0, 2.5 + rand() * 24.0, -46.0 + rand() * 62.0);
      sp.position.copy(base);
      const sc = 0.08 + rand() * 0.14;
      sp.scale.set(sc, sc, 1);
      this.scene.add(sp);
      this.dustPoints.push({ sprite: sp, base, phase: rand() * Math.PI * 2, speed: 0.2 + rand() * 0.35 });
    }
  }

  /** Peaceful twilight garden horizon (NO cyberpunk neon skyscrapers from old EmberCity!). */
  private addSurroundingHills(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(920, 920),
      new THREE.MeshStandardNodeMaterial({ color: 0x162235, roughness: 0.94 }),
    );
    ground.rotation.x = -Math.PI * 0.5;
    ground.position.y = -0.78;
    this.scene.add(ground);

    const rand = mulberry32(7731);
    const hillMat = new THREE.MeshStandardNodeMaterial({ color: 0x1d2b42, roughness: 0.96 });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const d = 145 + rand() * 90;
      const m = new THREE.Mesh(new THREE.SphereGeometry(28 + rand() * 34, 14, 10), hillMat);
      m.scale.set(1.6, 0.55 + rand() * 0.4, 1.4);
      m.position.set(Math.cos(a) * d, -10, Math.sin(a) * d);
      this.scene.add(m);
    }
  }

  private setupLighting(): void {
    const stanchionMat = new THREE.MeshStandardNodeMaterial({ color: 0xba9450, roughness: 0.34, metalness: 0.86 });
    for (const sx of [-6.65, 6.65]) {
      for (const [sz, topY, baseY] of [[-41.85, 2.30, 1.40], [-44.30, 3.00, 2.10], [-46.75, 3.70, 2.80]] as Array<[number, number, number]>) {
        const h = topY - baseY;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, h, 8), stanchionMat);
        post.position.set(sx, baseY + h * 0.5, sz);
        this.scene.add(post);
      }
    }

    this.scene.add(new THREE.HemisphereLight(0x3a5da8, 0x4b3828, 0.28));

    const keyDir = new THREE.DirectionalLight(0xffcb8c, 1.48);
    keyDir.position.set(-42, 52, 26);
    keyDir.castShadow = true;
    keyDir.shadow.mapSize.set(2048, 2048);
    keyDir.shadow.camera.near = 10;
    keyDir.shadow.camera.far = 180;
    keyDir.shadow.camera.left = -52;
    keyDir.shadow.camera.right = 52;
    keyDir.shadow.camera.top = 56;
    keyDir.shadow.camera.bottom = -42;
    keyDir.shadow.bias = -0.0005;
    keyDir.shadow.radius = 3.0;
    keyDir.shadow.autoUpdate = false;
    keyDir.shadow.needsUpdate = true;
    this.keyDirLight = keyDir;
    this.scene.add(keyDir);

    const uplight = new THREE.PointLight(0xffdcb0, 74, 78, 1.5);
    uplight.position.set(0, 17.5, 32.5);
    this.scene.add(uplight);

    const interiors: Array<[number, number, number, number, number, number]> = [
      [-4.6, 13.5, -6.0, 0xffb25c, 92.0, 48.0],
      [4.6, 13.5, -8.0, 0x5ab8ff, 76.0, 48.0],
      [0.0, 18.0, -40.0, 0xffd89c, 118.0, 62.0],
      [0.0, 18.0, -36.0, 0xffd288, 108.0, 72.0],
      [0.0, 9.5, -52.5, 0xffe2a8, 148.0, 46.0],
      [0.0, 17.5, 11.5, 0xffcf8a, 44.0, 32.0],
    ];
    for (const [x, y, z, col, inten, dist] of interiors) {
      const p = new THREE.PointLight(col, inten, dist, 1.5);
      p.position.set(x, y, z);
      this.scene.add(p);
    }

    this.candleAccentLight = new THREE.PointLight(0xffa84d, 14.0, 14.0, 1.8);
    this.candleAccentLight.position.set(-11.4, 3.0, 8.5);
    this.scene.add(this.candleAccentLight);

    const rim = new THREE.DirectionalLight(0x6088d8, 0.55);
    rim.position.set(38, 42, -52);
    this.scene.add(rim);
  }

  private addVotiveCandles(): void {
    const flameMat = createCathedralCandleFlameMaterial();
    const flameGeo = new THREE.ConeGeometry(0.018, 0.068, 8);
    for (const sp of this.meta.candleSpots) {
      const mesh = new THREE.Mesh(flameGeo, flameMat);
      mesh.position.set(sp.pos[0], sp.pos[1] + 0.025, sp.pos[2]);
      mesh.visible = sp.lit;
      this.scene.add(mesh);
      this.candleFlames.push({ mesh, lit: sp.lit, pos: new THREE.Vector3(...sp.pos) });
    }
  }

  private async loadCuratedProps(loader: GLTFLoader): Promise<void> {
    const specs: Array<{ url: string; positions: Array<{ pos: [number, number, number]; h: number; rotY?: number }> }> = [
      { url: '/models/polyhaven/street_lamp_01/street_lamp_01_1k.gltf', positions: this.meta.plazaLamps.map((p) => ({ pos: p, h: 4.8 })) },
      { url: '/models/polyhaven/painted_wooden_bench/painted_wooden_bench_1k.gltf', positions: this.meta.plazaBenches.map((b) => ({ pos: b.pos, h: 0.92, rotY: b.rotY })) },
      {
        url: '/models/polyhaven/gothic_statue/gothic_statue_1k.gltf',
        positions: [
          { pos: [-25.0, 2.2, 42.0], h: 3.4, rotY: 0.35 },
          { pos: [25.0, 2.2, 42.0], h: 3.4, rotY: -0.35 },
          { pos: [-6.8, 2.48, -40.5], h: 2.55, rotY: 0.25 },
          { pos: [6.8, 2.48, -40.5], h: 2.55, rotY: -0.25 },
          { pos: [-13.6, 2.48, 4.0], h: 2.15, rotY: Math.PI * 0.5 },
          { pos: [13.6, 2.48, 4.0], h: 2.15, rotY: -Math.PI * 0.5 },
          { pos: [-13.6, 2.48, -12.0], h: 2.15, rotY: Math.PI * 0.5 },
          { pos: [13.6, 2.48, -12.0], h: 2.15, rotY: -Math.PI * 0.5 },
          { pos: [-13.6, 2.48, -20.0], h: 2.15, rotY: Math.PI * 0.5 },
          { pos: [13.6, 2.48, -20.0], h: 2.15, rotY: -Math.PI * 0.5 },
        ],
      },
      {
        url: '/models/polyhaven/brass_candleholders/brass_candleholders_1k.gltf',
        positions: [
          { pos: [-1.45, 4.05, -50.8], h: 0.56 },
          { pos: [1.45, 4.05, -50.8], h: 0.56 },
        ],
      },
      { url: '/models/npc/birch_1.glb', positions: this.meta.plazaTrees.filter((_, i) => i % 2 === 0).map((p) => ({ pos: p, h: 8.5, rotY: p[0] * 0.2 })) },
      { url: '/models/npc/birch_2.glb', positions: this.meta.plazaTrees.filter((_, i) => i % 2 === 1).map((p) => ({ pos: p, h: 7.4, rotY: p[2] * 0.3 })) },
    ];

    await Promise.all(
      specs.map(async (s) => {
        try {
          const gltf = await loader.loadAsync(s.url);
          const base = gltf.scene;
          const isLamp = s.url.includes('street_lamp_01');
          for (const instSpec of s.positions) {
            const inst = base.clone(true);
            inst.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(inst);
            const sz = new THREE.Vector3();
            box.getSize(sz);
            if (sz.y > 0.05) inst.scale.setScalar(instSpec.h / sz.y);
            inst.rotation.y = instSpec.rotY ?? 0;
            inst.position.set(...instSpec.pos);
            groundObjectToY(inst, instSpec.pos[1]);
            setShadows(inst, true, true);
            this.scene.add(inst);
            if (isLamp) {
              const bulb = new THREE.Mesh(
                new THREE.SphereGeometry(0.18, 10, 8),
                new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffdfa8).multiplyScalar(2.6) }),
              );
              bulb.position.set(instSpec.pos[0], instSpec.pos[1] + 4.25, instSpec.pos[2]);
              this.scene.add(bulb);
            }
          }
        } catch (err) {
          console.warn('Cathedral prop skipped:', s.url, err);
        }
      }),
    );
  }

  getNearestFreePewSeat(pos: THREE.Vector3): number {
    let bestIdx = -1;
    let bestD = 3.2;
    this.meta.pewSeats.forEach((seat, idx) => {
      if (this.npcs.isSeatOccupied(idx)) return;
      const d = Math.hypot(pos.x - seat.pos[0], pos.z - seat.pos[2]);
      if (d < bestD) { bestD = d; bestIdx = idx; }
    });
    return bestIdx;
  }

  getNearestUnlitCandle(pos: THREE.Vector3): number {
    let bestIdx = -1;
    let bestD = 3.6;
    this.candleFlames.forEach((c, idx) => {
      if (c.lit) return;
      const d = Math.hypot(pos.x - c.pos.x, pos.z - c.pos.z);
      if (d < bestD) { bestD = d; bestIdx = idx; }
    });
    return bestIdx;
  }

  lightNearestCandle(pos: THREE.Vector3): boolean {
    const idx = this.getNearestUnlitCandle(pos);
    if (idx >= 0) {
      this.candleFlames[idx]!.lit = true;
      this.candleFlames[idx]!.mesh.visible = true;
      this.audio.playCandleLight();
      return true;
    }
    return false;
  }

  getInteractionState(pos: THREE.Vector3, seated: boolean, talking: boolean): CathedralInteractionState {
    const sisterPos = this.npcs.getSisterPosition();
    return {
      seated,
      nearPew: this.getNearestFreePewSeat(pos) >= 0,
      nearCandle: this.getNearestUnlitCandle(pos) >= 0,
      nearSister: Math.hypot(pos.x - sisterPos.x, pos.z - sisterPos.z) < 4.5,
      nearExit: pos.z > 58.0 && Math.abs(pos.x) < 14.0,
      talking,
      candlesLit: this.candleFlames.filter((c) => c.lit).length,
      candlesTotal: this.candleFlames.length,
      insideNave: pos.z < this.meta.portalThresholdZ,
    };
  }

  update(elapsed: number, dt: number, playerPos: THREE.Vector3, playerFwd: THREE.Vector3, talkingToSister: boolean): void {
    if (!this.loaded) return;
    this.npcs.update(dt, playerPos, talkingToSister);
    this.audio.updateListener(playerPos, playerFwd);

    for (const d of this.dustPoints) {
      d.sprite.position.x = d.base.x + Math.sin(elapsed * d.speed + d.phase) * 0.45;
      d.sprite.position.y = d.base.y + Math.cos(elapsed * d.speed * 0.7 + d.phase) * 0.35;
      d.sprite.position.z = d.base.z + Math.sin(elapsed * d.speed * 0.5 + d.phase * 1.4) * 0.45;
    }
    if (this.candleAccentLight) {
      this.candleAccentLight.intensity = 13.0 + Math.sin(elapsed * 7.8) * 1.2 + Math.cos(elapsed * 13.4) * 0.8;
    }
  }

  public requestShadowRefresh(): void {
    if (this.keyDirLight) this.keyDirLight.shadow.needsUpdate = true;
  }

  getPresets(): CathedralPreset[] {
    return CATHEDRAL_PRESETS;
  }

  /** Complete lifecycle cleanup preventing GPU VRAM, Audio, Mixer & Rapier leaks across repeated visits! */
  dispose(): void {
    this.audio.dispose();
    this.npcs.dispose();
    this.physics.dispose();
    this.scene.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        if (mat && typeof mat.dispose === 'function') mat.dispose();
      });
    });
    for (const t of this.texturesToDispose) t.dispose();
    this.texturesToDispose = [];
    this.scene.clear();
    this.candleFlames = [];
    this.dustPoints = [];
    this.loaded = false;
  }
}
