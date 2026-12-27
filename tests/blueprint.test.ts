import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/content/buildings';
import {
  addQuickBedroomPartition,
  applyStylePreset,
  createDefaultCustomHouseDesign,
} from '../src/house/housePresets';
import {
  computeBlueprintPlacementCost,
  createBlueprintFromDesign,
  mirrorHouseDesign,
} from '../src/house/houseTransforms';
import { validateHouseDesign } from '../src/house/houseValidation';
import { CitySimulation, getEffectiveHousingCap } from '../src/simulation/cityEngine';

describe('Personal Blueprint Library (02-03)', () => {
  it('captures complete design metadata and crisp SVG thumbnail without leaking residents or cash', () => {
    const design = addQuickBedroomPartition(applyStylePreset(createDefaultCustomHouseDesign(), 'french_cottage'));
    design.roofStyle = 'mansard';
    design.widthM = 10.5;
    design.furniture.push({ id: 'extra_bed', defId: 'bed_single', x: -2.2, z: 2.3, rotDeg: 0 });

    const bp = createBlueprintFromDesign({
      name: '湖畔法式三床小屋',
      baseDefId: 'house_custom',
      design,
      defaultYawDeg: 35,
    });

    expect(bp.version).toBe(1);
    expect(bp.schemaVersion).toBe(1);
    expect(bp.roofStyle).toBe('mansard');
    expect(bp.styleName).toBe('法式乡村');
    expect(bp.bedCapacity).toBe(3);
    expect(bp.footprintW).toBe(2);
    expect(bp.footprintD).toBe(2);
    expect(bp.defaultYawDeg).toBe(35);
    expect(bp.materialCost).toBeGreaterThan(BUILDING_DEFS.house_custom.cost);
    expect(bp.thumbnailDataUrl.startsWith('data:image/svg+xml')).toBe(true);
    expect(decodeURIComponent(bp.thumbnailDataUrl)).toContain('<svg');

    // Mutating source design afterwards must not mutate saved blueprint
    design.widthM = 6.0;
    design.furniture.length = 0;
    expect(bp.design.widthM).toBe(10.5);
    expect(bp.design.furniture.length).toBeGreaterThan(0);

    // Must not carry any city-instance fields
    expect('residentIds' in bp).toBe(false);
    expect('businessFund' in bp).toBe(false);
    expect('ownerId' in bp).toBe(false);
  });

  it('mirrors designs cleanly on both X and Z axes while preserving validity and capacity', () => {
    const orig = createDefaultCustomHouseDesign();
    const origEval = validateHouseDesign(orig);
    expect(origEval.valid).toBe(true);

    const mx = mirrorHouseDesign(orig, 'x');
    const mxEval = validateHouseDesign(mx);
    expect(mxEval.valid).toBe(true);
    expect(mxEval.bedCapacity).toBe(origEval.bedCapacity);
    expect(mxEval.bedroomCount).toBe(origEval.bedroomCount);
    expect(mx.frontDoor.offsetM).toBeCloseTo(-orig.frontDoor.offsetM, 5);
    expect(mx.interiorWalls[0]!.x1).toBeCloseTo(-orig.interiorWalls[0]!.x1, 5);
    // Double mirror restores original geometry
    const mx2 = mirrorHouseDesign(mx, 'x');
    expect(mx2.frontDoor.offsetM).toBeCloseTo(orig.frontDoor.offsetM, 5);
    expect(mx2.furniture[0]!.x).toBeCloseTo(orig.furniture[0]!.x, 5);

    const mz = mirrorHouseDesign(orig, 'z');
    const mzEval = validateHouseDesign(mz);
    expect(mzEval.valid).toBe(true);
    expect(mz.frontDoor.wall).toBe('north');
    expect(mzEval.bedCapacity).toBe(origEval.bedCapacity);
  });

  it('floors placement cost honestly so stripped blueprints cannot print money', () => {
    const bare = createDefaultCustomHouseDesign();
    bare.furniture = [];
    bare.interiorWalls = [];
    bare.windows = [];
    const cost = computeBlueprintPlacementCost('house_custom', bare);
    expect(cost).toBe(Math.round(BUILDING_DEFS.house_custom.cost * 0.5));
    expect(cost).toBeGreaterThan(0);
  });

  it('reuses a blueprint across a fresh save with strict instance isolation and exact undo refund', () => {
    // Save A: create & customize a house, save it as a blueprint
    const simA = CitySimulation.createNew('旧城A', 101);
    simA.placeRoadLine(0, 32, 16, 32);
    const placedA = simA.placeBuilding('house_custom', 8, 29, 0, { autoRoad: true });
    expect(placedA.ok).toBe(true);
    const houseAId = placedA.placedIds![0]!;
    const houseADesign = applyStylePreset(createDefaultCustomHouseDesign(), 'modern_warm');
    houseADesign.roofStyle = 'hip';
    houseADesign.widthM = 11.0;
    houseADesign.furniture.push({ id: 'bed_extra_a', defId: 'bed_single', x: -4.2, z: -1.8, rotDeg: 0 });
    const updA = simA.updateHouseDesign(houseAId, houseADesign);
    expect(updA.ok, updA.message).toBe(true);

    const savedBp = createBlueprintFromDesign({
      name: '现代三床原型',
      baseDefId: 'house_custom',
      design: simA.getState().buildings.find((b) => b.id === houseAId)!.customDesign!,
    });
    const bpSnapshotBefore = structuredClone(savedBp);

    // Save B: a brand-new city places TWO copies from the same blueprint
    const simB = CitySimulation.createNew('新城B', 202);
    simB.placeRoadLine(0, 32, 20, 32);
    const startTreasury = simB.getState().treasury;

    const p1 = simB.placeBuilding('house_custom', 8, 29, 0, {
      autoRoad: true,
      customDesign: savedBp.design,
      sourceBlueprintId: savedBp.id,
      sourceBlueprintName: savedBp.name,
    });
    expect(p1.ok).toBe(true);
    expect(p1.cost).toBe(savedBp.materialCost);

    const p2 = simB.placeBuilding('house_custom', 12, 29, 0, {
      autoRoad: true,
      customDesign: mirrorHouseDesign(savedBp.design, 'x'),
      sourceBlueprintId: savedBp.id,
      sourceBlueprintName: savedBp.name,
    });
    expect(p2.ok).toBe(true);
    expect(p2.cost).toBe(savedBp.materialCost);

    const b1Id = p1.placedIds![0]!;
    const b2Id = p2.placedIds![0]!;

    // Verify undo refunds exact blueprint material cost
    const p3 = simB.placeBuilding('house_custom', 16, 29, 0, {
      autoRoad: true,
      customDesign: savedBp.design,
      sourceBlueprintId: savedBp.id,
      sourceBlueprintName: savedBp.name,
    });
    expect(p3.ok).toBe(true);
    expect(simB.undo().ok).toBe(true);
    expect(simB.getState().treasury).toBeCloseTo(startTreasury - savedBp.materialCost * 2, 2);

    // Edit b1 heavily -> must NOT affect b2 or savedBp
    const editedB1 = structuredClone(simB.getState().buildings.find((b) => b.id === b1Id)!.customDesign!);
    editedB1.roofStyle = 'flat';
    editedB1.widthM = 11.5;
    editedB1.furniture.push({ id: 'bed_extra_b1', defId: 'bed_single', x: 4.5, z: -1.8, rotDeg: 0 });
    const updB1 = simB.updateHouseDesign(b1Id, editedB1);
    expect(updB1.ok, updB1.message).toBe(true);

    // Simulate deleting blueprint from library + reloading Save B from JSON
    const serialized = JSON.parse(JSON.stringify(simB.getState()));
    const reloaded = CitySimulation.fromState(serialized);

    const r1 = reloaded.getState().buildings.find((b) => b.id === b1Id)!;
    const r2 = reloaded.getState().buildings.find((b) => b.id === b2Id)!;
    expect(r1.customDesign!.roofStyle).toBe('flat');
    expect(r1.customDesign!.widthM).toBe(11.5);
    expect(getEffectiveHousingCap(r1)).toBe(4);
    expect(r1.sourceBlueprintName).toBe('现代三床原型');

    expect(r2.customDesign!.roofStyle).toBe('hip');
    expect(r2.customDesign!.widthM).toBe(11.0);
    expect(getEffectiveHousingCap(r2)).toBe(3);
    expect(r2.residentIds).toEqual([]);
    expect(r2.sourceBlueprintId).toBe(savedBp.id);

    // Original blueprint completely untouched
    expect(savedBp).toEqual(bpSnapshotBefore);
  });

  it('rejects placing an invalid blueprint design (e.g. blocked front entrance)', () => {
    const badDesign = createDefaultCustomHouseDesign();
    // Place coffee table well inside south wall directly across front door clearance zone
    badDesign.furniture.push({ id: 'blocker', defId: 'coffee_table', x: badDesign.frontDoor.offsetM, z: badDesign.depthM * 0.5 - 0.85, rotDeg: 0 });
    expect(validateHouseDesign(badDesign).valid).toBe(false);

    const sim = CitySimulation.createNew('校验城', 303);
    sim.placeRoadLine(0, 32, 12, 32);
    const res = sim.placeBuilding('house_custom', 8, 29, 0, {
      autoRoad: true,
      customDesign: badDesign,
      sourceBlueprintId: 'bad_bp',
      sourceBlueprintName: '堵门蓝图',
    });
    expect(res.ok).toBe(false);
    expect(res.message).toContain('入户门');
  });
});
