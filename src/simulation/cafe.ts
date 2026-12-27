import type { BuildingInstance } from './types';
import { BUILDING_DEFS } from '../content/buildings';
import { MAP_CONFIG } from '../world/mapConfig';
import { getDefaultCommercialDesign } from '../content/commercial';
import { getBuildingCenterAndYaw, houseLocalToWorld, worldToHouseLocal } from '../features/firstPerson/houseWalkGeometry';

export type CafeCommand = { id: number; x: number; z: number; token: number } | null;
export type CafeSeat = { id: number; index: number };
export type Sale = { day: number; hour: number; buyer: string; price: number; tax: number; cost: number; net: number };

export function cafePoint(b: BuildingInstance, x: number, z: number) {
  const { cx, cz, yawRad } = getBuildingCenterAndYaw(b);
  return houseLocalToWorld(x,z,cx,cz,yawRad);
}

export function atCounter(x: number, z: number) {
  return Math.abs(x) <= 2.3 && z >= -1.45 && z <= 0.45;
}

// Reach the front aisle even if the road access point is behind the shop.
export function cafeApproach(b: BuildingInstance, road?: { x:number; z:number }) {
  const front = cafePoint(b,0,4);
  if (!road) return [front];
  const {cx,cz,yawRad} = getBuildingCenterAndYaw(b);
  const {x,z} = worldToHouseLocal(road.x,road.z,cx,cz,yawRad);
  if (z >= 4) return [front];
  const edge = x < 0 ? -7.65 : 7.65;
  const route = [cafePoint(b,edge,4),front];
  if (z < -3.6) route.unshift(cafePoint(b,edge,-4));
  return route;
}

// 16 × 8 m lot. Keep the centre aisle open through the terrace and front wall.
export const cafeBoxes = [
  [0,-3.6,14.6,0.2], [-7.2,-1,0.2,5.2], [7.2,-1,0.2,5.2],
  [-4.1,1.5,6.4,0.2], [4.1,1.5,6.4,0.2], [0,-1.9,4.4,0.9],
] as const;

export function shopSeats(b: BuildingInstance) {
  return computePatioSeatsLocal(b.defId,(b.commercialDesign ?? getDefaultCommercialDesign(b.defId)).outdoorSeats);
}

export function computePatioSeatsLocal(
  defId: BuildingInstance['defId'],
  outdoorSeats: number,
): Array<{ x: number; z: number; heading: number; tableX: number; tableZ: number }> {
  const def = BUILDING_DEFS[defId];
  const widthM = def.width * MAP_CONFIG.cellSize;
  const depthM = def.depth * MAP_CONFIG.cellSize;
  const tableCount = Math.max(1, Math.min(4, Math.round(outdoorSeats / 2)));
  const span = Math.min(widthM - 2.4, Math.max(2.6, (tableCount - 1) * 2.55));
  // Place patio right on the front apron of the lot (within footprint + small sidewalk margin)
  const terraceZ = defId === 'mixed_shophouse' ? 2.62 : depthM * 0.5 - 0.85;
  const seats: Array<{ x: number; z: number; heading: number; tableX: number; tableZ: number }> = [];

  for (let i = 0; i < tableCount; i++) {
    const tableX = defId === 'shop_cafe'
      ? (i % 2 ? 1 : -1) * (3 + 2.8 * Math.floor(i / 2))
      : tableCount === 1 ? 0 : -span * 0.5 + (span * i) / (tableCount - 1);
    const chairOffset = 0.62;
    // Left chair facing +X toward table
    seats.push({
      x: tableX - chairOffset,
      z: terraceZ,
      heading: Math.PI * 0.5,
      tableX,
      tableZ: terraceZ,
    });
    // Right chair facing -X toward table
    seats.push({
      x: tableX + chairOffset,
      z: terraceZ,
      heading: -Math.PI * 0.5,
      tableX,
      tableZ: terraceZ,
    });
  }
  if (defId === 'shop_cafe') {
    for (const tableX of [-4.6,4.6]) {
      for (const side of [-1,1]) seats.push({ tableX, tableZ: -0.6, x: tableX + side * 0.68,
        z: -0.6, heading: -side * Math.PI / 2 });
    }
    seats.unshift(...seats.splice(-4));
  }
  return seats;
}
