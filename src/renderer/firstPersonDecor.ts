import * as THREE from 'three/webgpu';
import {
  FURNITURE_DEFS,
  INTERIOR_WALL_MATERIALS,
  type FurnitureDefId,
  type InteriorWallMaterialId,
} from '../content/furniture';
import { getHouseFootprint } from '../house/houseFootprint';
import {
  getUpperFloorElevationM,
  getUpperFloorPolygon,
} from '../house/houseLevels';
import {
  HOUSE_LIMITS,
  type FootprintPoint,
  type FurnitureItem,
  type HouseDesign,
} from '../house/houseTypes';
import { validateHouseDesign } from '../house/houseValidation';
import {
  computeSmartWallSnap,
  findBestTabletopSlot,
  getPropsMountedOnHost,
  getTabletopSurfaceDef,
  getWallFaceMaterial,
  isSurfaceHost,
  isSurfaceProp,
  listEditableWallFaces,
  moveFurnitureWithMountedProps,
  parseWallFaceKey,
  placePropOnHost,
  removeHostAndHandleProps,
  resolvePropWorldPose,
  setFurnitureColor,
  setWallFaceMaterial,
  type WallFaceKey,
} from '../house/roomStyling';

export type DecorToolMode =
  | 'paint_wall'
  | 'tint_furn'
  | 'place_furn'
  | 'place_prop'
  | 'eyedropper'
  | 'move';

export type DecorHitTarget =
  | {
      kind: 'wall_face';
      faceKey: WallFaceKey;
      floor: 1 | 2;
      point: { x: number; y: number; z: number };
      normal: { x: number; y: number; z: number };
      label: string;
      currentMatId: InteriorWallMaterialId;
    }
  | {
      kind: 'surface';
      hostId: string;
      hostDefId: FurnitureDefId;
      floor: 1 | 2;
      point: { x: number; y: number; z: number };
      localOffX: number;
      localOffZ: number;
      worldY: number;
      label: string;
    }
  | {
      kind: 'furniture';
      itemId: string;
      defId: FurnitureDefId;
      floor: 1 | 2;
      point: { x: number; y: number; z: number };
      label: string;
      colorOverride?: string;
    }
  | {
      kind: 'floor';
      floor: 1 | 2;
      point: { x: number; y: number; z: number };
    }
  | { kind: 'none' };

export interface DecorBrushState {
  mode: DecorToolMode;
  wallMatId: InteriorWallMaterialId;
  wallScope: 'face' | 'floor';
  tintHex: string | undefined;
  furnDefId: FurnitureDefId;
  furnRotDeg: number;
  propDefId: FurnitureDefId;
  smartSnap: boolean;
  pickedItemId: string | null;
  pickedFloor: 1 | 2;
  eyedropperLabel: string | null;
}

export interface DecorRaycastContext {
  camera: THREE.Camera;
  houseRoot: THREE.Object3D;
  anchorWorld: THREE.Vector3;
  yawDeg: number;
  design: HouseDesign;
  activeFloor: 1 | 2;
  maxReachM?: number;
}

export interface DecorActionOutcome {
  changed: boolean;
  nextDesign?: HouseDesign;
  toast?: string;
  nextBrush?: Partial<DecorBrushState>;
}

interface PlacementPreview {
  valid: boolean;
  reason?: string;
  localX: number;
  localZ: number;
  rotDeg: number;
  hostId?: string;
}

interface FloorInteriorConfig {
  furniture?: FurnitureItem[];
  interiorWallMat?: InteriorWallMaterialId;
}

const NONE_HIT: DecorHitTarget = { kind: 'none' };
const VALID_GHOST_HEX = '#2ea885';
const INVALID_GHOST_HEX = '#dc534b';
const HIGHLIGHT_HEX = '#2c7a6b';
const FURN_HIGHLIGHT_HEX = '#e8a252';
const WALL_OVERLAY_HEIGHT_M = 2.42;

export const DEFAULT_DECOR_BRUSH: DecorBrushState = {
  mode: 'paint_wall',
  wallMatId: (INTERIOR_WALL_MATERIALS[0]?.id ?? 'warm_white') as InteriorWallMaterialId,
  wallScope: 'face',
  tintHex: undefined,
  furnDefId: 'sofa' as FurnitureDefId,
  furnRotDeg: 0,
  propDefId: 'prop_vase',
  smartSnap: true,
  pickedItemId: null,
  pickedFloor: 1,
  eyedropperLabel: null,
};

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function getFloorConfig(design: HouseDesign, floor: 1 | 2): FloorInteriorConfig {
  if (floor === 1) {
    return design as unknown as FloorInteriorConfig;
  }
  const upper = asRecord(asRecord(design).upperFloor);
  return upper as unknown as FloorInteriorConfig;
}

function getFloorItems(design: HouseDesign, floor: 1 | 2): FurnitureItem[] {
  const items = getFloorConfig(design, floor).furniture;
  return Array.isArray(items) ? items : [];
}

function findItem(
  design: HouseDesign,
  floor: 1 | 2,
  itemId: string,
): FurnitureItem | undefined {
  return getFloorItems(design, floor).find((item) => item.id === itemId);
}

function findItemAnyFloor(
  design: HouseDesign,
  itemId: string,
): { item: FurnitureItem; floor: 1 | 2 } | null {
  const first = findItem(design, 1, itemId);
  if (first) return { item: first, floor: 1 };
  const second = findItem(design, 2, itemId);
  return second ? { item: second, floor: 2 } : null;
}

function withFloorItems(
  design: HouseDesign,
  floor: 1 | 2,
  items: FurnitureItem[],
): HouseDesign {
  if (floor === 1) {
    return { ...design, furniture: items };
  }
  const draft = asRecord(design);
  const upper = asRecord(draft.upperFloor);
  return {
    ...design,
    upperFloor: {
      ...upper,
      furniture: items,
    },
  } as HouseDesign;
}

function withFloorInteriorWallMaterial(
  design: HouseDesign,
  floor: 1 | 2,
  matId: InteriorWallMaterialId,
): HouseDesign {
  if (floor === 1) {
    return { ...design, interiorWallMat: matId } as HouseDesign;
  }
  const draft = asRecord(design);
  const upper = asRecord(draft.upperFloor);
  return {
    ...design,
    upperFloor: {
      ...upper,
      interiorWallMat: matId,
    },
  } as unknown as HouseDesign;
}

function clearFloorWallOverrides(design: HouseDesign, floor: 1 | 2): HouseDesign {
  const removeFromRecord = (record: Record<string, InteriorWallMaterialId> | undefined) => {
    if (!record) return record;
    const next: Record<string, InteriorWallMaterialId> = {};
    for (const [key, value] of Object.entries(record)) {
      const parsed = parseWallFaceKey(key);
      const belongsToFloor = parsed ? parsed.floor === floor : floor === 1 ? !key.startsWith('u') : key.startsWith('u');
      if (!belongsToFloor) next[key] = value;
    }
    return next;
  };

  if (floor === 1) {
    return {
      ...design,
      wallFaceMaterials: removeFromRecord(design.wallFaceMaterials),
    };
  }
  const draft = asRecord(design);
  const upper = asRecord(draft.upperFloor);
  return {
    ...design,
    upperFloor: {
      ...upper,
      wallFaceMaterials: removeFromRecord(
        upper.wallFaceMaterials as Record<string, InteriorWallMaterialId> | undefined,
      ),
    },
  } as unknown as HouseDesign;
}

function getFurnitureDef(defId: FurnitureDefId) {
  return FURNITURE_DEFS[defId];
}

function getFurnitureLabel(defId: FurnitureDefId): string {
  return getFurnitureDef(defId)?.name ?? String(defId);
}

function getWallMaterialLabel(matId: InteriorWallMaterialId): string {
  const found = INTERIOR_WALL_MATERIALS.find((entry) => entry.id === matId);
  return found?.name ?? String(matId);
}

function getWallMaterialPreviewHex(matId: InteriorWallMaterialId): string {
  const found = INTERIOR_WALL_MATERIALS.find((entry) => entry.id === matId) as
    | (Record<string, unknown> & { id: InteriorWallMaterialId })
    | undefined;
  const candidate = found?.color ?? found?.hex ?? found?.primaryColor ?? found?.swatch;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : '#d8cbb4';
}

function getItemColorOverride(item: FurnitureItem): string | undefined {
  const value = asRecord(item).colorOverride;
  return typeof value === 'string' ? value : undefined;
}

function getItemRotDeg(item: FurnitureItem): number {
  return Number.isFinite(item.rotDeg) ? item.rotDeg : 0;
}

function normalizeRotDeg(deg: number): number {
  const normalized = deg % 360;
  return normalized < 0 ? normalized + 360 : normalized;
}

function floorElevationM(design: HouseDesign, floor: 1 | 2): number {
  return floor === 2 ? getUpperFloorElevationM(design) : 0;
}

function floorWorldY(ctx: DecorRaycastContext, floor: 1 | 2): number {
  return ctx.anchorWorld.y + HOUSE_LIMITS.floorSlabHeightM + floorElevationM(ctx.design, floor);
}

function localToWorldXZ(
  ctx: DecorRaycastContext,
  localX: number,
  localZ: number,
): { x: number; z: number } {
  const rad = (ctx.yawDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: ctx.anchorWorld.x + localX * cos + localZ * sin,
    z: ctx.anchorWorld.z - localX * sin + localZ * cos,
  };
}

function worldToLocalXZ(
  ctx: DecorRaycastContext,
  worldX: number,
  worldZ: number,
): { x: number; z: number } {
  const rad = (ctx.yawDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = worldX - ctx.anchorWorld.x;
  const dz = worldZ - ctx.anchorWorld.z;
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

function hostLocalToAbsoluteXZ(
  host: FurnitureItem,
  offX: number,
  offZ: number,
): { x: number; z: number } {
  const rad = (getItemRotDeg(host) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: host.x + offX * cos + offZ * sin,
    z: host.z - offX * sin + offZ * cos,
  };
}

function absoluteToHostLocalXZ(
  host: FurnitureItem,
  absX: number,
  absZ: number,
): { x: number; z: number } {
  const rad = (getItemRotDeg(host) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = absX - host.x;
  const dz = absZ - host.z;
  return {
    x: dx * cos - dz * sin,
    z: dx * sin + dz * cos,
  };
}

function getFloorPolygon(design: HouseDesign, floor: 1 | 2): FootprintPoint[] {
  if (floor === 2) {
    const upperPoly = getUpperFloorPolygon(design);
    if (upperPoly && upperPoly.length >= 3) return upperPoly;
  }
  return getHouseFootprint(design);
}

function pointInPolygon(x: number, z: number, polygon: ReadonlyArray<{ x: number; z: number }>): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const pi = polygon[i]!;
    const pj = polygon[j]!;
    const xi = pi.x;
    const zi = pi.z;
    const xj = pj.x;
    const zj = pj.z;
    const intersects = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function isFurnitureFootprintInside(
  design: HouseDesign,
  floor: 1 | 2,
  defId: FurnitureDefId,
  x: number,
  z: number,
  rotDeg: number,
): boolean {
  const def = getFurnitureDef(defId);
  if (!def) return false;
  const polygon = getFloorPolygon(design, floor);
  if (polygon.length < 3) return false;
  const halfW = Math.max(0.05, def.widthM * 0.5 - 0.02);
  const halfD = Math.max(0.05, def.depthM * 0.5 - 0.02);
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const corners: Array<[number, number]> = [
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD],
  ];
  return corners.every(([lx, lz]) => {
    const wx = x + lx * cos + lz * sin;
    const wz = z - lx * sin + lz * cos;
    return pointInPolygon(wx, wz, polygon);
  });
}

function extractValidationIssues(result: unknown): string[] {
  const rawList = Array.isArray(result)
    ? result
    : Array.isArray(asRecord(result).issues)
      ? (asRecord(result).issues as unknown[])
      : [];
  const messages: string[] = [];
  for (const raw of rawList) {
    const entry = asRecord(raw);
    const severity = entry.severity ?? entry.level;
    if (severity === 'warning' || severity === 'info') continue;
    const message = entry.message ?? entry.text ?? entry.reason;
    if (typeof message === 'string' && message.trim().length > 0) {
      messages.push(message);
    } else if (typeof raw === 'string') {
      messages.push(raw);
    }
  }
  if (asRecord(result).valid === false && messages.length === 0) {
    messages.push('当前摆放位置会影响房屋结构或通道');
  }
  return messages;
}

function validateFurnitureCandidate(
  design: HouseDesign,
  floor: 1 | 2,
  candidate: FurnitureItem,
): { valid: boolean; reason?: string } {
  if (!isFurnitureFootprintInside(design, floor, candidate.defId, candidate.x, candidate.z, candidate.rotDeg)) {
    return { valid: false, reason: '家具超出房间轮廓，请往室内挪动一些' };
  }
  const items = getFloorItems(design, floor);
  const nextItems = items.some((item) => item.id === candidate.id)
    ? items.map((item) => (item.id === candidate.id ? candidate : item))
    : [...items, candidate];
  const candidateDesign = withFloorItems(design, floor, nextItems);
  try {
    const messages = extractValidationIssues(validateHouseDesign(candidateDesign));
    if (messages.length > 0) {
      return { valid: false, reason: messages[0] };
    }
  } catch {
    return { valid: false, reason: '这里会挡住门洞、通道或与其他家具重叠' };
  }
  return { valid: true };
}

function makeTemporaryFurnitureItem(
  id: string,
  defId: FurnitureDefId,
  x: number,
  z: number,
  rotDeg: number,
  tintHex?: string,
): FurnitureItem {
  return {
    id,
    defId,
    x,
    z,
    rotDeg: normalizeRotDeg(rotDeg),
    ...(tintHex ? { colorOverride: tintHex } : {}),
  } as FurnitureItem;
}

function findFloorPointOnRay(
  ctx: DecorRaycastContext,
  ray: THREE.Ray,
  floor: 1 | 2,
): THREE.Vector3 | null {
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorWorldY(ctx, floor));
  const result = new THREE.Vector3();
  const hit = ray.intersectPlane(plane, result);
  if (!hit) return null;
  const reach = ctx.maxReachM ?? 6.5;
  if (hit.distanceTo(ctx.camera.position) > reach + 0.5) return null;
  return hit;
}

function readFloorLevel(value: unknown, fallback: 1 | 2): 1 | 2 {
  return value === 2 || value === '2' ? 2 : value === 1 || value === '1' ? 1 : fallback;
}

function readUserDataAlongAncestors(
  object: THREE.Object3D,
  stopAt: THREE.Object3D,
): Record<string, unknown> | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const data = current.userData as Record<string, unknown>;
    if (
      data.wallFaceKey !== undefined ||
      data.furnitureId !== undefined ||
      data.isFloor === true
    ) {
      return data;
    }
    if (current === stopAt) break;
    current = current.parent;
  }
  return null;
}

function getWorldNormal(hit: THREE.Intersection, object: THREE.Object3D): THREE.Vector3 {
  if (!hit.face) return new THREE.Vector3(0, 1, 0);
  const normal = hit.face.normal.clone();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
  normal.applyMatrix3(normalMatrix).normalize();
  if (normal.lengthSq() < 0.5) return new THREE.Vector3(0, 1, 0);
  return normal;
}

function getWallSpanM(design: HouseDesign, faceKey: WallFaceKey, floor: 1 | 2): number {
  const parsed = parseWallFaceKey(faceKey);
  if (!parsed) return 2.4;
  if (parsed.scope === 'ext' && parsed.edgeIndex !== undefined) {
    const polygon = getFloorPolygon(design, floor);
    const index = parsed.edgeIndex;
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    if (a && b) return Math.min(8, Math.max(0.5, Math.hypot(b.x - a.x, b.z - a.z)));
  }
  if (parsed.scope === 'int' && parsed.wallId) {
    const draft = asRecord(design);
    const list = floor === 2
      ? asRecord(draft.upperFloor).interiorWalls
      : draft.interiorWalls;
    if (Array.isArray(list)) {
      const wall = list
        .map(asRecord)
        .find((entry) => entry.id === parsed.wallId);
      if (wall) {
        const length = Math.hypot(
          Number(wall.x2) - Number(wall.x1),
          Number(wall.z2) - Number(wall.z1),
        );
        if (Number.isFinite(length) && length > 0) return Math.min(8, Math.max(0.5, length));
      }
    }
  }
  return 2.4;
}

function getWallFaceLabel(design: HouseDesign, faceKey: WallFaceKey, floor: 1 | 2): string {
  const entry = listEditableWallFaces(design, floor).find((face) => face.faceKey === faceKey);
  if (entry) return entry.label;
  const parsed = parseWallFaceKey(faceKey);
  if (parsed?.scope === 'ext' && parsed.edgeIndex !== undefined) {
    return `第 ${parsed.edgeIndex + 1} 面外墙内面`;
  }
  if (parsed?.scope === 'int') {
    return parsed.side === 'neg' ? '隔墙反面' : '隔墙正面';
  }
  return '室内墙面';
}

function clampOffset(value: number, limit: number): number {
  if (!Number.isFinite(value)) return 0;
  const safeLimit = Math.max(0, limit);
  return Math.min(safeLimit, Math.max(-safeLimit, value));
}

export class FirstPersonDecorController {
  private readonly scene: THREE.Scene;
  private readonly rootGroup = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly centerNdc = new THREE.Vector2(0, 0);
  private readonly wallOverlay: THREE.Mesh;
  private readonly wallOverlayMaterial: THREE.MeshBasicNodeMaterial;
  private readonly furnHighlight: THREE.LineSegments;
  private readonly furnHighlightMaterial: THREE.LineBasicNodeMaterial;
  private readonly ghostGroup = new THREE.Group();
  private readonly ghostBody: THREE.Mesh;
  private readonly ghostFront: THREE.Mesh;
  private readonly ghostMaterial: THREE.MeshBasicNodeMaterial;
  private readonly ghostFrontMaterial: THREE.MeshBasicNodeMaterial;
  private readonly unitBoxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitPlaneGeometry = new THREE.PlaneGeometry(1, 1);
  private readonly unitEdgesGeometry = new THREE.EdgesGeometry(this.unitBoxGeometry);
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();

  private lastHit: DecorHitTarget = NONE_HIT;
  private lastPreview: PlacementPreview | null = null;
  private lastPlacementKey = '';
  private lastRayWorldPoint = new THREE.Vector3();
  private hasLastRayWorldPoint = false;
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.rootGroup.name = 'first-person-decor-overlay';
    this.rootGroup.renderOrder = 1000;

    this.wallOverlayMaterial = new THREE.MeshBasicNodeMaterial({
      color: HIGHLIGHT_HEX,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.wallOverlay = new THREE.Mesh(this.unitPlaneGeometry, this.wallOverlayMaterial);
    this.wallOverlay.visible = false;
    this.wallOverlay.renderOrder = 1001;
    this.wallOverlay.frustumCulled = false;

    this.furnHighlightMaterial = new THREE.LineBasicNodeMaterial({
      color: FURN_HIGHLIGHT_HEX,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.furnHighlight = new THREE.LineSegments(this.unitEdgesGeometry, this.furnHighlightMaterial);
    this.furnHighlight.visible = false;
    this.furnHighlight.renderOrder = 1002;
    this.furnHighlight.frustumCulled = false;

    this.ghostMaterial = new THREE.MeshBasicNodeMaterial({
      color: VALID_GHOST_HEX,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ghostFrontMaterial = new THREE.MeshBasicNodeMaterial({
      color: VALID_GHOST_HEX,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.ghostBody = new THREE.Mesh(this.unitBoxGeometry, this.ghostMaterial);
    this.ghostFront = new THREE.Mesh(this.unitBoxGeometry, this.ghostFrontMaterial);
    this.ghostBody.renderOrder = 1003;
    this.ghostFront.renderOrder = 1004;
    this.ghostBody.frustumCulled = false;
    this.ghostFront.frustumCulled = false;
    this.ghostGroup.add(this.ghostBody, this.ghostFront);
    this.ghostGroup.visible = false;

    this.rootGroup.add(this.wallOverlay, this.furnHighlight, this.ghostGroup);
    this.scene.add(this.rootGroup);

    this.geometries.add(this.unitBoxGeometry);
    this.geometries.add(this.unitPlaneGeometry);
    this.geometries.add(this.unitEdgesGeometry);
    this.materials.add(this.wallOverlayMaterial);
    this.materials.add(this.furnHighlightMaterial);
    this.materials.add(this.ghostMaterial);
    this.materials.add(this.ghostFrontMaterial);
  }

  updateAim(ctx: DecorRaycastContext, brush: DecorBrushState): DecorHitTarget {
    if (this.disposed) return NONE_HIT;
    this.raycaster.far = ctx.maxReachM ?? 6.5;
    this.raycaster.near = 0.02;
    this.raycaster.setFromCamera(this.centerNdc, ctx.camera);

    this.wallOverlay.visible = false;
    this.furnHighlight.visible = false;
    this.ghostGroup.visible = false;
    this.lastPreview = null;
    this.hasLastRayWorldPoint = false;

    const intersections = this.raycaster.intersectObject(ctx.houseRoot, true);
    const reach = ctx.maxReachM ?? 6.5;
    const validHits = intersections.filter((hit) => hit.distance <= reach);

    const pickedItem = brush.pickedItemId
      ? findItem(ctx.design, brush.pickedFloor, brush.pickedItemId)
      : undefined;
    const wantsSurface =
      brush.mode === 'place_prop' ||
      (brush.mode === 'move' && pickedItem !== undefined && isSurfaceProp(pickedItem.defId));

    if (wantsSurface) {
      const surface = this.resolveSurfaceHit(ctx, validHits, reach);
      if (surface) {
        this.lastHit = surface;
        const host = findItem(ctx.design, surface.floor, surface.hostId);
        if (brush.mode === 'place_prop') {
          this.updatePropGhost(ctx, brush, surface, host);
          if (host) this.showFurnitureHighlight(ctx, host, surface.floor, true);
        } else if (pickedItem) {
          this.updatePickedPropGhost(ctx, brush, surface, pickedItem, host);
        }
        return surface;
      }
    }

    for (const hit of validHits) {
      const data = readUserDataAlongAncestors(hit.object, ctx.houseRoot);
      if (!data) continue;

      if (typeof data.furnitureId === 'string') {
        const directFloor = readFloorLevel(data.floorLevel, ctx.activeFloor);
        const found = findItemAnyFloor(ctx.design, data.furnitureId);
        const floor = found?.floor ?? directFloor;
        const item = found?.item ?? findItem(ctx.design, floor, data.furnitureId);
        if (!item) continue;

        if (brush.mode === 'place_furn' || (brush.mode === 'move' && brush.pickedItemId)) {
          break;
        }

        this.lastHit = {
          kind: 'furniture',
          itemId: item.id,
          defId: item.defId,
          floor,
          point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          label: getFurnitureLabel(item.defId),
          colorOverride: getItemColorOverride(item),
        };
        if (
          brush.mode === 'tint_furn' ||
          brush.mode === 'eyedropper' ||
          brush.mode === 'move'
        ) {
          this.showFurnitureHighlight(
            ctx,
            item,
            floor,
            !(brush.mode === 'move' && brush.pickedItemId === item.id),
          );
        }
        this.updateGhostForContext(ctx, brush);
        return this.lastHit;
      }

      if (typeof data.wallFaceKey === 'string') {
        const floor = readFloorLevel(data.floorLevel, ctx.activeFloor);
        const faceKey = data.wallFaceKey;
        const normal = getWorldNormal(hit, hit.object);
        if (normal.dot(this.raycaster.ray.direction) > 0) normal.negate();
        const parsed = parseWallFaceKey(faceKey);
        const normalizedFaceKey: WallFaceKey =
          parsed && parsed.floor !== floor
            ? faceKey
            : faceKey;
        this.lastHit = {
          kind: 'wall_face',
          faceKey: normalizedFaceKey,
          floor,
          point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
          normal: { x: normal.x, y: normal.y, z: normal.z },
          label: getWallFaceLabel(ctx.design, normalizedFaceKey, floor),
          currentMatId: getWallFaceMaterial(ctx.design, normalizedFaceKey, floor),
        };
        if (brush.mode === 'paint_wall') {
          this.showWallOverlay(ctx, brush);
        } else if (brush.mode === 'eyedropper') {
          this.showWallOverlay(ctx, brush, '#e8a252', 0.25);
        }
        this.updateGhostForContext(ctx, brush);
        return this.lastHit;
      }

      if (data.isFloor === true) {
        const floor = readFloorLevel(data.floorLevel, ctx.activeFloor);
        this.lastHit = {
          kind: 'floor',
          floor,
          point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        };
        this.lastRayWorldPoint.copy(hit.point);
        this.hasLastRayWorldPoint = true;
        this.updateGhostForContext(ctx, brush);
        return this.lastHit;
      }
    }

    const floorPoint =
      findFloorPointOnRay(ctx, this.raycaster.ray, ctx.activeFloor) ??
      this.findFirstFurnitureFloorPoint(ctx, validHits);
    if (floorPoint) {
      this.lastRayWorldPoint.copy(floorPoint);
      this.hasLastRayWorldPoint = true;
      if (brush.mode === 'place_furn' || brush.mode === 'move' || brush.mode === 'place_prop') {
        this.lastHit = {
          kind: 'floor',
          floor: ctx.activeFloor,
          point: { x: floorPoint.x, y: floorPoint.y, z: floorPoint.z },
        };
        this.updateGhostForContext(ctx, brush);
        return this.lastHit;
      }
    }

    this.lastHit = NONE_HIT;
    return NONE_HIT;
  }

  getLastHit(): DecorHitTarget {
    return this.lastHit;
  }

  getLastPlacementPreview(): PlacementPreview | null {
    return this.lastPreview;
  }

  applyPrimaryAction(
    ctx: DecorRaycastContext,
    brush: DecorBrushState,
    makeId: (prefix: string) => string,
  ): DecorActionOutcome {
    this.updateAim(ctx, brush);
    const hit = this.lastHit;

    if (brush.mode === 'paint_wall') {
      if (brush.wallScope === 'floor') {
        const floor = hit.kind === 'wall_face' || hit.kind === 'furniture' || hit.kind === 'surface' || hit.kind === 'floor'
          ? hit.floor
          : ctx.activeFloor;
        let nextDesign = withFloorInteriorWallMaterial(ctx.design, floor, brush.wallMatId);
        nextDesign = clearFloorWallOverrides(nextDesign, floor);
        return {
          changed: true,
          nextDesign,
          toast: `已将${floor === 2 ? '二层' : '一层'}整层内墙刷为「${getWallMaterialLabel(brush.wallMatId)}」`,
        };
      }
      if (hit.kind !== 'wall_face') {
        return { changed: false, toast: '请将准星对准要刷新的那一面内墙' };
      }
      const nextDesign = setWallFaceMaterial(
        ctx.design,
        hit.faceKey,
        brush.wallMatId,
        hit.floor,
      );
      return {
        changed: true,
        nextDesign,
        toast: `「${hit.label}」已刷为「${getWallMaterialLabel(brush.wallMatId)}」`,
      };
    }

    if (brush.mode === 'tint_furn') {
      if (hit.kind !== 'furniture') {
        return { changed: false, toast: '请将准星对准要配色的家具' };
      }
      const nextDesign = setFurnitureColor(
        ctx.design,
        hit.floor,
        hit.itemId,
        brush.tintHex,
      );
      return {
        changed: true,
        nextDesign,
        toast: brush.tintHex
          ? `「${hit.label}」已换上新配色`
          : `「${hit.label}」已恢复原色`,
      };
    }

    if (brush.mode === 'place_furn') {
      const preview = this.lastPreview;
      if (!preview || !preview.valid) {
        return {
          changed: false,
          toast: preview?.reason ?? '请将准星移向室内空地，再摆放家具',
        };
      }
      const item = makeTemporaryFurnitureItem(
        makeId('furn'),
        brush.furnDefId,
        preview.localX,
        preview.localZ,
        preview.rotDeg,
        brush.tintHex,
      );
      const nextDesign = withFloorItems(
        ctx.design,
        ctx.activeFloor,
        [...getFloorItems(ctx.design, ctx.activeFloor), item],
      );
      return {
        changed: true,
        nextDesign,
        toast: `已摆放「${getFurnitureLabel(brush.furnDefId)}」`,
      };
    }

    if (brush.mode === 'place_prop') {
      if (hit.kind !== 'surface') {
        return {
          changed: false,
          toast: '请将准星对准茶几、书桌、餐桌、橱柜或床头柜的桌面',
        };
      }
      const result = placePropOnHost(
        ctx.design,
        hit.floor,
        brush.propDefId,
        hit.hostId,
        makeId('prop'),
        { x: hit.localOffX, z: hit.localOffZ },
      );
      if (!result.ok || !result.nextDesign) {
        return {
          changed: false,
          toast: result.reason ?? '这张桌面暂时放不下更多小物了',
        };
      }
      return {
        changed: true,
        nextDesign: result.nextDesign,
        toast: `「${getFurnitureLabel(brush.propDefId)}」已稳稳摆上桌面`,
      };
    }

    if (brush.mode === 'eyedropper') {
      if (hit.kind === 'wall_face') {
        const matName = getWallMaterialLabel(hit.currentMatId);
        return {
          changed: false,
          toast: `已取样「${matName}」，左键即可刷墙`,
          nextBrush: {
            mode: 'paint_wall',
            wallMatId: hit.currentMatId,
            wallScope: 'face',
            eyedropperLabel: `墙材 · ${matName}`,
          },
        };
      }
      if (hit.kind === 'furniture') {
        const item = findItem(ctx.design, hit.floor, hit.itemId);
        if (!item) return { changed: false };
        if (isSurfaceProp(item.defId)) {
          const label = getFurnitureLabel(item.defId);
          return {
            changed: false,
            toast: `已取样小物「${label}」，对准桌面即可摆放`,
            nextBrush: {
              mode: 'place_prop',
              propDefId: item.defId,
              pickedItemId: null,
              eyedropperLabel: `小物 · ${label}`,
            },
          };
        }
        const label = getFurnitureLabel(item.defId);
        const tint = getItemColorOverride(item);
        return {
          changed: false,
          toast: `已取样家具「${label}」，左键在空地摆放同款`,
          nextBrush: {
            mode: 'place_furn',
            furnDefId: item.defId,
            furnRotDeg: getItemRotDeg(item),
            tintHex: tint,
            pickedItemId: null,
            eyedropperLabel: `家具 · ${label}`,
          },
        };
      }
      return { changed: false, toast: '取样请对准墙面、家具或桌面小物' };
    }

    if (brush.mode === 'move') {
      if (!brush.pickedItemId) {
        if (hit.kind !== 'furniture') {
          return { changed: false, toast: '请先将准星对准要挪动的家具或小物' };
        }
        const item = findItem(ctx.design, hit.floor, hit.itemId);
        if (!item) return { changed: false };
        const label = getFurnitureLabel(item.defId);
        return {
          changed: false,
          toast: `已拾起「${label}」，移动准星选位置，左键放下（R 转角度 / Esc 取消）`,
          nextBrush: {
            pickedItemId: item.id,
            pickedFloor: hit.floor,
            furnRotDeg: getItemRotDeg(item),
            eyedropperLabel: null,
          },
        };
      }

      const floor = brush.pickedFloor;
      const moving = findItem(ctx.design, floor, brush.pickedItemId);
      if (!moving) {
        return {
          changed: false,
          toast: '原物件已不存在，已取消挪动',
          nextBrush: { pickedItemId: null },
        };
      }

      if (isSurfaceProp(moving.defId)) {
        if (hit.kind !== 'surface') {
          return {
            changed: false,
            toast: '桌面小物需要放回桌面：请对准任一空闲桌面后左键放下',
          };
        }
        const host = findItem(ctx.design, hit.floor, hit.hostId);
        const surfaceDef = getTabletopSurfaceDef(hit.hostDefId);
        if (!host || !surfaceDef) {
          return { changed: false, toast: '没有找到可承载的桌面' };
        }
        const localOffX = clampOffset(
          hit.localOffX,
          surfaceDef.widthM * 0.5 - surfaceDef.insetM,
        );
        const localOffZ = clampOffset(
          hit.localOffZ,
          surfaceDef.depthM * 0.5 - surfaceDef.insetM,
        );
        const absolute = hostLocalToAbsoluteXZ(host, localOffX, localOffZ);
        const items = getFloorItems(ctx.design, floor);
        if (floor !== hit.floor) {
          return { changed: false, toast: '请将小物放回它所在的楼层桌面' };
        }
        const nextItems = items.map((item) =>
          item.id === moving.id
            ? ({
                ...item,
                parentId: host.id,
                surfaceOffsetX: localOffX,
                surfaceOffsetZ: localOffZ,
                x: absolute.x,
                z: absolute.z,
                rotDeg: getItemRotDeg(host),
              } as FurnitureItem)
            : item,
        );
        return {
          changed: true,
          nextDesign: withFloorItems(ctx.design, floor, nextItems),
          toast: `「${getFurnitureLabel(moving.defId)}」已放到新桌面`,
          nextBrush: { pickedItemId: null },
        };
      }

      const preview = this.lastPreview;
      if (!preview || !preview.valid) {
        return {
          changed: false,
          toast: preview?.reason ?? '这里放不下，请换一块空地',
        };
      }
      const nextDesign = moveFurnitureWithMountedProps(
        ctx.design,
        floor,
        moving.id,
        preview.localX,
        preview.localZ,
        preview.rotDeg,
      );
      return {
        changed: true,
        nextDesign,
        toast: `已移动「${getFurnitureLabel(moving.defId)}」，桌面小物也已一起跟随`,
        nextBrush: { pickedItemId: null },
      };
    }

    return { changed: false };
  }

  deleteTargetedItem(
    design: HouseDesign,
    floor: 1 | 2,
    makeUndoToast = true,
  ): DecorActionOutcome {
    const target = this.lastHit;
    if (target.kind !== 'furniture') {
      return { changed: false, toast: '请将准星对准要删除的家具或小物' };
    }
    const targetFloor = target.floor ?? floor;
    const item = findItem(design, targetFloor, target.itemId);
    if (!item) {
      return { changed: false, toast: '这件家具已经不在房间里了' };
    }
    const mountedCount = getPropsMountedOnHost(
      getFloorItems(design, targetFloor),
      item.id,
    ).length;
    const label = getFurnitureLabel(item.defId);
    const nextDesign = removeHostAndHandleProps(
      design,
      targetFloor,
      item.id,
      'cascade',
    );
    const suffix =
      mountedCount > 0
        ? `，并收起 ${mountedCount} 件桌面小物${makeUndoToast ? '（可撤销）' : ''}`
        : '';
    return {
      changed: true,
      nextDesign,
      toast: `已删除「${label}」${suffix}`,
      nextBrush: { pickedItemId: null },
    };
  }

  setVisible(visible: boolean): void {
    this.rootGroup.visible = visible;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.rootGroup);
    this.rootGroup.clear();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.lastHit = NONE_HIT;
    this.lastPreview = null;
  }

  private resolveSurfaceHit(
    ctx: DecorRaycastContext,
    hits: THREE.Intersection[],
    reach: number,
  ): Extract<DecorHitTarget, { kind: 'surface' }> | null {
    const checkedHosts = new Set<string>();
    for (const hit of hits) {
      const data = readUserDataAlongAncestors(hit.object, ctx.houseRoot);
      if (!data || typeof data.furnitureId !== 'string') continue;
      const directFloor = readFloorLevel(data.floorLevel, ctx.activeFloor);
      const found = findItemAnyFloor(ctx.design, data.furnitureId);
      const floor = found?.floor ?? directFloor;
      const hitItem = found?.item ?? findItem(ctx.design, floor, data.furnitureId);
      if (!hitItem) continue;

      let host: FurnitureItem | undefined;
      if (isSurfaceHost(hitItem.defId)) {
        host = hitItem;
      } else if (hitItem.parentId) {
        host = findItem(ctx.design, floor, hitItem.parentId);
      }
      if (!host || checkedHosts.has(host.id) || !isSurfaceHost(host.defId)) continue;
      checkedHosts.add(host.id);

      const surfaceDef = getTabletopSurfaceDef(host.defId);
      if (!surfaceDef) continue;
      const worldY = floorWorldY(ctx, floor) + surfaceDef.topY;
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldY);
      const point = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(plane, point)) continue;
      if (point.distanceTo(ctx.camera.position) > reach + 0.35) continue;

      const absLocal = worldToLocalXZ(ctx, point.x, point.z);
      const hostLocal = absoluteToHostLocalXZ(host, absLocal.x, absLocal.z);
      const maxOffX = Math.max(0, surfaceDef.widthM * 0.5 - surfaceDef.insetM);
      const maxOffZ = Math.max(0, surfaceDef.depthM * 0.5 - surfaceDef.insetM);
      if (
        Math.abs(hostLocal.x) > maxOffX + 0.28 ||
        Math.abs(hostLocal.z) > maxOffZ + 0.28
      ) {
        continue;
      }

      const localOffX = clampOffset(hostLocal.x, maxOffX);
      const localOffZ = clampOffset(hostLocal.z, maxOffZ);
      const absolute = hostLocalToAbsoluteXZ(host, localOffX, localOffZ);
      const worldPoint = localToWorldXZ(ctx, absolute.x, absolute.z);
      return {
        kind: 'surface',
        hostId: host.id,
        hostDefId: host.defId,
        floor,
        point: { x: worldPoint.x, y: worldY, z: worldPoint.z },
        localOffX,
        localOffZ,
        worldY,
        label: `${getFurnitureLabel(host.defId)}桌面`,
      };
    }
    return null;
  }

  private findFirstFurnitureFloorPoint(
    ctx: DecorRaycastContext,
    hits: THREE.Intersection[],
  ): THREE.Vector3 | null {
    for (const hit of hits) {
      const data = readUserDataAlongAncestors(hit.object, ctx.houseRoot);
      if (data && typeof data.furnitureId === 'string') {
        const point = findFloorPointOnRay(ctx, this.raycaster.ray, ctx.activeFloor);
        if (point) return point;
      }
    }
    return null;
  }

  private showWallOverlay(
    ctx: DecorRaycastContext,
    brush: DecorBrushState,
    overrideHex?: string,
    overrideOpacity?: number,
  ): void {
    if (this.lastHit.kind !== 'wall_face') return;
    const hit = this.lastHit;
    const normal = new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z).normalize();
    this.wallOverlay.position.set(
      hit.point.x + normal.x * 0.025,
      hit.point.y + normal.y * 0.025,
      hit.point.z + normal.z * 0.025,
    );
    this.wallOverlay.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    const width = getWallSpanM(ctx.design, hit.faceKey, hit.floor);
    this.wallOverlay.scale.set(width, WALL_OVERLAY_HEIGHT_M, 1);
    this.wallOverlayMaterial.color.set(
      overrideHex ?? (brush.wallScope === 'floor' ? getWallMaterialPreviewHex(brush.wallMatId) : getWallMaterialPreviewHex(brush.wallMatId)),
    );
    this.wallOverlayMaterial.opacity = overrideOpacity ?? 0.34;
    this.wallOverlay.visible = true;
  }

  private showFurnitureHighlight(
    ctx: DecorRaycastContext,
    item: FurnitureItem,
    floor: 1 | 2,
    valid = true,
  ): void {
    const def = getFurnitureDef(item.defId);
    if (!def) return;
    const items = getFloorItems(ctx.design, floor);
    const host = item.parentId ? items.find((entry) => entry.id === item.parentId) : undefined;
    const pose = resolvePropWorldPose(item, host);
    const center = localToWorldXZ(ctx, pose.x, pose.z);
    const height = Math.max(0.12, def.heightM);
    this.furnHighlight.position.set(
      center.x,
      floorWorldY(ctx, floor) + pose.y + height * 0.5,
      center.z,
    );
    this.furnHighlight.rotation.set(0, (pose.rotDeg * Math.PI) / 180, 0);
    this.furnHighlight.scale.set(
      Math.max(0.12, def.widthM + 0.06),
      height + 0.06,
      Math.max(0.12, def.depthM + 0.06),
    );
    this.furnHighlightMaterial.color.set(valid ? FURN_HIGHLIGHT_HEX : INVALID_GHOST_HEX);
    this.furnHighlight.visible = true;
  }

  private updateGhostForContext(ctx: DecorRaycastContext, brush: DecorBrushState): void {
    if (brush.mode === 'place_furn') {
      this.updateFurniturePlacementGhost(ctx, brush);
      return;
    }
    if (brush.mode === 'move' && brush.pickedItemId) {
      const moving = findItem(ctx.design, brush.pickedFloor, brush.pickedItemId);
      if (!moving) return;
      if (isSurfaceProp(moving.defId)) {
        this.hideGhost();
        return;
      }
      const target = brush.pickedFloor === ctx.activeFloor ? brush.pickedFloor : brush.pickedFloor;
      this.updateFurniturePlacementGhost(ctx, {
        ...brush,
        furnDefId: moving.defId,
        furnRotDeg: brush.furnRotDeg,
      }, moving, target);
    }
  }

  private getPlacementWorldPoint(ctx: DecorRaycastContext, floor: 1 | 2): THREE.Vector3 | null {
    if (this.hasLastRayWorldPoint) {
      const rayPoint = this.lastRayWorldPoint.clone();
      rayPoint.y = floorWorldY(ctx, floor);
      return rayPoint;
    }
    return findFloorPointOnRay(ctx, this.raycaster.ray, floor);
  }

  private updateFurniturePlacementGhost(
    ctx: DecorRaycastContext,
    brush: DecorBrushState,
    existing?: FurnitureItem,
    explicitFloor?: 1 | 2,
  ): void {
    const floor = explicitFloor ?? ctx.activeFloor;
    const def = getFurnitureDef(brush.furnDefId);
    if (!def) {
      this.hideGhost();
      return;
    }
    const point = this.getPlacementWorldPoint(ctx, floor);
    if (!point) {
      this.hideGhost();
      this.lastPreview = {
        valid: false,
        reason: '请将准星移向室内的地面位置',
        localX: 0,
        localZ: 0,
        rotDeg: brush.furnRotDeg,
      };
      return;
    }

    const rawLocal = worldToLocalXZ(ctx, point.x, point.z);
    const snap = computeSmartWallSnap(
      ctx.design,
      floor,
      brush.furnDefId,
      rawLocal.x,
      rawLocal.z,
      brush.furnRotDeg,
    );
    const localX = brush.smartSnap ? snap.x : rawLocal.x;
    const localZ = brush.smartSnap ? snap.z : rawLocal.z;
    const rotDeg = normalizeRotDeg(brush.smartSnap ? snap.rotDeg : brush.furnRotDeg);

    const candidate = makeTemporaryFurnitureItem(
      existing?.id ?? '__decor_preview__',
      brush.furnDefId,
      localX,
      localZ,
      rotDeg,
      existing ? getItemColorOverride(existing) : brush.tintHex,
    );
    const validationKey = [
      ctx.design,
      floor,
      candidate.id,
      candidate.defId,
      localX.toFixed(2),
      localZ.toFixed(2),
      rotDeg.toFixed(0),
    ].join('|');

    let validity: { valid: boolean; reason?: string };
    if (validationKey === this.lastPlacementKey && this.lastPreview) {
      validity = { valid: this.lastPreview.valid, reason: this.lastPreview.reason };
    } else {
      validity = validateFurnitureCandidate(ctx.design, floor, candidate);
      this.lastPlacementKey = validationKey;
    }

    this.lastPreview = {
      valid: validity.valid,
      reason: validity.reason,
      localX,
      localZ,
      rotDeg,
    };

    const worldCenter = localToWorldXZ(ctx, localX, localZ);
    this.ghostGroup.position.set(worldCenter.x, floorWorldY(ctx, floor), worldCenter.z);
    this.ghostGroup.rotation.set(0, (rotDeg * Math.PI) / 180, 0);
    this.ghostBody.scale.set(def.widthM, def.heightM, def.depthM);
    this.ghostBody.position.set(0, def.heightM * 0.5, 0);
    this.ghostFront.visible = true;
    this.ghostFront.scale.set(
      Math.min(0.2, def.widthM * 0.35),
      Math.min(0.08, Math.max(0.025, def.heightM * 0.08)),
      0.3,
    );
    this.ghostFront.position.set(
      0,
      Math.min(def.heightM - 0.03, Math.max(0.04, def.heightM * 0.18)),
      def.depthM * 0.5 + 0.12,
    );
    this.setGhostColor(validity.valid);
    this.ghostGroup.visible = true;
  }

  private updatePropGhost(
    ctx: DecorRaycastContext,
    brush: DecorBrushState,
    surface: Extract<DecorHitTarget, { kind: 'surface' }>,
    host: FurnitureItem | undefined,
  ): void {
    if (!host) {
      this.hideGhost();
      return;
    }
    const surfaceDef = getTabletopSurfaceDef(surface.hostDefId);
    const def = getFurnitureDef(brush.propDefId);
    if (!surfaceDef || !def) {
      this.hideGhost();
      return;
    }
    const slot = findBestTabletopSlot(ctx.design, surface.floor, host.id, {
      x: surface.localOffX,
      z: surface.localOffZ,
    });
    const localOffX = slot?.x ?? surface.localOffX;
    const localOffZ = slot?.z ?? surface.localOffZ;
    const absolute = hostLocalToAbsoluteXZ(host, localOffX, localOffZ);
    const worldPoint = localToWorldXZ(ctx, absolute.x, absolute.z);
    const valid = slot !== null;

    this.lastPreview = {
      valid,
      reason: valid ? undefined : '这张桌面已经摆满啦，换张桌子或先移走一些小物吧',
      localX: absolute.x,
      localZ: absolute.z,
      rotDeg: getItemRotDeg(host),
      hostId: host.id,
    };

    this.ghostGroup.position.set(worldPoint.x, surface.worldY, worldPoint.z);
    this.ghostGroup.rotation.set(0, (getItemRotDeg(host) * Math.PI) / 180, 0);
    this.ghostBody.scale.set(def.widthM, def.heightM, def.depthM);
    this.ghostBody.position.set(0, def.heightM * 0.5, 0);
    this.ghostFront.visible = false;
    this.setGhostColor(valid);
    this.ghostGroup.visible = true;
  }

  private updatePickedPropGhost(
    ctx: DecorRaycastContext,
    brush: DecorBrushState,
    surface: Extract<DecorHitTarget, { kind: 'surface' }>,
    pickedItem: FurnitureItem,
    host: FurnitureItem | undefined,
  ): void {
    if (!host || surface.floor !== brush.pickedFloor) {
      this.hideGhost();
      this.lastPreview = {
        valid: false,
        reason: '请把桌面小物放到同一楼层的桌面上',
        localX: pickedItem.x,
        localZ: pickedItem.z,
        rotDeg: getItemRotDeg(pickedItem),
      };
      return;
    }
    this.updatePropGhost(ctx, { ...brush, propDefId: pickedItem.defId }, surface, host);
  }

  private setGhostColor(valid: boolean): void {
    const hex = valid ? VALID_GHOST_HEX : INVALID_GHOST_HEX;
    this.ghostMaterial.color.set(hex);
    this.ghostFrontMaterial.color.set(hex);
  }

  private hideGhost(): void {
    this.ghostGroup.visible = false;
  }
}
