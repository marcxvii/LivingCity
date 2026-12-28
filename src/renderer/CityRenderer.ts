import { meadow, Showers, type Weather } from './Meadow';
import { landmarks } from './Landmarks';
import { selectRoadTextureAndRot } from './roadTile';
import { barren, type Landscape } from '../world/mapConfig';
import { atCounter, type CafeCommand, type CafeSeat } from '../simulation/cafe';
import { getBuildingCenterAndYaw } from '../features/firstPerson/houseWalkGeometry';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRIDGE_Z, riverbankScenery, valleyGeometry, waterSurface } from './Riverbank';
import { bindHomeWindows } from './homeWindows';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BUILDING_DEFS, type BuildingDefId } from '../content/buildings';
import { StreetResidents } from './StreetResidents';
import { FrameTimingTracker } from './frameTiming';
import type { BuildingInstance, GameMode } from '../simulation/types';
import {
  getFootprintSize,
  getRiverCenterX,
  getRiverHalfWidth,
  getTerrainHeight,
  gridToWorldCenter,
  isInsideGrid,
  isScenicGroveAllowed,
  isTerrainBlocked,
  MAP_CONFIG,
  worldToGrid,
} from '../world/mapConfig';
import { planAutoRoad, type BuildingFootprintInput, type RoadSource } from '../world/autoRoad';
import { cellKey, getRoadBitmask, keyToCell } from '../world/roadNetwork';
import type { ActiveTool, PerfStats, WalkHousePrompt } from '../game/useGameStore';
import type { WorldGeometrySnapshot } from '../workers/protocol';
import {
  CathedralInteriorScene,
  type CathedralInteractionState,
} from '../features/cathedral/CathedralInteriorScene';
import { SISTER_SERENE_DIALOGUE } from '../features/cathedral/cathedralConstants';
import { CityWalkPhysics } from '../features/firstPerson/CityWalkPhysics';
import {
  resolveWalkElevationAt,
  findWalkableHouseNear,
  getHouseDoorInfo,
  getWalkableHouseDesign,
  houseLocalToWorld,
  isLocalPointInsideHouse,
  isWalkableHouse,
  resolveSafeHouseLocalPoint,
  worldToHouseLocal,
  type HouseDoorInfo,
} from '../features/firstPerson/houseWalkGeometry';
import {
  createDaylightSkyMaterial,
  createRiverWaterMaterial,
  createTerrainMaterial,
  type SkyUniforms,
  type TerrainUniforms,
} from './shaders';
import {
  SEASON_DEFS,
  type SeasonId,
} from '../content/seasonsAndCivic';
import type { ActiveFestivalState } from '../simulation/types';
import { buildMajorProjectMesh, isMajorProjectDef } from './LandmarkMeshBuilder';
import {
  buildFestivalVenueDecor,
  SeasonalAtmosphere,
  type FestivalVenueDecorHandle,
} from './SeasonVisuals';
import { createAllRoadTextures, createContactShadowTexture, type AllRoadTextures, type RoadShapeKey } from './textures';
import { buildLandscapeMesh, isProceduralLandscapeDef } from './LandscapeMeshBuilder';
import { buildLodgingMesh, disposeLodgingGroup, isLodgingDef } from './LodgingMeshBuilder';
import { lodging } from '../simulation/travelers';
import {
  buildCommercialPatioAddon,
  buildMixedShophouseMesh,
  computePatioSeatsWorld,
  type PatioSeatPose,
} from './CommercialMeshBuilder';
import { isCommercialCustomizable, type CommercialDesign } from '../content/commercial';
import { RESIDENT_SYNC_STRIDE } from '../simulation/cityEngine';
import {
  classifyRoadCells,
  isCommercialDef,
  isWaterfrontRoadCell,
  planCurveRoadCells,
  planFreehandRoadCells,
  resolveAllRoadStyles,
  sampleCurveWorldPoints,
  suggestCurveControlPoint,
  type GridCell,
  type RoadDrawMode,
  type RoadStyleId,
  type RoadStyleSelection,
} from '../world/roadStyles';
import {
  buildHouseMesh,
  resolveHouseLocalCollision,
  type BuiltHouseHandle,
  type RoofDisplayMode,
} from './HouseMeshBuilder';
import { createDefaultCustomHouseDesign, makeHouseItemId } from '../house/housePresets';
import { getUpperFloorElevationM } from '../house/houseLevels';
import {
  DEFAULT_DECOR_BRUSH,
  FirstPersonDecorController,
  type DecorActionOutcome,
  type DecorBrushState,
  type DecorHitTarget,
  type DecorRaycastContext,
} from './firstPersonDecor';
import { HOUSE_LIMITS, type HouseDesign } from '../house/houseTypes';
import { nearestTarget } from '../simulation/homeActions';
import type { HomeCommand, HomeView } from '../simulation/homeVisit';
import { getOpeningWorldPos } from '../house/houseValidation';

export type ViewMode = 'city' | 'first_person_city' | 'cathedral_interior' | 'house_editor';
export type HouseEditorCameraMode = 'iso' | 'plan' | 'eye';

export interface FirstPersonDecorCallbacks {
  onAimUpdate?: (
    hit: DecorHitTarget,
    preview: { valid: boolean; reason?: string } | null,
  ) => void;
  onDesignMutated?: (
    nextDesign: HouseDesign,
    toast?: string,
    nextBrush?: Partial<DecorBrushState>,
  ) => void;
  onPickOrBrushUpdate?: (nextBrush: Partial<DecorBrushState>, toast?: string) => void;
}
export type LightingMode = 'auto' | 'day' | 'dusk' | 'night';

export interface RendererCallbacks {
  onCellHover?: (
    gx: number | null,
    gz: number | null,
    previewCost?: number,
    warning?: string,
    autoMeta?: { autoAdded?: number; autoRemoved?: number; autoKept?: number; autoBlocked?: boolean },
  ) => void;
  onPlaceBuilding?: (
    defId: BuildingDefId,
    gx: number,
    gz: number,
    rotation: number,
    yawDeg?: number,
    meta?: {
      customDesign?: HouseDesign;
      sourceBlueprintId?: string;
      sourceBlueprintName?: string;
      commercialDesign?: CommercialDesign;
      sourceCommercialBlueprintId?: string;
      sourceCommercialBlueprintName?: string;
    },
  ) => void;
  onMoveBuilding?: (buildingId: number, gx: number, gz: number, rotation: number, yawDeg?: number) => void;
  onToggleRoadLock?: (gx: number, gz: number) => void;
  onCancelTool?: () => void;
  onPlaceRoadLine?: (x0: number, z0: number, x1: number, z1: number, styleSelection?: RoadStyleSelection) => void;
  onPlaceRoadCells?: (cells: GridCell[], styleSelection?: RoadStyleSelection) => void;
  onSetRoadStyle?: (cells: GridCell[], styleSelection: RoadStyleSelection) => void;
  onDemolish?: (gx: number, gz: number) => void;
  onSelectBuilding?: (id: number | null) => void;
  onSelectResident?: (id: number | null) => void;
  onPerfUpdate?: (perf: PerfStats) => void;
  onCathedralState?: (state: CathedralInteractionState | null) => void;
  onDialogueChange?: (node: { speaker: string; text: string; replies: Array<{ label: string; next?: number }> } | null) => void;
  onNearCityCathedral?: (near: boolean) => void;
  onCafe?: (command: CafeCommand) => void;
  onHomeAction?: (command: HomeCommand) => void;
  onWalkHousePrompt?: (prompt: WalkHousePrompt | null) => void;
}

interface BuildingVisual {
  windows?: ReturnType<typeof bindHomeWindows>;
  instance: BuildingInstance;
  root: THREE.Group;
  spawnProgress: number;
  alertSprite?: THREE.Mesh;
  upgradeCrown?: THREE.Mesh;
  heritagePlaque?: THREE.Group;
  houseHandle?: BuiltHouseHandle;
  houseDesignKey?: string;
  patioAddon?: THREE.Group;
  commercialKey?: string;
}

interface CommuterCar {
  mesh: THREE.Group;
  a: { x: number; z: number };
  b: { x: number; z: number };
  t: number;
  speed: number;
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

function needsThreshold(a: RoadStyleId, b?: RoadStyleId) {
  return b && a !== b && ![a, b].every(s => s === 'avenue' || s === 'modern');
}

const ALL_MODEL_KEYS = [
  'house_detached',
  'house_townhouse',
  'apartment_small',
  'house_luxury',
  'apartment_highrise',
  'shop_convenience',
  'shop_cafe',
  'shop_bookstore',
  'shop_restaurant',
  'shop_supermarket',
  'work_workshop',
  'work_service',
  'work_office',
  'work_tech',
  'park_small',
  'plaza_fountain',
  'civic_school',
  'civic_library',
  'civic_hospital',
  'civic_sports',
  'transit_stop',
  'decor_tree',
  'tree_olive',
  'tree_blossom',
  'tree_gold',
  'cathedral_exterior',
] as const;

export class CityRenderer {
  private container: HTMLElement;
  private callbacks: RendererCallbacks;
  private renderer!: THREE.WebGPURenderer;
  private scene = new THREE.Scene();
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private skyUniforms!: SkyUniforms;
  private terrainUniforms!: TerrainUniforms;
  private ground!: THREE.Mesh;
  private water!: THREE.Mesh;
  private banks = new THREE.Group();
  private footbridge = new THREE.Group();
  private landscape: Landscape = 'valley';
  private sites?: ReturnType<typeof landmarks>;
  private field?: ReturnType<typeof meadow>;
  private groves: THREE.InstancedMesh[] = [];
  private showers = new Showers();
  weather: Weather = 'auto';
  day = 1;

  private get skyWeather() {
    if (this.weather !== 'auto') return this.weather;
    if (this.day % 3 === 2 && this.simHour >= 12 && this.simHour < 16 && this.activeSeason !== 'winter') return 'rain';
    return this.day % 2 === 0 && this.simHour < 8 ? 'mist' : 'clear';
  }

  private seasonalAtmosphere = new SeasonalAtmosphere();
  private activeSeason: SeasonId = 'spring';
  private hillsideWoodsMesh: THREE.InstancedMesh | null = null;
  private hillsideBaseColors: THREE.Color[] = [];
  private groveTintMats: Array<{ key: string; mat: THREE.MeshStandardNodeMaterial; baseColor: THREE.Color }> = [];
  private activeFestivalState: ActiveFestivalState | null = null;
  private festivalDecorHandle: FestivalVenueDecorHandle | null = null;
  private festivalDecorKey = '';
  private windowMats: Array<{ mat: { emissiveIntensity: number }; day: number; dusk: number; night: number }> = [];
  private lampBulbMat = new THREE.MeshBasicNodeMaterial({ color: 0xfff0c8 });

  private templates = new Map<string, THREE.Object3D>();
  private roadTextures!: AllRoadTextures;
  private contactShadowTex!: THREE.CanvasTexture;

  private roadGroup = new THREE.Group();
  private buildingGroup = new THREE.Group();
  private residentGroup!: StreetResidents;
  private carGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private gridOverlay!: THREE.LineSegments;
  private selectionRing!: THREE.Mesh;
  private starterBeacon!: THREE.Group;
  private eventAbort = new AbortController();

  // Shared geometries & materials
  private alertGeo = new THREE.OctahedronGeometry(0.95, 0);
  private alertRedMat = new THREE.MeshBasicNodeMaterial({ color: 0xd94b45 });
  private alertAmberMat = new THREE.MeshBasicNodeMaterial({ color: 0xe39b2e });
  private crownMat = new THREE.MeshStandardNodeMaterial({ color: 0xe6bc5c, roughness: 0.35, metalness: 0.6 });
  // State mirrors
  private geometry: WorldGeometrySnapshot = {
    version: 0,
    roads: [],
    connectedRoads: [],
    roadSources: {},
    lockedRoads: [],
    roadStyles: {},
    buildings: [],
  };
  private roadSet = new Set<number>();
  private connectedRoadSet = new Set<number>();
  private roadSourceMap = new Map<number, RoadSource>();
  private roadStyleMap = new Map<number, RoadStyleId>();
  private lockedRoadSet = new Set<number>();
  private autoRoadEnabled = true;
  private roadDrawMode: RoadDrawMode = 'line';
  private roadStyleSelection: RoadStyleSelection = 'auto';
  private curveStart: GridCell | null = null;
  private curveControl: GridCell | null = null;
  private curveFlip = 1;
  private freehandTrail: GridCell[] = [];
  private stylePaintTrail: GridCell[] = [];
  private stylePaintSeen = new Set<number>();
  private buildingVisuals = new Map<number, BuildingVisual>();

  private cars: CommuterCar[] = [];
  private populationCount = 0;
  private simHour = 9.5;
  private lightingMode: LightingMode = 'auto';
  private selectedBuildingId: number | null = null;
  private followResidentId: number | null = null;
  private activeTool: ActiveTool = { kind: 'select' };
  private titleOrbit = true;
  private treasurySnapshot = 3800;
  private unlockedMilestones = new Set<number>();
  private gameMode: GameMode = 'life_economy';

  // View modes & First-Person / Cathedral state
  private viewMode: ViewMode = 'city';
  private cityWalkPhysics = new CityWalkPhysics();
  private cathedralScene: CathedralInteriorScene | null = null;
  private ignoreFirstMove = true;
  private fpYaw = 0;
  private fpPitch = 0;
  private fpPos = new THREE.Vector3(-72, 1.9, -4);
  private cathSeated = false;
  private cathSavedPos = new THREE.Vector3();
  private cathTalking = false;
  private isFPLooking = false;
  private lastCathHudPush = 0;
  private activeWalkHouseId: number | null = null;
  private activeWalkHouseDoor: HouseDoorInfo | null = null;
  private walkHousePrompt: WalkHousePrompt | null = null;
  private doorOpenProgress = new Map<number, number>();
  private lastPromptKey = '';
  private homeView: HomeView | null = null;
  private homeCommand?: HomeCommand;
  private controlKey = '';

  // House editor live preview state (shares exact world coordinates & lighting with the city!)
  private editorBuildingId: number | null = null;
  private editorDesign: HouseDesign | null = null;
  private editorYawDeg = 0;
  private editorCameraMode: HouseEditorCameraMode = 'iso';
  private editorRoofMode: RoofDisplayMode = 'hide';
  private editorHandle: BuiltHouseHandle | null = null;
  private editorAnchorWorld = new THREE.Vector3();
  private editorLocalPos = new THREE.Vector2(0, 0);
  private editorSavedPose: { targetX: number; targetZ: number; distance: number; yaw: number; pitch: number } | null = null;
  private editorOrbitYaw = 0.55;
  private editorOrbitPitch = 0.62;
  private editorOrbitDist = 15.5;
  private editorCustomPreviewTemplate: THREE.Group | null = null;
  private bpPreviewKey = '';
  private bpPreviewHandle: BuiltHouseHandle | null = null;
  // First-person immersive decor (`02-21`)
  private fpDecor: FirstPersonDecorController | null = null;
  private decorBrush: DecorBrushState = { ...DEFAULT_DECOR_BRUSH };
  private decorCallbacks: FirstPersonDecorCallbacks = {};
  private lastDecorAimKey = '';
  private fpEyePointerStart: { x: number; y: number } | null = null;

  // Interaction state
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private pointerNDC = new THREE.Vector2();
  private hoverCell: { x: number; z: number } | null = null;
  private roadDragStart: { x: number; z: number } | null = null;
  private isRotating = false;
  private rightDownPos = { x: 0, y: 0 };
  private leftDown = false;
  private leftRotated = false;
  private edgeX = 0;
  private edgeZ = 0;
  private overCanvas = false;
  private lastPointerType = 'mouse';
  private static readonly EDGE_BAND_PX = 32;
  private static readonly VIEWPORT_EXIT_TOL_PX = 4;
  private isPanningDrag = false;
  private lastPointer = { x: 0, y: 0 };
  private pointerDownPos = { x: 0, y: 0 };
  private keys = new Set<string>();

  // Camera rig (damped spherical orbit)
  private camTarget = new THREE.Vector3(-72, 0, -4);
  private camTargetDesired = new THREE.Vector3(-72, 0, -4);
  private camDistance = 122;
  private camDistanceDesired = 122;
  private camYaw = -0.52;
  private camYawDesired = -0.52;
  private camPitch = 0.50;
  private camPitchDesired = 0.50;

  // Perf & lifecycle
  private rafId: number | null = null;
  private disposed = false;
  private hasLastFrame = false;
  private lastFrameMs = performance.now();
  private elapsedSec = 0;
  private frameTiming = new FrameTimingTracker(360);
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
    onProgress?.('正在初始化 WebGPU 渲染管线…', 15);
    this.renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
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
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    const aspect = (this.container.clientWidth || window.innerWidth) / Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.25, 1600);

    const sky = createDaylightSkyMaterial();
    this.skyUniforms = sky.uniforms;
    this.scene.background = new THREE.Color(0x8ec4ea);
    this.scene.fog = new THREE.FogExp2(0xd6e6f0, 0.00105);
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(1050, 32, 20), sky.mat));

    this.setupLighting();
    this.roadTextures = createAllRoadTextures();
    this.contactShadowTex = createContactShadowTexture();
    this.residentGroup = new StreetResidents(this.contactShadowTex);

    onProgress?.('正在生成晴岚河谷与自然地貌…', 35);
    this.buildTerrainAndRiver();
    this.buildSubtleGridOverlay();
    this.buildSelectionRing();
    this.buildStarterBeacon();

    this.scene.add(this.roadGroup, this.buildingGroup, this.residentGroup, this.carGroup, this.previewGroup, this.seasonalAtmosphere.group);

    onProgress?.('正在加载全部 24 种建筑与圣光大教堂模型…', 58);
    await this.loadModels();

    onProgress?.('正在种植河谷林木与石拱桥…', 86);
    this.buildScenicGroves();
    this.buildRiverFootbridge();

    this.bindEvents();
    this.applyCameraImmediate();
    onProgress?.('晴岚湾准备就绪', 100);

    this.hasLastFrame = false;
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0xd6ecff, 0xffd6a6, 0.58);
    this.scene.add(this.hemiLight);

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
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.shadow.radius = 2.6;
    this.sunLight.shadow.autoUpdate = false;
    this.sunLight.shadow.needsUpdate = true;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x88b8e8, 0.42);
    this.rimLight.position.set(140, 88, -145);
    this.scene.add(this.rimLight);
  }

  private applyDayNightLighting(): void {
    const h =
      this.lightingMode === 'day'
        ? 11.5
        : this.lightingMode === 'dusk'
          ? 18.2
          : this.lightingMode === 'night'
            ? 22.8
            : this.simHour;

    // 0 = midnight, 1 = bright noon
    const daylight = Math.pow(Math.max(0, Math.sin(((h - 5.5) / 13.5) * Math.PI)), 0.48);
    const wet = this.skyWeather === 'rain';
    const mist = this.skyWeather === 'mist';
    const duskFactor = Math.max(0, 1 - Math.abs(h - 18.0) / 2.2) + Math.max(0, 1 - Math.abs(h - 6.2) / 1.8);
    const dusk = Math.min(1, duskFactor);
    const night = Math.max(0, Math.min(1, 1 - daylight * 1.4));

    const sp = SEASON_DEFS[this.activeSeason].palette;
    const zDay = new THREE.Color(sp.zenith[0], sp.zenith[1], sp.zenith[2]);
    const zNight = new THREE.Color(0.03, 0.06, 0.16);
    const zDusk = new THREE.Color(0.18, 0.24, 0.46);
    const mDay = new THREE.Color(sp.midSky[0] * 0.48, sp.midSky[1] * 0.87, sp.midSky[2]);
    const mNight = new THREE.Color(0.07, 0.13, 0.28);
    const hDay = new THREE.Color(sp.horizon[0], sp.horizon[1], sp.horizon[2]);
    const hDusk = new THREE.Color(0.96, 0.64, 0.46);
    const hNight = new THREE.Color(0.14, 0.20, 0.34);

    this.skyUniforms.zenith.value.copy(zNight).lerp(zDay, daylight).lerp(zDusk, dusk * 0.65);
    this.skyUniforms.midSky.value.copy(mNight).lerp(mDay, daylight).lerp(hDusk, dusk * 0.35);
    this.skyUniforms.horizon.value.copy(hNight).lerp(hDay, daylight).lerp(hDusk, dusk * 0.82);
    this.skyUniforms.cloudColor.value.setRGB(0.22, 0.27, 0.40).lerp(new THREE.Color(0.98, 0.97, 0.94), daylight).lerp(new THREE.Color(1.0, 0.78, 0.64), dusk * 0.5);
    this.skyUniforms.sunStrength.value = 0.15 + daylight * 0.75 + dusk * 0.35;

    const ang = ((h - 6) / 12) * Math.PI;
    const sy = Math.max(0.12, Math.sin(ang));
    this.skyUniforms.sunDir.value.set(-Math.cos(ang), sy, 0.52).normalize();

    (this.scene.fog as THREE.FogExp2).color.copy(this.skyUniforms.horizon.value);
    (this.scene.background as THREE.Color).copy(this.skyUniforms.midSky.value);

    (this.scene.fog as THREE.FogExp2).density = mist ? 0.0038 : wet ? 0.00225 : 0.00105;
    if (wet || mist) {
      this.skyUniforms.zenith.value.lerp(this.skyUniforms.horizon.value, wet ? 0.86 : 0.46);
      this.skyUniforms.midSky.value.lerp(this.skyUniforms.horizon.value, 0.65);
      this.skyUniforms.sunStrength.value *= 0.24;
    }
    this.sunLight.intensity = 0.36 + daylight * (wet ? 1.12 : mist ? 2.2 : 3.12) + dusk * 0.42;
    this.sunLight.color.setHex(0x6f91d8).lerp(new THREE.Color(sp.sunColor), Math.max(daylight, dusk * 0.8)).lerp(new THREE.Color(0xff9b54), dusk * 0.72);
    this.hemiLight.intensity = 0.24 + daylight * (wet ? 1.52 : 1.14);
    this.rimLight.intensity = 0.26 + daylight * 0.36 + night * 0.22;
    this.renderer.toneMappingExposure = this.viewMode === 'cathedral_interior' ? 1.0 : 0.88 + daylight * 0.21 + night * 0.10;

    if (this.terrainUniforms) {
      this.terrainUniforms.seasonTint.value.setRGB(sp.terrainTint[0], sp.terrainTint[1], sp.terrainTint[2]);
      this.terrainUniforms.snowCoverage.value = sp.snowCoverage;
    }

    // Warm subtle window glow & streetlamp tint at dusk/night (no blinding blown-out white slabs!)
    for (const vis of this.buildingVisuals.values()) {
      if (vis.windows) vis.windows.strength.value = 0.12 * daylight + 0.55 * dusk + 0.92 * night;
    }
    for (const w of this.windowMats) {
      w.mat.emissiveIntensity = w.day * daylight + w.dusk * dusk + w.night * night;
    }
    this.lampBulbMat.color.setHex(night > 0.35 || dusk > 0.35 ? 0xffe092 : 0xfff4d8);
  }

  public setVisualSeason(season: SeasonId): void {
    if (this.activeSeason === season) return;
    this.activeSeason = season;
    this.seasonalAtmosphere.setSeason(season);
    this.applySeasonFoliage(season);
    this.applyDayNightLighting();
  }

  private applySeasonFoliage(season: SeasonId): void {
    const sp = SEASON_DEFS[season].palette;
    if (this.hillsideWoodsMesh && this.hillsideBaseColors.length > 0) {
      const tint = new THREE.Color(sp.hillTint[0], sp.hillTint[1], sp.hillTint[2]);
      const c = new THREE.Color();
      for (let i = 0; i < this.hillsideBaseColors.length; i++) {
        c.copy(this.hillsideBaseColors[i]!).multiply(tint);
        if (sp.snowCoverage > 0) c.lerp(new THREE.Color(0xeef4fa), sp.snowCoverage * 0.42);
        this.hillsideWoodsMesh.setColorAt(i, c);
      }
      if (this.hillsideWoodsMesh.instanceColor) this.hillsideWoodsMesh.instanceColor.needsUpdate = true;
    }
    for (const entry of this.groveTintMats) {
      const targetHex =
        entry.key === 'tree_blossom'
          ? sp.foliageBlossom
          : entry.key === 'tree_gold'
            ? sp.foliageGold
            : sp.foliageOlive;
      entry.mat.color.copy(new THREE.Color(targetHex));
      if (sp.snowCoverage > 0) {
        entry.mat.color.lerp(new THREE.Color(0xf0f5fa), sp.snowCoverage * 0.28);
      }
    }
  }

  public setActiveFestival(festival: ActiveFestivalState | null): void {
    this.activeFestivalState = festival;
    this.syncFestivalDecor();
  }

  private syncFestivalDecor(): void {
    const fest = this.activeFestivalState;
    const key = fest ? `${fest.id}_${fest.kind}_${fest.venueBuildingId}` : '';
    if (key === this.festivalDecorKey) return;
    this.festivalDecorKey = key;
    if (this.festivalDecorHandle) {
      this.festivalDecorHandle.group.parent?.remove(this.festivalDecorHandle.group);
      this.festivalDecorHandle.dispose();
      this.festivalDecorHandle = null;
    }
    if (!fest) return;
    const venue = this.geometry.buildings.find((b) => b.id === fest.venueBuildingId);
    if (!venue) return;
    const def = BUILDING_DEFS[venue.defId];
    const { w, d } = getFootprintSize(def.width, def.depth, venue.rotation);
    const [x0, z0] = gridToWorldCenter(venue.gx, venue.gz);
    const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
    const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
    const frontZ = Math.max(4, def.depth * MAP_CONFIG.cellSize * 0.5 - 0.5);
    const handle = buildFestivalVenueDecor(fest.kind, frontZ);
    const yawRad = venue.yawDeg !== undefined ? (venue.yawDeg * Math.PI) / 180 : venue.rotation * (Math.PI * 0.5);
    handle.group.position.set(cx, 0, cz);
    handle.group.rotation.y = yawRad;
    this.scene.add(handle.group);
    this.festivalDecorHandle = handle;
  }

  private buildTerrainAndRiver(): void {
    const size = 1480;
    const geo = valleyGeometry(size);
    const terrainMat = createTerrainMaterial();
    this.terrainUniforms = terrainMat.uniforms;
    const terrain = new THREE.Mesh(geo, terrainMat.mat);
    terrain.receiveShadow = true;
    this.ground = terrain;
    this.water = new THREE.Mesh(waterSurface(geo, 'valley'), createRiverWaterMaterial());
    this.water.receiveShadow = true;
    this.scene.add(terrain, this.water, this.showers.mesh);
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

  private buildSelectionRing(): void {
    const geo = new THREE.RingGeometry(0.92, 1.08, 32);
    geo.rotateX(-Math.PI * 0.5);
    this.selectionRing = new THREE.Mesh(
      geo,
      new THREE.MeshBasicNodeMaterial({ color: 0x2c7a6b, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.selectionRing.position.y = 0.24;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);
  }

  private buildStarterBeacon(): void {
    const [wx, wz] = gridToWorldCenter(MAP_CONFIG.starterRoadEndX, MAP_CONFIG.externalEntryCell.z);
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.6, 5.8, 36),
      new THREE.MeshBasicNodeMaterial({ color: 0x2c9e82, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.28;
    const pin = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), new THREE.MeshBasicNodeMaterial({ color: 0x2c9e82 }));
    pin.position.y = 5.5;
    g.add(ring, pin);
    g.position.set(wx + MAP_CONFIG.cellSize, 0, wz);
    this.starterBeacon = g;
    this.scene.add(g);
  }

  private buildRiverFootbridge(): void {
    const bz = BRIDGE_Z;
    const cx = getRiverCenterX(bz);
    const span = getRiverHalfWidth(bz) * 2 + 18;
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardNodeMaterial({ color: 0xded6c5, roughness: 0.84 });
    const trim = new THREE.MeshStandardNodeMaterial({ color: 0xc9b99e, roughness: 0.82 });
    const half = span / 2;
    const end = half - 6;
    const bay = end * 2 / 3;
    const profile = new THREE.Shape();
    profile.moveTo(-end, -2);
    for (let i = 0; i < 3; i++) {
      const left = -end + i * bay + 1;
      const right = left + bay - 2;
      profile.lineTo(left, -2);
      profile.lineTo(left, 0);
      profile.absellipse((left + right) / 2, 0, (right - left) / 2, 2.35, Math.PI, 0, true);
      profile.lineTo(right, -2);
    }
    profile.lineTo(end, -2);
    profile.lineTo(end, 3);
    profile.lineTo(-end, 3);
    profile.closePath();
    const arches = new THREE.ExtrudeGeometry(profile, {
      depth: 6.2, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 10,
    });
    const bridge = new THREE.Mesh(arches, stone);
    bridge.position.set(cx, 0, bz - 3.1);
    bridge.castShadow = bridge.receiveShadow = true;
    g.add(bridge);

    // Merge masonry by finish so the stair treads and balusters share draw calls.
    const blocks: THREE.BoxGeometry[] = [];
    function block(x: number, y: number, z: number, w: number, h: number, d: number) {
      blocks.push(new THREE.BoxGeometry(w, h, d).translate(cx + x, y, bz + z));
    }
    block(0, 3.08, 0, end * 2, 0.16, 6.6);
    for (const side of [-1, 1]) {
      for (let step = 0; step < 16; step++) {
        const top = 3.16 * (16 - step) / 16;
        block(side * (end + (step + 0.5) * 6 / 16), (top - 1) / 2, 0, 6 / 16, top + 1, 6.4);
      }
      block(0, 4.08, side * 3, end * 2, 0.2, 0.48);
      for (let i = 0; i <= 42; i++) {
        const post = i % 14 === 0;
        const x = end * (i / 21 - 1);
        block(x, 3.62, side * 3, post ? 0.64 : 0.2, post ? 1.22 : 0.9, post ? 0.64 : 0.23);
        if (post) block(x, 4.31, side * 3, 0.8, 0.17, 0.8);
      }
    }
    const details = new THREE.Mesh(mergeGeometries(blocks), trim);
    details.castShadow = details.receiveShadow = true;
    g.add(details);
    this.footbridge = g;
    this.scene.add(g);
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    const seenMats = new Set<THREE.Material>();

    await Promise.all(
      ALL_MODEL_KEYS.map(async (key) => {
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
                  const gMat = new THREE.MeshStandardNodeMaterial({ color: 0xe8b578, emissive: new THREE.Color(0xf2c588), emissiveIntensity: 0.28, roughness: 0.28, metalness: 0.08, side: THREE.DoubleSide });
                  this.windowMats.push({ mat: gMat, day: 0.26, dusk: 0.56, night: 0.82 });
                  m.material = gMat;
                } else if (nm.includes('GlassCool')) {
                  const gMat = new THREE.MeshStandardNodeMaterial({ color: 0x7ab4db, emissive: new THREE.Color(0x88c4ea), emissiveIntensity: 0.22, roughness: 0.26, side: THREE.DoubleSide });
                  this.windowMats.push({ mat: gMat, day: 0.20, dusk: 0.44, night: 0.66 });
                  m.material = gMat;
                } else if (nm.includes('GlassWarm') || nm.includes('Lancet') || nm.includes('GlowWarm')) {
                  const gMat = new THREE.MeshStandardNodeMaterial({ color: 0xebb972, emissive: new THREE.Color(0xf2c47e), emissiveIntensity: 0.25, roughness: 0.28, side: THREE.DoubleSide });
                  this.windowMats.push({ mat: gMat, day: 0.22, dusk: 0.50, night: 0.72 });
                  m.material = gMat;
                } else if (nm.includes('RoofSlate')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0x4b5f78, roughness: 0.62, metalness: 0.06, side: THREE.DoubleSide });
                } else if (nm.includes('Gold')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0xd4aa5a, roughness: 0.32, metalness: 0.80, side: THREE.DoubleSide });
                } else if (nm.includes('Iron')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0x3b434d, roughness: 0.50, metalness: 0.60, side: THREE.DoubleSide });
                } else if (nm.includes('Walnut')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0x6b4730, roughness: 0.66, side: THREE.DoubleSide });
                } else if (nm.includes('SlateFloor')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0x8b95a3, roughness: 0.65, side: THREE.DoubleSide });
                } else if (nm.includes('Ivory')) {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0xeee4d2, roughness: 0.72, side: THREE.DoubleSide });
                } else {
                  m.material = new THREE.MeshStandardNodeMaterial({ color: 0xe2d3ba, roughness: 0.78, side: THREE.DoubleSide });
                }
              }
            } else {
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
                else if (nm.includes('LC_Glass_')) {
                  const isCurtain = key.includes('office') || key.includes('tech') || nm.toLowerCase().includes('blue') || nm.toLowerCase().includes('day') || nm.toLowerCase().includes('curtain');
                  mat.color.setHex(isCurtain ? 0x526f86 : 0x6f7f8c);
                  mat.roughness = 0.24;
                  mat.metalness = 0.16;
                  mat.emissive = new THREE.Color(isCurtain ? 0xe0b26c : 0xffbe68);
                  mat.emissiveIntensity = 0.05;
                  this.windowMats.push({
                    mat,
                    day: 0.04,
                    dusk: isCurtain ? 0.24 : 0.36,
                    night: isCurtain ? 0.34 : 0.54,
                  });
                }
              }
            }
          });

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

  // Distant crowns share one draw call and stay outside the playable grid.
  private buildHillsideWoods(): void {
    const rand = mulberry32(73603);
    const greens = [0x588567, 0x729555, 0x91aa5e, 0x477b63, 0x789b6a];
    const crowns: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const tree = new THREE.Object3D();
    for (let i = 0; i < 540; i++) {
      const cx = (rand() - 0.5) * 1320;
      const cz = (rand() - 0.5) * 1320;
      const angle = rand() * Math.PI;
      const green = new THREE.Color(greens[Math.floor(rand() * greens.length)]);
      const width = 14 + rand() * 32;
      for (let j = 0; j < 42; j++) {
        const u = (rand() + rand() - 1) * 84;
        const v = (rand() + rand() - 1) * width + Math.sin(u * 0.05) * 9;
        const x = cx + u * Math.cos(angle) - v * Math.sin(angle);
        const z = cz + u * Math.sin(angle) + v * Math.cos(angle);
        const rim = Math.max(Math.abs(x), Math.abs(z));
        if (rim < 268 || rim > 715 || Math.abs(x - getRiverCenterX(z)) < getRiverHalfWidth(z) + 14) continue;
        const r = (2.6 + rand() * 3.4) * Math.min(1, 0.48 + (rim - 268) / 125);
        tree.position.set(x, getTerrainHeight(x, z, this.landscape) - 0.4, z);
        tree.scale.set(r, r * (2 + rand() * 1.6), r * 0.9);
        tree.rotation.set(0, rand() * Math.PI, rand() * 0.3 - 0.15);
        tree.updateMatrix();
        crowns.push(tree.matrix.clone());
        colors.push(green.clone().multiplyScalar(0.76 + rand() * 0.5));
      }
    }
    const profile = [
      new THREE.Vector2(0.18, -0.1), new THREE.Vector2(0.18, 0.18),
      new THREE.Vector2(1, 0.18), new THREE.Vector2(0.52, 0.5),
      new THREE.Vector2(0.77, 0.46), new THREE.Vector2(0, 1),
    ];
    const woods = new THREE.InstancedMesh(
      new THREE.LatheGeometry(profile, 6), new THREE.MeshStandardNodeMaterial({ roughness: 1, flatShading: true }), crowns.length,
    );
    crowns.forEach((matrix, i) => {
      woods.setMatrixAt(i, matrix);
      woods.setColorAt(i, colors[i]!);
    });
    this.hillsideWoodsMesh = woods;
    this.hillsideBaseColors = colors.map((c) => c.clone());
    this.scene.add(woods);
  }

  private buildScenicGroves(): void {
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
      const nearRiver = Math.abs(wx - getRiverCenterX(wz)) < getRiverHalfWidth(wz) + 34;
      const nearEdge = Math.abs(wx) > 142 || Math.abs(wz) > 136;
      if (!nearRiver && !nearEdge && rand() > 0.16) continue;
      const jx = wx + (rand() - 0.5) * 7.2;
      const jz = wz + (rand() - 0.5) * 7.2;
      const h = getTerrainHeight(jx, jz);
      if (h < -0.05) continue;
      const pick = treeKeys[Math.floor(rand() * treeKeys.length)]!;
      placements[pick]!.push({ x: jx, y: h - 0.1, z: jz, s: 0.88 + rand() * 0.92, rot: rand() * Math.PI * 2 });
    }

    this.banks = riverbankScenery(rand);
    this.scene.add(this.banks);
    this.buildHillsideWoods();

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
        const clonedMat = (m.material as THREE.MeshStandardNodeMaterial).clone();
        const isCanopy = clonedMat.color && clonedMat.color.g > clonedMat.color.r * 0.88;
        if (isCanopy) {
          this.groveTintMats.push({ key, mat: clonedMat, baseColor: clonedMat.color.clone() });
        }
        const im = new THREE.InstancedMesh(geo, clonedMat, list.length);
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
        this.groves.push(im);
        this.scene.add(im);
      });
    }
    this.refreshLandscape();
    this.sunLight.shadow.needsUpdate = true;
  }

  public previewLandscape(landscape: Landscape) {
    if (this.titleOrbit) this.refreshLandscape(landscape);
  }

  private refreshLandscape(landscape: Landscape = this.geometry.landscape ?? 'valley') {
    if (!this.field || this.landscape !== landscape) {
      this.sunLight.shadow.needsUpdate = true;
      if (this.landscape !== landscape) {
        this.ground.geometry.dispose();
        this.ground.geometry = valleyGeometry(1480, landscape);
        this.landscape = landscape;
        this.skyUniforms.polar.value = landscape === 'glacier' ? 1 : 0;
        const ground = createTerrainMaterial(landscape);
        ground.uniforms.seasonTint.value.copy(this.terrainUniforms.seasonTint.value);
        ground.uniforms.snowCoverage.value = this.terrainUniforms.snowCoverage.value;
        this.terrainUniforms = ground.uniforms;
        for (const m of [this.ground.material].flat()) m.dispose();
        this.ground.material = ground.mat;
        this.water.geometry.dispose();
        this.water.visible = landscape !== 'sky';
        this.water.geometry = landscape === 'sky' ? new THREE.BufferGeometry() : waterSurface(this.ground.geometry, landscape);
        if (this.hillsideWoodsMesh) {
          this.disposeSceneryMesh(this.hillsideWoodsMesh);
          this.buildHillsideWoods();
        }
      }
      if (this.field) this.disposeSceneryMesh(this.field.mesh);
      this.field = meadow(landscape, mulberry32(21936));
      this.scene.add(this.field.mesh);
      for (const mesh of this.sites?.meshes ?? []) this.disposeSceneryMesh(mesh);
      this.sites = landmarks(landscape, mulberry32(24937));
      for (const mesh of this.sites.meshes) this.scene.add(mesh);
    }
    const occupied = new Set(this.roadSet);
    for (const b of this.geometry.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) occupied.add(cellKey(b.gx + x, b.gz + z));
    }
    this.field.update(occupied);
    this.sites?.update(occupied);
    this.footbridge.visible = landscape !== 'sky';
    this.banks.visible = !barren(landscape) && landscape !== 'sky' && landscape !== 'coast';
    if (this.hillsideWoodsMesh) this.hillsideWoodsMesh.visible = !barren(landscape) && landscape !== 'sky' && landscape !== 'coast';
    const matrix = new THREE.Matrix4();
    for (const mesh of this.groves) {
      mesh.visible = !barren(landscape);
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const x = matrix.elements[12], z = matrix.elements[14];
        const cell = worldToGrid(x, z);
        const y = getTerrainHeight(x, z, landscape);
        matrix.elements[13] = occupied.has(cellKey(cell.x, cell.z)) || y < -0.05 ? -180 : y - 0.1;
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  private disposeSceneryMesh(mesh: THREE.Mesh) {
    this.scene.remove(mesh);
    if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) material.dispose();
  }

  private rebuildCommuterCars(): void {
    this.carGroup.clear();
    this.cars = [];
    const targetCars = Math.min(18, Math.floor(this.populationCount / 4));
    if (targetCars <= 0 || this.connectedRoadSet.size < 4) return;

    const g = MAP_CONFIG.gridSize;
    const roadCells = Array.from(this.connectedRoadSet);
    const carColors = [0xd46a52, 0x5c96ab, 0xf0e6d2, 0x6ba17c, 0xd9a84c, 0x526578];
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 8);
    wheelGeo.rotateZ(Math.PI * 0.5);
    const wheelMat = new THREE.MeshStandardNodeMaterial({ color: 0x383d42, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardNodeMaterial({ color: 0x9ec4dc, roughness: 0.2, metalness: 0.2 });

    const edges: Array<{ a: { x: number; z: number }; b: { x: number; z: number } }> = [];
    for (const k of roadCells) {
      const gx = k % g;
      const gz = Math.floor(k / g);
      for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
        const nk = cellKey(gx + dx, gz + dz);
        if (this.connectedRoadSet.has(nk)) {
          const [ax, az] = gridToWorldCenter(gx, gz);
          const [bx, bz] = gridToWorldCenter(gx + dx, gz + dz);
          edges.push({ a: { x: ax, z: az }, b: { x: bx, z: bz } });
        }
      }
    }
    if (edges.length === 0) return;

    for (let i = 0; i < targetCars; i++) {
      const edge = edges[(i * 7) % edges.length]!;
      const grp = new THREE.Group();
      const bodyMat = new THREE.MeshStandardNodeMaterial({ color: carColors[i % carColors.length]!, roughness: 0.48, metalness: 0.12 });
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 2.75), bodyMat);
      lower.position.y = 0.52;
      lower.castShadow = true;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.48, 1.45), glassMat);
      cab.position.set(0, 0.96, -0.15);
      const w1 = new THREE.Mesh(wheelGeo, wheelMat); w1.position.set(-0.72, 0.28, 0.82);
      const w2 = new THREE.Mesh(wheelGeo, wheelMat); w2.position.set(0.72, 0.28, 0.82);
      const w3 = new THREE.Mesh(wheelGeo, wheelMat); w3.position.set(-0.72, 0.28, -0.82);
      const w4 = new THREE.Mesh(wheelGeo, wheelMat); w4.position.set(0.72, 0.28, -0.82);
      grp.add(lower, cab, w1, w2, w3, w4);
      this.carGroup.add(grp);
      this.cars.push({
        mesh: grp,
        a: edge.a,
        b: edge.b,
        t: (i * 0.37) % 1,
        speed: 0.55 + (i % 3) * 0.18,
      });
    }
  }

  public setTitleOrbit(active: boolean): void {
    this.titleOrbit = active;
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    this.applyDayNightLighting();
  }

  public setTool(tool: ActiveTool): void {
    this.activeTool = tool;
    this.roadDragStart = null;
    this.curveStart = null;
    this.curveControl = null;
    this.freehandTrail = [];
    this.stylePaintTrail = [];
    this.stylePaintSeen.clear();
    this.gridOverlay.visible = this.viewMode === 'city' && tool.kind !== 'select';
    this.rebuildPreview();
  }

  public setRoadDrawMode(mode: RoadDrawMode): void {
    this.roadDrawMode = mode;
    this.roadDragStart = null;
    this.curveStart = null;
    this.curveControl = null;
    this.freehandTrail = [];
    this.stylePaintTrail = [];
    this.stylePaintSeen.clear();
    this.rebuildPreview();
  }

  public setRoadStyleSelection(style: RoadStyleSelection): void {
    this.roadStyleSelection = style;
    this.rebuildPreview();
  }

  public flipCurveBend(): void {
    this.curveFlip *= -1;
    this.rebuildPreview();
  }

  public setAutoRoadEnabled(enabled: boolean): void {
    this.autoRoadEnabled = enabled;
    this.rebuildPreview();
  }

  public getGeometrySnapshot(): WorldGeometrySnapshot {
    return this.geometry;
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

  public focusOnBuilding(buildingId: number, dist = 64): void {
    const b = this.geometry.buildings.find((entry) => entry.id === buildingId);
    if (!b) return;
    const def = BUILDING_DEFS[b.defId];
    const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
    const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
    this.focusOnWorld(
      x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5,
      z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5,
      dist,
    );
  }

  public setEconomyContext(
    treasury: number,
    unlockedIds: number[],
    population?: number,
    gameMode?: GameMode,
  ): void {
    this.treasurySnapshot = treasury;
    this.unlockedMilestones = new Set(unlockedIds);
    if (gameMode) this.gameMode = gameMode;
    if (population !== undefined && Math.floor(population / 4) !== Math.floor(this.populationCount / 4)) {
      this.populationCount = population;
      this.rebuildCommuterCars();
    } else if (population !== undefined) {
      this.populationCount = population;
    }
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

  public getViewMode(): ViewMode {
    return this.viewMode;
  }

  public async enterFirstPersonCity(options?: {
    focusBuildingId?: number;
    spawnMode?: 'street' | 'door' | 'inside';
  }): Promise<void> {
    this.leaveCathedralIfMounted();
    this.clearActiveWalkHouseState();
    this.edgeX = this.edgeZ = 0;
    this.overCanvas = false;
    this.keys.clear();
    this.ignoreFirstMove = true;
    this.viewMode = 'first_person_city';
    this.gridOverlay.visible = false;
    this.previewGroup.clear();

    const g = MAP_CONFIG.gridSize;
    const buildings = this.geometry.buildings;
    let sx = -40;
    let sz = -4;
    let spawnGroundY = 0;
    let yaw = 0;
    let pitch = 0.01;

    const focusBuilding =
      options?.focusBuildingId !== undefined
        ? buildings.find((b) => b.id === options.focusBuildingId)
        : undefined;
    const focusDoor = focusBuilding ? getHouseDoorInfo(focusBuilding) : null;

    if (focusBuilding?.defId === 'shop_cafe') {
      const {cx,cz,yawRad} = getBuildingCenterAndYaw(focusBuilding);
      const street = houseLocalToWorld(0,6,cx,cz,yawRad);
      sx = street.x;
      sz = street.z;
      yaw = yawRad;
    } else if (focusBuilding && focusDoor) {
      const mode = options?.spawnMode ?? 'street';
      if (mode === 'inside') {
        sx = focusDoor.insidePos.x;
        sz = focusDoor.insidePos.z;
        spawnGroundY = HOUSE_LIMITS.floorSlabHeightM;
        yaw = focusDoor.insideLookYaw;
        pitch = -0.02;
      } else if (mode === 'door') {
        sx = focusDoor.outsidePos.x;
        sz = focusDoor.outsidePos.z;
        spawnGroundY = 0;
        yaw = focusDoor.streetApproachYaw;
        pitch = 0.0;
      } else {
        sx = focusDoor.streetSpawnPos.x;
        sz = focusDoor.streetSpawnPos.z;
        spawnGroundY = 0;
        yaw = focusDoor.streetApproachYaw;
        pitch = 0.02;
      }
      this.doorOpenProgress.set(focusBuilding.id, mode === 'street' ? 0.35 : 1);
    } else {
      // Spawn right on a central avenue facing the heart of the city (or Cathedral spire if built)!
      let aimX = 0;
      let aimZ = 0;
      const cathedral = buildings.find((b) => b.defId === 'landmark_cathedral');
      if (cathedral) {
        const def = BUILDING_DEFS[cathedral.defId];
        const { w, d } = getFootprintSize(def.width, def.depth, cathedral.rotation);
        const [bx, bz] = gridToWorldCenter(cathedral.gx, cathedral.gz);
        aimX = bx + (w - 1) * MAP_CONFIG.cellSize * 0.5;
        aimZ = bz + (d - 1) * MAP_CONFIG.cellSize * 0.5;
      } else if (buildings.length > 0) {
        for (const b of buildings) {
          const [bx, bz] = gridToWorldCenter(b.gx, b.gz);
          aimX += bx;
          aimZ += bz;
        }
        aimX /= buildings.length;
        aimZ /= buildings.length;
      }

      // Pick a connected road cell facing the Cathedral's twin-tower rose-window front facade (+Z side) or vibrant downtown avenue!
      let bestScore = Infinity;
      for (const rk of this.connectedRoadSet) {
        const gx = rk % g;
        const gz = Math.floor(rk / g);
        const [rx, rz] = gridToWorldCenter(gx, gz);
        const dist = Math.hypot(rx - aimX, rz - aimZ);
        const desired = cathedral ? 58 : 34;
        const behindCathedralPenalty = cathedral ? (rz < aimZ + 12 ? 90 : 0) : 0;
        const score = Math.abs(dist - desired) + behindCathedralPenalty;
        if (score < bestScore) {
          bestScore = score;
          sx = rx;
          sz = rz;
        }
      }
      yaw = Math.atan2(-(aimX - sx), -(aimZ - sz));
      pitch = cathedral ? 0.08 : 0.01;
    }

    await this.cityWalkPhysics.init(this.geometry, sx, sz, spawnGroundY);
    if (this.disposed || this.viewMode !== 'first_person_city') {
      this.cityWalkPhysics.dispose();
      return;
    }
    this.fpPos.set(sx, spawnGroundY + 1.66, sz);
    this.fpYaw = yaw;
    this.fpPitch = pitch;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    this.callbacks.onCathedralState?.(null);
    this.callbacks.onDialogueChange?.(null);
    this.updateWalkHouseProximity(0.016);
  }

  public syncHome(view: HomeView | null) {
    if (view && view.id !== this.activeWalkHouseId) return;
    const door = this.activeWalkHouseDoor;
    if (view?.player && !this.homeView?.player && door) {
      this.fpYaw = door.yawRad + view.player.yaw + Math.PI;
      this.fpPitch = 0;
    }
    this.homeView = view;
    if (!view) this.activeWalkHouseId = null;
    if (!view || !door) {
      this.residentGroup.setIndoorOverrides(null);
      return;
    }
    this.residentGroup.setIndoorOverrides(new Map(view.people.map(p => {
      const pos = houseLocalToWorld(p.x,p.z,door.centerX,door.centerZ,door.yawRad);
      return [p.id, { ...pos, y: HOUSE_LIMITS.floorSlabHeightM, heading: p.heading + door.yawRad,
        seated: p.seated, walking: p.walking }];
    })));
  }

  private cafeToken = 0;
  private cafeOrder: CafeCommand = null;
  private cafePose?: PatioSeatPose;
  private cafeConfirm = false;

  private disposePatio(group: THREE.Group) {
    const materials = new Set<THREE.Material>();
    const geometry = new Set<THREE.BufferGeometry>();
    group.traverse(obj => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      geometry.add(obj.geometry);
      for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m);
    });
    for (const geo of geometry) geo.dispose();
    for (const mat of materials) {
      if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
      mat.dispose();
    }
    group.removeFromParent();
  }

  public syncCafe(token: number, seat: CafeSeat | null) {
    this.cafeToken = token;
    this.cafeConfirm = false;
    this.cafePose = undefined;
    if (!seat) return;
    const shop = this.geometry.buildings.find(b => b.id === seat.id);
    const pose = shop && computePatioSeatsWorld(shop)[seat.index];
    if (!pose || this.viewMode !== 'first_person_city') {
      this.callbacks.onCafe?.(null);
      return;
    }
    this.cafePose = pose;
    const yaw = getBuildingCenterAndYaw(shop!).yawRad;
    this.fpYaw = pose.heading + Math.PI - Math.sign(pose.heading - yaw) * 0.63;
    this.fpPitch = -0.14;
  }

  public confirmCafe(pay: boolean) {
    if (pay && this.cafeConfirm && this.cafeOrder) this.callbacks.onCafe?.(this.cafeOrder);
    this.cafeConfirm = false;
  }

  private cafePrompt(): WalkHousePrompt | null {
    for (const shop of this.geometry.buildings) {
      if (shop.defId !== 'shop_cafe') continue;
      const { cx,cz,yawRad } = getBuildingCenterAndYaw(shop);
      const {x,z} = worldToHouseLocal(this.fpPos.x,this.fpPos.z,cx,cz,yawRad);
      if (!atCounter(x,z)) continue;
      this.cafeOrder = { id: shop.id, x,z, token: this.cafeToken };
      return { buildingId: shop.id, label: shop.commercialDesign?.signText || '街角咖啡馆',
        inside:true, balcony:false, hearsOutside:false, occupantCount:0, homeCount:0,
        confirmCoffee:this.cafeConfirm,
        action:this.cafePose ? '起身' : `点一杯咖啡，$${BUILDING_DEFS.shop_cafe.itemPrice}` };
    }
    this.cafeConfirm = false;
    this.cafeOrder = null;
    return null;
  }

  public useHomeAction(): boolean {
    if (this.cafePose) {
      this.callbacks.onCafe?.(null);
      return true;
    }
    if (this.cafeOrder) {
      this.cafeConfirm = true;
      return true;
    }
    if (!this.homeCommand) return this.toggleWalkHouse();
    this.callbacks.onHomeAction?.(this.homeCommand);
    return true;
  }

  private visitHome(id: number | null) {
    if (this.activeWalkHouseId !== id) {
      this.homeView = null;
      this.homeCommand = undefined;
      this.controlKey = '';
      this.residentGroup.setIndoorOverrides(null);
      this.callbacks.onHomeAction?.({ id });
      this.activeWalkHouseId = id;
    }
  }

  public toggleWalkHouse(): boolean {
    if (this.viewMode !== 'first_person_city') return false;
    const match = findWalkableHouseNear(this.geometry.buildings, this.fpPos.x, this.fpPos.z, 5.5);
    if (!match) return false;
    this.doorOpenProgress.set(match.building.id, 1);
    this.buildingVisuals.get(match.building.id)?.houseHandle?.setDoorOpen(1);

    if (match.inside) {
      // Step outside onto front porch / street facing outward!
      this.cityWalkPhysics.teleport(match.door.outsidePos.x, match.door.outsidePos.z, 0);
      this.fpPos.set(match.door.outsidePos.x, 1.66, match.door.outsidePos.z);
      this.fpYaw = Math.atan2(-match.door.outwardNormalWorld.x, -match.door.outwardNormalWorld.z);
      this.fpPitch = 0.0;
    } else {
      // Open front door, switch on warm interior lights & step inside facing living room & windows!
      this.cityWalkPhysics.teleport(
        match.door.insidePos.x,
        match.door.insidePos.z,
        HOUSE_LIMITS.floorSlabHeightM,
      );
      this.fpPos.set(
        match.door.insidePos.x,
        HOUSE_LIMITS.floorSlabHeightM + 1.62,
        match.door.insidePos.z,
      );
      this.fpYaw = match.door.insideLookYaw;
      this.fpPitch = -0.02;
    }
    this.updateWalkHouseProximity(0.016);
    return true;
  }

  public setFirstPersonPose(x: number, z: number, yaw: number, pitch = 0, groundY?: number): void {
    if (this.viewMode !== 'first_person_city') return;
    let gy = groundY;
    if (gy === undefined) {
      const m = findWalkableHouseNear(this.geometry.buildings, x, z, 0.05);
      gy = m?.inside ? HOUSE_LIMITS.floorSlabHeightM : 0;
    }
    this.cityWalkPhysics.teleport(x, z, gy);
    this.fpPos.set(x, gy + 1.62, z);
    this.fpYaw = yaw;
    this.fpPitch = pitch;
    this.updateWalkHouseProximity(0.016);
  }

  public getWalkState(): {
    home: HomeView | null;
    eyeY: number;
    viewMode: ViewMode;
    pos: { x: number; y: number; z: number };
    yaw: number;
    pitch: number;
    insideHouseId: number | null;
    activeHouseId: number | null;
    activeDoorOpen: number;
    totalInteriorLights: number;
    indoorResidentCount: number;
    staticColliderCount: number;
    prompt: WalkHousePrompt | null;
  } {
    let totalInteriorLights = 0;
    for (const vis of this.buildingVisuals.values()) {
      totalInteriorLights += vis.houseHandle?.getInteriorLightsCount() ?? 0;
    }
    const match = findWalkableHouseNear(this.geometry.buildings, this.fpPos.x, this.fpPos.z, 3.8);
    return {
      viewMode: this.viewMode,
      home: this.homeView, eyeY: this.camera.position.y,
      pos: { x: this.fpPos.x, y: this.fpPos.y, z: this.fpPos.z },
      yaw: this.fpYaw,
      pitch: this.fpPitch,
      insideHouseId: match?.inside ? match.building.id : null,
      activeHouseId: this.activeWalkHouseId,
      activeDoorOpen:
        this.activeWalkHouseId !== null ? (this.doorOpenProgress.get(this.activeWalkHouseId) ?? 0) : 0,
      totalInteriorLights,
      indoorResidentCount: this.residentGroup?.getActiveIndoorCount() ?? 0,
      staticColliderCount: this.cityWalkPhysics.getStaticColliderCount(),
      prompt: this.walkHousePrompt,
    };
  }

  private clearActiveWalkHouseState(): void {
    for (const [id, vis] of this.buildingVisuals) {
      if (vis.houseHandle) {
        vis.houseHandle.setDoorOpen(0);
        vis.houseHandle.setInteriorLightsActive(false);
      }
      this.doorOpenProgress.delete(id);
    }
    if (this.cafeOrder || this.cafePose) this.callbacks.onCafe?.(null);
    this.cafePose = undefined;
    this.cafeOrder = null;
    this.cafeConfirm = false;
    this.visitHome(null);
    this.activeWalkHouseDoor = null;
    this.walkHousePrompt = null;
    this.lastPromptKey = '';
    this.controlKey = '';
    this.residentGroup?.setIndoorOverrides(null);
    this.callbacks.onWalkHousePrompt?.(null);
  }

  private updateWalkHouseProximity(dt: number): void {
    if (this.viewMode !== 'first_person_city') return;
    const cafe = this.cafePrompt();
    const match = cafe ? null : findWalkableHouseNear(this.geometry.buildings, this.fpPos.x, this.fpPos.z, 4.2);
    const nextActiveId = match ? match.building.id : null;
    this.visitHome(nextActiveId);
    this.homeCommand = undefined;
    this.activeWalkHouseDoor = match ? match.door : null;

    // Lazily mount warm interior lights ONLY for the active home; dispose all others immediately!
    for (const [id, vis] of this.buildingVisuals) {
      if (!vis.houseHandle) continue;
      const isTarget = id === nextActiveId;
      const controls = this.homeView ?? match?.building.homeControls;
      vis.houseHandle.setInteriorLightsActive(isTarget && (controls?.lightsOn ?? true));
      if (isTarget) {
        const key = JSON.stringify([controls?.lightsOn, controls?.openWindows]);
        if (key !== this.controlKey) {
          this.controlKey = key;
          vis.houseHandle.applyControls(controls?.lightsOn ?? true, controls?.openWindows ?? []);
        }
      }
      const prevOpen = this.doorOpenProgress.get(id) ?? 0;
      const targetOpen = isTarget ? 1 : 0;
      const nextOpen =
        Math.abs(targetOpen - prevOpen) < 0.01
          ? targetOpen
          : prevOpen + (targetOpen - prevOpen) * Math.min(1, dt * 6.5);
      if (nextOpen > 0.001 || prevOpen > 0.001) {
        this.doorOpenProgress.set(id, nextOpen);
        vis.houseHandle.setDoorOpen(nextOpen);
      }
    }

    // Sync real `home_rest` residents inside the active home (never fake NPCs!)
    if (match) {
      const view = this.homeView;
      const door = match.door;
      const point = worldToHouseLocal(this.fpPos.x,this.fpPos.z,door.centerX,door.centerZ,door.yawRad);
      const floor = resolveWalkElevationAt(match.design,point.x,point.z,this.fpPos.y - 1.8);
      let action: string | undefined;
      const level = floor.level;
      if (view?.player) {
        this.homeCommand = { id: view.id, use: { point, level, key: 'stand' } };
        action = '起身';
      } else if (view && match.inside && !floor.onBalcony && !floor.onStair && Math.abs(this.fpPos.y - 1.8 - floor.y) < 0.18) {
        const target = nearestTarget(match.design, point, level, view.people.map(p => p.seat ?? ''));
        if (target) {
          this.homeCommand = { id: view.id, use: { point, level, key: target.key } };
          switch (target.kind) {
            case 'window': action = view.openWindows.includes(target.key) ? '关窗' : '开窗'; break;
            case 'lamp': action = view.lightsOn ? '关灯' : '开灯'; break;
            case 'sofa': action = '坐到沙发上'; break;
            case 'chair': action = '坐到扶手椅上'; break;
          }
        }
      }

      const def = BUILDING_DEFS[match.building.defId];
      const label = match.building.sourceBlueprintName
        ? `${match.building.sourceBlueprintName}`
        : `${def.name} #${match.building.id}`;
      const prompt: WalkHousePrompt = {
        buildingId: match.building.id,
        label,
        inside: match.inside,
        occupantCount: view?.occupants ?? match.building.residentIds.length,
        homeCount: view?.homeCount ?? 0,
        action, balcony: floor.onBalcony,
        hearsOutside: floor.onBalcony || (match.inside && !!view?.openWindows.length),
      };
      const pKey = JSON.stringify(prompt);
      if (pKey !== this.lastPromptKey) {
        this.lastPromptKey = pKey;
        this.walkHousePrompt = prompt;
        this.callbacks.onWalkHousePrompt?.(prompt);
      }
    } else if (cafe) {
      const key = JSON.stringify(cafe);
      if (key !== this.lastPromptKey) {
        this.lastPromptKey = key;
        this.walkHousePrompt = cafe;
        this.callbacks.onWalkHousePrompt?.(cafe);
      }
    } else if (this.lastPromptKey !== '') {
      this.lastPromptKey = '';
      this.controlKey = '';
      this.walkHousePrompt = null;
      this.residentGroup.setIndoorOverrides(null);
      this.callbacks.onWalkHousePrompt?.(null);
    }
  }

  public async enterCathedralInterior(
    cityVisitors: Array<{ id: number; name: string; outfitColor: number }>,
    onProgress?: (label: string, pct: number) => void,
  ): Promise<void> {
    this.leaveCathedralIfMounted();
    this.clearActiveWalkHouseState();
    this.cityWalkPhysics.dispose();
    const cath = new CathedralInteriorScene();
    await cath.load(cityVisitors, onProgress);
    this.cathedralScene = cath;
    this.ignoreFirstMove = true;
    this.viewMode = 'cathedral_interior';
    this.cathSeated = false;
    this.cathTalking = false;
    // Enter right inside the dramatic grand nave entrance revealing stained glass, rose windows & angel altar!
    this.fpPos.set(0.0, 3.05, 16.5);
    this.fpYaw = 0.0; // looking straight down -Z toward sanctuary angel altar!
    this.fpPitch = 0.08;
    cath.physics.teleport(0.0, 3.05, 16.5);
    cath.audio.init().catch(() => {});
    cath.audio.setActive(true);
    cath.requestShadowRefresh();
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.callbacks.onDialogueChange?.(null);
    this.callbacks.onCathedralState?.(cath.getInteractionState(this.fpPos, false, false));
  }

  public jumpCathedralPreset(presetId: string): void {
    if (!this.cathedralScene) return;
    const p = this.cathedralScene.getPresets().find((x) => x.id === presetId);
    if (!p) return;
    this.cathSeated = Boolean(p.seated);
    this.fpPos.set(...p.pos);
    const dir = new THREE.Vector3(...p.target).sub(this.fpPos).normalize();
    this.fpYaw = Math.atan2(-dir.x, -dir.z);
    this.fpPitch = Math.asin(Math.max(-0.95, Math.min(0.95, dir.y)));
    if (!p.seated) this.cathedralScene.physics.teleport(p.pos[0], p.pos[1], p.pos[2]);
    this.camera.fov = p.fov ?? 58;
    this.camera.updateProjectionMatrix();
  }

  public handleCathedralInteract(): void {
    const cath = this.cathedralScene;
    if (!cath || this.viewMode !== 'cathedral_interior') return;
    if (this.cathSeated) {
      this.cathSeated = false;
      this.fpPos.copy(this.cathSavedPos);
      cath.physics.teleport(this.fpPos.x, this.fpPos.y, this.fpPos.z);
      return;
    }
    const st = cath.getInteractionState(this.fpPos, false, this.cathTalking);
    if (st.nearSister) {
      this.cathTalking = true;
      this.callbacks.onDialogueChange?.(SISTER_SERENE_DIALOGUE[0]!);
      return;
    }
    if (st.nearCandle) {
      cath.lightNearestCandle(this.fpPos);
      this.callbacks.onCathedralState?.(cath.getInteractionState(this.fpPos, false, this.cathTalking));
      return;
    }
    if (st.nearPew) {
      const idx = cath.getNearestFreePewSeat(this.fpPos);
      const seat = cath.meta.pewSeats[idx];
      if (seat) {
        this.cathSavedPos.copy(this.fpPos);
        this.fpPos.set(...seat.eyePos);
        this.fpYaw = 0;
        this.fpPitch = 0.08;
        this.cathSeated = true;
        cath.audio.playPewCreak();
      }
    }
  }

  public advanceDialogue(nextIdx?: number): void {
    if (nextIdx === undefined || !SISTER_SERENE_DIALOGUE[nextIdx]) {
      this.cathTalking = false;
      this.callbacks.onDialogueChange?.(null);
      return;
    }
    this.callbacks.onDialogueChange?.(SISTER_SERENE_DIALOGUE[nextIdx]!);
  }

  private releaseMouse() {
    if (document.pointerLockElement === this.renderer?.domElement) document.exitPointerLock();
  }

  public returnToCityMode(): void {
    this.releaseMouse();
    this.keys.clear();
    this.isFPLooking = false;
    this.viewMode = 'city';
    this.leaveCathedralIfMounted();
    this.clearActiveWalkHouseState();
    this.cityWalkPhysics.dispose();
    this.applyCameraImmediate();
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();
    this.gridOverlay.visible = this.activeTool.kind !== 'select';
    this.callbacks.onCathedralState?.(null);
    this.callbacks.onDialogueChange?.(null);
    this.callbacks.onNearCityCathedral?.(false);
    this.applyDayNightLighting();
  }

  private leaveCathedralIfMounted(): void {
    if (this.cathedralScene) {
      this.cathedralScene.dispose();
      this.cathedralScene = null;
    }
    this.cathSeated = false;
    this.cathTalking = false;
  }

  public applyWorldGeometry(geo: WorldGeometrySnapshot): void {
    const prevWalkId = this.activeWalkHouseId;
    const prevDoor = this.activeWalkHouseDoor;
    const oldDesign = this.geometry.buildings.find(b => b.id === prevWalkId)?.customDesign;
    const prevWasInside =
      this.viewMode === 'first_person_city' &&
      prevWalkId !== null &&
      this.walkHousePrompt?.inside === true;
    const prevLocal =
      prevWasInside && prevDoor
        ? worldToHouseLocal(this.fpPos.x, this.fpPos.z, prevDoor.centerX, prevDoor.centerZ, prevDoor.yawRad)
        : null;

    this.geometry = geo;
    this.roadSet = new Set(geo.roads);
    this.refreshLandscape();
    this.connectedRoadSet = new Set(geo.connectedRoads);
    this.roadSourceMap.clear();
    const entryKey = cellKey(MAP_CONFIG.externalEntryCell.x, MAP_CONFIG.externalEntryCell.z);
    for (const rk of this.roadSet) {
      this.roadSourceMap.set(rk, rk === entryKey ? 'external' : (geo.roadSources?.[rk] ?? 'manual'));
    }
    this.lockedRoadSet = new Set((geo.lockedRoads ?? []).filter((k) => this.roadSet.has(k)));
    this.roadStyleMap.clear();
    if (geo.roadStyles) {
      for (const rk of this.roadSet) {
        const st = geo.roadStyles[rk];
        if (st) this.roadStyleMap.set(rk, st);
      }
    }
    this.rebuildRoads();
    this.rebuildBuildings();
    this.rebuildCommuterCars();
    this.updateSelectionRing();
    this.sunLight.shadow.needsUpdate = true;
    this.rebuildPreview();

    if (this.viewMode === 'first_person_city') {
      this.cityWalkPhysics.syncGeometry(geo);
      if (prevWasInside && prevWalkId !== null) {
        const nextB = geo.buildings.find((x) => x.id === prevWalkId);
        const nextDoor = nextB && isWalkableHouse(nextB) ? getHouseDoorInfo(nextB) : null;
        const nextDesign = nextB && isWalkableHouse(nextB) ? getWalkableHouseDesign(nextB) : null;
        if (nextDoor && nextDesign && prevDoor && prevLocal) {
          const designChanged = JSON.stringify(oldDesign) !== JSON.stringify(nextB?.customDesign);
          const moved =
            Math.hypot(nextDoor.centerX - prevDoor.centerX, nextDoor.centerZ - prevDoor.centerZ) > 0.05 ||
            Math.abs(nextDoor.yawRad - prevDoor.yawRad) > 0.01;
          if (designChanged) {
            // A remodel can replace the reserved standing spot with a wall, or remove its floor.
            this.cityWalkPhysics.teleport(nextDoor.insidePos.x, nextDoor.insidePos.z, HOUSE_LIMITS.floorSlabHeightM);
            this.fpPos.set(nextDoor.insidePos.x, HOUSE_LIMITS.floorSlabHeightM + 1.62, nextDoor.insidePos.z);
          } else if (moved) {
            const safeL = resolveSafeHouseLocalPoint(nextDesign, prevLocal.x, prevLocal.z, 0.3);
            const nextW = houseLocalToWorld(safeL.x, safeL.z, nextDoor.centerX, nextDoor.centerZ, nextDoor.yawRad);
            this.cityWalkPhysics.teleport(nextW.x, nextW.z, HOUSE_LIMITS.floorSlabHeightM);
            this.fpPos.set(nextW.x, HOUSE_LIMITS.floorSlabHeightM + 1.62, nextW.z);
            this.fpYaw += nextDoor.yawRad - prevDoor.yawRad;
          } else if (!isLocalPointInsideHouse(nextDesign, prevLocal.x, prevLocal.z, 0.1)) {
            this.cityWalkPhysics.teleport(nextDoor.insidePos.x, nextDoor.insidePos.z, HOUSE_LIMITS.floorSlabHeightM);
            this.fpPos.set(nextDoor.insidePos.x, HOUSE_LIMITS.floorSlabHeightM + 1.62, nextDoor.insidePos.z);
          }
        } else {
          // House was demolished or replaced on load — safely return player onto street ground level.
          this.cityWalkPhysics.teleport(this.fpPos.x, this.fpPos.z, 0);
          this.fpPos.y = 1.66;
        }
      }
      this.controlKey = '';
      this.updateWalkHouseProximity(0.016);
    }
  }

  private rebuildRoads(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    while (this.roadGroup.children.length > 0) {
      const c = this.roadGroup.children.pop()! as THREE.Mesh;
      if (c instanceof THREE.InstancedMesh) c.dispose();
      if (c.geometry && !disposedGeos.has(c.geometry)) {
        disposedGeos.add(c.geometry);
        c.geometry.dispose();
      }
      if (c.material && !Array.isArray(c.material) && c.material !== this.lampBulbMat && !disposedMats.has(c.material)) {
        disposedMats.add(c.material);
        c.material.dispose();
      }
    }
    if (this.roadSet.size === 0) return;

    const tileGeo = new THREE.BoxGeometry(MAP_CONFIG.cellSize, 0.16, MAP_CONFIG.cellSize);
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.0, 6);
    const bulbGeo = new THREE.SphereGeometry(0.22, 8, 6);
    const stripeGeo = new THREE.PlaneGeometry(MAP_CONFIG.cellSize * 0.86, MAP_CONFIG.cellSize * 0.86);
    stripeGeo.rotateX(-Math.PI * 0.5);

    const byBucket = new Map<string, { style: RoadStyleId; key: RoadShapeKey; list: Array<{ wx: number; wz: number; rotY: number }> }>();
    const lamps: Array<{ wx: number; wz: number }> = [];
    const disconnected: Array<{ wx: number; wz: number }> = [];
    const locked: Array<{ wx: number; wz: number }> = [];
    const boardwalkEdges: Array<{ wx: number; wz: number; side: 'e' | 'w' | 'n' | 's' }> = [];
    const commercialProps: Array<{ wx: number; wz: number; gx: number; gz: number; sideDx: number; sideDz: number }> = [];

    const deckOrPlazaCells = new Set<number>();
    const commercialSide = new Map<number, { dx: number; dz: number }>();
    for (const b of this.geometry.buildings) {
      if (b.defId === 'waterfront_deck' || b.defId === 'plaza_paver') {
        deckOrPlazaCells.add(cellKey(b.gx, b.gz));
      }
      if (!isCommercialDef(b.defId)) continue;
      const def = BUILDING_DEFS[b.defId];
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      const registerSide = (gx: number, gz: number, dx: number, dz: number) => {
        const k = cellKey(gx, gz);
        if (!commercialSide.has(k)) commercialSide.set(k, { dx, dz });
      };
      // Direction from the road cell toward the shopfront it serves.
      for (let dx = 0; dx < w; dx++) {
        registerSide(b.gx + dx, b.gz - 1, 0, 1);
        registerSide(b.gx + dx, b.gz + d, 0, -1);
      }
      for (let dz = 0; dz < d; dz++) {
        registerSide(b.gx - 1, b.gz + dz, 1, 0);
        registerSide(b.gx + w, b.gz + dz, -1, 0);
      }
    }

    const styleByKey = resolveAllRoadStyles(
      this.roadSet,
      this.roadSourceMap,
      this.roadStyleMap,
      this.geometry.buildings,
    );
    const transitions: Array<{ wx: number; wz: number; rotY: number }> = [];

    const g = MAP_CONFIG.gridSize;
    for (const rk of this.roadSet) {
      const gx = rk % g;
      const gz = Math.floor(rk / g);
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const mask = getRoadBitmask(this.roadSet, gx, gz);
      const { key, rotY } = selectRoadTextureAndRot(mask);
      const style = styleByKey.get(rk) ?? 'modern';
      const bucketKey = `${style}:${key}`;
      let bucket = byBucket.get(bucketKey);
      if (!bucket) {
        bucket = { style, key, list: [] };
        byBucket.set(bucketKey, bucket);
      }
      bucket.list.push({ wx, wz, rotY });
      if (!this.connectedRoadSet.has(rk)) disconnected.push({ wx, wz });
      if (this.lockedRoadSet.has(rk)) locked.push({ wx, wz });
      if ((gx + gz) % 3 === 0) lamps.push({ wx, wz });

      // Crisp warm granite threshold strip where two distinct road styles meet
      if (isInsideGrid(gx + 1, gz)) {
        const eastStyle = styleByKey.get(cellKey(gx + 1, gz));
        if (needsThreshold(style, eastStyle)) {
          transitions.push({ wx: wx + MAP_CONFIG.cellSize * 0.5, wz, rotY: Math.PI * 0.5 });
        }
      }
      if (isInsideGrid(gx, gz + 1)) {
        const southStyle = styleByKey.get(cellKey(gx, gz + 1));
        if (needsThreshold(style, southStyle)) {
          transitions.push({ wx, wz: wz + MAP_CONFIG.cellSize * 0.5, rotY: 0 });
        }
      }

      if (style === 'boardwalk' && isWaterfrontRoadCell(gx, gz)) {
        const riverX = getRiverCenterX(wz);
        // Place low warm timber railing on the river-facing edge only when no road or deck continues there
        if (riverX > wx && (mask & 2) === 0 && !deckOrPlazaCells.has(cellKey(gx + 1, gz))) {
          boardwalkEdges.push({ wx, wz, side: 'e' });
        } else if (riverX < wx && (mask & 8) === 0 && !deckOrPlazaCells.has(cellKey(gx - 1, gz))) {
          boardwalkEdges.push({ wx, wz, side: 'w' });
        }
      }
      const side = commercialSide.get(rk);
      if (side && (style === 'pedestrian' || style === 'cobble' || style === 'boardwalk')) {
        commercialProps.push({ wx, wz, gx, gz, sideDx: side.dx, sideDz: side.dz });
      }
    }

    const dummy = new THREE.Object3D();
    for (const { style, key, list } of byBucket.values()) {
      const mat = new THREE.MeshStandardNodeMaterial({
        map: this.roadTextures[style][key],
        roughness: style === 'boardwalk' ? 0.8 : style === 'pedestrian' || style === 'cobble' ? 0.84 : 0.9,
        metalness: 0.0,
      });
      const inst = new THREE.InstancedMesh(tileGeo, mat, list.length);
      inst.receiveShadow = true;
      list.forEach((it, i) => {
        dummy.position.set(it.wx, 0.08, it.wz);
        dummy.rotation.set(0, it.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(inst);
    }

    // Subtle warm granite threshold strips softening transitions between distinct road materials
    if (transitions.length > 0) {
      const bandGeo = new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.78, 0.025, 0.36);
      const bandMat = new THREE.MeshStandardNodeMaterial({ color: 0xe6ded0, roughness: 0.86, metalness: 0.0 });
      const bandInst = new THREE.InstancedMesh(bandGeo, bandMat, transitions.length);
      bandInst.receiveShadow = true;
      transitions.forEach((tr, i) => {
        dummy.position.set(tr.wx, 0.164, tr.wz);
        dummy.rotation.set(0, tr.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bandInst.setMatrixAt(i, dummy.matrix);
      });
      bandInst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(bandInst);
    }

    // Waterfront boardwalk timber railings & warm bollard lanterns facing Azure River
    if (boardwalkEdges.length > 0) {
      const railGeo = new THREE.BoxGeometry(0.16, 0.14, MAP_CONFIG.cellSize * 0.96);
      const railPostGeo = new THREE.BoxGeometry(0.22, 0.88, 0.22);
      const capGeo = new THREE.SphereGeometry(0.13, 8, 6);
      const railMat = new THREE.MeshStandardNodeMaterial({ color: 0x7a5333, roughness: 0.78 });
      const railInst = new THREE.InstancedMesh(railGeo, railMat, boardwalkEdges.length * 2);
      const postInst = new THREE.InstancedMesh(railPostGeo, railMat, boardwalkEdges.length * 2);
      const capInst = new THREE.InstancedMesh(capGeo, this.lampBulbMat, boardwalkEdges.length);
      railInst.castShadow = true;
      postInst.castShadow = true;

      let ri = 0;
      let pi = 0;
      boardwalkEdges.forEach((edge, idx) => {
        const ex = edge.wx + (edge.side === 'e' ? 3.72 : -3.72);
        // Top & mid rails
        for (const ry of [0.88, 0.52]) {
          dummy.position.set(ex, ry, edge.wz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          railInst.setMatrixAt(ri++, dummy.matrix);
        }
        for (const dz of [-3.3, 3.3]) {
          dummy.position.set(ex, 0.52, edge.wz + dz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postInst.setMatrixAt(pi++, dummy.matrix);
        }
        dummy.position.set(ex, 1.04, edge.wz - 3.3);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        capInst.setMatrixAt(idx, dummy.matrix);
      });
      railInst.instanceMatrix.needsUpdate = true;
      postInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(railInst, postInst, capInst);
    }

    // Subtle sunlit street planter boxes framing commercial pedestrian aprons
    if (commercialProps.length > 0) {
      const boxGeo = new THREE.BoxGeometry(1.15, 0.42, 0.68);
      const bushGeo = new THREE.IcosahedronGeometry(0.36, 1);
      const bloomGeo = new THREE.IcosahedronGeometry(0.13, 0);
      const boxMat = new THREE.MeshStandardNodeMaterial({ color: 0x9b6b45, roughness: 0.85 });
      const bushMat = new THREE.MeshStandardNodeMaterial({ color: 0x6ea055, roughness: 0.88 });
      const bloomMat = new THREE.MeshStandardNodeMaterial({ color: 0xf4967c, roughness: 0.72 });

      const placements: Array<{ px: number; pz: number; rotY: number }> = [];
      for (const cp of commercialProps) {
        if ((cp.gx + cp.gz) % 2 !== 0) continue;
        // Tuck restrained planters onto the shopfront-side edge, away from the street centerline.
        const corner = ((cp.gx * 13 + cp.gz * 7) % 4) < 2 ? -3.15 : 3.15;
        const px = cp.wx + cp.sideDx * 3.35 + (cp.sideDx === 0 ? corner : 0);
        const pz = cp.wz + cp.sideDz * 3.35 + (cp.sideDz === 0 ? corner : 0);
        placements.push({ px, pz, rotY: ((cp.gx * 13 + cp.gz * 7) % 4) * Math.PI * 0.5 });
      }
      if (placements.length > 0) {
        const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, placements.length);
        const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, placements.length);
        const bloomInst = new THREE.InstancedMesh(bloomGeo, bloomMat, placements.length);
        boxInst.castShadow = true;
        bushInst.castShadow = true;
        placements.forEach((p, i) => {
          dummy.position.set(p.px, 0.37, p.pz);
          dummy.rotation.set(0, p.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          boxInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.px, 0.72, p.pz);
          dummy.scale.set(1.2, 0.75, 0.85);
          dummy.updateMatrix();
          bushInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.px + 0.16, 0.96, p.pz);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bloomInst.setMatrixAt(i, dummy.matrix);
        });
        boxInst.instanceMatrix.needsUpdate = true;
        bushInst.instanceMatrix.needsUpdate = true;
        bloomInst.instanceMatrix.needsUpdate = true;
        this.roadGroup.add(boxInst, bushInst, bloomInst);
      } else {
        boxGeo.dispose();
        bushGeo.dispose();
        bloomGeo.dispose();
      }
    }

    if (disconnected.length > 0) {
      const mat = new THREE.MeshBasicNodeMaterial({ color: 0xe39b2e, transparent: true, opacity: 0.28, depthWrite: false });
      const inst = new THREE.InstancedMesh(stripeGeo, mat, disconnected.length);
      disconnected.forEach((it, i) => {
        dummy.position.set(it.wx, 0.18, it.wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(inst);
    } else {
      stripeGeo.dispose();
    }

    if (locked.length > 0) {
      const lockGeo = new THREE.RingGeometry(MAP_CONFIG.cellSize * 0.36, MAP_CONFIG.cellSize * 0.45, 4);
      lockGeo.rotateX(-Math.PI * 0.5);
      lockGeo.rotateY(Math.PI * 0.25);
      const lockMat = new THREE.MeshBasicNodeMaterial({ color: 0xe6b43c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
      const lockInst = new THREE.InstancedMesh(lockGeo, lockMat, locked.length);
      locked.forEach((it, i) => {
        dummy.position.set(it.wx, 0.22, it.wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lockInst.setMatrixAt(i, dummy.matrix);
      });
      lockInst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(lockInst);
    }

    if (lamps.length > 0) {
      const lampMat = new THREE.MeshStandardNodeMaterial({ color: 0x3a4046, roughness: 0.5, metalness: 0.6 });
      const poleInst = new THREE.InstancedMesh(poleGeo, lampMat, lamps.length);
      poleInst.castShadow = true;
      const bulbInst = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, lamps.length);
      lamps.forEach((it, i) => {
        dummy.position.set(it.wx + 3.45, 1.58, it.wz + 3.45);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(it.wx + 3.45, 3.16, it.wz + 3.45);
        dummy.updateMatrix();
        bulbInst.setMatrixAt(i, dummy.matrix);
      });
      poleInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;
      this.roadGroup.add(poleInst, bulbInst);
    } else {
      poleGeo.dispose();
      bulbGeo.dispose();
    }
  }

  private rebuildBuildings(): void {
    const aliveIds = new Set(this.geometry.buildings.map((b) => b.id));
    for (const [id, vis] of this.buildingVisuals) {
      if (!aliveIds.has(id)) {
        if (vis.houseHandle) vis.houseHandle.dispose();
        if (vis.patioAddon) this.disposePatio(vis.patioAddon);
        vis.windows?.dispose();
        if (isLodgingDef(vis.instance.defId)) disposeLodgingGroup(vis.root);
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
      const yawRad = b.yawDeg !== undefined ? (b.yawDeg * Math.PI) / 180 : b.rotation * (Math.PI * 0.5);
      const effectiveDesign = b.customDesign ?? (b.defId === 'house_custom' ? createDefaultCustomHouseDesign() : undefined);
      const designKey = effectiveDesign ? JSON.stringify(effectiveDesign) : '';
      const isNightNow = this.simHour < 6.2 || this.simHour >= 18.5;
      const isCommercialCustom = isCommercialCustomizable(b.defId);
      const commercialKey = isCommercialCustom
        ? `${b.businessStatus}_${isNightNow ? 1 : 0}_${JSON.stringify(b.commercialDesign ?? null)}`
        : '';
      const tierY = effectiveDesign || b.defId === 'mixed_shophouse' ? 1.0 : b.level === 3 ? 1.24 : b.level === 2 ? 1.12 : 1.0;

      let vis = this.buildingVisuals.get(b.id);
      if (!vis) {
        const root = new THREE.Group();
        let houseHandle: BuiltHouseHandle | undefined;
        let patioAddon: THREE.Group | undefined;
        if (effectiveDesign) {
          houseHandle = buildHouseMesh(effectiveDesign, { roofMode: 'show', showYardBase: b.defId === 'house_custom' });
          if (b.homeControls) houseHandle.applyControls(b.homeControls.lightsOn,b.homeControls.openWindows);
          root.add(houseHandle.group);
        } else if (b.defId === 'shop_cafe') {
          patioAddon = buildCommercialPatioAddon(b,isNightNow);
          root.add(patioAddon);
        } else if (b.defId === 'mixed_shophouse') {
          root.add(buildMixedShophouseMesh(b, isNightNow));
        } else if (isLodgingDef(b.defId)) {
          root.add(buildLodgingMesh(b, isNightNow));
        } else if (isProceduralLandscapeDef(b.defId)) {
          root.add(buildLandscapeMesh(b.defId, b.gx * 73 + b.gz * 31));
        } else if (isMajorProjectDef(b.defId)) {
          root.add(buildMajorProjectMesh(b.defId, isNightNow));
        } else {
          const modelKey = b.defId === 'landmark_cathedral' ? 'cathedral_exterior' : def.modelKey;
          const tmpl = this.templates.get(modelKey);
          if (tmpl) root.add(tmpl.clone(true));
          else {
            const fb = new THREE.Mesh(new THREE.BoxGeometry(def.width * 7, 5, def.depth * 7), new THREE.MeshStandardNodeMaterial({ color: def.swatchColor }));
            fb.position.y = 2.5;
            root.add(fb);
          }
          if (isCommercialCustom) {
            patioAddon = buildCommercialPatioAddon(b, isNightNow);
            root.add(patioAddon);
          }
        }
        root.position.set(cx, 0, cz);
        root.rotation.y = yawRad;
        root.scale.set(0.01, 0.01, 0.01);
        root.traverse((o) => { o.userData = { ...o.userData, buildingId: b.id }; });
        this.buildingGroup.add(root);
        vis = { instance: b, root, spawnProgress: 0, houseHandle, houseDesignKey: designKey, patioAddon, commercialKey };
        this.buildingVisuals.set(b.id, vis);
      } else {
        vis.instance = b;
        const def2 = BUILDING_DEFS[b.defId];
        const sz2 = getFootprintSize(def2.width, def2.depth, b.rotation);
        const [nx0, nz0] = gridToWorldCenter(b.gx, b.gz);
        vis.root.position.set(nx0 + (sz2.w - 1) * MAP_CONFIG.cellSize * 0.5, 0, nz0 + (sz2.d - 1) * MAP_CONFIG.cellSize * 0.5);
        vis.root.rotation.y = yawRad;
        if (effectiveDesign && designKey !== vis.houseDesignKey) {
          if (vis.houseHandle) {
            vis.root.remove(vis.houseHandle.group);
            vis.houseHandle.dispose();
          } else {
            // Replacing original detached GLB with player-edited house mesh
            while (vis.root.children.length > 0) vis.root.remove(vis.root.children[0]!);
            vis.upgradeCrown = undefined;
            vis.alertSprite = undefined;
          }
          vis.windows?.dispose();
          vis.windows = undefined;
          const hh = buildHouseMesh(effectiveDesign, { roofMode: 'show', showYardBase: b.defId === 'house_custom' });
          hh.group.traverse((o) => { o.userData = { ...o.userData, buildingId: b.id }; });
          vis.root.add(hh.group);
          if (b.homeControls) hh.applyControls(b.homeControls.lightsOn,b.homeControls.openWindows);
          vis.houseHandle = hh;
          vis.houseDesignKey = designKey;
        } else if (b.defId === 'mixed_shophouse' && commercialKey !== vis.commercialKey) {
          while (vis.root.children.length > 0) vis.root.remove(vis.root.children[0]!);
          vis.upgradeCrown = undefined;
          vis.alertSprite = undefined;
          vis.windows?.dispose();
          vis.windows = undefined;
          const sh = buildMixedShophouseMesh(b, isNightNow);
          sh.traverse((o) => { o.userData = { ...o.userData, buildingId: b.id }; });
          vis.root.add(sh);
          vis.commercialKey = commercialKey;
        } else if (isCommercialCustom && b.defId !== 'mixed_shophouse' && commercialKey !== vis.commercialKey) {
          if (vis.patioAddon) this.disposePatio(vis.patioAddon);
          const pa = buildCommercialPatioAddon(b, isNightNow);
          pa.traverse((o) => { o.userData = { ...o.userData, buildingId: b.id }; });
          vis.root.add(pa);
          vis.patioAddon = pa;
          vis.commercialKey = commercialKey;
        }
        if (vis.spawnProgress >= 1) vis.root.scale.set(1, tierY, 1);
      }
      {
        const room = lodging(b);
        const cap = room ? room.beds : def.housingCapacity;
        if (cap > 0) vis.windows ??= bindHomeWindows(vis.root, cap);
      }
      vis.root.visible = this.viewMode !== 'house_editor' || this.editorBuildingId !== b.id;

      // Autonomous residential upgrade golden roof jewel!
      if (b.level > 1 && !vis.upgradeCrown) {
        const jewel = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), this.crownMat);
        jewel.position.set(0, b.defId === 'house_detached' ? 7.8 : b.defId === 'house_townhouse' ? 10.5 : 18.5, 0);
        vis.root.add(jewel);
        vis.upgradeCrown = jewel;
      }

      // Heritage preservation plaque & warm lantern post for protected old buildings (`02-09`)
      if (b.isPreserved && !vis.heritagePlaque) {
        const plaqueGroup = new THREE.Group();
        const stoneMat = new THREE.MeshStandardNodeMaterial({ color: '#ddd2bd', roughness: 0.85 });
        const brassMat = new THREE.MeshStandardNodeMaterial({ color: '#d4a34a', roughness: 0.35, metalness: 0.72, emissive: '#9b6e22', emissiveIntensity: 0.22 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 0.28), stoneMat);
        base.position.set(0, 0.46, 0);
        base.castShadow = true;
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.08), brassMat);
        plate.position.set(0, 0.62, 0.14);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.4), stoneMat);
        cap.position.set(0, 0.98, 0);
        const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), brassMat);
        emblem.position.set(0, 1.32, 0);
        plaqueGroup.add(base, plate, cap, emblem);
        const defP = BUILDING_DEFS[b.defId];
        plaqueGroup.position.set(defP.width * 3.1, 0, defP.depth * 3.3);
        vis.root.add(plaqueGroup);
        vis.heritagePlaque = plaqueGroup;
      } else if (!b.isPreserved && vis.heritagePlaque) {
        vis.heritagePlaque.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) m.dispose();
          }
        });
        vis.root.remove(vis.heritagePlaque);
        vis.heritagePlaque = undefined;
      }

      const needsAlert = !b.roadConnected || b.businessStatus === 'suspended';
      if (needsAlert && !vis.alertSprite) {
        const diamond = new THREE.Mesh(this.alertGeo, !b.roadConnected ? this.alertAmberMat : this.alertRedMat);
        const h = b.defId === 'landmark_cathedral' ? 42 : b.defId === 'apartment_highrise' ? 34 : b.defId === 'work_office' ? 24 : b.defId === 'apartment_small' ? 20 : 11;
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
    this.selectionRing.position.set(vis.root.position.x, 0.24, vis.root.position.z);
    this.selectionRing.scale.setScalar(Math.max(def.width, def.depth) * MAP_CONFIG.cellSize * 0.62);
    this.selectionRing.visible = true;
  }

  public getSeatedCustomerCount(): number {
    return this.residentGroup.getActiveSeatedCount();
  }

  public syncResidents(buf: Float32Array, hour: number, reset: boolean, visualSeason?: SeasonId): void {
    this.simHour = hour;
    if (visualSeason && visualSeason !== this.activeSeason) {
      this.setVisualSeason(visualSeason);
    }
    this.residentGroup.sync(buf, reset);
    // Keep absent residents in their slots so a departure never moves another person's light.
    const homes = new Map<number, boolean[]>();
    for (let o = 0; o + RESIDENT_SYNC_STRIDE <= buf.length; o += RESIDENT_SYNC_STRIDE) {
      const id = buf[o + 12]!;
      if (!homes.has(id)) homes.set(id, []);
      homes.get(id)!.push(buf[o + 4] === 0);
    }
    for (const [id, vis] of this.buildingVisuals) {
      vis.windows?.update(vis.instance.homeControls?.lightsOn === false ? [] : homes.get(id) ?? []);
    }

    // The Worker assigns the exact shop and chair. Never borrow a neighbouring terrace.
    const patioMap = new Map<number, PatioSeatPose>();
    const seats = new Map<number,PatioSeatPose[]>();
    for (let o = 0; o + RESIDENT_SYNC_STRIDE <= buf.length; o += RESIDENT_SYNC_STRIDE) {
      if (buf[o + 11] === -2) {
        const shop = this.buildingVisuals.get(buf[o + 10]!)?.instance;
        if (shop) patioMap.set(buf[o]!, {x:buf[o+1]!,z:buf[o+2]!,y:0.03,
          heading:getBuildingCenterAndYaw(shop).yawRad,seated:false});
        continue;
      }
      if (buf[o + 4] !== 4 || buf[o + 11]! < 0) continue;
      const id = buf[o + 10]!;
      const shop = this.buildingVisuals.get(id)?.instance;
      if (!shop) continue;
      if (!seats.has(id)) seats.set(id,computePatioSeatsWorld(shop));
      const pose = seats.get(id)?.[buf[o + 11]!];
      if (pose) patioMap.set(buf[o]!,pose);
    }
    this.residentGroup.setPatioOverrides(patioMap.size > 0 ? patioMap : null);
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
      if (!isInsideGrid(c.x, c.z) || isTerrainBlocked(c.x, c.z, this.geometry.landscape) || occupied.has(k)) return { ...c, status: 'blocked' as const };
      if (this.roadSet.has(k)) return { ...c, status: 'exists' as const };
      return { ...c, status: 'new' as const };
    });
  }

  private buildFootprintInputs(): BuildingFootprintInput[] {
    return this.geometry.buildings.map((b) => {
      const def = BUILDING_DEFS[b.defId];
      return {
        id: b.id,
        gx: b.gx,
        gz: b.gz,
        width: def.width,
        depth: def.depth,
        rotation: b.rotation,
        requiresRoad: def.requiresRoad,
      };
    });
  }

  private addAutoRoadOverlay(plan: {
    added: number[];
    removed: number[];
    kept: number[];
    entryCell: { x: number; z: number } | null;
    blockerCell?: { x: number; z: number };
  }): void {
    const padSize = MAP_CONFIG.cellSize * 0.88;
    const addTile = (x: number, z: number, color: number, opacity: number, y: number, h = 0.22) => {
      const [wx, wz] = gridToWorldCenter(x, z);
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(padSize, h, padSize),
        new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      m.position.set(wx, y, wz);
      this.previewGroup.add(m);
    };
    for (const rk of plan.kept) {
      const c = keyToCell(rk);
      addTile(c.x, c.z, 0x56a8c7, 0.42, 0.22, 0.14);
    }
    for (const rk of plan.added) {
      const c = keyToCell(rk);
      addTile(c.x, c.z, 0x22b58e, 0.62, 0.25, 0.20);
    }
    for (const rk of plan.removed) {
      const c = keyToCell(rk);
      addTile(c.x, c.z, 0xe05a52, 0.66, 0.27, 0.24);
    }
    if (plan.entryCell) {
      const [ex, ez] = gridToWorldCenter(plan.entryCell.x, plan.entryCell.z);
      const pin = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshBasicNodeMaterial({ color: 0x199973, transparent: true, opacity: 0.92 }),
      );
      pin.position.set(ex, 2.2, ez);
      this.previewGroup.add(pin);
    }
    if (plan.blockerCell) {
      addTile(plan.blockerCell.x, plan.blockerCell.z, 0xe6952e, 0.72, 0.30, 0.30);
    }
  }

  private rebuildPreview(): void {
    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    while (this.previewGroup.children.length > 0) {
      const c = this.previewGroup.children.pop()!;
      c.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        if (mesh.material && !Array.isArray(mesh.material) && !disposedMats.has(mesh.material)) {
          disposedMats.add(mesh.material);
          mesh.material.dispose();
        }
      });
    }
    if (this.viewMode !== 'city' || !this.hoverCell || this.activeTool.kind === 'select') {
      this.callbacks.onCellHover?.(this.hoverCell?.x ?? null, this.hoverCell?.z ?? null);
      return;
    }

    const { x: gx, z: gz } = this.hoverCell;
    if (this.activeTool.kind === 'demolish') {
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.96, 0.35, MAP_CONFIG.cellSize * 0.96), new THREE.MeshBasicNodeMaterial({ color: 0xd94b45, transparent: true, opacity: 0.45, depthWrite: false }));
      pad.position.set(wx, 0.25, wz);
      this.previewGroup.add(pad);
      this.callbacks.onCellHover?.(gx, gz);
      return;
    }

    if (this.activeTool.kind === 'lock_road') {
      const [wx, wz] = gridToWorldCenter(gx, gz);
      const rk = cellKey(gx, gz);
      const hasRoad = this.roadSet.has(rk);
      const isLocked = this.lockedRoadSet.has(rk);
      const color = !hasRoad ? 0x9aa4ad : isLocked ? 0xe05a52 : 0xe6b43c;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.94, 0.30, MAP_CONFIG.cellSize * 0.94), new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity: 0.52, depthWrite: false }));
      pad.position.set(wx, 0.24, wz);
      this.previewGroup.add(pad);
      this.callbacks.onCellHover?.(gx, gz, undefined, hasRoad ? (isLocked ? '点击解锁这段道路' : '点击锁定这段道路') : '此处无道路');
      return;
    }

    if (this.activeTool.kind === 'move') {
      const moveTool = this.activeTool;
      const b = this.geometry.buildings.find((item) => item.id === moveTool.buildingId);
      if (!b) {
        this.callbacks.onCellHover?.(gx, gz);
        return;
      }
      const def = BUILDING_DEFS[b.defId];
      const rot = this.activeTool.rotation;
      const prevSz = getFootprintSize(def.width, def.depth, b.rotation);
      const [px0, pz0] = gridToWorldCenter(b.gx, b.gz);
      const oldPad = new THREE.Mesh(
        new THREE.BoxGeometry(prevSz.w * MAP_CONFIG.cellSize * 0.92, 0.26, prevSz.d * MAP_CONFIG.cellSize * 0.92),
        new THREE.MeshBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity: 0.30, depthWrite: false }),
      );
      oldPad.position.set(px0 + (prevSz.w - 1) * MAP_CONFIG.cellSize * 0.5, 0.16, pz0 + (prevSz.d - 1) * MAP_CONFIG.cellSize * 0.5);
      this.previewGroup.add(oldPad);

      const { w, d } = getFootprintSize(def.width, def.depth, rot);
      const [x0, z0] = gridToWorldCenter(gx, gz);
      const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
      const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;

      const occupied = new Set<number>();
      for (const ob of this.geometry.buildings) {
        if (ob.id === b.id) continue;
        const bd = BUILDING_DEFS[ob.defId];
        const sz = getFootprintSize(bd.width, bd.depth, ob.rotation);
        for (let ix = 0; ix < sz.w; ix++) for (let iz = 0; iz < sz.d; iz++) occupied.add(cellKey(ob.gx + ix, ob.gz + iz));
      }
      let blocked = gx === b.gx && gz === b.gz && rot === b.rotation;
      for (let ix = 0; ix < w; ix++) for (let iz = 0; iz < d; iz++) {
        const k = cellKey(gx + ix, gz + iz);
        if (!isInsideGrid(gx + ix, gz + iz) || isTerrainBlocked(gx + ix, gz + iz, this.geometry.landscape) || this.roadSet.has(k) || occupied.has(k)) blocked = true;
      }

      const plan =
        !blocked && this.autoRoadEnabled
          ? planAutoRoad({
              landscape: this.geometry.landscape,
              roads: this.roadSet,
              connectedRoads: this.connectedRoadSet,
              roadSources: this.roadSourceMap,
              lockedRoads: this.lockedRoadSet,
              buildings: this.buildFootprintInputs(),
              target: { gx, gz, width: def.width, depth: def.depth, rotation: rot, requiresRoad: def.requiresRoad },
              movingBuilding: { id: b.id, prevGx: b.gx, prevGz: b.gz, prevRotation: b.rotation },
            })
          : undefined;

      if (plan) this.addAutoRoadOverlay(plan);

      const disconnected = def.requiresRoad && plan ? !plan.connected : false;
      const baseColor = blocked ? 0xd94b45 : disconnected ? 0xe39b2e : 0x2c9e82;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w * MAP_CONFIG.cellSize * 0.96, 0.34, d * MAP_CONFIG.cellSize * 0.96),
        new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.44, depthWrite: false }),
      );
      pad.position.set(cx, 0.20, cz);
      this.previewGroup.add(pad);

      const modelKey = def.id === 'landmark_cathedral' ? 'cathedral_exterior' : def.modelKey;
      let tmpl = this.templates.get(modelKey);
      if (!tmpl && def.id === 'house_custom') {
        if (!this.editorCustomPreviewTemplate) {
          this.editorCustomPreviewTemplate = buildHouseMesh(createDefaultCustomHouseDesign(), { roofMode: 'show', showYardBase: false }).group;
        }
        tmpl = this.editorCustomPreviewTemplate;
      } else if (!tmpl && def.id === 'mixed_shophouse') {
        tmpl = buildMixedShophouseMesh(
          {
            id: -1,
            defId: 'mixed_shophouse',
            gx: 0,
            gz: 0,
            rotation: rot,
            commercialDesign: b.commercialDesign,
            level: 1,
            upgradeProgress: 0,
            roadConnected: true,
            hasAnyAdjacentRoad: true,
            builtDay: 1,
            businessFund: 0,
            businessStatus: 'active',
            daysUnprofitable: 0,
            suspendedDays: 0,
            todayRevenue: 0,
            todayPayroll: 0,
            todayImports: 0,
            todayCustomers: 0,
            lastDayRevenue: 0,
            lastDayPayroll: 0,
            lastDayCustomers: 0,
            residentIds: [],
            workerIds: [],
            variant: 0,
            accessCell: null,
          },
          false,
        );
      } else if (!tmpl && isProceduralLandscapeDef(def.id)) {
        tmpl = buildLandscapeMesh(def.id, 0);
      }
      if (tmpl) {
        const ghost = tmpl.clone(true);
        const gm = new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.56, depthWrite: false });
        ghost.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) { m.material = gm; m.castShadow = false; }
        });
        ghost.position.set(cx, 0.08, cz);
        const gYaw = this.activeTool.kind === 'move' && this.activeTool.yawDeg !== undefined
          ? (this.activeTool.yawDeg * Math.PI) / 180
          : b.yawDeg !== undefined
            ? (b.yawDeg * Math.PI) / 180
            : rot * (Math.PI * 0.5);
        ghost.rotation.y = gYaw;
        this.previewGroup.add(ghost);
      }
      this.callbacks.onCellHover?.(
        gx,
        gz,
        0,
        disconnected ? (plan?.blockerReason ?? '新位置未连通街道') : blocked ? '此处无法移动放置' : undefined,
        plan
          ? {
              autoAdded: plan.added.length,
              autoRemoved: plan.removed.length,
              autoKept: plan.kept.length,
              autoBlocked: plan.blocked,
            }
          : undefined,
      );
      return;
    }

    if (this.activeTool.defId === 'road') {
      const occupied = new Set<number>();
      for (const b of this.geometry.buildings) {
        const bd = BUILDING_DEFS[b.defId];
        const sz = getFootprintSize(bd.width, bd.depth, b.rotation);
        for (let ix = 0; ix < sz.w; ix++) for (let iz = 0; iz < sz.d; iz++) occupied.add(cellKey(b.gx + ix, b.gz + iz));
      }
      const isCreative = this.gameMode === 'creative';

      if (this.roadDrawMode === 'style') {
        const targets = this.stylePaintTrail.length > 0 ? this.stylePaintTrail : [{ x: gx, z: gz }];
        for (const c of targets) {
          const [wx, wz] = gridToWorldCenter(c.x, c.z);
          const hasRoad = this.roadSet.has(cellKey(c.x, c.z));
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.94, 0.3, MAP_CONFIG.cellSize * 0.94),
            new THREE.MeshBasicNodeMaterial({ color: hasRoad ? 0x22b58e : 0x9aa4ad, transparent: true, opacity: 0.56, depthWrite: false }),
          );
          m.position.set(wx, 0.25, wz);
          this.previewGroup.add(m);
        }
        const hasHere = this.roadSet.has(cellKey(gx, gz));
        this.callbacks.onCellHover?.(gx, gz, 0, hasHere ? undefined : '请点击已有街道切换路面材质');
        return;
      }

      if (this.roadDrawMode === 'curve') {
        let cells: Array<GridCell & { status: 'new' | 'exists' | 'blocked' }> = [];
        let splinePts: Array<[number, number]> | null = null;
        let warning: string | undefined;
        if (!this.curveStart) {
          cells = classifyRoadCells([{ x: gx, z: gz }], this.roadSet, occupied, this.geometry.landscape);
          warning = '步骤 1/3：点击曲线起点';
        } else if (!this.curveControl) {
          const ctrl = suggestCurveControlPoint(this.curveStart, { x: gx, z: gz }, this.curveFlip);
          cells = classifyRoadCells(planCurveRoadCells(this.curveStart, ctrl, { x: gx, z: gz }), this.roadSet, occupied, this.geometry.landscape);
          splinePts = sampleCurveWorldPoints(this.curveStart, ctrl, { x: gx, z: gz }, 24);
          warning = '步骤 2/3：点击确定弯曲控制点（F 翻转弯向）';
        } else {
          cells = classifyRoadCells(planCurveRoadCells(this.curveStart, this.curveControl, { x: gx, z: gz }), this.roadSet, occupied, this.geometry.landscape);
          splinePts = sampleCurveWorldPoints(this.curveStart, this.curveControl, { x: gx, z: gz }, 28);
          warning = '步骤 3/3：点击确认弧线终点';
        }
        const cost = cells.filter((c) => c.status === 'new').length * BUILDING_DEFS.road.cost;
        for (const c of cells) {
          const [wx, wz] = gridToWorldCenter(c.x, c.z);
          const col = c.status === 'blocked' ? 0xd94b45 : c.status === 'exists' ? 0x7b8994 : (isCreative || cost <= this.treasurySnapshot) ? 0x22b58e : 0xd94b45;
          const m = new THREE.Mesh(new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.9, 0.28, MAP_CONFIG.cellSize * 0.9), new THREE.MeshBasicNodeMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false }));
          m.position.set(wx, 0.23, wz);
          this.previewGroup.add(m);
        }
        if (splinePts && splinePts.length >= 2) {
          const pts = splinePts.map(([px, pz]) => new THREE.Vector3(px, 0.52, pz));
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const lineMat = new THREE.LineBasicNodeMaterial({ color: 0xfef3c7 });
          this.previewGroup.add(new THREE.Line(lineGeo, lineMat));
          if (this.curveStart) {
            const [sx, sz] = gridToWorldCenter(this.curveStart.x, this.curveStart.z);
            const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), new THREE.MeshBasicNodeMaterial({ color: 0x22b58e }));
            pin.position.set(sx, 1.35, sz);
            this.previewGroup.add(pin);
          }
          if (this.curveControl) {
            const [cx, cz] = gridToWorldCenter(this.curveControl.x, this.curveControl.z);
            const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), new THREE.MeshBasicNodeMaterial({ color: 0xf59e0b }));
            pin.position.set(cx, 1.4, cz);
            this.previewGroup.add(pin);
          }
        }
        this.callbacks.onCellHover?.(gx, gz, cost, warning);
        return;
      }

      if (this.roadDrawMode === 'freehand') {
        const raw = this.freehandTrail.length > 0 ? planFreehandRoadCells(this.freehandTrail) : [{ x: gx, z: gz }];
        const cells = classifyRoadCells(raw, this.roadSet, occupied, this.geometry.landscape);
        const cost = cells.filter((c) => c.status === 'new').length * BUILDING_DEFS.road.cost;
        for (const c of cells) {
          const [wx, wz] = gridToWorldCenter(c.x, c.z);
          const col = c.status === 'blocked' ? 0xd94b45 : c.status === 'exists' ? 0x7b8994 : (isCreative || cost <= this.treasurySnapshot) ? 0x1aa89a : 0xd94b45;
          const m = new THREE.Mesh(new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.92, 0.3, MAP_CONFIG.cellSize * 0.92), new THREE.MeshBasicNodeMaterial({ color: col, transparent: true, opacity: 0.56, depthWrite: false }));
          m.position.set(wx, 0.24, wz);
          this.previewGroup.add(m);
        }
        this.callbacks.onCellHover?.(gx, gz, cost);
        return;
      }

      const s = this.roadDragStart ?? { x: gx, z: gz };
      const cells = this.getRoadLinePreviewCells(s.x, s.z, gx, gz);
      const cost = cells.filter((c) => c.status === 'new').length * BUILDING_DEFS.road.cost;
      for (const c of cells) {
        const [wx, wz] = gridToWorldCenter(c.x, c.z);
        const col = c.status === 'blocked' ? 0xd94b45 : c.status === 'exists' ? 0x7b8994 : (isCreative || cost <= this.treasurySnapshot) ? 0x2e94bd : 0xd94b45;
        const m = new THREE.Mesh(new THREE.BoxGeometry(MAP_CONFIG.cellSize * 0.94, 0.32, MAP_CONFIG.cellSize * 0.94), new THREE.MeshBasicNodeMaterial({ color: col, transparent: true, opacity: 0.56, depthWrite: false }));
        m.position.set(wx, 0.24, wz);
        this.previewGroup.add(m);
      }
      this.callbacks.onCellHover?.(gx, gz, cost);
      return;
    }

    const def = BUILDING_DEFS[this.activeTool.defId];
    const buildTool = this.activeTool;
    const rot = buildTool.rotation;
    const cost = buildTool.blueprintCost ?? def.cost;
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
    const isCreative = this.gameMode === 'creative';
    let blocked = !isCreative && ((def.unlockMilestone > 0 && !this.unlockedMilestones.has(def.unlockMilestone)) || this.treasurySnapshot < cost);
    for (let ix = 0; ix < w; ix++) for (let iz = 0; iz < d; iz++) {
      const k = cellKey(gx + ix, gz + iz);
      if (!isInsideGrid(gx + ix, gz + iz) || isTerrainBlocked(gx + ix, gz + iz, this.geometry.landscape) || this.roadSet.has(k) || occupied.has(k)) blocked = true;
    }

    let autoPlan: ReturnType<typeof planAutoRoad> | undefined;
    let adjConnected = !def.requiresRoad;
    if (!blocked && def.requiresRoad && this.autoRoadEnabled) {
      autoPlan = planAutoRoad({
        landscape: this.geometry.landscape,
        roads: this.roadSet,
        connectedRoads: this.connectedRoadSet,
        roadSources: this.roadSourceMap,
        lockedRoads: this.lockedRoadSet,
        buildings: this.buildFootprintInputs(),
        target: { gx, gz, width: def.width, depth: def.depth, rotation: rot, requiresRoad: def.requiresRoad },
      });
      adjConnected = autoPlan.connected;
      this.addAutoRoadOverlay(autoPlan);
    } else if (def.requiresRoad) {
      for (let ix = 0; ix < w; ix++) if (this.connectedRoadSet.has(cellKey(gx + ix, gz - 1)) || this.connectedRoadSet.has(cellKey(gx + ix, gz + d))) adjConnected = true;
      for (let iz = 0; iz < d; iz++) if (this.connectedRoadSet.has(cellKey(gx - 1, gz + iz)) || this.connectedRoadSet.has(cellKey(gx + w, gz + iz))) adjConnected = true;
    }

    const baseColor = blocked ? 0xd94b45 : !adjConnected ? 0xe39b2e : 0x2c9e82;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(w * MAP_CONFIG.cellSize * 0.96, 0.34, d * MAP_CONFIG.cellSize * 0.96), new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.44, depthWrite: false }));
    pad.position.set(cx, 0.20, cz);
    this.previewGroup.add(pad);

    const modelKey = def.id === 'landmark_cathedral' ? 'cathedral_exterior' : def.modelKey;
    let tmpl: THREE.Object3D | undefined;
    if (buildTool.blueprintDesign) {
      const nextKey = `${buildTool.blueprintId ?? 'bp'}_${buildTool.mirroredX ? 'mx' : 'n'}_${buildTool.styleVariantId ?? 'orig'}_${buildTool.blueprintDesign.widthM}_${buildTool.blueprintDesign.depthM}_${buildTool.blueprintDesign.roofStyle}`;
      if (this.bpPreviewKey !== nextKey || !this.bpPreviewHandle) {
        this.bpPreviewHandle?.dispose();
        this.bpPreviewHandle = buildHouseMesh(buildTool.blueprintDesign, { roofMode: 'show', showYardBase: false });
        this.bpPreviewKey = nextKey;
      }
      tmpl = this.bpPreviewHandle.group;
    } else {
      tmpl = this.templates.get(modelKey);
      if (!tmpl && def.id === 'house_custom') {
        if (!this.editorCustomPreviewTemplate) {
          this.editorCustomPreviewTemplate = buildHouseMesh(createDefaultCustomHouseDesign(), { roofMode: 'show', showYardBase: false }).group;
        }
        tmpl = this.editorCustomPreviewTemplate;
      } else if (!tmpl && def.id === 'mixed_shophouse') {
        tmpl = buildMixedShophouseMesh(
          {
            id: -1,
            defId: 'mixed_shophouse',
            gx: 0,
            gz: 0,
            rotation: rot,
            commercialDesign: buildTool.commercialDesign,
            level: 1,
            upgradeProgress: 0,
            roadConnected: true,
            hasAnyAdjacentRoad: true,
            builtDay: 1,
            businessFund: 0,
            businessStatus: 'active',
            daysUnprofitable: 0,
            suspendedDays: 0,
            todayRevenue: 0,
            todayPayroll: 0,
            todayImports: 0,
            todayCustomers: 0,
            lastDayRevenue: 0,
            lastDayPayroll: 0,
            lastDayCustomers: 0,
            residentIds: [],
            workerIds: [],
            variant: 0,
            accessCell: null,
          },
          false,
        );
      } else if (!tmpl && isProceduralLandscapeDef(def.id)) {
        tmpl = buildLandscapeMesh(def.id, 0);
      }
    }
    if (tmpl) {
      const ghost = tmpl.clone(true);
      const gm = new THREE.MeshBasicNodeMaterial({ color: baseColor, transparent: true, opacity: 0.55, depthWrite: false });
      ghost.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.material = gm; m.castShadow = false; }
      });
      ghost.position.set(cx, 0.08, cz);
      const gYaw = buildTool.yawDeg !== undefined
        ? (buildTool.yawDeg * Math.PI) / 180
        : rot * (Math.PI * 0.5);
      ghost.rotation.y = gYaw;
      this.previewGroup.add(ghost);
    }
    this.callbacks.onCellHover?.(
      gx,
      gz,
      cost,
      !blocked && !adjConnected ? (autoPlan?.blockerReason ?? '未连通街道') : undefined,
      autoPlan
        ? {
            autoAdded: autoPlan.added.length,
            autoRemoved: autoPlan.removed.length,
            autoKept: autoPlan.kept.length,
            autoBlocked: autoPlan.blocked,
          }
        : undefined,
    );
  }

  private refreshHover(): void {
    const pt = this.raycastGround();
    const g = pt && worldToGrid(pt.x, pt.z);
    const cell = g && isInsideGrid(g.x, g.z) ? g : null;
    if (cell?.x === this.hoverCell?.x && cell?.z === this.hoverCell?.z) return;
    this.hoverCell = cell;
    this.rebuildPreview();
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

  private canEdgeScroll(buttons: number): boolean {
    if (this.viewMode !== 'city' || this.titleOrbit) return false;
    if (this.lastPointerType !== 'mouse') return false;
    if (this.isRotating || this.leftRotated || this.isPanningDrag) return false;
    if (
      buttons &&
      !this.roadDragStart &&
      this.freehandTrail.length === 0 &&
      this.stylePaintTrail.length === 0
    ) {
      return false;
    }
    return !document.querySelector('.fixed.inset-0.z-40');
  }

  private computeEdgeAxis(pos: number, size: number): number {
    const band = CityRenderer.EDGE_BAND_PX;
    const hi = Math.max(0, Math.min(1, 1 - (size - 1 - pos) / band));
    const lo = Math.max(0, Math.min(1, 1 - pos / band));
    return hi - lo;
  }

  private applyViewportExitEdge(e: MouseEvent): boolean {
    if (!this.canEdgeScroll(e.buttons)) return false;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const band = CityRenderer.EDGE_BAND_PX;
    const tol = CityRenderer.VIEWPORT_EXIT_TOL_PX;
    const exitX =
      e.clientX <= tol
        ? -1
        : e.clientX >= w - 1 - tol
          ? 1
          : this.edgeX !== 0 && (e.clientX <= band || e.clientX >= w - 1 - band)
            ? Math.sign(this.edgeX)
            : 0;
    const exitY =
      e.clientY <= tol
        ? -1
        : e.clientY >= h - 1 - tol
          ? 1
          : this.edgeZ !== 0 && (e.clientY <= band || e.clientY >= h - 1 - band)
            ? Math.sign(this.edgeZ)
            : 0;
    if (exitX === 0 && exitY === 0) return false;
    this.edgeX = exitX;
    this.edgeZ = exitY;
    return true;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    const sig = this.eventAbort.signal;

    window.addEventListener('resize', () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }, { signal: sig });

    dom.addEventListener('contextmenu', (e) => e.preventDefault(), { signal: sig });

    const stopEdge = () => {
      this.edgeX = this.edgeZ = 0;
      this.overCanvas = false;
    };
    const cancelGesture = () => {
      stopEdge();
      this.isRotating = this.isPanningDrag = this.isFPLooking = false;
      this.leftDown = this.leftRotated = false;
      this.keys.clear();
      if (this.roadDragStart) {
        this.roadDragStart = null;
        this.rebuildPreview();
      }
    };
    document.addEventListener('pointerlockchange', () => {
      this.ignoreFirstMove = true;
      if (this.viewMode === 'city') this.releaseMouse();
    }, { signal: sig });
    dom.addEventListener('pointerleave', (e) => {
      this.ignoreFirstMove = true;
      this.overCanvas = false;
      // In non-fullscreen windows, leaving the viewport at an edge (e.g. up into browser chrome or down to taskbar)
      // should keep edge scrolling active until the pointer re-enters or the window loses focus.
      if (e.relatedTarget !== null || !this.applyViewportExitEdge(e)) {
        this.edgeX = this.edgeZ = 0;
      }
    }, { signal: sig });
    document.documentElement.addEventListener('mouseleave', (e) => {
      this.overCanvas = false;
      if (e.relatedTarget !== null || !this.applyViewportExitEdge(e)) {
        this.edgeX = this.edgeZ = 0;
      }
    }, { signal: sig });
    window.addEventListener('pointermove', (e) => {
      this.lastPointerType = e.pointerType;
      if (e.target !== dom) {
        this.overCanvas = false;
        if (!this.roadDragStart && this.freehandTrail.length === 0 && this.stylePaintTrail.length === 0) {
          this.edgeX = this.edgeZ = 0;
        }
      } else if (!this.canEdgeScroll(e.buttons)) {
        this.edgeX = this.edgeZ = 0;
      }
    }, { signal: sig });
    window.addEventListener('blur', cancelGesture, { signal: sig });
    window.addEventListener('pointercancel', cancelGesture, { signal: sig });
    document.addEventListener('visibilitychange', cancelGesture, { signal: sig });

    dom.addEventListener('pointerdown', (e) => {
      this.lastPointerType = e.pointerType;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.pointerDownPos = { x: e.clientX, y: e.clientY };

      if (this.viewMode !== 'city') {
        if (this.viewMode !== 'house_editor' && e.pointerType === 'mouse' && e.button === 0 && !document.pointerLockElement) {
          dom.requestPointerLock?.()?.catch(() => {}); // Free look still works if Chrome declines.
        }
        if (this.viewMode === 'house_editor' && this.editorCameraMode === 'eye' && e.button === 0) {
          this.fpEyePointerStart = { x: e.clientX, y: e.clientY };
        }
        this.isFPLooking = true;
        return;
      }

      this.edgeX = this.edgeZ = 0;
      if (e.button === 0) this.leftDown = true;
      if (e.button === 2) {
        this.isRotating = true;
        this.rightDownPos = { x: e.clientX, y: e.clientY };
      }
      else if (e.button === 1) this.isPanningDrag = true;
      else if (e.button === 0 && this.activeTool.kind === 'build' && this.activeTool.defId === 'road') {
        this.updatePointerNDC(e);
        const pt = this.raycastGround();
        if (pt) {
          const g = worldToGrid(pt.x, pt.z);
          if (isInsideGrid(g.x, g.z)) {
            this.hoverCell = g;
            if (this.roadDrawMode === 'line') {
              this.roadDragStart = g;
            } else if (this.roadDrawMode === 'freehand') {
              this.freehandTrail = [g];
            } else if (this.roadDrawMode === 'style') {
              this.stylePaintTrail = [g];
              this.stylePaintSeen = new Set([cellKey(g.x, g.z)]);
            } else if (this.roadDrawMode === 'curve') {
              if (!this.curveStart) {
                this.curveStart = g;
              } else if (!this.curveControl) {
                this.curveControl = g;
              } else {
                const cells = planCurveRoadCells(this.curveStart, this.curveControl, g);
                this.callbacks.onPlaceRoadCells?.(cells, this.roadStyleSelection);
                this.curveStart = null;
                this.curveControl = null;
              }
            }
            this.rebuildPreview();
          }
        }
      }
    }, { signal: sig });

    dom.addEventListener('pointermove', (e) => {
      this.lastPointerType = e.pointerType;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };

      if (this.viewMode === 'house_editor') {
        if (this.isFPLooking || document.pointerLockElement === dom) {
          const mx = document.pointerLockElement === dom ? e.movementX : dx;
          const my = document.pointerLockElement === dom ? e.movementY : dy;
          if (this.editorCameraMode === 'eye') {
            this.fpYaw -= mx * 0.0045;
            this.fpPitch = Math.max(-0.95, Math.min(0.95, this.fpPitch - my * 0.0045));
          } else {
            this.editorOrbitYaw -= mx * 0.0065;
            this.editorOrbitPitch = Math.max(0.25, Math.min(1.49, this.editorOrbitPitch + my * 0.0055));
          }
        }
        return;
      }

      if (this.viewMode !== 'city') {
        if (this.ignoreFirstMove || e.altKey) {
          this.ignoreFirstMove = false;
          return;
        }
        if (this.isFPLooking || e.pointerType === 'mouse' || document.pointerLockElement === dom) {
          const mx = e.pointerType === 'mouse' ? e.movementX : dx;
          const my = e.pointerType === 'mouse' ? e.movementY : dy;
          this.fpYaw -= mx * 0.004;
          this.fpPitch = Math.max(-1.15, Math.min(1.22, this.fpPitch - my * 0.004));
        }
        return;
      }

      this.updatePointerNDC(e);
      this.overCanvas = true;
      if (this.leftDown && !(this.activeTool.kind === 'build' && this.activeTool.defId === 'road')) {
        if (!this.leftRotated && Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 4) {
          this.leftRotated = true;
          dom.setPointerCapture(e.pointerId);
        }
      }
      if (this.isRotating || this.leftRotated) {
        this.camYawDesired -= dx * 0.0065;
        this.camPitchDesired = Math.max(0.28, Math.min(1.28, this.camPitchDesired + dy * 0.0055));
        return;
      }
      if (this.isPanningDrag && (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 4 || e.button === 1)) {
        this.followResidentId = null;
        const speed = this.camDistance * 0.00145;
        const cos = Math.cos(this.camYaw);
        const sin = Math.sin(this.camYaw);
        this.camTargetDesired.x -= (dx * cos - dy * sin) * speed;
        this.camTargetDesired.z -= (dx * sin + dy * cos) * speed;
        this.clampTarget();
        return;
      }

      if (this.canEdgeScroll(e.buttons)) {
        // Full speed at the outermost pixel, easing in across EDGE_BAND_PX.
        this.edgeX = this.computeEdgeAxis(e.clientX, window.innerWidth);
        this.edgeZ = this.computeEdgeAxis(e.clientY, window.innerHeight);
      } else {
        this.edgeX = this.edgeZ = 0;
      }
      this.refreshHover();
      if (this.leftDown && this.activeTool.kind === 'build' && this.activeTool.defId === 'road' && this.hoverCell) {
        if (this.roadDrawMode === 'freehand' && this.freehandTrail.length > 0) {
          const last = this.freehandTrail[this.freehandTrail.length - 1]!;
          if (last.x !== this.hoverCell.x || last.z !== this.hoverCell.z) {
            this.freehandTrail.push({ ...this.hoverCell });
            this.rebuildPreview();
          }
        } else if (this.roadDrawMode === 'style' && this.stylePaintTrail.length > 0) {
          const k = cellKey(this.hoverCell.x, this.hoverCell.z);
          if (!this.stylePaintSeen.has(k)) {
            this.stylePaintSeen.add(k);
            this.stylePaintTrail.push({ ...this.hoverCell });
            this.rebuildPreview();
          }
        }
      }
    }, { signal: sig });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) {
        this.isRotating = false;
        if (
          this.viewMode === 'city' &&
          this.activeTool.kind !== 'select' &&
          Math.hypot(e.clientX - this.rightDownPos.x, e.clientY - this.rightDownPos.y) <= 5
        ) {
          this.callbacks.onCancelTool?.();
        }
        return;
      }
      if (e.button === 1) { this.isPanningDrag = false; return; }
      if (this.viewMode === 'house_editor' && this.editorCameraMode === 'eye' && e.button === 0) {
        this.isFPLooking = false;
        const start = this.fpEyePointerStart;
        this.fpEyePointerStart = null;
        if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) <= 5) {
          this.triggerFirstPersonDecorAction();
        }
        return;
      }
      this.isFPLooking = false;
      this.isPanningDrag = false;
      const click = this.leftDown && !this.leftRotated;
      this.leftDown = this.leftRotated = false;
      if (!click || e.button !== 0 || this.viewMode !== 'city') return;

      if (e.target !== dom) {
        this.roadDragStart = null;
        return;
      }

      const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (this.activeTool.kind === 'build' && this.activeTool.defId === 'road') {
        if (this.roadDrawMode === 'line' && this.roadDragStart) {
          const end = this.hoverCell ?? this.roadDragStart;
          this.callbacks.onPlaceRoadLine?.(this.roadDragStart.x, this.roadDragStart.z, end.x, end.z, this.roadStyleSelection);
          this.roadDragStart = null;
          this.rebuildPreview();
          return;
        }
        if (this.roadDrawMode === 'freehand' && this.freehandTrail.length > 0) {
          const cells = planFreehandRoadCells(this.freehandTrail);
          this.callbacks.onPlaceRoadCells?.(cells, this.roadStyleSelection);
          this.freehandTrail = [];
          this.rebuildPreview();
          return;
        }
        if (this.roadDrawMode === 'style' && this.stylePaintTrail.length > 0) {
          this.callbacks.onSetRoadStyle?.(this.stylePaintTrail, this.roadStyleSelection);
          this.stylePaintTrail = [];
          this.stylePaintSeen.clear();
          this.rebuildPreview();
          return;
        }
        if (this.roadDrawMode === 'curve') {
          return;
        }
      }

      if (moved > 8 || this.titleOrbit) return;
      this.updatePointerNDC(e);
      this.refreshHover();

      if (this.activeTool.kind === 'demolish' && this.hoverCell) {
        this.callbacks.onDemolish?.(this.hoverCell.x, this.hoverCell.z);
        return;
      }
      if (this.activeTool.kind === 'lock_road' && this.hoverCell) {
        this.callbacks.onToggleRoadLock?.(this.hoverCell.x, this.hoverCell.z);
        return;
      }
      if (this.activeTool.kind === 'move' && this.hoverCell) {
        this.callbacks.onMoveBuilding?.(this.activeTool.buildingId, this.hoverCell.x, this.hoverCell.z, this.activeTool.rotation, this.activeTool.yawDeg);
        return;
      }
      if (this.activeTool.kind === 'build' && this.activeTool.defId !== 'road' && this.hoverCell) {
        const meta = this.activeTool.blueprintDesign
          ? {
              customDesign: structuredClone(this.activeTool.blueprintDesign),
              sourceBlueprintId: this.activeTool.blueprintId,
              sourceBlueprintName: this.activeTool.blueprintName,
            }
          : this.activeTool.commercialDesign
            ? {
                commercialDesign: structuredClone(this.activeTool.commercialDesign),
                sourceCommercialBlueprintId: this.activeTool.commercialBlueprintId,
                sourceCommercialBlueprintName: this.activeTool.commercialBlueprintName,
              }
            : undefined;
        this.callbacks.onPlaceBuilding?.(
          this.activeTool.defId,
          this.hoverCell.x,
          this.hoverCell.z,
          this.activeTool.rotation,
          this.activeTool.yawDeg,
          meta,
        );
        return;
      }

      this.raycaster.setFromCamera(this.pointerNDC, this.camera);
      const residentId = this.residentGroup.pick(this.raycaster);
      if (residentId !== undefined) {
        this.callbacks.onSelectResident?.(residentId);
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

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.viewMode === 'city') {
        this.camDistanceDesired = Math.max(24, Math.min(280, this.camDistanceDesired * (e.deltaY > 0 ? 1.12 : 0.89)));
      } else if (this.viewMode === 'house_editor' && this.editorCameraMode !== 'eye') {
        this.editorOrbitDist = Math.max(6.5, Math.min(34, this.editorOrbitDist * (e.deltaY > 0 ? 1.1 : 0.91)));
      }
    }, { passive: false, signal: sig });

    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (this.cafeConfirm && (e.code === 'Enter' || e.code === 'KeyX')) {
        e.preventDefault();
        if (!e.repeat) this.confirmCafe(e.code === 'Enter');
        return;
      }
      if (e.code === 'AltLeft' || e.code === 'AltRight') {
        if (document.pointerLockElement === dom) {
          e.preventDefault();
          this.releaseMouse();
        }
        return;
      }
      this.keys.add(e.code);
      if (e.code === 'Space' && this.viewMode !== 'city') {
        e.preventDefault();
        if (e.repeat) return;
        if (this.viewMode === 'first_person_city' && !this.homeView?.player && !this.cafePose) this.cityWalkPhysics.jump();
        else if (this.viewMode === 'cathedral_interior' && !this.cathSeated) this.cathedralScene?.physics.requestJump();
      }
      if (e.code === 'KeyE' && this.viewMode === 'cathedral_interior') {
        this.handleCathedralInteract();
      } else if (e.code === 'KeyE' && this.viewMode === 'first_person_city' && this.walkHousePrompt) {
        e.preventDefault();
        if (!e.repeat) this.useHomeAction();
      }
    }, { signal: sig });

    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); }, { signal: sig });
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

  private updateFirstPersonMovement(dt: number): void {
    let fwd = 0;
    let side = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) side -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) side += 1;
    if (this.keys.has('KeyQ')) this.fpYaw += dt * 1.4;
    if (this.keys.has('KeyE') && this.viewMode === 'first_person_city' && !this.walkHousePrompt) this.fpYaw -= dt * 1.4;

    const speed = (this.keys.has('ShiftLeft') ? 10.5 : 5.6) * dt;
    const sinY = Math.sin(this.fpYaw);
    const cosY = Math.cos(this.fpYaw);
    const dx = (-sinY * fwd + cosY * side) * speed;
    const dz = (-cosY * fwd - sinY * side) * speed;

    if (this.viewMode === 'first_person_city') {
      const sitting = !!this.homeView?.player || !!this.cafePose;
      const next = this.cityWalkPhysics.move(sitting ? 0 : dx, sitting ? 0 : dz, dt);
      this.fpPos.set(next.x, next.y, next.z);
      this.updateWalkHouseProximity(dt);
      // Detect proximity to placed Cathedral
      const cath = this.geometry.buildings.find((b) => b.defId === 'landmark_cathedral');
      if (cath) {
        const def = BUILDING_DEFS[cath.defId];
        const { w, d } = getFootprintSize(def.width, def.depth, cath.rotation);
        const [x0, z0] = gridToWorldCenter(cath.gx, cath.gz);
        const cx = x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5;
        const cz = z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5;
        this.callbacks.onNearCityCathedral?.(Math.hypot(this.fpPos.x - cx, this.fpPos.z - cz) < 42);
      } else {
        this.callbacks.onNearCityCathedral?.(false);
      }
    } else if (this.viewMode === 'cathedral_interior' && this.cathedralScene) {
      if (!this.cathSeated && !this.cathTalking) {
        const next = this.cathedralScene.physics.move(dx * 0.85, dz * 0.85, dt);
        this.fpPos.set(next.x, next.y, next.z);
      }
      const fwdVec = new THREE.Vector3(-sinY, 0, -cosY);
      this.cathedralScene.update(this.elapsedSec, dt, this.fpPos, fwdVec, this.cathTalking);
      if (this.elapsedSec - this.lastCathHudPush > 0.25) {
        this.lastCathHudPush = this.elapsedSec;
        this.callbacks.onCathedralState?.(
          this.cathedralScene.getInteractionState(this.fpPos, this.cathSeated, this.cathTalking),
        );
      }
    }

    const lookDir = new THREE.Vector3(
      -Math.sin(this.fpYaw) * Math.cos(this.fpPitch),
      Math.sin(this.fpPitch),
      -Math.cos(this.fpYaw) * Math.cos(this.fpPitch),
    );
    this.camera.position.copy(this.fpPos);
    const seat = this.homeView?.player, door = this.activeWalkHouseDoor;
    if (this.cafePose) {
      this.camera.position.set(this.cafePose.x,1.23,this.cafePose.z);
    } else if (seat && door) {
      const p = houseLocalToWorld(seat.x,seat.z,door.centerX,door.centerZ,door.yawRad);
      this.camera.position.set(p.x,this.fpPos.y - 0.5,p.z);
    }
    this.camera.lookAt(this.camera.position.clone().add(lookDir));
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawFrameMs = this.hasLastFrame ? Math.max(0, nowMs - this.lastFrameMs) : 0;
    const hadPrevFrame = this.hasLastFrame;
    this.lastFrameMs = nowMs;
    this.hasLastFrame = true;
    // Keep animation step clamped to protect physics/lerps, while recording raw unclamped frame intervals for telemetry.
    const dt = hadPrevFrame ? Math.min(0.05, Math.max(0.001, rawFrameMs / 1000)) : 1 / 60;
    this.elapsedSec += dt;

    if (this.viewMode === 'cathedral_interior' && this.cathedralScene) {
      this.updateFirstPersonMovement(dt);
      this.renderer.toneMappingExposure = 1.0;
      this.renderer.render(this.cathedralScene.scene, this.camera);
    } else {
      this.applyDayNightLighting();
      if (this.viewMode === 'house_editor') {
        this.updateHouseEditorCamera(dt);
      } else if (this.viewMode === 'first_person_city') {
        this.updateFirstPersonMovement(dt);
      } else {
        if (this.titleOrbit) {
          this.camYawDesired = -0.52 + Math.sin(this.elapsedSec * 0.14) * 0.14;
          const lake = this.landscape === 'lake';
          this.camTargetDesired.set(lake ? -55 : -72, 0, lake ? -52 : -4);
          this.camDistanceDesired = 122;
          this.camPitchDesired = 0.50;
          if (!lake && this.landscape !== 'valley') {
            this.camTargetDesired.set(-81, 0, -65);
            this.camDistanceDesired = this.landscape === 'forest' ? 96 : 136;
            this.camPitchDesired = this.landscape === 'coast' ? 0.57 : 0.42;
            if (this.landscape === 'sky') {
              this.camTargetDesired.set(-73, 2, -113);
              this.camPitchDesired = 0.34;
            } else if (this.landscape === 'volcano' || this.landscape === 'glacier') {
              this.camTargetDesired.set(-86, 18, -75);
              this.camDistanceDesired = 169;
              this.camPitchDesired = 0.33;
            }
          }
        } else {
          const moveSpeed = (this.keys.has('ShiftLeft') ? 1.85 : 1.0) * this.camDistance * 0.92;
          let fx = this.edgeX;
          let fz = this.edgeZ;
          if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fz -= 1;
          if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fz += 1;
          if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) fx -= 1;
          if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) fx += 1;
          if (fx !== 0 || fz !== 0) {
            this.followResidentId = null;
            const len = Math.max(1, Math.hypot(fx, fz));
            fx /= len; fz /= len;
            const cos = Math.cos(this.camYaw);
            const sin = Math.sin(this.camYaw);
            this.camTargetDesired.x += (fx * cos + fz * sin) * moveSpeed * dt;
            this.camTargetDesired.z += (-fx * sin + fz * cos) * moveSpeed * dt;
            this.clampTarget();
          }
          if (this.keys.has('KeyQ')) this.camYawDesired -= dt * 1.45;
          if (this.keys.has('KeyE')) this.camYawDesired += dt * 1.45;
        }

        if (this.followResidentId !== null) {
          const rv = this.residentGroup.getWalker(this.followResidentId);
          if (rv) {
            this.camTargetDesired.set(rv.curX, 0, rv.curZ);
            this.camDistanceDesired = Math.min(this.camDistanceDesired, 44);
          }
        }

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
        if (this.overCanvas && !this.titleOrbit && this.activeTool.kind !== 'select') {
          this.camera.updateMatrixWorld();
          this.refreshHover();
        }
      }

      // Starter road beacon
      if (this.starterBeacon) {
        const showBeacon = this.viewMode === 'city' && !this.titleOrbit && this.connectedRoadSet.size <= MAP_CONFIG.starterRoadEndX + 2;
        this.starterBeacon.visible = showBeacon;
        if (showBeacon) {
          const pulse = 1 + Math.sin(this.elapsedSec * 3.4) * 0.18;
          this.starterBeacon.children[0]!.scale.set(pulse, pulse, 1);
          this.starterBeacon.children[1]!.position.y = 5.4 + Math.sin(this.elapsedSec * 3.0) * 0.8;
          this.starterBeacon.children[1]!.rotation.y += dt * 2.0;
        }
      }

      // Building pop-in spring & upgrade/alert jewels
      for (const vis of this.buildingVisuals.values()) {
        const tierY = vis.instance.level === 3 ? 1.24 : vis.instance.level === 2 ? 1.12 : 1.0;
        if (vis.spawnProgress < 1) {
          vis.spawnProgress = Math.min(1, vis.spawnProgress + dt * 4.5);
          const s = 1 - Math.pow(1 - vis.spawnProgress, 3);
          const b = s < 0.85 ? (s / 0.85) * 1.05 : 1.05 - ((s - 0.85) / 0.15) * 0.05;
          vis.root.scale.set(b, Math.max(0.01, b * tierY), b);
        }
        if (vis.alertSprite) {
          vis.alertSprite.rotation.y += dt * 1.8;
          vis.alertSprite.visible = this.viewMode === 'city';
        }
        if (vis.upgradeCrown) vis.upgradeCrown.rotation.y += dt * 1.2;
      }

      // Commuter cars gliding along roads
      for (const car of this.cars) {
        car.t = (car.t + dt * car.speed) % 2;
        const fwd = car.t <= 1;
        const u = fwd ? car.t : 2 - car.t;
        const px = car.a.x + (car.b.x - car.a.x) * u;
        const pz = car.a.z + (car.b.z - car.a.z) * u;
        const dx = (car.b.x - car.a.x) * (fwd ? 1 : -1);
        const dz = (car.b.z - car.a.z) * (fwd ? 1 : -1);
        const len = Math.hypot(dx, dz) || 1;
        // Right-hand lane offset!
        const nx = -dz / len;
        const nz = dx / len;
        car.mesh.position.set(px + nx * 1.05, 0.16, pz + nz * 1.05);
        car.mesh.rotation.y = Math.atan2(dx, dz);
      }

      const nightWeight =
        this.lightingMode === 'night'
          ? 1
          : this.lightingMode === 'dusk'
            ? 0.65
            : this.lightingMode === 'day'
              ? 0
              : Math.max(0, Math.min(1, 1 - Math.sin(((this.simHour - 5.5) / 13.5) * Math.PI) * 1.4));
      const anchor = this.viewMode === 'first_person_city' ? this.camera.position : this.camTarget;
      this.showers.update(this.elapsedSec, anchor, this.viewMode === 'first_person_city',
        this.skyWeather === 'rain' && !this.homeView && this.viewMode !== 'house_editor');
      this.seasonalAtmosphere.group.visible = this.skyWeather !== 'rain';
      this.seasonalAtmosphere.update(dt, anchor.x, anchor.z, nightWeight);
      this.syncFestivalDecor();

      this.residentGroup.update(dt, this.camera.position, this.followResidentId);
      this.renderer.render(this.scene, this.camera);
    }

    // Perf telemetry (~2 Hz) using RAW unclamped inter-frame intervals (`02-11`)
    if (hadPrevFrame && rawFrameMs > 0) {
      this.frameTiming.record(rawFrameMs);
    }
    if (nowMs - this.lastPerfReport > 500) {
      const snap = this.frameTiming.getSnapshot();
      if (snap.sampleCount > 0) {
        this.callbacks.onPerfUpdate?.(this.buildPerfStats(snap));
        this.lastPerfReport = nowMs;
      }
    }
  };

  private buildPerfStats(snap = this.frameTiming.getSnapshot()): PerfStats {
    const info = this.renderer.info;
    const mem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    const usedJsHeapMb = mem?.usedJSHeapSize ? Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : undefined;
    return {
      backend: this.activeBackend,
      fps: snap.fps,
      frameMs: snap.avgFrameMs,
      drawCalls: info.render?.calls ?? 0,
      triangles: info.render?.triangles ?? 0,
      rendererLabel: this.rendererLabel,
      medianFrameMs: snap.medianFrameMs,
      p99FrameMs: snap.p99FrameMs,
      maxFrameMs: snap.maxFrameMs,
      slowFrames50ms: snap.slowFrames50ms,
      sampleCount: snap.sampleCount,
      lastFrameMs: snap.lastFrameMs,
      usedJsHeapMb,
    };
  }

  public resetPerfWindow(): void {
    this.frameTiming.reset();
    this.lastPerfReport = performance.now();
  }

  public getPerfSnapshot(): PerfStats {
    return this.buildPerfStats();
  }

  public enterHouseEditor(
    buildingId: number,
    design: HouseDesign,
    yawDeg: number,
    cameraMode: HouseEditorCameraMode = 'iso',
    roofMode: RoofDisplayMode = 'hide',
    opts?: { selectedItemId?: string | null; conflictItemIds?: string[]; entranceClear?: boolean },
  ): void {
    const b = this.geometry.buildings.find((x) => x.id === buildingId);
    if (!b) return;
    if (this.viewMode === 'city') {
      this.editorSavedPose = this.getCameraPose();
    }
    this.viewMode = 'house_editor';
    this.editorBuildingId = buildingId;
    this.editorYawDeg = yawDeg;
    this.editorRoofMode = roofMode;
    this.gridOverlay.visible = false;
    this.selectionRing.visible = false;

    const def = BUILDING_DEFS[b.defId];
    const sz = getFootprintSize(def.width, def.depth, b.rotation);
    const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
    this.editorAnchorWorld.set(x0 + (sz.w - 1) * MAP_CONFIG.cellSize * 0.5, 0, z0 + (sz.d - 1) * MAP_CONFIG.cellSize * 0.5);

    const vis = this.buildingVisuals.get(buildingId);
    if (vis) vis.root.visible = false;

    this.updateHouseEditorPreview(design, yawDeg, roofMode, opts);
    this.setHouseEditorCamera(cameraMode);
  }

  public updateHouseEditorPreview(
    design: HouseDesign,
    yawDeg: number,
    roofMode: RoofDisplayMode,
    opts?: { selectedItemId?: string | null; conflictItemIds?: string[]; entranceClear?: boolean; activeFloor?: 1 | 2 | 'all' },
  ): void {
    this.editorDesign = design;
    this.editorYawDeg = yawDeg;
    this.editorRoofMode = roofMode;
    if (this.editorHandle) {
      this.scene.remove(this.editorHandle.group);
      this.editorHandle.dispose();
      this.editorHandle = null;
    }
    if (this.viewMode !== 'house_editor') return;
    const handle = buildHouseMesh(design, {
      roofMode: this.editorCameraMode === 'eye' ? 'show' : roofMode,
      showYardBase: true,
      isEditor: true,
      showEntryZone: this.editorCameraMode !== 'eye',
      selectedItemId: opts?.selectedItemId ?? null,
      conflictItemIds: new Set(opts?.conflictItemIds ?? []),
      entranceClear: opts?.entranceClear ?? true,
      activeFloor: this.editorCameraMode === 'eye' ? 'all' : (opts?.activeFloor ?? 'all'),
    });
    handle.group.position.copy(this.editorAnchorWorld);
    handle.group.rotation.y = (yawDeg * Math.PI) / 180;
    this.scene.add(handle.group);
    this.editorHandle = handle;
    this.scene.updateMatrixWorld(true);
    this.sunLight.shadow.needsUpdate = true;
    this.lastDecorAimKey = '';
  }

  public setHouseEditorCamera(mode: HouseEditorCameraMode): void {
    const prev = this.editorCameraMode;
    this.editorCameraMode = mode;
    if (!this.editorDesign) return;
    if (mode === 'eye') {
      if (!this.fpDecor) this.fpDecor = new FirstPersonDecorController(this.scene);
      this.lastDecorAimKey = '';
    } else {
      this.disposeFirstPersonDecor();
    }
    if (mode === 'iso') {
      this.editorOrbitYaw = 0.55 + (this.editorYawDeg * Math.PI) / 180;
      this.editorOrbitPitch = 0.62;
      const twoStoryBoost = this.editorDesign.upperFloor ? 1.28 : 1.0;
      this.editorOrbitDist = Math.max(13.5, Math.max(this.editorDesign.widthM, this.editorDesign.depthM) * 1.58 * twoStoryBoost);
    } else if (mode === 'plan') {
      this.editorOrbitYaw = (this.editorYawDeg * Math.PI) / 180;
      this.editorOrbitPitch = 1.48;
      this.editorOrbitDist = Math.max(13.5, Math.max(this.editorDesign.widthM, this.editorDesign.depthM) * 1.72);
    } else if (mode === 'eye') {
      const dp = getOpeningWorldPos(this.editorDesign, this.editorDesign.frontDoor);
      const safe = resolveHouseLocalCollision(
        this.editorDesign,
        dp.x + dp.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 0.9),
        dp.z + dp.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 0.9),
      );
      this.editorLocalPos.set(safe.x, safe.z);
      // Aim toward the sofa / window focal point instead of directly at a dividing wall.
      const sofa = this.editorDesign.furniture.find((f) => f.defId === 'sofa');
      const tx = sofa ? sofa.x : -this.editorDesign.widthM * 0.18;
      const tz = sofa ? sofa.z : -this.editorDesign.depthM * 0.22;
      const localLookYaw = Math.atan2(-(tx - safe.x), -(tz - safe.z));
      this.fpYaw = localLookYaw + (this.editorYawDeg * Math.PI) / 180;
      this.fpPitch = -0.02;
    }
    if (prev !== mode) {
      this.updateHouseEditorPreview(this.editorDesign, this.editorYawDeg, this.editorRoofMode);
    }
  }

  public setDecorBrush(brush: DecorBrushState): void {
    this.decorBrush = { ...brush };
    this.lastDecorAimKey = '';
  }

  public setDecorCallbacks(callbacks: FirstPersonDecorCallbacks): void {
    this.decorCallbacks = { ...callbacks };
    this.lastDecorAimKey = '';
  }

  private disposeFirstPersonDecor(): void {
    if (this.fpDecor) {
      this.fpDecor.dispose();
      this.fpDecor = null;
    }
    this.fpEyePointerStart = null;
    this.lastDecorAimKey = '';
  }

  private createDecorContext(): DecorRaycastContext | null {
    if (
      this.viewMode !== 'house_editor' ||
      this.editorCameraMode !== 'eye' ||
      !this.editorDesign ||
      !this.editorHandle
    ) {
      return null;
    }
    let activeFloor: 1 | 2 = 1;
    if (this.editorDesign.upperFloor) {
      const upperY = HOUSE_LIMITS.floorSlabHeightM + getUpperFloorElevationM(this.editorDesign);
      if (this.camera.position.y >= upperY + 0.4) activeFloor = 2;
    }
    return {
      camera: this.camera,
      houseRoot: this.editorHandle.group,
      anchorWorld: this.editorAnchorWorld,
      yawDeg: this.editorYawDeg,
      design: this.editorDesign,
      activeFloor,
      maxReachM: 6.5,
    };
  }

  private updateFirstPersonDecorAim(): void {
    const fp = this.fpDecor;
    const ctx = this.createDecorContext();
    if (!fp || !ctx) return;
    this.camera.updateMatrixWorld(true);
    ctx.houseRoot.updateMatrixWorld(true);
    const hit = fp.updateAim(ctx, this.decorBrush);
    const preview = fp.getLastPlacementPreview();
    const previewSummary = preview ? { valid: preview.valid, reason: preview.reason } : null;
    const targetKey =
      hit.kind === 'wall_face'
        ? `wall:${hit.faceKey}`
        : hit.kind === 'surface'
          ? `surface:${hit.hostId}:${hit.localOffX.toFixed(2)}:${hit.localOffZ.toFixed(2)}`
          : hit.kind === 'furniture'
            ? `furn:${hit.itemId}`
            : hit.kind === 'floor'
              ? `floor:${hit.floor}`
              : 'none';
    const key = `${targetKey}|${previewSummary ? (previewSummary.valid ? 'ok' : `bad:${previewSummary.reason ?? ''}`) : 'nopv'}`;
    if (key !== this.lastDecorAimKey) {
      this.lastDecorAimKey = key;
      this.decorCallbacks.onAimUpdate?.(hit, previewSummary);
    }
  }

  public triggerFirstPersonDecorAction(): DecorActionOutcome {
    const fp = this.fpDecor;
    const ctx = this.createDecorContext();
    if (!fp || !ctx) return { changed: false };
    this.camera.updateMatrixWorld(true);
    ctx.houseRoot.updateMatrixWorld(true);
    const outcome = fp.applyPrimaryAction(ctx, this.decorBrush, (prefix) => makeHouseItemId(prefix));
    if (outcome.nextBrush) {
      this.decorBrush = { ...this.decorBrush, ...outcome.nextBrush };
    }
    this.lastDecorAimKey = '';
    if (outcome.changed && outcome.nextDesign) {
      this.decorCallbacks.onDesignMutated?.(outcome.nextDesign, outcome.toast, outcome.nextBrush);
    } else {
      this.decorCallbacks.onPickOrBrushUpdate?.(outcome.nextBrush ?? {}, outcome.toast);
    }
    return outcome;
  }

  public triggerFirstPersonDecorDelete(): DecorActionOutcome {
    const fp = this.fpDecor;
    const ctx = this.createDecorContext();
    if (!fp || !ctx) return { changed: false };
    this.camera.updateMatrixWorld(true);
    ctx.houseRoot.updateMatrixWorld(true);
    fp.updateAim(ctx, this.decorBrush);
    const outcome = fp.deleteTargetedItem(ctx.design, ctx.activeFloor, true);
    if (outcome.nextBrush) {
      this.decorBrush = { ...this.decorBrush, ...outcome.nextBrush };
    }
    this.lastDecorAimKey = '';
    if (outcome.changed && outcome.nextDesign) {
      this.decorCallbacks.onDesignMutated?.(outcome.nextDesign, outcome.toast, outcome.nextBrush);
    } else {
      this.decorCallbacks.onPickOrBrushUpdate?.(outcome.nextBrush ?? {}, outcome.toast);
    }
    return outcome;
  }

  public getFirstPersonDecorState(): {
    hit: DecorHitTarget;
    preview: { valid: boolean; reason?: string } | null;
    localX: number;
    localZ: number;
    yaw: number;
    pitch: number;
  } {
    const fp = this.fpDecor;
    const hit = fp?.getLastHit() ?? ({ kind: 'none' } as DecorHitTarget);
    const preview = fp?.getLastPlacementPreview() ?? null;
    return {
      hit,
      preview: preview ? { valid: preview.valid, reason: preview.reason } : null,
      localX: this.editorLocalPos.x,
      localZ: this.editorLocalPos.y,
      yaw: this.fpYaw,
      pitch: this.fpPitch,
    };
  }

  private updateHouseEditorCamera(dt: number): void {
    if (!this.editorDesign) return;
    const yawRad = (this.editorYawDeg * Math.PI) / 180;
    if (this.editorCameraMode === 'eye') {
      let fwd = 0;
      let side = 0;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) side -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) side += 1;
      if (this.keys.has('KeyZ')) this.fpYaw += dt * 1.4;
      if (this.keys.has('KeyC')) this.fpYaw -= dt * 1.4;
      if (this.keys.has('KeyE')) this.fpYaw -= dt * 1.4;

      const speed = 3.2 * dt;
      const dxW = (-Math.sin(this.fpYaw) * fwd + Math.cos(this.fpYaw) * side) * speed;
      const dzW = (-Math.cos(this.fpYaw) * fwd - Math.sin(this.fpYaw) * side) * speed;
      // Rotate world delta into local house coordinates (inverse of rotation.y = yawRad)
      const c = Math.cos(yawRad);
      const s = Math.sin(yawRad);
      const dxL = dxW * c - dzW * s;
      const dzL = dxW * s + dzW * c;
      const nextL = resolveHouseLocalCollision(this.editorDesign, this.editorLocalPos.x + dxL, this.editorLocalPos.y + dzL);
      this.editorLocalPos.set(nextL.x, nextL.z);

      // Transform back to world space
      const wx = this.editorAnchorWorld.x + nextL.x * c + nextL.z * s;
      const wz = this.editorAnchorWorld.z - nextL.x * s + nextL.z * c;
      const wy = HOUSE_LIMITS.floorSlabHeightM + 1.56;
      this.camera.position.set(wx, wy, wz);
      const lookDir = new THREE.Vector3(
        -Math.sin(this.fpYaw) * Math.cos(this.fpPitch),
        Math.sin(this.fpPitch),
        -Math.cos(this.fpYaw) * Math.cos(this.fpPitch),
      );
      this.camera.lookAt(wx + lookDir.x, wy + lookDir.y, wz + lookDir.z);
      this.updateFirstPersonDecorAim();
    } else {
      const targetY = 1.1;
      const hDist = Math.cos(this.editorOrbitPitch) * this.editorOrbitDist;
      this.camera.position.set(
        this.editorAnchorWorld.x + Math.sin(this.editorOrbitYaw) * hDist,
        targetY + Math.sin(this.editorOrbitPitch) * this.editorOrbitDist,
        this.editorAnchorWorld.z + Math.cos(this.editorOrbitYaw) * hDist,
      );
      this.camera.lookAt(this.editorAnchorWorld.x, targetY, this.editorAnchorWorld.z);
    }
  }

  public exitHouseEditor(): void {
    this.disposeFirstPersonDecor();
    if (this.editorHandle) {
      this.scene.remove(this.editorHandle.group);
      this.editorHandle.dispose();
      this.editorHandle = null;
    }
    if (this.editorBuildingId !== null) {
      const vis = this.buildingVisuals.get(this.editorBuildingId);
      if (vis) vis.root.visible = true;
    }
    this.editorBuildingId = null;
    this.editorDesign = null;
    this.viewMode = 'city';
    if (this.editorSavedPose) {
      this.setCameraPose(this.editorSavedPose);
      this.editorSavedPose = null;
    }
    this.sunLight.shadow.needsUpdate = true;
  }

  public dispose(): void {
    this.disposed = true;
    this.disposeFirstPersonDecor();
    this.releaseMouse();
    this.eventAbort.abort();
    this.leaveCathedralIfMounted();
    this.clearActiveWalkHouseState();
    if (this.bpPreviewHandle) {
      this.bpPreviewHandle.dispose();
      this.bpPreviewHandle = null;
    }
    if (this.editorHandle) {
      this.editorHandle.dispose();
      this.editorHandle = null;
    }
    for (const vis of this.buildingVisuals.values()) {
      vis.windows?.dispose();
      vis.houseHandle?.dispose();
      if (vis.patioAddon) this.disposePatio(vis.patioAddon);
      if (isLodgingDef(vis.instance.defId)) disposeLodgingGroup(vis.root);
    }
    if (this.festivalDecorHandle) {
      this.festivalDecorHandle.dispose();
      this.festivalDecorHandle = null;
    }
    this.seasonalAtmosphere.dispose();
    for (const mesh of [this.ground, this.water, this.field?.mesh, this.showers.mesh, ...(this.sites?.meshes ?? [])]) {
      if (mesh) this.disposeSceneryMesh(mesh);
    }
    this.cityWalkPhysics.dispose();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.residentGroup?.dispose();
    for (const set of Object.values(this.roadTextures ?? {})) {
      for (const texture of Object.values(set)) texture.dispose();
    }
    this.contactShadowTex?.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement?.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
