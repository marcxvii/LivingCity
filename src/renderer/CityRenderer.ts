import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import { RESIDENT_SYNC_STRIDE } from '../simulation/cityEngine';
import type { BuildingInstance } from '../simulation/types';
import {
  getFootprintSize,
  getRiverCenterX,
  getRiverHalfWidth,
  getTerrainHeight,
  gridToWorldCenter,
  isInsideGrid,
  isScenicGroveAllowed,
  isWaterCell,
  MAP_CONFIG,
  worldToGrid,
} from '../world/mapConfig';
import { cellKey, getRoadBitmask } from '../world/roadNetwork';
import type { ActiveTool, PerfStats } from '../game/useGameStore';
import type { WorldGeometrySnapshot } from '../workers/protocol';
import {
  createDaylightSkyMaterial,
  createRiverWaterMaterial,
  createTerrainMaterial,
} from './shaders';
import { createContactShadowTexture, createRoadTextures } from './textures';

export interface RendererCallbacks {
  onCellHover?: (gx: number | null, gz: number | null, previewCost?: number, warning?: string) => void;
  onPlaceBuilding?: (defId: BuildingDefId, gx: number, gz: number, rotation: number) => void;
  onPlaceRoadLine?: (x0: number, z0: number, x1: number, z1: number) => void;
  onDemolish?: (gx: number, gz: number) => void;
  onSelectBuilding?: (id: number | null) => void;
  onSelectResident?: (id: number | null) => void;
  onPerfUpdate?: (perf: PerfStats) => void;
}

interface ResidentVisual {
  id: number;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  hairMesh: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  targetX: number;
  targetZ: number;
  curX: number;
  curZ: number;
  heading: number;
  targetHeading: number;
  activityCode: number;
  phase: number;
}

interface BuildingVisual {
  instance: BuildingInstance;
  root: THREE.Group;
  spawnProgress: number;
  alertSprite?: THREE.Mesh;
}

function mulberry32(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function selectRoadTextureAndRot(mask: number): { key: 'straight' | 'corner' | 'tJunction' | 'cross' | 'deadEnd' | 'isolated'; rotY: number } {
  // Texture base orientations:
  // straight: N+S (1|4=5)
  // corner: N+E (1|2=3)
  // tJunction: N+E+S (1|2|4=7)
  // cross: N+E+S+W (15)
  // deadEnd: S (4)
  // Three.js Y rotation rotates +Z->+X counterclockwise: +PI/2 turns N(-Z) to W(-X), -PI/2 turns N(-Z) to E(+X).
  const n = (mask & 1) !== 0;
  const e = (mask & 2) !== 0;
  const s = (mask & 4) !== 0;
  const w = (mask & 8) !== 0;
  const cnt = (n ? 1 : 0) + (e ? 1 : 0) + (s ? 1 : 0) + (w ? 1 : 0);

  if (cnt === 4) return { key: 'cross', rotY: 0 };
  if (cnt === 3) {
    if (!w) return { key: 'tJunction', rotY: 0 };
    if (!s) return { key: 'tJunction', rotY: -Math.PI * 0.5 };
    if (!e) return { key: 'tJunction', rotY: Math.PI };
    return { key: 'tJunction', rotY: Math.PI * 0.5 };
  }
  if (cnt === 2) {
    if (n && s) return { key: 'straight', rotY: 0 };
    if (e && w) return { key: 'straight', rotY: Math.PI * 0.5 };
    if (n && e) return { key: 'corner', rotY: 0 };
    if (e && s) return { key: 'corner', rotY: -Math.PI * 0.5 };
    if (s && w) return { key: 'corner', rotY: Math.PI };
    return { key: 'corner', rotY: Math.PI * 0.5 }; // w && n
  }
  if (cnt === 1) {
    if (s) return { key: 'deadEnd', rotY: 0 };
    if (e) return { key: 'deadEnd', rotY: Math.PI * 0.5 };
    if (n) return { key: 'deadEnd', rotY: Math.PI };
    return { key: 'deadEnd', rotY: -Math.PI * 0.5 }; // w
  }
  return { key: 'isolated', rotY: 0 };
}

export class CityRenderer {
  private container: HTMLElement;
  private callbacks: RendererCallbacks;
  private renderer!: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;

  // Model template library
  private templates = new Map<string, THREE.Object3D>();
  private roadTextures!: ReturnType<typeof createRoadTextures>;
  private contactShadowTex!: THREE.CanvasTexture;

  // Scene groups
  private roadGroup = new THREE.Group();
  private buildingGroup = new THREE.Group();
  private residentGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private gridOverlay!: THREE.LineSegments;
  private selectionRing!: THREE.Mesh;
  private starterBeacon!: THREE.Group;
  private eventAbort = new AbortController();

  // Shared geometries & materials for residents
  private resBodyGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.88, 10);
  private resHeadGeo = new THREE.SphereGeometry(0.23, 12, 10);
  private resHairGeo = new THREE.SphereGeometry(0.245, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  private resShadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
  private resSkinMat = new THREE.MeshStandardNodeMaterial({ color: 0xf1d0b8, roughness: 0.72 });
  private alertGeo = new THREE.OctahedronGeometry(0.95, 0);
  private alertRedMat = new THREE.MeshBasicNodeMaterial({ color: 0xd94b45 });
  private alertAmberMat = new THREE.MeshBasicNodeMaterial({ color: 0xe39b2e });
  private residentBodyMats = new Map<number, THREE.MeshStandardNodeMaterial>();
  private residentHairMats = new Map<number, THREE.MeshStandardNodeMaterial>();

  // State mirrors
  private geometry: WorldGeometrySnapshot = { version: 0, roads: [], connectedRoads: [], buildings: [] };
  private roadSet = new Set<number>();
  private connectedRoadSet = new Set<number>();
  private buildingVisuals = new Map<number, BuildingVisual>();
  private residentVisuals = new Map<number, ResidentVisual>();
  private selectedBuildingId: number | null = null;
  private followResidentId: number | null = null;
  private activeTool: ActiveTool = { kind: 'select' };
  private titleOrbit = true;
  private treasurySnapshot = 3800;
  private unlockedMilestones = new Set<number>();

  // Interaction state
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerNDC = new THREE.Vector2();
  private hoverCell: { x: number; z: number } | null = null;
  private roadDragStart: { x: number; z: number } | null = null;
  private isRotating = false;
  private isPanningDrag = false;
  private lastPointer = { x: 0, y: 0 };
  private pointerDownPos = { x: 0, y: 0 };
  private keys = new Set<string>();

  // Camera rig (damped spherical orbit framing starter meadow, Azure River & arched stone bridge!)
  private camTarget = new THREE.Vector3(-42, 0, -6);
  private camTargetDesired = new THREE.Vector3(-42, 0, -6);
  private camDistance = 128;
  private camDistanceDesired = 128;
  private camYaw = -0.92;
  private camYawDesired = -0.92;
  private camPitch = 0.44; // graceful panoramic tilt toward river & hills
  private camPitchDesired = 0.44;

  // Performance & lifecycle
  private rafId: number | null = null;
  private disposed = false;
  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastPerfReport = 0;
  private activeBackend: 'WebGPU' | 'WebGL2' = 'WebGL2';
  private rendererLabel = '初始化中';

  private constructor(container: HTMLElement, callbacks: RendererCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
  }

  static async create(
    container: HTMLElement,
    callbacks: RendererCallbacks,
    onProgress?: (label: string, pct: number) => void,
  ): Promise<CityRenderer> {
    const cr = new CityRenderer(container, callbacks);
    await cr.init(onProgress);
    return cr;
  }

  private async init(onProgress?: (label: string, pct: number) => void): Promise<void> {
    onProgress?.('正在初始化 WebGPU 渲染管线…', 18);
    this.renderer = new THREE.WebGPURenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = true;
    await this.renderer.init();

    const backendObj = this.renderer.backend as { isWebGPUBackend?: boolean; device?: { adapterInfo?: { description?: string; vendor?: string } } } | undefined;
    this.activeBackend = backendObj?.isWebGPUBackend ? 'WebGPU' : 'WebGL2';
    const desc = backendObj?.device?.adapterInfo?.description || backendObj?.device?.adapterInfo?.vendor;
    this.rendererLabel = desc ? `${this.activeBackend} · ${desc}` : `${this.activeBackend} 渲染器`;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // Camera
    const aspect = (this.container.clientWidth || window.innerWidth) / Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(44, aspect, 1.0, 1400);

    // Scene atmosphere (airy horizon haze without washing out mid-ground meadow!)
    this.scene.background = new THREE.Color(0x8ec4ea);
    this.scene.fog = new THREE.FogExp2(0xd6e6f0, 0.00088);
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(950, 32, 20), createDaylightSkyMaterial()));

    this.setupLighting();
    this.roadTextures = createRoadTextures();
    this.contactShadowTex = createContactShadowTexture();

    onProgress?.('正在生成晴岚河谷与自然地貌…', 38);
    this.buildTerrainAndRiver();
    this.buildSubtleGridOverlay();
    this.buildSelectionRing();
    this.buildStarterBeacon();

    this.scene.add(this.roadGroup, this.buildingGroup, this.residentGroup, this.previewGroup);

    onProgress?.('正在加载建筑模型与圣光大教堂外观…', 62);
    await this.loadModels();

    onProgress?.('正在种植河谷林木与远景细节…', 85);
    this.buildScenicGroves();
    this.buildRiverFootbridge();

    this.bindEvents();
    this.applyCameraImmediate();
    onProgress?.('晴岚湾准备就绪', 100);

    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private setupLighting(): void {
    // Cool cerulean sky vs warm earthy meadow bounce — crisp readable shadow sides!
    const hemi = new THREE.HemisphereLight(0x98c8f2, 0x7c6744, 0.58);
    this.scene.add(hemi);

    // Rich golden morning directional key with static-refreshed 2048 shadow map
    this.sunLight = new THREE.DirectionalLight(0xffdca0, 2.25);
    this.sunLight.position.set(-145, 165, 155);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 25;
    this.sunLight.shadow.camera.far = 540;
    this.sunLight.shadow.camera.left = -225;
    this.sunLight.shadow.camera.right = 225;
    this.sunLight.shadow.camera.top = 225;
    this.sunLight.shadow.camera.bottom = -225;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.radius = 2.6;
    this.sunLight.shadow.autoUpdate = false;
    this.sunLight.shadow.needsUpdate = true;
    this.scene.add(this.sunLight);

    // Soft cool northeast fill rim for architectural crispness
    const rim = new THREE.DirectionalLight(0x88b8e8, 0.42);
    rim.position.set(140, 88, -145);
    this.scene.add(rim);
  }

  private buildTerrainAndRiver(): void {
    const size = 1480;
    const segs = 156;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI * 0.5);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i);
      const wz = pos.getZ(i);
      pos.setY(i, getTerrainHeight(wx, wz));
    }
    geo.computeVertexNormals();
    const terrain = new THREE.Mesh(geo, createTerrainMaterial());
    terrain.receiveShadow = true;
    terrain.name = 'terrain';
    this.scene.add(terrain);

    // Azure River (`晴岚河`) flat animated ribbon spanning full valley length
    const waterGeo = new THREE.PlaneGeometry(160, size, 16, 48);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterPos = waterGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < waterPos.count; i++) {
      const localX = waterPos.getX(i);
      const wz = waterPos.getZ(i);
      waterPos.setX(i, getRiverCenterX(wz) + localX);
    }
    waterGeo.computeVertexNormals();
    const water = new THREE.Mesh(waterGeo, createRiverWaterMaterial());
    water.position.y = MAP_CONFIG.waterLevelY;
    water.receiveShadow = true;
    this.scene.add(water);
  }

  private buildSubtleGridOverlay(): void {
    const pts: number[] = [];
    const half = MAP_CONFIG.halfWorld;
    const step = MAP_CONFIG.cellSize;
    for (let i = 0; i <= MAP_CONFIG.gridSize; i++) {
      const v = -half + i * step;
      pts.push(v, 0.12, -216, v, 0.12, 216);
      pts.push(-224, 0.12, v, 148, 0.12, v);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicNodeMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.gridOverlay = new THREE.LineSegments(geo, mat);
    this.gridOverlay.visible = false;
    this.scene.add(this.gridOverlay);
  }

  private buildStarterBeacon(): void {
    // Gentle pulsing teal anchor at the end of the pre-built west main avenue so players instantly see where to build!
    const [wx, wz] = gridToWorldCenter(MAP_CONFIG.starterRoadEndX, MAP_CONFIG.externalEntryCell.z);
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.8, 36),
      new THREE.MeshBasicNodeMaterial({ color: 0x2c9e82, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.28;
    const pin = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.MeshBasicNodeMaterial({ color: 0x2c9e82 }),
    );
    pin.position.y = 5.5;
    g.add(ring, pin);
    g.position.set(wx + MAP_CONFIG.cellSize, 0, wz);
    this.starterBeacon = g;
    this.scene.add(g);
  }

  private buildSelectionRing(): void {
    const geo = new THREE.RingGeometry(0.92, 1.08, 32);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshBasicNodeMaterial({
      color: 0x2c7a6b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectionRing = new THREE.Mesh(geo, mat);
    this.selectionRing.position.y = 0.24;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);
  }

  private buildRiverFootbridge(): void {
    // Charming stone-arched scenic bridge across the Azure River on the eastern vista
    const bz = -36;
    const cx = getRiverCenterX(bz);
    const span = getRiverHalfWidth(bz) * 2 + 18;
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardNodeMaterial({ color: 0xded6c5, roughness: 0.84 });
    const trim = new THREE.MeshStandardNodeMaterial({ color: 0xc9b99e, roughness: 0.82 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 1.2, 6.4), stone);
    deck.position.set(cx, 2.4, bz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    g.add(deck);
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 0.55), trim);
      rail.position.set(cx, 3.3, bz + s * 2.95);
      rail.castShadow = true;
      g.add(rail);
    }
    for (const px of [-16, 0, 16]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.4, 7.0), trim);
      pier.position.set(cx + px, -0.5, bz);
      pier.castShadow = true;
      g.add(pier);
    }
    this.scene.add(g);
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    const keys = [
      'house_detached',
      'house_townhouse',
      'apartment_small',
      'shop_convenience',
      'shop_cafe',
      'work_workshop',
      'work_office',
      'park_small',
      'plaza_fountain',
      'decor_tree',
      'tree_olive',
      'tree_blossom',
      'tree_gold',
      'cathedral_exterior',
    ];

    const seenMats = new Set<THREE.Material>();
    await Promise.all(
      keys.map(async (key) => {
        try {
          const gltf = await loader.loadAsync(`/models/${key}.glb`);
          const root = gltf.scene;
          root.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = true;
            if (key === 'cathedral_exterior') {
              const mat = m.material as THREE.MeshStandardMaterial;
              if (mat) {
                const nm = mat.name || '';
                if (nm.includes('GlassRose') || nm.includes('GlassApse')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0xe8b578,
                    emissive: new THREE.Color(0xf2c588),
                    emissiveIntensity: 0.35,
                    roughness: 0.28,
                    metalness: 0.08,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('GlassCool')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0x7ab4db,
                    emissive: new THREE.Color(0x88c4ea),
                    emissiveIntensity: 0.22,
                    roughness: 0.26,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('GlassWarm') || nm.includes('Lancet') || nm.includes('GlowWarm')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0xebb972,
                    emissive: new THREE.Color(0xf2c47e),
                    emissiveIntensity: 0.28,
                    roughness: 0.28,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('RoofSlate')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0x4b5f78,
                    roughness: 0.62,
                    metalness: 0.06,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('Gold')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0xd4aa5a,
                    roughness: 0.32,
                    metalness: 0.80,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('Iron')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0x3b434d,
                    roughness: 0.50,
                    metalness: 0.60,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('Walnut')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0x6b4730,
                    roughness: 0.66,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('SlateFloor')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0x8b95a3,
                    roughness: 0.65,
                    side: THREE.DoubleSide,
                  });
                } else if (nm.includes('Ivory')) {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0xeee4d2,
                    roughness: 0.72,
                    side: THREE.DoubleSide,
                  });
                } else {
                  m.material = new THREE.MeshStandardNodeMaterial({
                    color: 0xe2d3ba,
                    roughness: 0.78,
                    side: THREE.DoubleSide,
                  });
                }
              }
            } else {
              // Apply explicit harmonious Town-to-City / Tiny-Glade palette ONCE per unique material!
              const mat = m.material as THREE.MeshStandardMaterial;
              if (mat && !seenMats.has(mat)) {
                seenMats.add(mat);
                const nm = mat.name || '';
                if (nm === 'LC_Metal_Iron') { mat.color.setHex(0x63727d); mat.roughness = 0.48; }
                else if (nm === 'LC_Roof_Terracotta') { mat.color.setHex(0xc85f40); mat.roughness = 0.72; }
                else if (nm === 'LC_Roof_Ochre') { mat.color.setHex(0xd69448); mat.roughness = 0.70; }
                else if (nm === 'LC_Roof_Slate') { mat.color.setHex(0x526980); mat.roughness = 0.62; }
                else if (nm === 'LC_Roof_Verdigris') { mat.color.setHex(0x4d9988); mat.roughness = 0.56; }
                else if (nm === 'LC_Roof_Sage') { mat.color.setHex(0x6b916c); mat.roughness = 0.70; }
                else if (nm === 'LC_Leaf_Olive') { mat.color.setHex(0x5f9446); mat.roughness = 0.84; }
                else if (nm === 'LC_Leaf_Sage') { mat.color.setHex(0x74a35c); mat.roughness = 0.84; }
                else if (nm === 'LC_Leaf_Gold') { mat.color.setHex(0xdca446); mat.roughness = 0.82; }
                else if (nm === 'LC_Leaf_Blossom') { mat.color.setHex(0xf0b8c2); mat.roughness = 0.82; }
                else if (nm === 'LC_Grass_Lawn') { mat.color.setHex(0x639949); }
                else if (nm === 'LC_Grass_Bright') { mat.color.setHex(0x78ad56); }
                else if (nm === 'LC_Wall_Brick') { mat.color.setHex(0xb86e52); mat.roughness = 0.82; }
              }
            }
          });

          // Normalize cathedral exterior to fit cleanly on 4×7 cell lot (~30×54m) + stone courtyard plinth!
          if (key === 'cathedral_exterior') {
            root.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(root);
            const sz = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(sz);
            box.getCenter(center);
            const scale = Math.min(30.0 / Math.max(1, sz.x), 53.0 / Math.max(1, sz.z));
            root.scale.setScalar(scale);
            root.position.set(-center.x * scale, -box.min.y * scale + 0.18, -center.z * scale);
            const wrap = new THREE.Group();
            const plinth = new THREE.Mesh(
              new THREE.BoxGeometry(31.2, 0.36, 55.2),
              new THREE.MeshStandardNodeMaterial({ color: 0xded6c5, roughness: 0.85 }),
            );
            plinth.position.y = 0.18;
            plinth.receiveShadow = true;
            wrap.add(plinth, root);
            this.templates.set(key, wrap);
          } else {
            this.templates.set(key, root);
          }
        } catch (err) {
          console.warn(`Failed to load model ${key}:`, err);
        }
      }),
    );
  }

  private buildScenicGroves(): void {
    // Use InstancedMesh per mesh part inside each tree template for fast 60 FPS valley forests!
    const rand = mulberry32(42026);
    const treeKeys = ['tree_olive', 'tree_olive', 'tree_blossom', 'tree_gold'] as const;
    const placements: Record<string, Array<{ x: number; y: number; z: number; s: number; rot: number }>> = {
      tree_olive: [],
      tree_blossom: [],
      tree_gold: [],
    };

    for (let i = 0; i < 1250; i++) {
      const gx = Math.floor(rand() * MAP_CONFIG.gridSize);
      const gz = Math.floor(rand() * MAP_CONFIG.gridSize);
      if (!isScenicGroveAllowed(gx, gz)) continue;
      const [wx, wz] = gridToWorldCenter(gx, gz);
      // Lush groves hugging the curving Azure River, gentle foothills & scenic valley edges!
      const nearRiver = Math.abs(wx - getRiverCenterX(wz)) < getRiverHalfWidth(wz) + 34;
      const nearEdge = Math.abs(wx) > 142 || Math.abs(wz) > 136;
      if (!nearRiver && !nearEdge && rand() > 0.16) continue;
      const jx = wx + (rand() - 0.5) * 7.2;
      const jz = wz + (rand() - 0.5) * 7.2;
      const h = getTerrainHeight(jx, jz);
      if (h < -0.05) continue;
      const pick = treeKeys[Math.floor(rand() * treeKeys.length)]!;
      placements[pick]!.push({
        x: jx,
        y: h - 0.1,
        z: jz,
        s: 0.88 + rand() * 0.92,
        rot: rand() * Math.PI * 2,
      });
    }

    // Add gentle limestone riverbank boulders for Tiny Glade grounding!
    const rockGeo = new THREE.DodecahedronGeometry(1.3, 1);
    const rockMat = new THREE.MeshStandardNodeMaterial({ color: 0xc2bcb0, roughness: 0.92 });
    const rockCount = 72;
    const rockIm = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const rDummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const wz = (rand() - 0.5) * 440;
      const side = rand() > 0.5 ? 1 : -1;
      const wx = getRiverCenterX(wz) + side * (getRiverHalfWidth(wz) + 2.5 + rand() * 6.5);
      const y = getTerrainHeight(wx, wz);
      rDummy.position.set(wx, y + 0.15, wz);
      rDummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
      rDummy.scale.set(0.8 + rand() * 1.4, 0.45 + rand() * 0.55, 0.8 + rand() * 1.4);
      rDummy.updateMatrix();
      rockIm.setMatrixAt(i, rDummy.matrix);
    }
    rockIm.instanceMatrix.needsUpdate = true;
    rockIm.receiveShadow = true;
    this.scene.add(rockIm);

    const dummy = new THREE.Object3D();
    for (const [key, list] of Object.entries(placements)) {
      const tmpl = this.templates.get(key);
      if (!tmpl || list.length === 0) continue;
      tmpl.updateMatrixWorld(true);
      tmpl.traverse((child) => {
        const m = child as THREE.Mesh;
        if (!m.isMesh) return;
        const geo = m.geometry.clone();
        geo.applyMatrix4(m.matrixWorld);
        const im = new THREE.InstancedMesh(geo, m.material, list.length);
        im.castShadow = true;
        im.receiveShadow = true;
        list.forEach((p, idx) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.setScalar(p.s);
          dummy.updateMatrix();
          im.setMatrixAt(idx, dummy.matrix);
        });
        im.instanceMatrix.needsUpdate = true;
        this.scene.add(im);
      });
    }
    this.sunLight.shadow.needsUpdate = true;
  }

  public setTitleOrbit(active: boolean): void {
    this.titleOrbit = active;
  }

  public setTool(tool: ActiveTool): void {
    this.activeTool = tool;
    this.roadDragStart = null;
    this.gridOverlay.visible = tool.kind !== 'select';
    this.rebuildPreview();
  }

  public setSelection(buildingId: number | null, followResidentId: number | null): void {
    this.selectedBuildingId = buildingId;
    this.followResidentId = followResidentId;
    this.updateSelectionRing();
  }

  public focusOnWorld(wx: number, wz: number, dist?: number): void {
    this.followResidentId = null;
    this.camTargetDesired.set(wx, 0, wz);
    if (dist !== undefined) this.camDistanceDesired = dist;
  }

  public setEconomyContext(treasury: number, unlockedIds: number[]): void {
    this.treasurySnapshot = treasury;
    this.unlockedMilestones = new Set(unlockedIds);
  }

  public getCameraPose() {
    return {
      targetX: this.camTargetDesired.x,
      targetZ: this.camTargetDesired.z,
      distance: this.camDistanceDesired,
      yaw: this.camYawDesired,
      pitch: this.camPitchDesired,
    };
  }

  public setCameraPose(pose: { targetX: number; targetZ: number; distance: number; yaw: number; pitch: number }): void {
    this.camTargetDesired.set(pose.targetX, 0, pose.targetZ);
    this.camDistanceDesired = pose.distance;
    this.camYawDesired = pose.yaw;
    this.camPitchDesired = pose.pitch;
  }

  public applyWorldGeometry(geo: WorldGeometrySnapshot): void {
    this.geometry = geo;
    this.roadSet = new Set(geo.roads);
    this.connectedRoadSet = new Set(geo.connectedRoads);
    this.rebuildRoads();
    this.rebuildBuildings();
    this.updateSelectionRing();
    this.sunLight.shadow.needsUpdate = true;
    this.rebuildPreview();
  }

  private rebuildRoads(): void {
    while (this.roadGroup.children.length > 0) {
      const c = this.roadGroup.children.pop()!;
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
    }

    const tileGeo = new THREE.BoxGeometry(MAP_CONFIG.cellSize, 0.16, MAP_CONFIG.cellSize);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.0, 6);
    const lampMat = new THREE.MeshStandardNodeMaterial({ color: 0x3a4046, roughness: 0.5, metalness: 0.6 });
    const bulbGeo = new THREE.SphereGeometry(0.22, 8, 6);
    const bulbMat = new THREE.MeshBasicNodeMaterial({ color: 0xfff0c8 });

    const mats: Record<string, THREE.MeshStandardNodeMaterial> = {};
    for (const [k, tex] of Object.entries(this.roadTextures)) {
      mats[k] = new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.88, metalness: 0.0 });
    }

    const g = MAP_CONFIG.gridSize;
    for (const rk of this.roadSet) {
      const gx = rk % g;
      const gz = Math.floor(rk / g);
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const mask = getRoadBitmask(this.roadSet, gx, gz);
      const { key, rotY } = selectRoadTextureAndRot(mask);

      const tile = new THREE.Mesh(tileGeo, mats[key]);
      tile.position.set(wx, 0.08, wz);
      tile.rotation.y = rotY;
      tile.receiveShadow = true;
      tile.userData = { gx, gz, isRoad: true };
      this.roadGroup.add(tile);

      // Subtle disconnected road amber marker tint
      if (!this.connectedRoadSet.has(rk)) {
        const stripe = new THREE.Mesh(
          new THREE.PlaneGeometry(MAP_CONFIG.cellSize * 0.86, MAP_CONFIG.cellSize * 0.86),
          new THREE.MeshBasicNodeMaterial({ color: 0xe39b2e, transparent: true, opacity: 0.24, depthWrite: false }),
        );
        stripe.rotation.x = -Math.PI * 0.5;
        stripe.position.set(wx, 0.18, wz);
        this.roadGroup.add(stripe);
      }

      // Alternating charming streetlamps along roads
      if ((gx + gz) % 3 === 0) {
        const lx = wx + 3.45;
        const lz = wz + 3.45;
        const pole = new THREE.Mesh(poleGeo, lampMat);
        pole.position.set(lx, 1.58, lz);
        pole.castShadow = true;
        this.roadGroup.add(pole);
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.set(lx, 3.16, lz);
        this.roadGroup.add(bulb);
      }
    }
  }

  private rebuildBuildings(): void {
    const aliveIds = new Set(this.geometry.buildings.map((b) => b.id));
    for (const [id, vis] of this.buildingVisuals) {
      if (!aliveIds.has(id)) {
        this.buildingGroup.remove(vis.root);
        this.buildingVisuals.delete(id);
      }
    }

    for (const b of this.geometry.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
      const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
      const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;

      let vis = this.buildingVisuals.get(b.id);
      if (!vis) {
        const root = new THREE.Group();
        const modelKey = b.defId === 'landmark_cathedral' ? 'cathedral_exterior' : def.modelKey;
        const tmpl = this.templates.get(modelKey);
        if (tmpl) {
          const clone = tmpl.clone(true);
          root.add(clone);
        } else {
          // Safe fallback box if model failed
          const fb = new THREE.Mesh(
            new THREE.BoxGeometry(def.width * 7, 5, def.depth * 7),
            new THREE.MeshStandardNodeMaterial({ color: def.swatchColor, roughness: 0.78 }),
          );
          fb.position.y = 2.5;
          root.add(fb);
        }
        root.position.set(cx, 0, cz);
        root.rotation.y = b.rotation * (Math.PI * 0.5);
        root.scale.setScalar(0.01);
        root.traverse((o) => {
          o.userData = { ...o.userData, buildingId: b.id };
        });
        this.buildingGroup.add(root);
        vis = { instance: b, root, spawnProgress: 0 };
        this.buildingVisuals.set(b.id, vis);
      } else {
        vis.instance = b;
      }

      // Floating status diamond above disconnected or suspended buildings
      const needsAlert = !b.roadConnected || b.businessStatus === 'suspended';
      if (needsAlert && !vis.alertSprite) {
        const diamond = new THREE.Mesh(
          this.alertGeo,
          !b.roadConnected ? this.alertAmberMat : this.alertRedMat,
        );
        const h = b.defId === 'landmark_cathedral' ? 42 : b.defId === 'work_office' ? 24 : b.defId === 'apartment_small' ? 20 : 11;
        diamond.position.set(0, h, 0);
        vis.root.add(diamond);
        vis.alertSprite = diamond;
      } else if (!needsAlert && vis.alertSprite) {
        vis.root.remove(vis.alertSprite);
        vis.alertSprite = undefined;
      } else if (needsAlert && vis.alertSprite) {
        vis.alertSprite.material = !b.roadConnected ? this.alertAmberMat : this.alertRedMat;
      }
    }
  }

  private updateSelectionRing(): void {
    if (this.selectedBuildingId === null) {
      this.selectionRing.visible = false;
      return;
    }
    const vis = this.buildingVisuals.get(this.selectedBuildingId);
    if (!vis) {
      this.selectionRing.visible = false;
      return;
    }
    const def = BUILDING_DEFS[vis.instance.defId];
    const r = Math.max(def.width, def.depth) * MAP_CONFIG.cellSize * 0.62;
    this.selectionRing.position.set(vis.root.position.x, 0.24, vis.root.position.z);
    this.selectionRing.scale.setScalar(r);
    this.selectionRing.visible = true;
  }

  public syncResidents(buf: Float32Array): void {
    const count = Math.floor(buf.length / RESIDENT_SYNC_STRIDE);
    const seen = new Set<number>();

    for (let i = 0; i < count; i++) {
      const o = i * RESIDENT_SYNC_STRIDE;
      const id = buf[o]!;
      const x = buf[o + 1]!;
      const z = buf[o + 2]!;
      const outfit = buf[o + 3]!;
      const actCode = buf[o + 4]!;
      const heading = buf[o + 5]!;
      const hair = buf[o + 7]!;
      seen.add(id);

      let rv = this.residentVisuals.get(id);
      if (!rv) {
        let bodyMat = this.residentBodyMats.get(outfit);
        if (!bodyMat) {
          bodyMat = new THREE.MeshStandardNodeMaterial({ color: outfit, roughness: 0.72 });
          this.residentBodyMats.set(outfit, bodyMat);
        }
        let hairMat = this.residentHairMats.get(hair);
        if (!hairMat) {
          hairMat = new THREE.MeshStandardNodeMaterial({ color: hair, roughness: 0.85 });
          this.residentHairMats.set(hair, hairMat);
        }
        const group = new THREE.Group();
        const bodyMesh = new THREE.Mesh(this.resBodyGeo, bodyMat);
        bodyMesh.position.y = 0.66;
        bodyMesh.castShadow = true;
        const headMesh = new THREE.Mesh(this.resHeadGeo, this.resSkinMat);
        headMesh.position.y = 1.32;
        headMesh.castShadow = true;
        const hairMesh = new THREE.Mesh(this.resHairGeo, hairMat);
        hairMesh.position.y = 1.35;
        const shadowDisc = new THREE.Mesh(
          this.resShadowGeo,
          new THREE.MeshBasicNodeMaterial({
            map: this.contactShadowTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.8,
          }),
        );
        shadowDisc.rotation.x = -Math.PI * 0.5;
        shadowDisc.position.y = 0.19;

        group.add(shadowDisc, bodyMesh, headMesh, hairMesh);
        group.position.set(x, 0, z);
        group.traverse((c) => { c.userData = { residentId: id }; });
        this.residentGroup.add(group);
        rv = {
          id,
          group,
          bodyMesh,
          headMesh,
          hairMesh,
          shadowDisc,
          targetX: x,
          targetZ: z,
          curX: x,
          curZ: z,
          heading,
          targetHeading: heading,
          activityCode: actCode,
          phase: (id * 1.7) % (Math.PI * 2),
        };
        this.residentVisuals.set(id, rv);
      } else {
        rv.targetX = x;
        rv.targetZ = z;
        rv.targetHeading = heading;
        rv.activityCode = actCode;
      }
    }

    for (const [id, rv] of this.residentVisuals) {
      if (!seen.has(id)) {
        this.residentGroup.remove(rv.group);
        this.residentVisuals.delete(id);
      }
    }
  }

  private getRoadLinePreviewCells(x0: number, z0: number, x1: number, z1: number) {
    const raw: Array<{ x: number; z: number }> = [];
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    if (dx >= dz) {
      const sx = x1 >= x0 ? 1 : -1;
      for (let x = x0; x !== x1 + sx; x += sx) raw.push({ x, z: z0 });
      if (z1 !== z0) {
        const sz = z1 > z0 ? 1 : -1;
        for (let z = z0 + sz; z !== z1 + sz; z += sz) raw.push({ x: x1, z });
      }
    } else {
      const sz = z1 >= z0 ? 1 : -1;
      for (let z = z0; z !== z1 + sz; z += sz) raw.push({ x: x0, z });
      if (x1 !== x0) {
        const sx = x1 > x0 ? 1 : -1;
        for (let x = x0 + sx; x !== x1 + sx; x += sx) raw.push({ x, z: z1 });
      }
    }

    const occupied = new Set<number>();
    for (const b of this.geometry.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      for (let ix = 0; ix < w; ix++) for (let iz = 0; iz < d; iz++) occupied.add(cellKey(b.gx + ix, b.gz + iz));
    }

    return raw.map((c) => {
      const k = cellKey(c.x, c.z);
      if (!isInsideGrid(c.x, c.z) || isWaterCell(c.x, c.z) || occupied.has(k)) {
        return { ...c, status: 'blocked' as const };
      }
      if (this.roadSet.has(k)) return { ...c, status: 'exists' as const };
      return { ...c, status: 'new' as const };
    });
  }

  private rebuildPreview(): void {
    while (this.previewGroup.children.length > 0) {
      const c = this.previewGroup.children.pop()!;
      if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose();
    }
    if (!this.hoverCell || this.activeTool.kind === 'select') {
      this.callbacks.onCellHover?.(this.hoverCell?.x ?? null, this.hoverCell?.z ?? null);
      return;
    }

    const { x: gx, z: gz } = this.hoverCell;

    if (this.activeTool.kind === 'demolish') {
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.96, 0.35, MAP_CONFIG.cellSize * 0.96),
        new THREE.MeshBasicNodeMaterial({ color: 0xd94b45, transparent: true, opacity: 0.45, depthWrite: false }),
      );
      pad.position.set(wx, 0.25, wz);
      this.previewGroup.add(pad);
      this.callbacks.onCellHover?.(gx, gz);
      return;
    }

    if (this.activeTool.defId === 'road') {
      const s = this.roadDragStart ?? { x: gx, z: gz };
      const cells = this.getRoadLinePreviewCells(s.x, s.z, gx, gz);
      const newCount = cells.filter((c) => c.status === 'new').length;
      const cost = newCount * BUILDING_DEFS.road.cost;
      for (const c of cells) {
        const [wx, wz] = gridToWorldCenter(c.x, c.z);
        const col =
          c.status === 'blocked' ? 0xd94b45 : c.status === 'exists' ? 0x7b8994 : cost <= this.treasurySnapshot ? 0x2e94bd : 0xd94b45;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.94, 0.32, MAP_CONFIG.cellSize * 0.94),
          new THREE.MeshBasicNodeMaterial({ color: col, transparent: true, opacity: 0.56, depthWrite: false }),
        );
        m.position.set(wx, 0.24, wz);
        this.previewGroup.add(m);
      }
      this.callbacks.onCellHover?.(gx, gz, cost);
      return;
    }

    // Building ghost preview
    const def = BUILDING_DEFS[this.activeTool.defId];
    const rot = this.activeTool.rotation;
    const { w, d } = getFootprintSize(def.width, def.depth, rot);
    const [x0, z0] = gridToWorldCenter(gx, gz);
    const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
    const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;

    const occupied = new Set<number>();
    for (const b of this.geometry.buildings) {
      const bd = BUILDING_DEFS[b.defId];
      const sz = getFootprintSize(bd.width, bd.depth, b.rotation);
      for (let ix = 0; ix < sz.w; ix++) for (let iz = 0; iz < sz.d; iz++) occupied.add(cellKey(b.gx + ix, b.gz + iz));
    }

    let blocked = false;
    let adjConnected = !def.requiresRoad;
    if (def.unlockMilestone > 0 && !this.unlockedMilestones.has(def.unlockMilestone)) blocked = true;
    if (this.treasurySnapshot < def.cost) blocked = true;

    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < d; iz++) {
        const cxCell = gx + ix;
        const czCell = gz + iz;
        const k = cellKey(cxCell, czCell);
        if (!isInsideGrid(cxCell, czCell) || isWaterCell(cxCell, czCell) || this.roadSet.has(k) || occupied.has(k)) {
          blocked = true;
        }
      }
    }
    if (def.requiresRoad) {
      for (let ix = 0; ix < w; ix++) {
        if (this.connectedRoadSet.has(cellKey(gx + ix, gz - 1)) || this.connectedRoadSet.has(cellKey(gx + ix, gz + d))) adjConnected = true;
      }
      for (let iz = 0; iz < d; iz++) {
        if (this.connectedRoadSet.has(cellKey(gx - 1, gz + iz)) || this.connectedRoadSet.has(cellKey(gx + w, gz + iz))) adjConnected = true;
      }
    }

    const baseColor = blocked ? 0xd94b45 : !adjConnected ? 0xe39b2e : 0x2c9e82;
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(w * MAP_CONFIG.cellSize * 0.96, 0.34, d * MAP_CONFIG.cellSize * 0.96),
      new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.44, depthWrite: false }),
    );
    pad.position.set(cx, 0.20, cz);
    this.previewGroup.add(pad);

    const modelKey = def.id === 'landmark_cathedral' ? 'cathedral_exterior' : def.modelKey;
    const tmpl = this.templates.get(modelKey);
    if (tmpl) {
      const ghost = tmpl.clone(true);
      const gm = new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.55, depthWrite: false });
      ghost.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = gm;
          m.castShadow = false;
        }
      });
      ghost.position.set(cx, 0.08, cz);
      ghost.rotation.y = rot * (Math.PI * 0.5);
      this.previewGroup.add(ghost);
    }
    this.callbacks.onCellHover?.(gx, gz, def.cost, !blocked && !adjConnected ? '未连通街道' : undefined);
  }

  private updatePointerNDC(ev: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastGround(): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hit = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, hit) ? hit : null;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    const sig = this.eventAbort.signal;

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize, { signal: sig });

    dom.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: sig });

    dom.addEventListener('pointerdown', (e) => {
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      if (e.button === 2) {
        this.isRotating = true;
      } else if (e.button === 1) {
        this.isPanningDrag = true;
      } else if (e.button === 0 && this.activeTool.kind === 'build' && this.activeTool.defId === 'road') {
        this.updatePointerNDC(e);
        const pt = this.raycastGround();
        if (pt) {
          const g = worldToGrid(pt.x, pt.z);
          if (isInsideGrid(g.x, g.z)) {
            this.roadDragStart = g;
            this.hoverCell = g;
            this.rebuildPreview();
          }
        }
      }
    }, { signal: sig });

    dom.addEventListener('pointermove', (e) => {
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };

      if (this.isRotating) {
        this.camYawDesired -= dx * 0.0065;
        this.camPitchDesired = Math.max(0.32, Math.min(1.26, this.camPitchDesired + dy * 0.0055));
        return;
      }
      if (this.isPanningDrag) {
        this.followResidentId = null;
        const speed = this.camDistance * 0.0014;
        const cos = Math.cos(this.camYaw);
        const sin = Math.sin(this.camYaw);
        this.camTargetDesired.x -= (dx * cos - dy * sin) * speed;
        this.camTargetDesired.z -= (dx * sin + dy * cos) * speed;
        this.clampTarget();
        return;
      }

      this.updatePointerNDC(e);
      const pt = this.raycastGround();
      if (pt) {
        const g = worldToGrid(pt.x, pt.z);
        if (isInsideGrid(g.x, g.z)) {
          if (!this.hoverCell || this.hoverCell.x !== g.x || this.hoverCell.z !== g.z) {
            this.hoverCell = g;
            this.rebuildPreview();
          }
        } else if (this.hoverCell) {
          this.hoverCell = null;
          this.rebuildPreview();
        }
      }
    }, { signal: sig });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) { this.isRotating = false; return; }
      if (e.button === 1) { this.isPanningDrag = false; return; }
      if (e.button !== 0) return;

      // Ignore clicks/releases that land on HTML UI buttons instead of the 3D canvas!
      if (e.target !== dom) {
        this.roadDragStart = null;
        return;
      }

      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (this.activeTool.kind === 'build' && this.activeTool.defId === 'road' && this.roadDragStart) {
        const end = this.hoverCell ?? this.roadDragStart;
        this.callbacks.onPlaceRoadLine?.(this.roadDragStart.x, this.roadDragStart.z, end.x, end.z);
        this.roadDragStart = null;
        this.rebuildPreview();
        return;
      }

      if (moved > 8 || this.titleOrbit) return;
      this.updatePointerNDC(e);
      const pt = this.raycastGround();
      if (pt) {
        const g = worldToGrid(pt.x, pt.z);
        if (isInsideGrid(g.x, g.z)) this.hoverCell = g;
      }

      if (this.activeTool.kind === 'demolish' && this.hoverCell) {
        this.callbacks.onDemolish?.(this.hoverCell.x, this.hoverCell.z);
        return;
      }
      if (this.activeTool.kind === 'build' && this.activeTool.defId !== 'road' && this.hoverCell) {
        this.callbacks.onPlaceBuilding?.(this.activeTool.defId, this.hoverCell.x, this.hoverCell.z, this.activeTool.rotation);
        return;
      }

      // Select resident or building!
      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const resHits = this.raycaster.intersectObjects(this.residentGroup.children, true);
      const visResHit = resHits.find((h) => h.object.parent?.visible && h.object.userData.residentId !== undefined);
      if (visResHit) {
        this.callbacks.onSelectResident?.(visResHit.object.userData.residentId as number);
        return;
      }
      const bHits = this.raycaster.intersectObjects(this.buildingGroup.children, true);
      const bHit = bHits.find((h) => h.object.userData.buildingId !== undefined);
      if (bHit) {
        this.callbacks.onSelectBuilding?.(bHit.object.userData.buildingId as number);
        return;
      }
      this.callbacks.onSelectBuilding?.(null);
      this.callbacks.onSelectResident?.(null);
    }, { signal: sig });

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camDistanceDesired = Math.max(24, Math.min(265, this.camDistanceDesired * (e.deltaY > 0 ? 1.12 : 0.89)));
      },
      { passive: false, signal: sig },
    );

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
    }, { signal: sig });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    }, { signal: sig });
  }

  private clampTarget(): void {
    this.camTargetDesired.x = Math.max(-210, Math.min(185, this.camTargetDesired.x));
    this.camTargetDesired.z = Math.max(-210, Math.min(210, this.camTargetDesired.z));
  }

  private applyCameraImmediate(): void {
    this.camTarget.copy(this.camTargetDesired);
    this.camDistance = this.camDistanceDesired;
    this.camYaw = this.camYawDesired;
    this.camPitch = this.camPitchDesired;
    const hDist = Math.cos(this.camPitch) * this.camDistance;
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * hDist,
      Math.sin(this.camPitch) * this.camDistance,
      this.camTarget.z + Math.cos(this.camYaw) * hDist,
    );
    this.camera.lookAt(this.camTarget);
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    // 1. Camera input / gentle title screen panorama framing starter road, valley & Azure River!
    if (this.titleOrbit) {
      this.camYawDesired = -0.52 + Math.sin(this.elapsedSec * 0.14) * 0.14;
      this.camTargetDesired.set(-72, 0, -4);
      this.camDistanceDesired = 122;
      this.camPitchDesired = 0.50;
    } else {
      const moveSpeed = (this.keys.has('ShiftLeft') ? 1.85 : 1.0) * this.camDistance * 0.92;
      let fx = 0;
      let fz = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
      if (fx !== 0 || fz !== 0) {
        this.followResidentId = null;
        const len = Math.hypot(fx, fz);
        fx /= len;
        fz /= len;
        const cos = Math.cos(this.camYaw);
        const sin = Math.sin(this.camYaw);
        this.camTargetDesired.x += (fx * cos + fz * sin) * moveSpeed * dt;
        this.camTargetDesired.z += (-fx * sin + fz * cos) * moveSpeed * dt;
        this.clampTarget();
      }
      if (this.keys.has('KeyQ')) this.camYawDesired -= dt * 1.45;
      if (this.keys.has('KeyE')) this.camYawDesired += dt * 1.45;
    }

    // Smooth camera follow resident
    if (this.followResidentId !== null) {
      const rv = this.residentVisuals.get(this.followResidentId);
      if (rv) {
        this.camTargetDesired.set(rv.curX, 0, rv.curZ);
        this.camDistanceDesired = Math.min(this.camDistanceDesired, 42);
      }
    }

    // Damped inertial camera interpolation
    const damp = 1 - Math.exp(-dt * 9.5);
    this.camTarget.lerp(this.camTargetDesired, damp);
    this.camDistance += (this.camDistanceDesired - this.camDistance) * damp;
    this.camYaw += (this.camYawDesired - this.camYaw) * damp;
    this.camPitch += (this.camPitchDesired - this.camPitch) * damp;

    const hDist = Math.cos(this.camPitch) * this.camDistance;
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * hDist,
      Math.sin(this.camPitch) * this.camDistance,
      this.camTarget.z + Math.cos(this.camYaw) * hDist,
    );
    this.camera.lookAt(this.camTarget);

    // 2. Starter road beacon animation (only shown while player hasn't extended the starter road yet!)
    if (this.starterBeacon) {
      const showBeacon = !this.titleOrbit && this.connectedRoadSet.size <= MAP_CONFIG.starterRoadEndX + 2;
      this.starterBeacon.visible = showBeacon;
      if (showBeacon) {
        const ring = this.starterBeacon.children[0]!;
        const pin = this.starterBeacon.children[1]!;
        const pulse = 1 + Math.sin(this.elapsedSec * 3.4) * 0.18;
        ring.scale.set(pulse, pulse, 1);
        pin.position.y = 5.4 + Math.sin(this.elapsedSec * 3.0) * 0.8;
        pin.rotation.y += dt * 2.0;
      }
    }

    // 3. Building pop-in spring & floating warning diamond pulse
    for (const vis of this.buildingVisuals.values()) {
      if (vis.spawnProgress < 1) {
        vis.spawnProgress = Math.min(1, vis.spawnProgress + dt * 4.5);
        const s = 1 - Math.pow(1 - vis.spawnProgress, 3);
        const bounce = s < 0.85 ? s / 0.85 * 1.05 : 1.05 - ((s - 0.85) / 0.15) * 0.05;
        vis.root.scale.set(bounce, Math.max(0.01, bounce), bounce);
      }
      if (vis.alertSprite) {
        vis.alertSprite.rotation.y += dt * 1.8;
        vis.alertSprite.position.y += Math.sin(this.elapsedSec * 3.5) * 0.015;
      }
    }

    // 3. Smooth resident interpolation & lively walk bob
    const resLerp = 1 - Math.exp(-dt * 7.5);
    for (const rv of this.residentVisuals.values()) {
      rv.curX += (rv.targetX - rv.curX) * resLerp;
      rv.curZ += (rv.targetZ - rv.curZ) * resLerp;
      let dYaw = rv.targetHeading - rv.heading;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      rv.heading += dYaw * Math.min(1, dt * 8);

      const walking = rv.activityCode === 1 || rv.activityCode === 3 || rv.activityCode === 5 || rv.activityCode === 7;
      const outdoorIdle = rv.activityCode === 6; // leisure in park/plaza/cathedral
      rv.group.visible = walking || outdoorIdle || this.followResidentId === rv.id;
      if (!rv.group.visible) continue;

      const bob = walking ? Math.abs(Math.sin(this.elapsedSec * 9.5 + rv.phase)) * 0.14 : Math.sin(this.elapsedSec * 2.2 + rv.phase) * 0.03;
      rv.group.position.set(rv.curX, 0.16, rv.curZ);
      rv.group.rotation.y = rv.heading;
      rv.bodyMesh.position.y = 0.66 + bob;
      rv.headMesh.position.y = 1.32 + bob;
      rv.hairMesh.position.y = 1.35 + bob;
      rv.bodyMesh.rotation.z = walking ? Math.sin(this.elapsedSec * 9.5 + rv.phase) * 0.08 : 0;
    }

    // 4. Render frame
    this.renderer.render(this.scene, this.camera);

    // 5. Perf telemetry (~2 Hz)
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (nowMs - this.lastPerfReport > 500 && this.fpsAccum > 0) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      const info = this.renderer.info;
      this.callbacks.onPerfUpdate?.({
        backend: this.activeBackend,
        fps,
        frameMs: Math.round((this.fpsAccum / this.fpsFrames) * 10000) / 10,
        drawCalls: info.render?.calls ?? 0,
        triangles: info.render?.triangles ?? 0,
        rendererLabel: this.rendererLabel,
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.lastPerfReport = nowMs;
    }
  };

  public dispose(): void {
    this.disposed = true;
    this.eventAbort.abort();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
