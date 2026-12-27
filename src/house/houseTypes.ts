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
  RoofMaterialId,
  RoofStyle,
  WallMaterialId,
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
  /** Style label when preset-decorated (pure metadata). */
  stylePreset?: string;
}

export const HOUSE_LIMITS = {
  /** Wall thickness shared identically by 2D plan, 3D mesh, Rapier/collision, and validation. */
  exteriorWallThicknessM: 0.22,
  interiorWallThicknessM: 0.14,
  floorSlabHeightM: 0.18,
  minWidthM: 4.5,
  maxWidthM: 12.0,
  minDepthM: 4.5,
  maxDepthM: 11.0,
  minWallHeightM: 2.7,
  maxWallHeightM: 3.9,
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
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warn';
  message: string;
  itemId?: string;
  x?: number;
  z?: number;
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
