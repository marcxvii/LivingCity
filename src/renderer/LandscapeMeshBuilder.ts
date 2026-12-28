import * as THREE from 'three/webgpu';
import type { BuildingDefId } from '../content/buildings';
import { buildEnhancedLandscapeMesh } from './waterfrontEnhancements';

export type LandscapeItemDefId = 'plaza_paver' | 'garden_bed' | 'waterfront_deck' | 'courtyard_hedge';

export function isProceduralLandscapeDef(defId: BuildingDefId): defId is LandscapeItemDefId {
  return (
    defId === 'plaza_paver' ||
    defId === 'garden_bed' ||
    defId === 'waterfront_deck' ||
    defId === 'courtyard_hedge'
  );
}

/**
 * Build the enhanced 8 × 8 m landscape tile (shared cached textures/materials/geometry).
 * Seed synchronizes deterministic props with `getLandscapeWalkSurface(defId, seed)`.
 */
export function buildLandscapeMesh(defId: LandscapeItemDefId, seed?: number): THREE.Group {
  return buildEnhancedLandscapeMesh(defId, seed);
}
