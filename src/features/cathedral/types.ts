/**
 * Phase 5 Integration Contract for enterable special landmarks (starting with Cathedral of Sacred Light).
 * Keeps Phase 1 city simulation & renderer cleanly decoupled while guaranteeing seamless future hookup.
 */
export type GameViewMode = 'city' | 'resident_follow' | 'first_person';

export interface LandmarkVisitorSnapshot {
  residentId: string;
  name: string;
  activity: 'praying' | 'visiting' | 'lighting_candle' | 'socializing';
  outfitColor: number;
}

export interface LandmarkInteriorAdapter {
  readonly buildingDefId: string;
  readonly modelUrl: string;
  readonly interiorMetaUrl: string;
  mount(containerContext: {
    buildingWorldPos: [number, number, number];
    buildingRotationRad: number;
    visitors: LandmarkVisitorSnapshot[];
    onExitRequested: () => void;
    onResidentInteracted?: (residentId: string) => void;
  }): Promise<void>;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

export const CATHEDRAL_PHASE5_MANIFEST = {
  buildingDefId: 'landmark_cathedral',
  exteriorModelUrl: '/models/cathedral_exterior.glb',
  archiveMetaPath: 'archive/cathedral/cathedral_meta.json',
  fullModelSource: '../embercity/public/models/cathedral_full.glb',
  migrationDoc: 'docs/CATHEDRAL_MIGRATION_PLAN.md',
} as const;
