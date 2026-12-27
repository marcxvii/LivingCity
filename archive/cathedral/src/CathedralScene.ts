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
import { createCityFacadeMaterial } from '../materials/tslShaders';
import { groundObjectToY, setShadows } from '../scene/geometryUtils';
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

function mulberry32(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class CathedralScene {
  public readonly scene = new THREE.Scene();
  public readonly physics = new CathedralPhysics();
  public readonly npcs = new CathedralNPCManager();
  public readonly audio = new CathedralAudio();
  public meta!: CathedralMeta;

  private loaded = false;
  private candleFlames: Array<{ mesh: THREE.Mesh; lit: boolean; pos: THREE.Vector3 }> = [];
  private dustPoints: Array<{ sprite: THREE.Sprite; base: THREE.Vector3; phase: number; speed: number }> = [];
  private rainMesh: THREE.InstancedMesh | null = null;
  private rainPos: Float32Array = new Float32Array(0);
  private rainSpeeds: Float32Array = new Float32Array(0);
  private dummy = new THREE.Object3D();
  private candleAccentLight: THREE.PointLight | null = null;
  private climaxGlowMat: THREE.MeshBasicNodeMaterial | null = null;
  private climaxTimer = -1;
  private climaxLight: THREE.PointLight | null = null;
  private keyDirLight: THREE.DirectionalLight | null = null;

  public async load(onProgress?: (label: string, pct: number) => void): Promise<void> {
    if (this.loaded) return;

    onProgress?.('正在读取圣光大教堂空间数据…', 15);
    const metaRes = await fetch('/models/cathedral_meta.json');
    this.meta = (await metaRes.json()) as CathedralMeta;

    // Deep indigo-blue twilight fog echoing Notre-Dame dusk sky (kept airy & dreamy!)
    this.scene.background = new THREE.Color(0x0c1632);
    this.scene.fog = new THREE.FogExp2(0x162244, 0.0028);

    // Twilight Sky Dome
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(460, 36, 24), createTwilightSkyDomeMaterial()));

    onProgress?.('加载圣光大教堂宏伟建筑群…', 35);
    const gltfLoader = new GLTFLoader();
    const texLoader = new THREE.TextureLoader();

    const cathGltf = await gltfLoader.loadAsync('/models/cathedral_full.glb');
    this.upgradeCathedralMaterials(cathGltf.scene, texLoader);
    setShadows(cathGltf.scene, true, true);
    this.scene.add(cathGltf.scene);

    // Crisp bespoke centered Rose Window mandala discs (Apse, West, Transept!)
    this.addRoseWindowMandalaOverlays();

    // Woven slate-indigo & gold processional runner carpet + soft stained-glass floor caustics!
    this.addFloorRunnerAndCaustics();

    // Volumetric TSL god-ray shafts cutting across the 32m nave!
    this.addVolumetricLightShafts();

    // Subtle drifting sunlit dust motes inside the nave
    this.addDustMotes();

    // Gentle exterior twilight rain curtain surrounding plaza
    this.addExteriorRain();

    // Distant minimalist future-city skyline framing the classical cathedral
    this.addSurroundingCity();

    // Lighting rig (balanced warm interior sanctuary vs twilight indigo exterior!)
    this.setupLighting();

    // Interactive flickering votive prayer candles (all 56!)
    this.addVotiveCandles();

    // Climax sky-aurora pillar & sanctuary swell glow
    const ag = new THREE.Group();
    const gm = new THREE.MeshBasicNodeMaterial({
      color: 0xffd28c,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.climaxGlowMat = gm;
    const beam1 = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 6.2, 85, 22, 1, true), gm);
    beam1.position.set(0, 38, -40);
    const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 4.2, 72, 18, 1, true), gm);
    beam2.position.set(0, 32, -52);
    this.climaxLight = new THREE.PointLight(0xffd288, 0.0, 75.0, 1.4);
    this.climaxLight.position.set(0, 18, -36);
    ag.add(beam1, beam2, this.climaxLight);
    this.scene.add(ag);

    onProgress?.('陈设雕塑、路灯、长椅与白桦树…', 62);
    await this.loadCuratedProps(gltfLoader);

    onProgress?.('加载教堂人物与骨骼动画…', 78);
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
    this.scene.add(this.npcs.group);

    onProgress?.('构建大教堂 Rapier 物理碰撞…', 90);
    await this.physics.init(...this.meta.spawnPlaza);

    this.loaded = true;
    onProgress?.('圣光大教堂准备就绪', 100);
  }

  private upgradeCathedralMaterials(root: THREE.Object3D, loader: THREE.TextureLoader): void {
    const extStoneMap = loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/diffuse.jpg', 1.0, 1.0, true);
    const extStoneRough = loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/rough.jpg', 1.0, 1.0, false);
    const extStoneNor = loadTex(loader, '/textures/cathedral/white_sandstone_blocks_02/nor_gl.jpg', 1.0, 1.0, false);

    const intStoneMap = loadTex(loader, '/textures/cathedral/sandstone_blocks_04/diffuse.jpg', 1.0, 1.0, true);
    const intStoneRough = loadTex(loader, '/textures/cathedral/sandstone_blocks_04/rough.jpg', 1.0, 1.0, false);
    const intStoneNor = loadTex(loader, '/textures/cathedral/sandstone_blocks_04/nor_gl.jpg', 1.0, 1.0, false);

    const marbleMap = loadTex(loader, '/textures/cathedral/marble_01/diffuse.jpg', 1.0, 1.0, true);
    const marbleRough = loadTex(loader, '/textures/cathedral/marble_01/rough.jpg', 1.0, 1.0, false);
    const marbleNor = loadTex(loader, '/textures/cathedral/marble_01/nor_gl.jpg', 1.0, 1.0, false);

    const slateMap = loadTex(loader, '/textures/cathedral/slate_floor/diffuse.jpg', 1.0, 1.0, true);
    const slateRough = loadTex(loader, '/textures/cathedral/slate_floor/rough.jpg', 1.0, 1.0, false);
    const slateNor = loadTex(loader, '/textures/cathedral/slate_floor/nor_gl.jpg', 1.0, 1.0, false);

    const roofMap = loadTex(loader, '/textures/cathedral/roof_slates_02/diffuse.jpg', 1.4, 1.4, true);
    const roofRough = loadTex(loader, '/textures/cathedral/roof_slates_02/rough.jpg', 1.4, 1.4, false);
    const roofNor = loadTex(loader, '/textures/cathedral/roof_slates_02/nor_gl.jpg', 1.4, 1.4, false);

    const plazaMap = loadTex(loader, '/textures/cathedral/granite_tile/diffuse.jpg', 1.0, 1.0, true);
    const plazaRough = loadTex(loader, '/textures/cathedral/granite_tile/rough.jpg', 1.0, 1.0, false);
    const plazaNor = loadTex(loader, '/textures/cathedral/granite_tile/nor_gl.jpg', 1.0, 1.0, false);

    const woodMap = loadTex(loader, '/textures/cathedral/dark_wood/diffuse.jpg', 1.4, 1.4, true);
    const woodRough = loadTex(loader, '/textures/cathedral/dark_wood/rough.jpg', 1.4, 1.4, false);
    const woodNor = loadTex(loader, '/textures/cathedral/dark_wood/nor_gl.jpg', 1.4, 1.4, false);

    const texGlassWarm = createStainedGlassLancetTexture('warm');
    const texGlassCool = createStainedGlassLancetTexture('cool');
    const texGlassRose = createStainedGlassLancetTexture('rose');

    const matWater = createMirrorWaterMaterial();
    const matPlaza = createWetPlazaMaterial(plazaMap, plazaRough, plazaNor);
    const matGlassWarm = createStainedGlassMaterial(texGlassWarm, 0xffe4b8, 1.45);
    const matGlassCool = createStainedGlassMaterial(texGlassCool, 0xbbe8ff, 1.42);
    const matGlassRose = createStainedGlassMaterial(texGlassRose, 0xffd0e8, 1.48);
    const matGlassApse = createStainedGlassMaterial(texGlassWarm, 0xfff0c8, 1.75);

    const matExtStone = new THREE.MeshStandardNodeMaterial({
      map: extStoneMap, color: 0xdccdb6, roughnessMap: extStoneRough, roughness: 0.80, normalMap: extStoneNor, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide,
    });
    const matIntStone = new THREE.MeshStandardNodeMaterial({
      map: intStoneMap, color: 0xcabca6, roughnessMap: intStoneRough, roughness: 0.82, normalMap: intStoneNor, normalScale: new THREE.Vector2(0.45, 0.45), side: THREE.DoubleSide,
    });
    const matIvory = new THREE.MeshStandardNodeMaterial({
      map: marbleMap, color: 0xe6dccb, roughnessMap: marbleRough, roughness: 0.56, normalMap: marbleNor, normalScale: new THREE.Vector2(0.28, 0.28), side: THREE.DoubleSide,
    });
    const matSlateFloor = new THREE.MeshStandardNodeMaterial({
      map: slateMap, color: 0x62708a, roughnessMap: slateRough, roughness: 0.34, normalMap: slateNor, normalScale: new THREE.Vector2(0.32, 0.32), metalness: 0.08,
    });
    const matRoof = new THREE.MeshStandardNodeMaterial({
      map: roofMap, color: 0x3b4860, roughnessMap: roofRough, roughness: 0.62, normalMap: roofNor, normalScale: new THREE.Vector2(0.5, 0.5),
    });
    const matGold = new THREE.MeshStandardNodeMaterial({
      color: 0xd4ad62, roughness: 0.30, metalness: 0.86,
    });
    const matTin = new THREE.MeshStandardNodeMaterial({
      color: 0xc8ccd4, roughness: 0.28, metalness: 0.90,
    });
    const matIron = new THREE.MeshStandardNodeMaterial({
      color: 0x262a34, roughness: 0.46, metalness: 0.78,
    });
    const matWood = new THREE.MeshStandardNodeMaterial({
      map: woodMap, color: 0x8d5c3b, roughnessMap: woodRough, roughness: 0.56, normalMap: woodNor, normalScale: new THREE.Vector2(0.38, 0.38),
    });
    const matCushion = new THREE.MeshPhysicalNodeMaterial({
      color: 0x344464, roughness: 0.92, sheen: 0.5, sheenColor: new THREE.Color(0x6e84ad),
    });
    const matBannerIndigo = new THREE.MeshPhysicalNodeMaterial({
      color: 0x243866, roughness: 0.88, sheen: 0.45, side: THREE.DoubleSide,
    });
    const matBannerCrimson = new THREE.MeshPhysicalNodeMaterial({
      color: 0x762b38, roughness: 0.88, sheen: 0.45, side: THREE.DoubleSide,
    });
    const matGlowWarm = new THREE.MeshBasicNodeMaterial({
      color: new THREE.Color(0xffe0a6).multiplyScalar(2.4),
    });

    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh) return;
      const nm = ((m.material as THREE.MeshStandardMaterial)?.name || '');
      if (nm.includes('WaterMirror')) {
        m.material = matWater; m.castShadow = false;
      } else if (nm.includes('PlazaGranite')) {
        m.material = matPlaza; m.castShadow = false;
      } else if (nm.includes('GlassWarm')) {
        m.material = matGlassWarm; m.castShadow = false; m.receiveShadow = false;
      } else if (nm.includes('GlassCool')) {
        m.material = matGlassCool; m.castShadow = false; m.receiveShadow = false;
      } else if (nm.includes('GlassRose')) {
        m.material = matGlassRose; m.castShadow = false; m.receiveShadow = false;
      } else if (nm.includes('GlassApse')) {
        m.material = matGlassApse; m.castShadow = false; m.receiveShadow = false;
      } else if (nm.includes('GlowWarm')) {
        m.material = matGlowWarm; m.castShadow = false;
      } else if (nm.includes('StoneExt')) {
        m.material = matExtStone;
      } else if (nm.includes('StoneInt')) {
        m.material = matIntStone;
      } else if (nm.includes('Ivory')) {
        m.material = matIvory;
      } else if (nm.includes('SlateFloor')) {
        m.material = matSlateFloor;
      } else if (nm.includes('RoofSlate')) {
        m.material = matRoof;
      } else if (nm.includes('Gold')) {
        m.material = matGold;
      } else if (nm.includes('OrganMetal')) {
        m.material = matTin;
      } else if (nm.includes('Iron')) {
        m.material = matIron;
      } else if (nm.includes('Walnut')) {
        m.material = matWood;
      } else if (nm.includes('Cushion')) {
        m.material = matCushion;
      } else if (nm.includes('BannerIndigo')) {
        m.material = matBannerIndigo;
      } else if (nm.includes('BannerCrimson')) {
        m.material = matBannerCrimson;
      }
    });
  }

  private addRoseWindowMandalaOverlays(): void {
    const addRose = (pos: [number, number, number], rotY: number, radius: number, kind: 'apse' | 'west' | 'warm' | 'cool', strength: number) => {
      const mat = createStainedGlassMaterial(createRoseWindowTexture(kind), 0xffffff, strength);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), mat);
      disc.position.set(...pos);
      disc.rotation.y = rotY;
      this.scene.add(disc);
    };
    // Apse Grand Rose Window (facing +Z down nave)
    addRose([0.0, 2.8 + 14.5, -63.02], 0, 4.22, 'apse', 1.82);
    // West Rose Window (both exterior +Z facade face AND interior -Z Organ Loft face cleanly clear of wall!)
    addRose([0.0, 1.4 + 23.6, 24.30], 0, 5.10, 'west', 1.68);
    addRose([0.0, 1.4 + 23.6, 21.82], Math.PI, 4.95, 'west', 1.88);
    // Twin Transept Rose Windows
    addRose([-23.18, 1.4 + 16.5, -40.0], Math.PI * 0.5, 4.78, 'warm', 1.55);
    addRose([23.18, 1.4 + 16.5, -40.0], -Math.PI * 0.5, 4.78, 'cool', 1.55);
  }

  private addFloorRunnerAndCaustics(): void {
    // Processional woven runner carpet straight down the center nave!
    const runnerTex = createRunnerCarpetTexture();
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(3.15, 58.0),
      new THREE.MeshStandardNodeMaterial({ map: runnerTex, roughness: 0.94 }),
    );
    runner.rotation.x = -Math.PI * 0.5;
    runner.position.set(0.0, this.meta.naveFloorY + 0.014, -10.5);
    runner.receiveShadow = true;
    this.scene.add(runner);

    // Painted soft Stained-Glass Caustic Light Projections across the limestone floor & lower nave!
    const texWarm = createProjectedCausticTexture('warm');
    const texCool = createProjectedCausticTexture('cool');
    const texRose = createProjectedCausticTexture('rose');

    const addCaustic = (tex: THREE.Texture, x: number, y: number, z: number, sx: number, sz: number, rotZ: number, op: number) => {
      const m = new THREE.MeshBasicNodeMaterial({
        map: tex,
        transparent: true,
        opacity: op,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), m);
      p.rotation.x = -Math.PI * 0.5;
      p.rotation.z = rotZ;
      p.position.set(x, y, z);
      this.scene.add(p);
    };

    const fy = this.meta.naveFloorY + 0.025;
    // West warm amber/rose pools sweeping inward across left nave aisle & center tiles!
    for (const z of [10.0, 2.0, -6.0, -14.0, -22.0, -30.0]) {
      addCaustic(texWarm, -2.0, fy, z, 9.2, 6.6, -0.18, 0.58);
      addCaustic(texWarm, -10.6, fy, z + 1.0, 6.6, 5.4, -0.12, 0.46);
    }
    // East cool sapphire/emerald pools sweeping inward gently
    for (const z of [6.0, -4.0, -12.0, -20.0, -28.0]) {
      addCaustic(texCool, 2.4, fy, z, 8.8, 6.2, 0.16, 0.48);
      addCaustic(texCool, 10.6, fy, z + 0.5, 6.2, 5.2, 0.10, 0.42);
    }
    // Radiant Apse Rose golden light medallion crowning the crossing compass!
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
      const rTop = isApse ? 3.4 : 2.1;
      const rBot = isApse ? 6.8 : 4.2;
      const geo = new THREE.CylinderGeometry(rTop, rBot, len, 22, 1, true);
      const mat = createVolumetricRayMaterial(s.color, isApse ? 0.24 * s.intensity : 0.175 * s.intensity);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(mid);
      mesh.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      this.scene.add(mesh);
    }
  }

  private addDustMotes(): void {
    const tex = createDustSpriteTexture();
    const rand = mulberry32(9901);
    for (let i = 0; i < 240; i++) {
      const isWarm = rand() > 0.38;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: isWarm ? 0xffe0a8 : 0xa8d4ff,
        transparent: true,
        opacity: 0.25 + rand() * 0.30,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      const base = new THREE.Vector3(
        (rand() - 0.5) * 18.0,
        2.5 + rand() * 24.0,
        -46.0 + rand() * 62.0,
      );
      sp.position.copy(base);
      const sc = 0.08 + rand() * 0.14;
      sp.scale.set(sc, sc, 1);
      this.scene.add(sp);
      this.dustPoints.push({ sprite: sp, base, phase: rand() * Math.PI * 2, speed: 0.2 + rand() * 0.35 });
    }
  }

  private addExteriorRain(): void {
    const rand = mulberry32(5512);
    const count = 480;
    this.rainPos = new Float32Array(count * 3);
    this.rainSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.rainPos[i * 3] = (rand() - 0.5) * 84.0;
      this.rainPos[i * 3 + 1] = rand() * 44.0;
      this.rainPos[i * 3 + 2] = 26.5 + rand() * 56.0; // strictly outside plaza!
      this.rainSpeeds[i] = 16.0 + rand() * 8.0;
    }
    const geo = new THREE.BoxGeometry(0.015, 0.85, 0.015);
    const mat = new THREE.MeshBasicNodeMaterial({
      color: 0x9ab8e8,
      transparent: true,
      opacity: 0.10,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(geo, mat, count);
    this.scene.add(this.rainMesh);
  }

  private addSurroundingCity(): void {
    const rand = mulberry32(2026);
    const matCityFar = createCityFacadeMaterial(0x0f1830, 0.20);
    const matCap = new THREE.MeshStandardNodeMaterial({ color: 0x0b1224, roughness: 0.85 });

    // Vast dark urban ground horizon plane so NO distant tower ever floats above fog sky!
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(920, 920),
      new THREE.MeshStandardNodeMaterial({ color: 0x10182b, roughness: 0.88, metalness: 0.05 }),
    );
    ground.rotation.x = -Math.PI * 0.5;
    ground.position.y = -0.78;
    this.scene.add(ground);

    // Minimalist blue-grey twilight skyscraper ring contrasting the classical Cathedral!
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const dist = 112 + rand() * 110;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist - 10;
      // Keep dramatic forecourt front corridor unobstructed for exterior establishing view!
      if (z > 60 && Math.abs(x) < 42) continue;
      const h = 42 + rand() * 98;
      const w = 16 + rand() * 20;
      const d = 16 + rand() * 20;
      const t = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matCityFar);
      t.position.set(x, h * 0.5 - 6.0, z);
      this.scene.add(t);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 6 + rand() * 10, d * 0.62), matCap);
      cap.position.set(x, h - 6.0 + 3.0, z);
      this.scene.add(cap);
    }
  }

  private setupLighting(): void {
    // Vertical brass stanchion posts grounding the diagonal stair handrails (Blender X=±6.65 -> Three X=±6.65, Z=-41.8..-46.8)!
    const stanchionMat = new THREE.MeshStandardNodeMaterial({ color: 0xba9450, roughness: 0.34, metalness: 0.86 });
    for (const sx of [-6.65, 6.65]) {
      for (const [sz, topY, baseY] of [
        [-41.85, 2.30, 1.40],
        [-44.30, 3.00, 2.10],
        [-46.75, 3.70, 2.80],
      ] as Array<[number, number, number]>) {
        const h = topY - baseY;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, h, 8), stanchionMat);
        post.position.set(sx, baseY + h * 0.5, sz);
        this.scene.add(post);
      }
    }

    // Rich indigo twilight sky vs warm stone floor bounce — preserves moody shadow velvet!
    const hemi = new THREE.HemisphereLight(0x3a5da8, 0x4b3828, 0.24);
    this.scene.add(hemi);

    // Primary angled directional dusk key casting soft shadows across piers, pews & buttresses
    const keyDir = new THREE.DirectionalLight(0xffcb8c, 1.42);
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

    // Exterior warm ivory uplights sculpting Notre-Dame West Facade (2 focused lights)
    const uplights: Array<[number, number, number, number, number, number]> = [
      [0.0, 17.5, 32.5, 0xffdcb0, 74.0, 78.0],
    ];
    for (const [x, y, z, col, inten, dist] of uplights) {
      const p = new THREE.PointLight(col, inten, dist, 1.5);
      p.position.set(x, y, z);
      this.scene.add(p);
    }

    // Interior Sagrada Família chromatic wash (focused 5 lights for richer shadow velvet & faster 1440p!)
    const interiors: Array<[number, number, number, number, number, number]> = [
      [-4.6, 13.5, -6.0, 0xffb25c, 92.0, 48.0],
      [4.6, 13.5, -8.0, 0x5ab8ff, 76.0, 48.0],
      [0.0, 18.0, -40.0, 0xffd89c, 92.0, 52.0],
      [0.0, 9.5, -52.5, 0xffe2a8, 128.0, 40.0], // Angel Altar hero halo!
      [0.0, 17.5, 11.5, 0xffcf8a, 44.0, 32.0],  // Organ loft warm wash
    ];
    for (const [x, y, z, col, inten, dist] of interiors) {
      const p = new THREE.PointLight(col, inten, dist, 1.5);
      p.position.set(x, y, z);
      this.scene.add(p);
    }

    // Intimate warm pool over main votive prayer candle stand
    this.candleAccentLight = new THREE.PointLight(0xffa84d, 14.0, 14.0, 1.8);
    this.candleAccentLight.position.set(-11.4, 3.0, 8.5);
    this.scene.add(this.candleAccentLight);

    // Subtle cool moonlight fill from back-right so exterior flanks read clearly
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
      {
        url: '/models/polyhaven/street_lamp_01/street_lamp_01_1k.gltf',
        positions: this.meta.plazaLamps.map((p) => ({ pos: p, h: 4.8 })),
      },
      {
        url: '/models/polyhaven/painted_wooden_bench/painted_wooden_bench_1k.gltf',
        positions: this.meta.plazaBenches.map((b) => ({ pos: b.pos, h: 0.92, rotY: b.rotY })),
      },
      {
        url: '/models/polyhaven/gothic_statue/gothic_statue_1k.gltf',
        positions: [
          // Monumental Forecourt flanking statues
          { pos: [-25.0, 2.2, 42.0], h: 3.4, rotY: 0.35 },
          { pos: [25.0, 2.2, 42.0], h: 3.4, rotY: -0.35 },
          // Twin Sanctuary Guardian Statues seated cleanly on marble pedestals (Blender X=±6.8, Y=40.5, Z_top=2.48)!
          { pos: [-6.8, 2.48, -40.5], h: 2.55, rotY: 0.25 },
          { pos: [6.8, 2.48, -40.5], h: 2.55, rotY: -0.25 },
          // Side Aisle Niche Statues (Blender bays 1, 3, 4 -> ym = -4, +12, +20 -> Three Z = +4, -12, -20)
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
      {
        url: '/models/npc/birch_1.glb',
        positions: this.meta.plazaTrees.filter((_, i) => i % 2 === 0).map((p) => ({ pos: p, h: 8.5, rotY: p[0] * 0.2 })),
      },
      {
        url: '/models/npc/birch_2.glb',
        positions: this.meta.plazaTrees.filter((_, i) => i % 2 === 1).map((p) => ({ pos: p, h: 7.4, rotY: p[2] * 0.3 })),
      },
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
            inst.traverse((c) => {
              const m = c as THREE.Mesh;
              if (m.isMesh) {
                m.castShadow = true;
                m.receiveShadow = true;
              }
            });
            this.scene.add(inst);
            if (isLamp) {
              const bulb = new THREE.Mesh(
                new THREE.SphereGeometry(0.18, 10, 8),
                new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(0xffdfa8).multiplyScalar(2.8) }),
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
    let bestD = 2.6;
    this.meta.pewSeats.forEach((seat, idx) => {
      if (this.npcs.isSeatOccupied(idx)) return;
      const d = Math.hypot(pos.x - seat.pos[0], pos.z - seat.pos[2]);
      if (d < bestD) {
        bestD = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  getNearestUnlitCandle(pos: THREE.Vector3): number {
    let bestIdx = -1;
    let bestD = 3.2;
    this.candleFlames.forEach((c, idx) => {
      if (c.lit) return;
      const d = Math.hypot(pos.x - c.pos.x, pos.z - c.pos.z);
      if (d < bestD) {
        bestD = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }

  lightNearestCandle(pos: THREE.Vector3): boolean {
    const idx = this.getNearestUnlitCandle(pos);
    if (idx >= 0) {
      this.candleFlames[idx].lit = true;
      this.candleFlames[idx].mesh.visible = true;
      this.audio.playCandleLight();
      return true;
    }
    // If all nearby are lit, allow lighting any next unlit stand candle near player range or gently replay chime
    return false;
  }

  getInteractionState(pos: THREE.Vector3, seated: boolean, talking: boolean): CathedralInteractionState {
    const sisterPos = this.npcs.getSisterPosition();
    const litCount = this.candleFlames.filter((c) => c.lit).length;
    return {
      seated,
      nearPew: this.getNearestFreePewSeat(pos) >= 0,
      nearCandle: this.getNearestUnlitCandle(pos) >= 0,
      nearSister: Math.hypot(pos.x - sisterPos.x, pos.z - sisterPos.z) < 4.2,
      nearExit: pos.z > 62.0 && Math.abs(pos.x) < 12.0,
      talking,
      candlesLit: litCount,
      candlesTotal: this.candleFlames.length,
      insideNave: pos.z < this.meta.portalThresholdZ,
    };
  }

  public triggerClimax(): void {
    this.climaxTimer = 0.001;
    this.audio.playBell(0.42);
    window.setTimeout(() => this.audio.playBell(0.32), 2600);
  }

  public setClimaxDone(): void {
    this.climaxTimer = 99;
    this.candleFlames.forEach((c) => {
      c.lit = true;
      c.mesh.visible = true;
    });
    if (this.climaxGlowMat) this.climaxGlowMat.opacity = 0.22;
    if (this.climaxLight) this.climaxLight.intensity = 115;
  }

  update(elapsed: number, dt: number, playerPos: THREE.Vector3, playerFwd: THREE.Vector3, talkingToSister: boolean): void {
    if (!this.loaded) return;
    this.npcs.update(dt, playerPos, talkingToSister);
    this.audio.updateListener(playerPos, playerFwd);

    // Cascading Chapter 1 Climax candle & aurora lighting wave!
    if (this.climaxTimer >= 0 && this.climaxTimer < 90) {
      this.climaxTimer += dt;
      const litTarget = Math.min(this.candleFlames.length, Math.floor(this.climaxTimer * 18));
      for (let i = 0; i < litTarget; i++) {
        if (!this.candleFlames[i].lit) {
          this.candleFlames[i].lit = true;
          this.candleFlames[i].mesh.visible = true;
        }
      }
      const ease = Math.min(1, this.climaxTimer / 4.2);
      if (this.climaxGlowMat) this.climaxGlowMat.opacity = ease * 0.24 + Math.sin(elapsed * 1.4) * 0.025;
      if (this.climaxLight) this.climaxLight.intensity = ease * 135;
    }

    // Gentle sunlit dust motes drifting silently inside the 32m nave
    for (const d of this.dustPoints) {
      d.sprite.position.x = d.base.x + Math.sin(elapsed * d.speed + d.phase) * 0.45;
      d.sprite.position.y = d.base.y + Math.cos(elapsed * d.speed * 0.7 + d.phase) * 0.35;
      d.sprite.position.z = d.base.z + Math.sin(elapsed * d.speed * 0.5 + d.phase * 1.4) * 0.45;
    }

    // Candle light soft flicker
    if (this.candleAccentLight) {
      this.candleAccentLight.intensity = 13.0 + Math.sin(elapsed * 7.8) * 1.2 + Math.cos(elapsed * 13.4) * 0.8;
    }

    // Exterior rain curtain animation
    if (this.rainMesh) {
      const count = this.rainSpeeds.length;
      for (let i = 0; i < count; i++) {
        let y = this.rainPos[i * 3 + 1] - this.rainSpeeds[i] * dt;
        if (y < 0.0) y = 44.0;
        this.rainPos[i * 3 + 1] = y;
        this.dummy.position.set(this.rainPos[i * 3], y, this.rainPos[i * 3 + 2]);
        this.dummy.rotation.set(0, 0, -0.06);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public requestShadowRefresh(): void {
    if (this.keyDirLight) this.keyDirLight.shadow.needsUpdate = true;
  }

  getPresets(): CathedralPreset[] {
    return CATHEDRAL_PRESETS;
  }

  dispose(): void {
    this.audio.dispose();
  }
}
