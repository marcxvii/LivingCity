import { describe, expect, it } from 'vitest';
import { addQuickBedroomPartition, applyStylePreset, createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { HOUSE_LIMITS } from '../src/house/houseTypes';
import { getOpeningWorldPos, validateHouseDesign } from '../src/house/houseValidation';
import { resolveHouseLocalCollision } from '../src/renderer/HouseMeshBuilder';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';

describe('02-02 editable house design & validation', () => {
  it('validates default custom house with clear entrance, reachable bedroom, and bed-driven capacity', () => {
    const design = createDefaultCustomHouseDesign();
    const ev = validateHouseDesign(design);

    expect(ev.valid).toBe(true);
    expect(ev.entranceClear).toBe(true);
    expect(ev.issues.filter((i) => i.severity === 'error')).toHaveLength(0);
    expect(ev.bedroomCount).toBeGreaterThanOrEqual(1);
    expect(ev.bedCapacity).toBe(2);
    expect(ev.rooms.every((r) => r.reachableFromEntry)).toBe(true);
    expect(ev.valueBreakdown.length).toBe(4);
    expect(ev.estimatedValue).toBeGreaterThan(500);
  });

  it('rejects blocking the front entrance with furniture', () => {
    const design = createDefaultCustomHouseDesign();
    const dp = getOpeningWorldPos(design, design.frontDoor);
    design.furniture.push({
      id: 'blocker_sofa',
      defId: 'sofa',
      x: dp.x + dp.nx * (HOUSE_LIMITS.exteriorWallThicknessM + 0.5),
      z: dp.z + dp.nz * (HOUSE_LIMITS.exteriorWallThicknessM + 0.5),
      rotDeg: 0,
    });

    const ev = validateHouseDesign(design);
    expect(ev.valid).toBe(false);
    expect(ev.entranceClear).toBe(false);
    expect(ev.conflictItemIds).toContain('blocker_sofa');
    expect(ev.issues.some((i) => i.message.includes('入户门'))).toBe(true);
  });

  it('rejects overlapping solid furniture and out-of-bounds items', () => {
    const design = createDefaultCustomHouseDesign();
    const bed = design.furniture.find((f) => f.defId === 'bed_double')!;
    design.furniture.push(
      { id: 'overlap_wardrobe', defId: 'wardrobe', x: bed.x, z: bed.z, rotDeg: 0 },
      { id: 'outside_desk', defId: 'desk', x: design.widthM * 0.5 + 1.0, z: 0, rotDeg: 0 },
    );

    const ev = validateHouseDesign(design);
    expect(ev.valid).toBe(false);
    expect(ev.conflictItemIds).toContain('overlap_wardrobe');
    expect(ev.conflictItemIds).toContain('outside_desk');
  });

  it('detects sealed bedroom with no doorway and allows doorway partition to stay reachable', () => {
    const design = createDefaultCustomHouseDesign();
    design.interiorWalls[0]!.hasDoor = false;
    const sealed = validateHouseDesign(design);
    expect(sealed.valid).toBe(false);
    expect(sealed.issues.some((i) => i.message.includes('无法从入户门抵达'))).toBe(true);

    design.interiorWalls[0]!.hasDoor = true;
    const open = validateHouseDesign(design);
    expect(open.valid).toBe(true);

    const withExtraRoom = addQuickBedroomPartition(design);
    expect(withExtraRoom.interiorWalls.length).toBe(design.interiorWalls.length + 1);
  });

  it('persists arbitrary yawDeg and customDesign edits through Worker sim, save/load, and undo', () => {
    const sim = CitySimulation.createNew('TestCity', 42);
    const placeRes = sim.placeBuilding('house_custom', 20, 29, 0, { autoRoad: true, yawDeg: 35 });
    expect(placeRes.ok).toBe(true);
    const id = placeRes.placedIds![0]!;
    const b0 = sim.getBuildingById(id)!;
    expect(b0.yawDeg).toBe(35);
    expect(getEffectiveHousingCap(b0)).toBe(2);

    const startTreasury = sim.getState().treasury;

    // Attempting to save a design that blocks the entrance must fail without mutating state
    const badDesign = structuredClone(b0.customDesign!);
    const dp = getOpeningWorldPos(badDesign, badDesign.frontDoor);
    badDesign.furniture.push({
      id: 'blk',
      defId: 'bed_single',
      x: dp.x + dp.nx * 0.72,
      z: dp.z + dp.nz * 0.72,
      rotDeg: 0,
    });
    const badRes = sim.updateHouseDesign(id, badDesign, 35);
    expect(badRes.ok).toBe(false);
    expect(sim.getState().treasury).toBe(startTreasury);

    // Valid edit: change roof to mansard, widen walls, switch style preset, add a second bed
    const goodDesign = applyStylePreset(structuredClone(b0.customDesign!), 'french_cottage');
    goodDesign.roofStyle = 'mansard';
    goodDesign.widthM = 10.5;
    goodDesign.furniture.push({ id: 'extra_bed', defId: 'bed_single', x: 4.4, z: -1.5, rotDeg: 0 });
    const editRes = sim.updateHouseDesign(id, goodDesign, 50);
    expect(editRes.ok).toBe(true);
    expect(b0.yawDeg).toBe(50);
    expect(b0.customDesign!.roofStyle).toBe('mansard');
    expect(getEffectiveHousingCap(b0)).toBe(3);
    expect(sim.getState().treasury).toBeLessThan(startTreasury);

    // Serialize & reload — design remains editable!
    const snapshot = structuredClone(sim.getState());
    const reloaded = CitySimulation.fromState(snapshot);
    const bReloaded = reloaded.getBuildingById(id)!;
    expect(bReloaded.yawDeg).toBe(50);
    expect(bReloaded.customDesign!.roofStyle).toBe('mansard');
    expect(getEffectiveHousingCap(bReloaded)).toBe(3);

    const followUp = structuredClone(bReloaded.customDesign!);
    followUp.roofStyle = 'hip';
    expect(reloaded.updateHouseDesign(id, followUp, 125).ok).toBe(true);
    expect(reloaded.getBuildingById(id)!.customDesign!.roofStyle).toBe('hip');
    expect(reloaded.getBuildingById(id)!.yawDeg).toBe(125);

    // Undo restores previous design, yawDeg, and treasury delta cleanly
    const undoRes = sim.undo();
    expect(undoRes.ok).toBe(true);
    expect(b0.yawDeg).toBe(35);
    expect(b0.customDesign!.roofStyle).toBe('gable');
    expect(getEffectiveHousingCap(b0)).toBe(2);
    expect(sim.getState().treasury).toBe(startTreasury);
  });

  it('allows eye-level collision to pass through open interior doorway while blocking solid wall', () => {
    const design = createDefaultCustomHouseDesign();
    const wall = design.interiorWalls[0]!;
    const dz = wall.z2 - wall.z1;
    const doorZ = wall.z1 + dz * wall.doorOffsetRatio;

    // Through the open doorway: stays near wall.x1
    const inDoor = resolveHouseLocalCollision(design, wall.x1, doorZ);
    expect(Math.abs(inDoor.x - wall.x1)).toBeLessThan(0.05);

    // Against solid wall far from doorway: pushed outside wall thickness + radius
    const solidZ = wall.z1 + dz * 0.15;
    const againstWall = resolveHouseLocalCollision(design, wall.x1 + 0.05, solidZ);
    expect(againstWall.x - wall.x1).toBeGreaterThanOrEqual(HOUSE_LIMITS.interiorWallThicknessM * 0.5 + 0.27);
  });
});
