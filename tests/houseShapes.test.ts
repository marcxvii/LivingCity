import { describe, expect, it } from 'vitest';
import { createDefaultCustomHouseDesign, resetDesignToRectangle } from '../src/house/housePresets';
import {
  extrudeFootprintEdgeSegment,
  getFootprintEdges,
  getHouseFootprint,
  moveFootprintEdge,
  computeRoofWingRects,
} from '../src/house/houseFootprint';
import {
  BAY_WINDOW_LIMITS,
  computeAsymmetricRoofGeometry,
  computePorchGeometry,
  computeShapeDesignCostDelta,
  createDefaultBayWindowForEdge,
  getBayWindowColliderSegments,
  getBayWindowWallCutoutOpenings,
  mirrorBayWindow,
  moveBayWindowsWithDraggedWall,
  normalizeAsymmetricRoofConfig,
  resolveBayWindowGeometry,
  validateBayWindows,
  validatePorchClearance,
} from '../src/house/houseShapes';
import { generateBlueprintThumbnail, mirrorHouseDesign } from '../src/house/houseTransforms';
import { validateHouseDesign } from '../src/house/houseValidation';
import { buildHouseWallSegments } from '../src/features/firstPerson/houseWalkGeometry';
import { CitySimulation } from '../src/simulation/cityEngine';
import { PORCH_STYLES, ROOF_STYLES, type PorchStyle } from '../src/content/furniture';
import type { HouseDesign } from '../src/house/houseTypes';

function withBayOnEdge(design: HouseDesign, side: 'north' | 'south' | 'east' | 'west', id = 'bay_1') {
  const edges = getFootprintEdges(getHouseFootprint(design));
  const edge = edges.find((e) => e.side === side) ?? edges[0]!;
  const bay = createDefaultBayWindowForEdge(design, edge.index, id);
  expect(bay).not.toBeNull();
  return { design: { ...design, bayWindows: [bay!] }, bay: bay!, edge };
}

describe('02-20 有个性的外形：凸窗、弧形门廊与不对称斜顶', () => {
  it('旧存档零退化：无凸窗/roofConfig 的成本、估值与明细完全一致，新样式计入可解释差额', () => {
    const legacy = createDefaultCustomHouseDesign();
    expect(legacy.bayWindows).toBeUndefined();
    expect(legacy.roofConfig).toBeUndefined();
    const legacyEval = validateHouseDesign(legacy);
    expect(legacyEval.valid).toBe(true);

    const explicit = {
      ...structuredClone(legacy),
      bayWindows: [] as NonNullable<HouseDesign['bayWindows']>,
      roofConfig: undefined,
    };
    const explicitEval = validateHouseDesign(explicit);
    expect(explicitEval.shellCost).toBe(legacyEval.shellCost);
    expect(explicitEval.estimatedValue).toBe(legacyEval.estimatedValue);
    expect(explicitEval.totalDesignCost).toBe(legacyEval.totalDesignCost);
    expect(explicitEval.comfortScore).toBe(legacyEval.comfortScore);
    expect(explicitEval.valueBreakdown).toEqual(legacyEval.valueBreakdown);
    expect(computeShapeDesignCostDelta(legacy).totalExtra).toBe(0);

    // New catalog styles registered
    expect(ROOF_STYLES.map((r) => r.id)).toContain('asymmetric');
    expect(PORCH_STYLES.map((p) => p.id)).toContain('arched');

    // Asymmetric roof & arched porch add transparent cost/value entries
    const arched = { ...structuredClone(legacy), porchStyle: 'arched' as const };
    const archedEval = validateHouseDesign(arched);
    expect(archedEval.valid).toBe(true);
    expect(archedEval.shellCost).toBe(legacyEval.shellCost + 95);
    expect(archedEval.estimatedValue).toBe(legacyEval.estimatedValue + Math.round(95 * 1.2));
    expect(archedEval.valueBreakdown.some((b) => b.label === '弧形门廊')).toBe(true);

    const asym = { ...structuredClone(legacy), roofStyle: 'asymmetric' as const };
    const asymEval = validateHouseDesign(asym);
    const asymDefaultCfg = {
      ...structuredClone(legacy),
      roofStyle: 'asymmetric' as const,
      roofConfig: normalizeAsymmetricRoofConfig(undefined),
    };
    const asymDefaultEval = validateHouseDesign(asymDefaultCfg);
    expect(asymEval.valid).toBe(true);
    expect(asymEval.shellCost).toBe(legacyEval.shellCost + 70);
    expect(asymDefaultEval.shellCost).toBe(asymEval.shellCost);
    expect(asymDefaultEval.estimatedValue).toBe(asymEval.estimatedValue);
    expect(asymEval.valueBreakdown.some((b) => b.label === '不对称屋面')).toBe(true);
  });

  it('凸窗几何 + 随墙移动 + 冲突检测：矩形与 L 形宅上梯形/方盒细节完整且不静默删除', () => {
    const base = createDefaultCustomHouseDesign();
    const { design: rectWithBay, bay, edge } = withBayOnEdge(base, 'north', 'bay_trap');
    const geomTrap = resolveBayWindowGeometry(rectWithBay, bay);
    expect(geomTrap.onEdge).toBe(true);
    expect(geomTrap.fitsOnEdge).toBe(true);
    expect(geomTrap.localFloorPoly2D).toHaveLength(4);
    expect(geomTrap.localFloorPoly2D[0]!.z).toBe(0);
    expect(geomTrap.localFloorPoly2D[1]!.z).toBeCloseTo(bay.depthM, 2);
    expect(Math.abs(geomTrap.localFloorPoly2D[1]!.x)).toBeLessThan(Math.abs(geomTrap.localFloorPoly2D[0]!.x));
    expect(geomTrap.facets).toHaveLength(3);
    expect(geomTrap.facets[0]!.x2).toBeCloseTo(geomTrap.facets[1]!.x1, 3);
    expect(geomTrap.facets[0]!.z2).toBeCloseTo(geomTrap.facets[1]!.z1, 3);
    expect(geomTrap.facets[1]!.x2).toBeCloseTo(geomTrap.facets[2]!.x1, 3);
    expect(geomTrap.facets[2]!.z1).toBeCloseTo(geomTrap.facets[1]!.z2, 3);
    expect(geomTrap.facets[2]!.x1).toBeCloseTo(geomTrap.facets[1]!.x2, 3);
    // outward normals point away from bay interior center
    for (const f of geomTrap.facets) {
      const dot = f.outNx * (f.midX - geomTrap.centerX) + f.outNz * (f.midZ - geomTrap.centerZ);
      expect(dot).toBeGreaterThan(0);
    }

    const boxBay = { ...bay, id: 'bay_box', style: 'box' as const, depthM: 0.62, seatBench: true };
    const geomBox = resolveBayWindowGeometry({ ...rectWithBay, bayWindows: [boxBay] }, boxBay);
    expect(Math.abs(geomBox.localFloorPoly2D[1]!.x)).toBeCloseTo(Math.abs(geomBox.localFloorPoly2D[0]!.x), 3);
    expect(Math.abs(geomBox.localFloorPoly2D[2]!.x)).toBeCloseTo(Math.abs(geomBox.localFloorPoly2D[0]!.x), 3);

    const cutouts = getBayWindowWallCutoutOpenings(rectWithBay);
    expect(cutouts.some((o) => o.id === bay.id && o.kind === 'window')).toBe(true);

    // Drag the host wall outward: bay follows and keeps handcrafted details
    const poly = getHouseFootprint(rectWithBay);
    const dragged = moveFootprintEdge(poly, edge.index, 0.5, { maxHalfW: 6, maxHalfD: 6 });
    expect(dragged.ok).toBe(true);
    const movedBays = moveBayWindowsWithDraggedWall(
      poly,
      dragged.footprint,
      rectWithBay.bayWindows,
      edge,
      0.5,
    );
    expect(movedBays).toHaveLength(1);
    expect(movedBays![0]!.style).toBe('trapezoid');
    expect(movedBays![0]!.seatBench).toBe(true);
    expect(movedBays![0]!.depthM).toBe(bay.depthM);
    expect(movedBays![0]!.localZ).not.toBe(bay.localZ);
    const draggedDesign: HouseDesign = {
      ...rectWithBay,
      footprint: dragged.footprint,
      widthM: dragged.bounds.widthM,
      depthM: dragged.bounds.depthM,
      bayWindows: movedBays,
    };
    const draggedGeom = resolveBayWindowGeometry(draggedDesign, movedBays![0]!);
    expect(draggedGeom.onEdge).toBe(true);

    // Wing split drag only moves bays inside the split range
    const wingBase = createDefaultCustomHouseDesign();
    const nEdge = getFootprintEdges(getHouseFootprint(wingBase)).find((e) => e.side === 'north')!;
    const wBay = createDefaultBayWindowForEdge(wingBase, nEdge.index, 'bay_wing')!;
    const wingPoly = getHouseFootprint(wingBase);
    const splitBay = moveBayWindowsWithDraggedWall(
      wingPoly,
      wingPoly,
      [{ ...wBay, localX: nEdge.midX + 2.5, localZ: nEdge.midZ, offsetM: 2.5 }],
      nEdge,
      1.0,
      { startDistM: 4.5, endDistM: nEdge.length },
    );
    expect(splitBay![0]!.localZ).toBeCloseTo(nEdge.midZ - 1, 3);
    expect(splitBay![0]!.seatBench).toBe(wBay.seatBench);
    expect(splitBay![0]!.style).toBe(wBay.style);

    // L-shape footprint with bay on the wing's north wall
    const lBase = createDefaultCustomHouseDesign();
    const lPoly = getHouseFootprint(lBase);
    const lnEdge = getFootprintEdges(lPoly).find((e) => e.side === 'north')!;
    const lRes = extrudeFootprintEdgeSegment(lPoly, lnEdge.index, 4.5, lnEdge.length, 2.0, {
      maxHalfW: 6,
      maxHalfD: 6,
    });
    expect(lRes.ok).toBe(true);
    const lDesign: HouseDesign = {
      ...lBase,
      footprint: lRes.footprint,
      widthM: lRes.bounds.widthM,
      depthM: lRes.bounds.depthM,
    };
    const lEdges = getFootprintEdges(getHouseFootprint(lDesign));
    const lNorthWingEdge = lEdges.filter((e) => e.side === 'north').sort((a, b) => b.length - a.length)[0]!;
    const lBay = createDefaultBayWindowForEdge(lDesign, lNorthWingEdge.index, 'bay_l')!;
    const lBayDesign: HouseDesign = { ...lDesign, bayWindows: [lBay] };
    const lGeom = resolveBayWindowGeometry(lBayDesign, lBay);
    expect(lGeom.onEdge).toBe(true);
    expect(lGeom.facets).toHaveLength(3);

    // Overlapping bays report errors/conflicts but are NOT deleted
    const overlapping = {
      ...rectWithBay,
      bayWindows: [
        { ...bay, id: 'bay_a', localX: geomTrap.edge.midX, localZ: geomTrap.edge.midZ, offsetM: 0 },
        { ...bay, id: 'bay_b', localX: geomTrap.edge.midX, localZ: geomTrap.edge.midZ, offsetM: 0 },
      ],
    };
    const ovCheck = validateBayWindows(overlapping);
    expect(ovCheck.issues.length).toBeGreaterThan(0);
    expect(ovCheck.conflictIds).toEqual(expect.arrayContaining(['bay_a', 'bay_b']));
    const ovEval = validateHouseDesign(overlapping);
    expect(ovEval.valid).toBe(false);
    expect(ovEval.conflictItemIds).toEqual(expect.arrayContaining(['bay_a', 'bay_b']));
    expect(overlapping.bayWindows).toHaveLength(2);

    // Pushing the bay beyond the wall end flags a short-wall error while preserving the bay object
    const shrunk: HouseDesign = {
      ...rectWithBay,
      bayWindows: [{ ...bay, localX: edge.x2, localZ: edge.z1 }],
    };
    const shrunkGeom = resolveBayWindowGeometry(shrunk, shrunk.bayWindows![0]!);
    expect(shrunkGeom.fitsOnEdge).toBe(false);
    const shrunkEval = validateHouseDesign(shrunk);
    expect(shrunkEval.valid).toBe(false);
    expect(shrunkEval.conflictItemIds).toContain(bay.id);
    expect(shrunk.bayWindows).toHaveLength(1);

    // Reset to rectangle keeps bay details but drops local anchor so it re-anchors
    const reset = resetDesignToRectangle(rectWithBay);
    expect(reset.bayWindows).toHaveLength(1);
    expect(reset.bayWindows![0]!.localX).toBeUndefined();
    expect(reset.bayWindows![0]!.localZ).toBeUndefined();
    expect(reset.bayWindows![0]!.style).toBe(bay.style);
    expect(reset.bayWindows![0]!.seatBench).toBe(bay.seatBench);
    expect(reset.bayWindows![0]!.depthM).toBe(bay.depthM);
    expect(reset.bayWindows![0]!.widthM).toBe(bay.widthM);
    expect(reset.bayWindows![0]!.sillM).toBe(bay.sillM);
    expect(reset.bayWindows![0]!.heightM).toBe(bay.heightM);
  });

  it('碰撞轮廓对齐：凸窗处宿主墙开洞，外圈 3 条实体碰撞段无缝包围凹槽且入户门畅通', () => {
    const base = createDefaultCustomHouseDesign();
    const { design, bay, edge } = withBayOnEdge(base, 'west', 'bay_col');
    const geom = resolveBayWindowGeometry(design, bay);
    const segs = buildHouseWallSegments(design);
    const ext = segs.filter((s) => s.kind === 'exterior');

    // Three bay collider facets present exactly
    const baySegs = getBayWindowColliderSegments(design);
    expect(baySegs).toHaveLength(3);
    for (const bs of baySegs) {
      const match = ext.some(
        (s) =>
          Math.abs(s.x1 - bs.x1) < 1e-3 &&
          Math.abs(s.z1 - bs.z1) < 1e-3 &&
          Math.abs(s.x2 - bs.x2) < 1e-3 &&
          Math.abs(s.z2 - bs.z2) < 1e-3,
      );
      expect(match).toBe(true);
    }
    // Facet chain seamlessly closes
    for (let i = 0; i < geom.facets.length - 1; i++) {
      expect(geom.facets[i]!.x2).toBeCloseTo(geom.facets[i + 1]!.x1, 3);
      expect(geom.facets[i]!.z2).toBeCloseTo(geom.facets[i + 1]!.z1, 3);
    }

    // Host wall (thickness 0.22 exterior) has a real cut-out across the bay opening
    const tExt = 0.22;
    const hostSegs = ext.filter((s) => Math.abs(s.thickness - tExt) < 1e-6);
    const ux = (edge.x2 - edge.x1) / edge.length;
    const uz = (edge.z2 - edge.z1) / edge.length;
    const along = (x: number, z: number) => (x - edge.x1) * ux + (z - edge.z1) * uz;
    const bayCenterAlong = along(geom.floorPolygon[0]!.x, geom.floorPolygon[0]!.z) - bay.widthM * 0.5;
    const bayLo = bayCenterAlong - bay.widthM * 0.5 + 0.06;
    const bayHi = bayCenterAlong + bay.widthM * 0.5 - 0.06;
    for (const s of hostSegs) {
      // ignore edges parallel to but not the host edge (other walls)
      const segUx = Math.abs((s.x2 - s.x1) / Math.max(1e-6, Math.hypot(s.x2 - s.x1, s.z2 - s.z1)));
      const segUz = Math.abs((s.z2 - s.z1) / Math.max(1e-6, Math.hypot(s.x2 - s.x1, s.z2 - s.z1)));
      if (Math.abs(segUx - Math.abs(ux)) > 0.05 || Math.abs(segUz - Math.abs(uz)) > 0.05) continue;
      const midX = (s.x1 + s.x2) * 0.5;
      const midZ = (s.z1 + s.z2) * 0.5;
      // same host line (perpendicular distance small)
      const perp = Math.abs((midX - edge.midX) * edge.outNx + (midZ - edge.midZ) * edge.outNz);
      if (perp > tExt) continue;
      const a = along(s.x1, s.z1);
      const b = along(s.x2, s.z2);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      expect(hi <= bayLo + 0.03 || lo >= bayHi - 0.03).toBe(true);
    }

    // Front door gap remains clear on south wall
    const doorEdge = getFootprintEdges(getHouseFootprint(design)).find((e) => e.side === 'south')!;
    const doorSegs = hostSegs
      .filter((s) => {
        const mx = (s.x1 + s.x2) * 0.5;
        const mz = (s.z1 + s.z2) * 0.5;
        return Math.abs((mx - doorEdge.midX) * doorEdge.outNx + (mz - doorEdge.midZ) * doorEdge.outNz) < 0.25;
      })
      .filter((s) => Math.abs(s.x1 - s.x2) > 0.2);
    const doorCenterX = -1.7;
    const doorHalf = 1.05 * 0.5 - 0.04;
    for (const s of doorSegs) {
      const lo = Math.min(s.x1, s.x2);
      const hi = Math.max(s.x1, s.x2);
      expect(hi <= doorCenterX - doorHalf + 0.02 || lo >= doorCenterX + doorHalf - 0.02).toBe(true);
    }
  });

  it('弧形门廊与雨棚净空（含镜像）：四面墙均满足檐底净高与立柱避让门洞', () => {
    const base = createDefaultCustomHouseDesign();
    const edges = getFootprintEdges(getHouseFootprint(base));
    const styles: PorchStyle[] = ['awning', 'arched'];
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      const edge = edges.find((e) => e.side === side)!;
      for (const porchStyle of styles) {
        const d: HouseDesign = {
          ...structuredClone(base),
          porchStyle,
          frontDoor: {
            ...base.frontDoor,
            wall: side,
            offsetM: 0,
            localX: edge.midX,
            localZ: edge.midZ,
          },
        };
        const variants: HouseDesign[] = [
          d,
          mirrorHouseDesign(d, 'x'),
          mirrorHouseDesign(d, 'z'),
        ];
        for (const variant of variants) {
          const doorTopY = variant.frontDoor.sillM + variant.frontDoor.heightM;
          const res = validatePorchClearance(variant);
          expect(res.ok, `${side}/${porchStyle} should pass clearance`).toBe(true);
          expect(res.blockedByPost).toBe(false);
          expect(res.minClearHeightY).toBeGreaterThanOrEqual(doorTopY + 0.04);
          expect(res.plan.canopyClearHeightY).toBeGreaterThanOrEqual(doorTopY + 0.04);
          for (const px of res.plan.postsX) {
            const postHalf = 0.075;
            const clearMin = res.plan.doorMinX - 0.14;
            const clearMax = res.plan.doorMaxX + 0.14;
            expect(px + postHalf <= clearMin + 1e-6 || px - postHalf >= clearMax - 1e-6).toBe(true);
          }
          if (porchStyle === 'arched') {
            expect(res.plan.archInnerRadiusM * 2).toBeGreaterThanOrEqual(variant.frontDoor.widthM + 0.28 - 1e-6);
            expect(res.plan.archCrownY).toBeGreaterThan(doorTopY);
          }
        }
      }
    }

    // Direct helper sanity: awning clear height above door head
    const plan = computePorchGeometry('awning', 9, -1.7, 1.05, 2.15, 0.11);
    expect(plan.ok).toBe(true);
    expect(plan.canopyClearHeightY).toBeGreaterThanOrEqual(2.15 + 0.04);
  });

  it('不对称屋面数学与镜像：0.33 ↔ 0.67 对称、矩形/L/U 全轮廓水密且有采光高窗', () => {
    const base = createDefaultCustomHouseDesign();
    const width = 9;
    const depth = 7.5;
    const rect = { x0: -width / 2, x1: width / 2, z0: -depth / 2, z1: depth / 2 };
    const cfg = {
      ridgeBias: 0.33,
      ridgeAxis: 'auto' as const,
      overhangShortM: 0.36,
      overhangLongM: 0.58,
      clerestoryDropM: 0.45,
      ridgeHeightScale: 1.08,
    };
    const g0 = computeAsymmetricRoofGeometry(rect, 3.1, cfg);
    expect(g0.ridgeAlongX).toBe(true);
    expect(g0.isWatertight).toBe(true);
    expect(g0.clerestoryBand).not.toBeNull();
    expect(g0.clerestoryBand!.yTop).toBeGreaterThan(g0.clerestoryBand!.yBottom);
    expect(g0.clerestoryBand!.spanLenM).toBeGreaterThan(0);
    expect(g0.shortSlope.overhangM).toBe(0.36);
    expect(g0.longSlope.overhangM).toBe(0.58);
    expect(g0.shortSlope.runM).toBeLessThan(g0.longSlope.runM);

    const design: HouseDesign = {
      ...base,
      roofStyle: 'asymmetric',
      roofConfig: cfg,
    };
    // Mirror across X keeps ridge bias (ridge runs along X); mirror across Z flips it to 0.67
    const mx = mirrorHouseDesign(design, 'x');
    const mz = mirrorHouseDesign(design, 'z');
    expect(mx.roofConfig!.ridgeBias).toBeCloseTo(0.33, 3);
    expect(mz.roofConfig!.ridgeBias).toBeCloseTo(0.67, 3);
    // Undefined roofConfig still records flipped config when mirroring flips ridge bias
    const asymNoCfg: HouseDesign = { ...base, roofStyle: 'asymmetric' };
    const mirroredNoCfg = mirrorHouseDesign(asymNoCfg, 'z');
    expect(mirroredNoCfg.roofConfig).toBeDefined();
    expect(mirroredNoCfg.roofConfig!.ridgeBias).toBeCloseTo(0.67, 3);

    const gMirror = computeAsymmetricRoofGeometry(rect, 3.1, mz.roofConfig);
    expect(gMirror.isWatertight).toBe(true);
    expect(gMirror.ridgeHeightM).toBeCloseTo(g0.ridgeHeightM, 3);
    expect(gMirror.clerestoryBand).not.toBeNull();
    expect(gMirror.clerestoryBand!.normalSign).toBe(-g0.clerestoryBand!.normalSign);
    expect(gMirror.clerestoryBand!.u).toBeCloseTo(-g0.clerestoryBand!.u, 3);
    expect(gMirror.ridgeAxisWorld.z1).toBeCloseTo(-g0.ridgeAxisWorld.z1, 3);
    expect(gMirror.ridgeOffsetU).toBeCloseTo(-g0.ridgeOffsetU, 3);
    // Slopes mirror: short stays short length, long stays long, eave overhang differs symmetrically
    expect(gMirror.shortSlope.slopeLenM).toBeCloseTo(g0.shortSlope.slopeLenM, 3);
    expect(gMirror.longSlope.slopeLenM).toBeCloseTo(g0.longSlope.slopeLenM, 3);
    expect(gMirror.shortSlope.overhangM).toBeCloseTo(g0.shortSlope.overhangM, 3);
    expect(gMirror.longSlope.overhangM).toBeCloseTo(g0.longSlope.overhangM, 3);
    // Gable profile is mirrored across u=0
    expect(gMirror.gableProfile).toHaveLength(g0.gableProfile.length);
    gMirror.gableProfile.forEach((pt, idx) => {
      const src = g0.gableProfile[g0.gableProfile.length - 1 - idx]!;
      expect(pt[0]).toBeCloseTo(-src[0], 2);
      expect(pt[1]).toBeCloseTo(src[1], 2);
    });
    // Mirroring bay windows flips offset sign only on walls parallel to mirror axis
    const northBay = {
      id: 'b',
      wall: 'north' as const,
      offsetM: 1.2,
      widthM: 2,
      depthM: 0.68,
      sillM: 0.56,
      heightM: 1.55,
    };
    expect(mirrorBayWindow(northBay, 'x').offsetM).toBeCloseTo(-1.2, 3);
    expect(mirrorBayWindow(northBay, 'z').offsetM).toBeCloseTo(1.2, 3);
    const westBay = { ...northBay, wall: 'west' as const };
    expect(mirrorBayWindow(westBay, 'x').offsetM).toBeCloseTo(1.2, 3);
    expect(mirrorBayWindow(westBay, 'z').offsetM).toBeCloseTo(-1.2, 3);

    // Watertight across rectangular, L and U roof wing rectangles
    const polyRect = getHouseFootprint(base);
    const rectWings = computeRoofWingRects(polyRect);
    expect(rectWings.length).toBeGreaterThan(0);
    for (const rw of rectWings) {
      const g = computeAsymmetricRoofGeometry(rw, 3.1, cfg);
      expect(g.isWatertight).toBe(true);
    }
    const edges = getFootprintEdges(polyRect);
    const northEdge = edges.find((e) => e.side === 'north')!;
    const lRes = extrudeFootprintEdgeSegment(polyRect, northEdge.index, 4.5, northEdge.length, 2.0, {
      maxHalfW: 6,
      maxHalfD: 6,
    });
    expect(lRes.ok).toBe(true);
    const lWings = computeRoofWingRects(lRes.footprint);
    expect(lWings.length).toBeGreaterThanOrEqual(2);
    for (const rw of lWings) {
      expect(computeAsymmetricRoofGeometry(rw, 3.1, cfg).isWatertight).toBe(true);
    }
    const southEdge = edges.find((e) => e.side === 'south')!;
    const uRes = extrudeFootprintEdgeSegment(polyRect, southEdge.index, 2.5, 6.5, -1.75, {
      maxHalfW: 6,
      maxHalfD: 6,
    });
    expect(uRes.ok).toBe(true);
    const uWings = computeRoofWingRects(uRes.footprint);
    expect(uWings.length).toBeGreaterThanOrEqual(2);
    for (const rw of uWings) {
      expect(computeAsymmetricRoofGeometry(rw, 3.1, cfg).isWatertight).toBe(true);
    }
  });

  it('蓝图 SVG 缩略图与 Worker 存读档/撤销完整保留凸窗、弧形门廊、不对称屋面配置', () => {
    const base = createDefaultCustomHouseDesign();
    const edges = getFootprintEdges(getHouseFootprint(base));
    const bay = createDefaultBayWindowForEdge(base, edges.find((e) => e.side === 'west')!.index, 'bay_svg')!;
    const design: HouseDesign = {
      ...base,
      roofStyle: 'asymmetric',
      roofConfig: {
        ridgeBias: 0.3,
        ridgeAxis: 'auto',
        clerestoryDropM: 0.45,
        ridgeHeightScale: 1.08,
      },
      porchStyle: 'arched',
      bayWindows: [bay],
    };
    const ev = validateHouseDesign(design);
    expect(ev.valid, ev.issues.map((i) => i.message).join('; ')).toBe(true);
    expect(ev.valueBreakdown.some((b) => b.label === '凸窗与飘窗')).toBe(true);

    const svgUrl = generateBlueprintThumbnail(design);
    const svg = decodeURIComponent(svgUrl.replace('data:image/svg+xml;charset=utf-8,', ''));
    expect(svg).toMatch(/<polygon[^>]*fill="#9ecbe0"/);
    expect(svg).toMatch(/stroke-dasharray="5,3"/);
    expect(svg).toContain('stroke="#2c8a66"');

    const sim = CitySimulation.createNew('ShapeCity', 20261228);
    const placed = sim.placeBuilding('house_custom', 20, 29, 0, {
      autoRoad: true,
      yawDeg: 15,
      customDesign: design,
    });
    expect(placed.ok).toBe(true);
    const id = placed.placedIds![0]!;
    const b = sim.getBuildingById(id)!;
    expect(b.customDesign!.bayWindows).toHaveLength(1);
    expect(b.customDesign!.bayWindows![0]!.seatBench).toBe(true);
    expect(b.customDesign!.porchStyle).toBe('arched');
    expect(b.customDesign!.roofStyle).toBe('asymmetric');
    expect(b.customDesign!.roofConfig!.ridgeBias).toBeCloseTo(0.3, 3);

    // Persist snapshot -> reload
    const reloaded = CitySimulation.fromState(structuredClone(sim.getState()));
    const rb = reloaded.getBuildingById(id)!;
    expect(rb.customDesign!.bayWindows).toEqual(b.customDesign!.bayWindows);
    expect(rb.customDesign!.porchStyle).toBe('arched');
    expect(rb.customDesign!.roofStyle).toBe('asymmetric');
    expect(rb.customDesign!.roofConfig).toEqual(b.customDesign!.roofConfig);

    // Update with mirrored design then undo -> restores bay + roof config
    const mirrored = mirrorHouseDesign(b.customDesign!, 'x');
    expect(reloaded.updateHouseDesign(id, mirrored, 15).ok).toBe(true);
    expect(reloaded.getBuildingById(id)!.customDesign!.bayWindows).toHaveLength(1);
    expect(reloaded.undo().ok).toBe(true);
    const restored = reloaded.getBuildingById(id)!.customDesign!;
    expect(restored.bayWindows).toHaveLength(1);
    expect(restored.porchStyle).toBe('arched');
    expect(restored.roofStyle).toBe('asymmetric');
    expect(restored.roofConfig!.ridgeBias).toBeCloseTo(0.3, 3);
    // Sanity on limits
    expect(BAY_WINDOW_LIMITS.minWidthM).toBeLessThanOrEqual(bay.widthM);
  });
});
