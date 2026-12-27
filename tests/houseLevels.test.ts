import { describe, expect, it } from 'vitest';
import {
  buildBalconyRailingSegments,
  buildUpperFloorWallSegments,
  isLocalPointInsideHouse,
  resolveWalkElevationAt,
} from '../src/features/firstPerson/houseWalkGeometry';
import {
  createDefaultUpperFloorBundle,
  decomposePolygonMinusHoles,
  getBalconyGeometry,
  getGroundExposedRoofRects,
  getStairGeometry,
  getUpperFloorElevationM,
  getUpperFloorSolidRects,
  sampleStairSurfaceY,
} from '../src/house/houseLevels';
import { createDefaultCustomHouseDesign, makeHouseItemId } from '../src/house/housePresets';
import { generateBlueprintThumbnail, mirrorHouseDesign } from '../src/house/houseTransforms';
import { validateHouseDesign } from '../src/house/houseValidation';

describe('houseLevels (02-13 partial 2nd floor, stairs & balcony)', () => {
  it('legacy single-story designs remain completely untouched and valid', () => {
    const d = createDefaultCustomHouseDesign();
    expect(d.upperFloor).toBeUndefined();
    expect(d.stairs).toBeUndefined();
    expect(d.balconies).toBeUndefined();
    const ev = validateHouseDesign(d);
    expect(ev.valid).toBe(true);
    expect(ev.rooms.every((r) => r.floor !== 2)).toBe(true);
    expect(buildUpperFloorWallSegments(d)).toHaveLength(0);
    expect(buildBalconyRailingSegments(d)).toHaveLength(0);
  });

  it('decomposes an upper floor slab cleanly minus its stairwell hole with exact area conservation', () => {
    const rect = [
      { x: 0, z: 0 },
      { x: 6, z: 0 },
      { x: 6, z: 6 },
      { x: 0, z: 6 },
    ];
    const hole = { x0: 1, z0: 1, x1: 2.2, z1: 4.5 };
    const solid = decomposePolygonMinusHoles(rect, [hole]);
    const totalArea = solid.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
    const holeArea = (hole.x1 - hole.x0) * (hole.z1 - hole.z0);
    expect(totalArea).toBeCloseTo(36 - holeArea, 3);
    // Verify no solid rectangle overlaps the interior of the stairwell hole
    for (const r of solid) {
      const overlapX = Math.min(r.x1, hole.x1) - Math.max(r.x0, hole.x0);
      const overlapZ = Math.min(r.z1, hole.z1) - Math.max(r.z0, hole.z0);
      expect(overlapX > 0.01 && overlapZ > 0.01).toBe(false);
    }
  });

  it('adds a valid partial 2nd floor, staircase, and balcony with honest cost & capacity delta', () => {
    const base = createDefaultCustomHouseDesign();
    const baseEval = validateHouseDesign(base);
    const bundle = createDefaultUpperFloorBundle(base, makeHouseItemId);
    const twoStory = {
      ...base,
      upperFloor: bundle.upperFloor,
      stairs: bundle.stairs,
      balconies: bundle.balconies,
    };
    const ev = validateHouseDesign(twoStory);
    expect(ev.valid).toBe(true);
    expect(ev.floorAreaM2).toBeGreaterThan(baseEval.floorAreaM2 + 12);
    expect(ev.shellCost).toBeGreaterThan(baseEval.shellCost + 250);
    expect(ev.estimatedValue).toBeGreaterThan(baseEval.estimatedValue + 300);
    expect(ev.bedCapacity).toBeGreaterThanOrEqual(baseEval.bedCapacity);
    expect(ev.rooms.some((r) => r.floor === 2 && r.reachableFromEntry)).toBe(true);

    // Lower exposed roof + upper slab rects stay watertight and non-empty
    expect(getGroundExposedRoofRects(twoStory).length).toBeGreaterThan(0);
    expect(getUpperFloorSolidRects(twoStory).length).toBeGreaterThan(0);

    // Balcony geometry creates a real upper-floor door gap and 3 continuous railing segments
    const bg = getBalconyGeometry(twoStory, twoStory.balconies![0]!);
    expect(bg).not.toBeNull();
    expect(bg!.railings).toHaveLength(3);
    expect(bg!.supportPosts).toHaveLength(2);
    expect(buildBalconyRailingSegments(twoStory)).toHaveLength(3);
    const upperWalls = buildUpperFloorWallSegments(twoStory);
    expect(upperWalls.length).toBeGreaterThan(4); // south wall split around balcony door!
  });

  it('computes continuous stair ramp elevation from ground floor (0) to upper floor (upperY)', () => {
    const base = createDefaultCustomHouseDesign();
    const bundle = createDefaultUpperFloorBundle(base, makeHouseItemId);
    const design = {
      ...base,
      upperFloor: bundle.upperFloor,
      stairs: bundle.stairs,
      balconies: bundle.balconies,
    };
    const stair = design.stairs![0]!;
    const g = getStairGeometry(design, stair);
    const upperY = getUpperFloorElevationM(design);
    expect(sampleStairSurfaceY(design, stair, stair.startX, stair.startZ)).toBeCloseTo(0, 3);
    expect(sampleStairSurfaceY(design, stair, g.centerX, g.centerZ)).toBeCloseTo(upperY * 0.5, 2);
    expect(sampleStairSurfaceY(design, stair, g.endX, g.endZ)).toBeCloseTo(upperY, 2);

    const midWalk = resolveWalkElevationAt(design, g.centerX, g.centerZ, upperY * 0.5);
    expect(midWalk.onStair).toBe(true);
    expect(midWalk.y).toBeCloseTo(upperY * 0.5, 2);

    const bg = getBalconyGeometry(design, design.balconies![0]!)!;
    const balcCx = (bg.deckRect.x0 + bg.deckRect.x1) * 0.5;
    const balcCz = (bg.deckRect.z0 + bg.deckRect.z1) * 0.5;
    expect(isLocalPointInsideHouse(design, balcCx, balcCz)).toBe(true);
    const balcWalk = resolveWalkElevationAt(design, balcCx, balcCz, upperY);
    expect(balcWalk.onBalcony).toBe(true);
    expect(balcWalk.y).toBeCloseTo(upperY, 2);
  });

  it('flags missing staircase as an error making 2nd floor unreachable', () => {
    const base = createDefaultCustomHouseDesign();
    const bundle = createDefaultUpperFloorBundle(base, makeHouseItemId);
    const broken = {
      ...base,
      upperFloor: bundle.upperFloor,
      stairs: [],
      balconies: bundle.balconies,
    };
    const ev = validateHouseDesign(broken);
    expect(ev.valid).toBe(false);
    expect(ev.issues.some((i) => i.id === 'upper_no_stair')).toBe(true);
    const upperRoom = ev.rooms.find((r) => r.floor === 2);
    expect(upperRoom?.reachableFromEntry).toBe(false);
  });

  it('mirrors dual-story designs (footprint, stairs, balconies, upper furniture) and renders dual-story SVG thumbnails', () => {
    const base = createDefaultCustomHouseDesign();
    const bundle = createDefaultUpperFloorBundle(base, makeHouseItemId);
    const twoStory = {
      ...base,
      upperFloor: bundle.upperFloor,
      stairs: bundle.stairs,
      balconies: bundle.balconies,
    };
    const mirrored = mirrorHouseDesign(twoStory, 'x');
    expect(mirrored.upperFloor).toBeDefined();
    expect(mirrored.stairs![0]!.startX).toBeCloseTo(-twoStory.stairs![0]!.startX, 3);
    expect(mirrored.balconies![0]!.localX).toBeCloseTo(-twoStory.balconies![0]!.localX, 3);
    const evMirrored = validateHouseDesign(mirrored);
    expect(evMirrored.valid).toBe(true);

    const thumb = generateBlueprintThumbnail(twoStory);
    const decoded = decodeURIComponent(thumb);
    expect(decoded).toContain('stroke-dasharray="4,2"'); // upper floor dashed outline
    expect(decoded).toContain('#c89e68'); // stair overlay
    expect(decoded).toContain('#d8e9ef'); // balcony overlay
  });
});
