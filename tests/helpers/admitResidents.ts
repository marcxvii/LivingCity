import type { CitySimulation } from '../../src/simulation/cityEngine';
import type { BuildingDefId } from '../../src/content/buildings';

/** Try to place a building on any free connected lot using the real auto-road engine. */
export function placeAnywhere(sim: CitySimulation, defId: BuildingDefId): number | null {
  const candidates: Array<[number, number]> = [];
  // Prefer quiet lots near the starter corridor so traveler paths stay short.
  for (let z = 24; z <= 36; z++) {
    for (let x = 4; x <= 12; x++) candidates.push([x, z]);
  }
  for (let z = 2; z <= 46; z++) {
    for (let x = 2; x <= 60; x++) candidates.push([x, z]);
  }
  for (const [x, z] of candidates) {
    const res = sim.placeBuilding(defId, x, z, 0, { autoRoad: true });
    if (res.ok && res.placedIds?.length) return res.placedIds[0]!;
  }
  return null;
}

/**
 * Ensure at least one connected open lodging and one visitable attraction exist,
 * using the real game rules (no state mutation bypass).
 */
export function ensureTravelerPath(sim: CitySimulation): void {
  const diag = sim.buildHudSnapshot(null, null).travelerDiagnosis;
  if (diag.connectedLodgingCount === 0) {
    if (placeAnywhere(sim, 'lodging_hostel') === null) {
      throw new Error('admitResidents: could not place a connected lodging_hostel');
    }
  }
  const afterLodging = sim.buildHudSnapshot(null, null).travelerDiagnosis;
  if (afterLodging.visitableAttractions.length === 0) {
    if (placeAnywhere(sim, 'park_small') === null) {
      throw new Error('admitResidents: could not place a connected park_small');
    }
  }
}

/**
 * Admit real named residents through the genuine traveler loop:
 * hostel + attraction -> daytime arrival -> visits -> long-stay application -> manual decideStay(id, true).
 */
export function admitResidents(
  sim: CitySimulation,
  targetCount: number,
  opts: { maxHours?: number } = {},
): void {
  ensureTravelerPath(sim);
  const tryApprove = (): void => {
    for (const t of [...(sim.getState().travelers ?? [])]) {
      if (t.application) sim.decideStay(t.id, true);
    }
  };

  let elapsed = 0;
  const maxHours = opts.maxHours ?? 24 * (8 + targetCount * 2.5);
  while (sim.getState().residents.length < targetCount && elapsed < maxHours) {
    tryApprove();
    if (sim.getState().residents.length >= targetCount) break;
    sim.advanceHours(0.5);
    elapsed += 0.5;
  }
  tryApprove();
  const got = sim.getState().residents.length;
  if (got < targetCount) {
    throw new Error(`admitResidents: expected ${targetCount} residents, got ${got} after ${elapsed}h`);
  }
}
