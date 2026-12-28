/**
 * Pure serializable data schema for an editable residential house (`02-02`).
 * Coordinates are in local house meters:
 *   X in [-widthM/2, +widthM/2] (West -> East)
 *   Z in [-depthM/2, +depthM/2] (North -> South, front door defaults to South wall +Z)
 *   Y = 0 is the finished interior floor top surface (sits at world Y = 0.18m foundation slab top).
 */
import type {
  FloorMaterialId,
  FurnitureDefId,
  InteriorWallMaterialId,
  PorchStyle,
  RoofMaterialId,
  RoofStyle,
  WallMaterialId,
  YardStyle,
} from '../content/furniture';

export type WallSide = 'north' | 'south' | 'east' | 'west';

export interface FootprintPoint {
  x: number;
  z: number;
}

export interface WallOpening {
  id: string;
  wall: WallSide;
  /** Offset along the wall from its center in meters (legacy & fallback). */
  offsetM: number;
  widthM: number;
  heightM: number;
  /** Bottom sill height above interior floor (0 for doors, ~0.95 for windows). */
  sillM: number;
  kind: 'door' | 'window';
  /** Optional local-meter anchor for uniquely resolving openings on stepped/wing walls (`02-12`). */
  localX?: number;
  localZ?: number;
}

export type StairDirDeg = 0 | 90 | 180 | 270;

export interface HouseStaircase {
  id: string;
  /** Center X/Z of the bottom entry step at ground level (local meters). */
  startX: number;
  startZ: number;
  /** Climb direction: 0=+Z (south), 90=+X (east), 180=-Z (north), 270=-X (west). */
  dirDeg: StairDirDeg;
  /** Clear stair width in meters (default 1.05m). */
  widthM: number;
  /** Total horizontal run length in meters (default 3.8m). */
  runLengthM: number;
}

export interface HouseBalcony {
  id: string;
  /** Upper-floor exterior wall edge this balcony projects outward from. */
  wall: WallSide;
  /** Anchor point on the upper-floor exterior wall edge (local meters). */
  localX: number;
  localZ: number;
  /** Span width along the upper-floor wall (meters). */
  widthM: number;
  /** Outward projection depth from the upper-floor wall (meters). */
  depthM: number;
  /** Door opening width connecting the 2nd floor room to the balcony. */
  doorWidthM: number;
  /** Decorative railing flower planters toggle. */
  hasPlanters?: boolean;
}

export interface UpperFloorConfig {
  /** Orthogonal polygon footprint of the 2nd floor in local meters (CW XZ). */
  footprint: FootprintPoint[];
  /** Clear ceiling height of the 2nd floor in meters (default 2.75m). */
  wallHeightM: number;
  /** Exterior windows on the 2nd floor. */
  windows: WallOpening[];
  /** Interior partition walls on the 2nd floor. */
  interiorWalls: InteriorWall[];
  /** Furniture placed on the 2nd floor (local XZ; elevation is automatic). */
  furniture: FurnitureItem[];
  /** Optional per-wall-face interior material overrides (`02-21`). */
  wallFaceMaterials?: Record<string, InteriorWallMaterialId>;
}

export interface InteriorWall {
  id: string;
  /** Axis-aligned interior partition segment in local meters. */
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Door opening centered along the wall at ratio `doorOffsetRatio` in (0..1), if present. */
  hasDoor: boolean;
  doorOffsetRatio: number;
  doorWidthM: number;
}

export interface FurnitureItem {
  id: string;
  defId: FurnitureDefId;
  /** Center position in local house meters. */
  x: number;
  z: number;
  /** Arbitrary rotation in degrees (0..359). */
  rotDeg: number;
  /** Optional custom tint hex override. */
  colorOverride?: string;
  /** Provenance when a resident purchased this item with their own savings (`02-09`). */
  addedByResidentId?: number;
  addedByResidentName?: string;
  addedDay?: number;
  memoryNote?: string;
  /** Host furniture id when this tabletop prop is mounted on a surface (`02-21`). */
  parentId?: string;
  /** Local X offset on the host surface in meters (`02-21`). */
  surfaceOffsetX?: number;
  /** Local Z offset on the host surface in meters (`02-21`). */
  surfaceOffsetZ?: number;
}

export type BayWindowStyle = 'trapezoid' | 'box';

export interface HouseBayWindow {
  id: string;
  wall: WallSide;
  /** Offset along the wall from its center in meters (legacy & fallback). */
  offsetM: number;
  widthM: number;
  depthM: number;
  sillM: number;
  heightM: number;
  style?: BayWindowStyle;
  seatBench?: boolean;
  seatColor?: 'cream' | 'sage';
  /** Optional local-meter anchor for uniquely resolving bays on stepped/wing walls. */
  localX?: number;
  localZ?: number;
}

export interface AsymmetricRoofConfig {
  ridgeBias?: number;
  ridgeAxis?: 'auto' | 'x' | 'z';
  overhangShortM?: number;
  overhangLongM?: number;
  clerestoryDropM?: number;
  ridgeHeightScale?: number;
}

export interface HouseDesign {
  version: 1;
  widthM: number;
  depthM: number;
  /**
   * Optional simple orthogonal polygon vertices (CW in XZ plane where +X=East, +Z=South;
   * outward normal of edge i->i+1 is `(dz/len, -dx/len)`).
   * When omitted (legacy rectangular saves), derived identically from `widthM` and `depthM`.
   */
  footprint?: FootprintPoint[];
  wallHeightM: number;
  roofStyle: RoofStyle;
  exteriorWallMat: WallMaterialId;
  roofMat: RoofMaterialId;
  interiorWallMat: InteriorWallMaterialId;
  floorMat: FloorMaterialId;
  /** Primary entrance door — always exactly one, used by both validation and outdoor road/entry matching. */
  frontDoor: WallOpening;
  /** Exterior windows (and optional patio doors). */
  windows: WallOpening[];
  /** Interior partition walls used to separate bedrooms, living room, bath, etc. */
  interiorWalls: InteriorWall[];
  /** Placed furniture items in local meters. */
  furniture: FurnitureItem[];
  /** Optional per-wall-face interior material overrides for floor 1 (`02-21`). */
  wallFaceMaterials?: Record<string, InteriorWallMaterialId>;
  /** Optional partial or full 2nd story (`02-13`). Undefined on all legacy 1-story saves. */
  upperFloor?: UpperFloorConfig;
  /** Optional interior staircases connecting ground and upper floors (`02-13`). */
  stairs?: HouseStaircase[];
  /** Optional upper-floor balconies with doors, continuous railings, and supports (`02-13`). */
  balconies?: HouseBalcony[];
  /** Optional front porch style (`02-17`); undefined on legacy saves falls back to 'awning'. */
  porchStyle?: PorchStyle;
  /** Optional front yard style (`02-17`); undefined on legacy saves falls back to 'meadow'. */
  yardStyle?: YardStyle;
  /** Optional featured bay windows / 飘窗 (`02-20`). Undefined on legacy saves. */
  bayWindows?: HouseBayWindow[];
  /** Optional asymmetric roof tuning (`02-20`). Undefined on legacy saves. */
  roofConfig?: AsymmetricRoofConfig;
  /** Style label when preset-decorated (pure metadata). */
  stylePreset?: string;
}

export const HOUSE_LIMITS = {
  /** Wall thickness shared identically by 2D plan, 3D mesh, Rapier/collision, and validation. */
  exteriorWallThicknessM: 0.22,
  interiorWallThicknessM: 0.14,
  floorSlabHeightM: 0.18,
  /** Structural thickness of the 2nd-floor slab separating floor 1 ceiling from floor 2 floor. */
  upperFloorSlabThicknessM: 0.22,
  minWidthM: 4.5,
  maxWidthM: 12.0,
  minDepthM: 4.5,
  maxDepthM: 11.0,
  minWallHeightM: 2.7,
  maxWallHeightM: 3.9,
  minUpperWallHeightM: 2.5,
  maxUpperWallHeightM: 3.4,
  /** Compact 1x1 lot cap so `house_detached` fits cleanly even when rotated. */
  compactMaxSizeM: 6.8,
} as const;

export interface DetectedRoom {
  id: string;
  name: string;
  areaM2: number;
  centerX: number;
  centerZ: number;
  isBedroom: boolean;
  reachableFromEntry: boolean;
  furnitureCount: number;
  /** 1 for ground floor (default), 2 for upper floor (`02-13`). */
  floor?: 1 | 2;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warn';
  message: string;
  itemId?: string;
  x?: number;
  z?: number;
  /** Optional floor tag for editor filtering (`02-13`). */
  floor?: 1 | 2;
}

export interface HouseEvaluation {
  valid: boolean;
  entranceClear: boolean;
  issues: ValidationIssue[];
  conflictItemIds: string[];
  floorAreaM2: number;
  rooms: DetectedRoom[];
  bedroomCount: number;
  bedCapacity: number;
  comfortScore: number;
  furnitureCost: number;
  shellCost: number;
  totalDesignCost: number;
  estimatedValue: number;
  /** Human-readable basis for valuation shown in the workbench. */
  valueBreakdown: Array<{ label: string; value: number }>;
}
