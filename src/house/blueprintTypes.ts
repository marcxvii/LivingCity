/**
 * Pure serializable schema for reusable personal house blueprints (`02-03`).
 * Blueprints store ONLY design data — never residents, money, ownership, history,
 * or building instance IDs.
 */
import type { RoofStyle } from '../content/furniture';
import type { HouseDesign } from './houseTypes';

export type BlueprintBaseDefId = 'house_custom' | 'house_detached';
export type BlueprintDecorTier = '简朴' | '舒适' | '精致' | '典雅';

export interface HouseBlueprint {
  id: string;
  name: string;
  version: number;
  schemaVersion: 1;
  baseDefId: BlueprintBaseDefId;
  footprintW: number;
  footprintD: number;
  design: HouseDesign;
  styleName: string;
  roofStyle: RoofStyle;
  floorAreaM2: number;
  bedroomCount: number;
  bedCapacity: number;
  comfortScore: number;
  decorTier: BlueprintDecorTier;
  materialCost: number;
  defaultYawDeg: number;
  thumbnailDataUrl: string;
  createdAt: number;
  updatedAt: number;
}
