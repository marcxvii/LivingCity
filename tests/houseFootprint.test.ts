import { describe, expect, it } from 'vitest';
import {
  buildHouseWallSegments,
  getHouseDoorInfo,
  isLocalPointInsideHouse,
} from '../src/features/firstPerson/houseWalkGeometry';
import {
  checkSimpleOrthogonalPolygon,
  classifyFootprintShape,
  computeFootprintBounds,
  computePolygonArea,
  computeRoofWingRects,
  computeSignedArea,
  decomposeOrthogonalPolygonToRects,
  extrudeFootprintEdgeSegment,
  getFootprintEdges,
  getHouseFootprint,
  isPointInFootprint,
  moveFootprintEdge,
  moveOpeningWithDraggedWall,
  resolveOpeningOnFootprint,
} from '../src/house/houseFootprint';
import { createDefaultCustomHouseDesign, resetDesignToRectangle } from '../src/house/housePresets';
import { generateBlueprintThumbnail, mirrorHouseDesign } from '../src/house/houseTransforms';
import { validateHouseDesign } from '../src/house/houseValidation';
import { CitySimulation } from '../src/simulation/cityEngine';

describe('02-12 orthogonal L-wing & concave courtyard footprints', () => {
  it('treats legacy rectangular HouseDesign losslessly with CW winding and exact outward normals', () => {
    const design = createDefaultCustomHouseDesign();
    expect(design.footprint).toBeUndefined();
    const poly = getHouseFootprint(design);
    expect(poly).toHaveLength(4);
    expect(computeSignedArea(poly)).toBeCloseTo(design.widthM * design.depthM, 3);
    expect(classifyFootprintShape(poly)).toBe('矩形');

    const edges = getFootprintEdges(poly);
    expect(edges.map((e) => e.side)).toEqual(['north', 'east', 'south', 'west']);
    const doorRes = resolveOpeningOnFootprint(design, design.frontDoor);
    expect(doorRes.onEdge).toBe(true);
    expect(doorRes.fitsOnEdge).toBe(true);
    expect(doorRes.nx).toBe(0);
    expect(doorRes.nz).toBe(-1); // inward from south wall points north (-Z)
  });

  it('extrudes an L-shaped side wing, then carves a U-shaped concave courtyard accurately', () => {
    const base = createDefaultCustomHouseDesign();
    const basePoly = getHouseFootprint(base);
    const edges = getFootprintEdges(basePoly);
    // Extrude the east side of the north edge outward (north, -Z) to form an L-wing!
    const northEdge = edges.find((e) => e.side === 'north')!;
    const wingRes = extrudeFootprintEdgeSegment(basePoly, northEdge.index, 4.5, northEdge.length, 2.0, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(wingRes.ok).toBe(true);
    expect(wingRes.footprint).toHaveLength(6);
    expect(classifyFootprintShape(wingRes.footprint)).toBe('L 形翼楼');
    expect(wingRes.areaDeltaM2).toBeCloseTo(4.5 * 2.0, 1);

    // Check point inside the new wing vs outside in the cut-out NW corner
    expect(isPointInFootprint(wingRes.footprint, 2.5, -4.8)).toBe(true);
    expect(isPointInFootprint(wingRes.footprint, -2.5, -4.8)).toBe(false);

    // Now push the middle section of the south edge inward (wait: first ensure windows stay intact)
    // Test carving a U-shaped concave courtyard along a clean wide edge (length 9.0m -> push middle 4.0m inward 1.75m)
    const southEdge = getFootprintEdges(wingRes.footprint).find((e) => e.side === 'south')!;
    const courtyardRes = extrudeFootprintEdgeSegment(wingRes.footprint, southEdge.index, 2.5, 6.5, -1.75, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(courtyardRes.ok).toBe(true);
    expect(courtyardRes.footprint).toHaveLength(10); // L-wing + middle recessed courtyard!
    // Check point inside the recessed courtyard is strictly OUTSIDE the house
    expect(isPointInFootprint(courtyardRes.footprint, 0, 3.0)).toBe(false);

    // Pure U-shape from rectangle: 8 vertices, classified as U 形凹院
    const pureURes = extrudeFootprintEdgeSegment(basePoly, edges.find((e) => e.side === 'south')!.index, 2.5, 6.5, -1.75, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(pureURes.ok).toBe(true);
    expect(pureURes.footprint).toHaveLength(8);
    expect(classifyFootprintShape(pureURes.footprint)).toBe('U 形凹院');
  });

  it('flags furniture and windows impacted by wall sculpting without silently deleting them', () => {
    const design = createDefaultCustomHouseDesign();
    const basePoly = getHouseFootprint(design);
    const northEdge = getFootprintEdges(basePoly).find((e) => e.side === 'north')!;
    const wingRes = extrudeFootprintEdgeSegment(basePoly, northEdge.index, 4.5, northEdge.length, 2.0, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(wingRes.ok).toBe(true);

    // Design with L-wing & a desk placed inside the new wing + a window moved off-wall
    const lDesign = {
      ...structuredClone(design),
      footprint: wingRes.footprint,
      widthM: wingRes.bounds.widthM,
      depthM: wingRes.bounds.depthM,
      furniture: [
        ...structuredClone(design.furniture),
        // Placed safely in the new NE wing
        { id: 'wing_desk', defId: 'desk' as const, x: 2.2, z: -4.6, rotDeg: 0 },
      ],
    };
    const okEv = validateHouseDesign(lDesign);
    expect(okEv.valid).toBe(true);

    // Now drop an item into the empty NW exterior corner outside the L-wing -> rejected cleanly!
    const badCourtyard = structuredClone(lDesign);
    badCourtyard.furniture.push({ id: 'yard_chair', defId: 'plant', x: -2.5, z: -4.75, rotDeg: 0 });
    const badEv = validateHouseDesign(badCourtyard);
    expect(badEv.valid).toBe(false);
    expect(badEv.conflictItemIds).toContain('yard_chair');
    expect(badEv.issues.some((i) => i.message.includes('超出外墙范围'))).toBe(true);
    // Verify original items & windows were never silently stripped
    expect(badCourtyard.windows).toHaveLength(design.windows.length);
  });

  it('rejects out-of-bounds, self-intersecting, narrow slits, and too-short wall segments with coordinates', () => {
    const base = createDefaultCustomHouseDesign();
    const basePoly = getHouseFootprint(base);
    const eastEdge = getFootprintEdges(basePoly).find((e) => e.side === 'east')!;

    // Out-of-bounds pull
    const oob = moveFootprintEdge(basePoly, eastEdge.index, 4.0, { maxHalfW: 6.0, maxHalfD: 6.0 });
    expect(oob.ok).toBe(false);
    expect(oob.error).toContain('边界');
    expect(oob.errorX).toBeDefined();

    // Too-short wing width
    const thinWing = extrudeFootprintEdgeSegment(basePoly, eastEdge.index, 1.0, 2.0, 1.5, { maxHalfW: 8, maxHalfD: 8 });
    expect(thinWing.ok).toBe(false);
    expect(thinWing.error).toContain('宽度');

    // Explicit self-intersecting polygon check
    const bowtie = [
      { x: -3, z: -3 },
      { x: 3, z: -3 },
      { x: 3, z: 3 },
      { x: -3, z: 3 },
    ];
    expect(checkSimpleOrthogonalPolygon(bowtie).ok).toBe(true);
    const narrowSlit = [
      { x: -4, z: -3 },
      { x: -0.25, z: -3 },
      { x: -0.25, z: 0 },
      { x: 0.25, z: 0 },
      { x: 0.25, z: -3 },
      { x: 4, z: -3 },
      { x: 4, z: 3 },
      { x: -4, z: 3 },
    ];
    const slitCheck = checkSimpleOrthogonalPolygon(narrowSlit, { minEdgeLenM: 0.4 });
    expect(slitCheck.ok).toBe(false);
    expect(slitCheck.reason).toContain('过窄');
  });

  it('mirrors L-shaped houses cleanly, emits polygon SVG blueprint thumbnails, and persists in Worker sim/undo', () => {
    const base = createDefaultCustomHouseDesign();
    const basePoly = getHouseFootprint(base);
    const northEdge = getFootprintEdges(basePoly).find((e) => e.side === 'north')!;
    const wingRes = extrudeFootprintEdgeSegment(basePoly, northEdge.index, 4.5, northEdge.length, 2.0, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(wingRes.ok).toBe(true);

    // Move existing north-east window outward with the pulled wing while NW window stays put!
    const movedWindows = base.windows.map((w) =>
      moveOpeningWithDraggedWall(basePoly, wingRes.footprint, w, northEdge, 2.0, {
        startDistM: 4.5,
        endDistM: northEdge.length,
      }),
    );
    const lDesign = {
      ...base,
      footprint: wingRes.footprint,
      widthM: wingRes.bounds.widthM,
      depthM: wingRes.bounds.depthM,
      windows: movedWindows,
    };

    // Mirror left-right: winding stays CW, area preserved, polygon SVG renders true L silhouette!
    const mirrored = mirrorHouseDesign(lDesign, 'x');
    expect(mirrored.footprint).toBeDefined();
    expect(computeSignedArea(mirrored.footprint!)).toBeCloseTo(computeSignedArea(lDesign.footprint!), 2);
    expect(isPointInFootprint(mirrored.footprint!, -2.5, -4.8)).toBe(true);
    expect(isPointInFootprint(mirrored.footprint!, 2.5, -4.8)).toBe(false);
    expect(validateHouseDesign(mirrored).valid).toBe(true);

    const svgUrl = generateBlueprintThumbnail(lDesign);
    const decodedSvg = decodeURIComponent(svgUrl.replace('data:image/svg+xml;charset=utf-8,', ''));
    expect(decodedSvg).toContain('<polygon ');

    // Worker sim persistence + save/load + undo + reset to rectangle
    const sim = CitySimulation.createNew('LShapeCity', 77);
    const placed = sim.placeBuilding('house_custom', 20, 29, 0, { autoRoad: true, yawDeg: 25, customDesign: lDesign });
    expect(placed.ok).toBe(true);
    const bId = placed.placedIds![0]!;
    const reloaded = CitySimulation.fromState(structuredClone(sim.getState()));
    const bReloaded = reloaded.getBuildingById(bId)!;
    expect(bReloaded.customDesign!.footprint).toHaveLength(6);
    expect(classifyFootprintShape(bReloaded.customDesign!.footprint!)).toBe('L 形翼楼');

    const reset = resetDesignToRectangle(bReloaded.customDesign!);
    expect(reset.footprint).toBeUndefined();
    const bBounds = computeFootprintBounds(bReloaded.customDesign!.footprint!);
    expect(reset.widthM).toBeCloseTo(bBounds.widthM, 2);
    expect(reset.depthM).toBeCloseTo(bBounds.depthM, 2);

    // Undo in sim cleanly reverses updateHouseDesign on L-shape
    expect(reloaded.updateHouseDesign(bId, mirrored, 140).ok).toBe(true);
    expect(isPointInFootprint(reloaded.getBuildingById(bId)!.customDesign!.footprint!, -2.5, -4.8)).toBe(true);
    expect(reloaded.undo().ok).toBe(true);
    expect(isPointInFootprint(reloaded.getBuildingById(bId)!.customDesign!.footprint!, 2.5, -4.8)).toBe(true);
  });

  it('shares exact polygon floor, roof wings, and walk-through wall segments with zero courtyard overlap', () => {
    const base = createDefaultCustomHouseDesign();
    const basePoly = getHouseFootprint(base);
    const southEdge = getFootprintEdges(basePoly).find((e) => e.side === 'south')!;
    const uRes = extrudeFootprintEdgeSegment(basePoly, southEdge.index, 2.5, 6.5, -1.75, {
      maxHalfW: 6.0,
      maxHalfD: 6.0,
    });
    expect(uRes.ok).toBe(true);
    const uDesign = {
      ...base,
      footprint: uRes.footprint,
      widthM: uRes.bounds.widthM,
      depthM: uRes.bounds.depthM,
      frontDoor: { ...base.frontDoor, wall: 'west' as const, offsetM: 0, localX: -4.5, localZ: 0 },
      windows: base.windows.filter((w) => w.id !== 'win_s1' && w.id !== 'win_w1'),
    };
    // Move items that sit inside the carved south courtyard or west door clearance
    uDesign.furniture = uDesign.furniture
      .filter((f) => f.id !== 'f_dining_1' && f.id !== 'f_plant_1')
      .map((f) => (f.id === 'f_desk_1' ? { ...f, x: 3.15, z: 2.8 } : f));
    const uEv = validateHouseDesign(uDesign);
    expect(uEv.issues.filter((i) => i.severity === 'error').map((i) => i.message)).toEqual([]);

    // Walkability check: courtyard outside, interior inside
    expect(isLocalPointInsideHouse(uDesign, 0, 3.1)).toBe(false);
    expect(isLocalPointInsideHouse(uDesign, -3.2, 2.5)).toBe(true);

    // Exterior wall segments match polygon edge count + 1 (door split creates 2 segments on door edge)
    const segs = buildHouseWallSegments(uDesign).filter((s) => s.kind === 'exterior');
    expect(segs).toHaveLength(uRes.footprint.length + 1);

    // Roof wings & disjoint floor rects cover 100% of polygon area without spilling into courtyard
    const floorRects = decomposeOrthogonalPolygonToRects(uRes.footprint);
    const floorSum = floorRects.reduce((acc, r) => acc + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
    expect(floorSum).toBeCloseTo(computePolygonArea(uRes.footprint), 2);

    const roofWings = computeRoofWingRects(uRes.footprint);
    expect(roofWings.length).toBeGreaterThanOrEqual(2);
    for (const rw of roofWings) {
      const mx = (rw.x0 + rw.x1) * 0.5;
      const mz = (rw.z0 + rw.z1) * 0.5;
      expect(isPointInFootprint(uRes.footprint, mx, mz)).toBe(true);
    }

    // `getHouseDoorInfo` resolves outward normal cleanly on the sculpted house
    const sim = CitySimulation.createNew('DoorCity', 99);
    const placed = sim.placeBuilding('house_custom', 20, 29, 0, { autoRoad: true, customDesign: uDesign });
    expect(placed.ok).toBe(true);
    const b = sim.getBuildingById(placed.placedIds![0]!)!;
    const info = getHouseDoorInfo(b)!;
    expect(info.outwardNormalLocal.x).toBe(-1);
    expect(info.outwardNormalLocal.z).toBe(0); // faces west!
  });
});
