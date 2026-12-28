import { describe, expect, it } from 'vitest';
import { PORCH_STYLES, YARD_STYLES, type PorchStyle, type YardStyle } from '../src/content/furniture';
import { createDefaultCustomHouseDesign } from '../src/house/housePresets';
import { validateHouseDesign } from '../src/house/houseValidation';
import { getLandscapeWalkSurface } from '../src/renderer/waterfrontEnhancements';
import { resolveEffectiveRoadStyle } from '../src/world/roadStyles';
import { cellKey } from '../src/world/roadNetwork';
import { CitySimulation } from '../src/simulation/cityEngine';

describe('02-17 住宅门廊与前庭定制、景观单源走面与步行街桥接', () => {
  it('缺省 porchStyle/yardStyle 的旧存档设计零回归，成本与估值与原版完全一致', () => {
    const legacy = createDefaultCustomHouseDesign();
    expect(legacy.porchStyle).toBeUndefined();
    expect(legacy.yardStyle).toBeUndefined();
    const legacyEval = validateHouseDesign(legacy);
    expect(legacyEval.valid).toBe(true);

    const explicitDefault = { ...structuredClone(legacy), porchStyle: 'awning' as const, yardStyle: 'meadow' as const };
    const explicitEval = validateHouseDesign(explicitDefault);
    expect(explicitEval.valid).toBe(true);
    expect(explicitEval.shellCost).toBe(legacyEval.shellCost);
    expect(explicitEval.estimatedValue).toBe(legacyEval.estimatedValue);
    expect(explicitEval.totalDesignCost).toBe(legacyEval.totalDesignCost);
    expect(explicitEval.valueBreakdown).toEqual(legacyEval.valueBreakdown);

    // Legacy save JSON without the new optional fields still validates cleanly
    const roundTrip = JSON.parse(JSON.stringify(legacy));
    const roundTripEval = validateHouseDesign(roundTrip);
    expect(roundTripEval.valid).toBe(true);
    expect(roundTripEval.shellCost).toBe(legacyEval.shellCost);
    expect(roundTripEval.estimatedValue).toBe(legacyEval.estimatedValue);
  });

  it('4 种门廊 × 4 种前庭全部合法，成本差额单调且可解释', () => {
    expect(PORCH_STYLES.map((p) => p.id)).toEqual(['awning', 'gabled', 'pergola', 'stoop', 'arched']);
    expect(YARD_STYLES.map((y) => y.id)).toEqual(['meadow', 'courtyard_stone', 'hedge_garden', 'timber_terrace']);

    const baseDesign = createDefaultCustomHouseDesign();
    const baseEval = validateHouseDesign(baseDesign);
    const porchDelta: Record<PorchStyle, number> = { awning: 0, pergola: 45, gabled: 65, stoop: 85, arched: 95 };
    const yardDelta: Record<YardStyle, number> = { meadow: 0, hedge_garden: 35, timber_terrace: 55, courtyard_stone: 70 };

    for (const porch of PORCH_STYLES) {
      for (const yard of YARD_STYLES) {
        const design = { ...structuredClone(baseDesign), porchStyle: porch.id, yardStyle: yard.id };
        const ev = validateHouseDesign(design);
        expect(ev.valid, `${porch.id}+${yard.id} should be valid`).toBe(true);
        expect(ev.shellCost).toBe(baseEval.shellCost + porchDelta[porch.id] + yardDelta[yard.id]);
        const extra = porchDelta[porch.id] + yardDelta[yard.id];
        expect(ev.estimatedValue).toBe(baseEval.estimatedValue + Math.round(extra * 1.2));
        if (extra > 0) {
          expect(
            ev.valueBreakdown.some((b) => b.label.includes('门廊与前庭') || b.label.includes('弧形门廊')),
          ).toBe(true);
        } else {
          expect(ev.valueBreakdown).toEqual(baseEval.valueBreakdown);
        }
      }
    }

    // Monotonic ordering within each dimension
    const porchCosts = (['awning', 'pergola', 'gabled', 'stoop'] as PorchStyle[]).map(
      (id) => validateHouseDesign({ ...structuredClone(baseDesign), porchStyle: id }).shellCost,
    );
    expect(porchCosts[0]).toBeLessThan(porchCosts[1]!);
    expect(porchCosts[1]).toBeLessThan(porchCosts[2]!);
    expect(porchCosts[2]).toBeLessThan(porchCosts[3]!);
    const yardCosts = (['meadow', 'hedge_garden', 'timber_terrace', 'courtyard_stone'] as YardStyle[]).map(
      (id) => validateHouseDesign({ ...structuredClone(baseDesign), yardStyle: id }).shellCost,
    );
    expect(yardCosts[0]).toBeLessThan(yardCosts[1]!);
    expect(yardCosts[1]).toBeLessThan(yardCosts[2]!);
    expect(yardCosts[2]).toBeLessThan(yardCosts[3]!);
  });

  it('getLandscapeWalkSurface 精确返回顶面高度，庭院花篱拱门通道畅通无阻', () => {
    expect(getLandscapeWalkSurface('plaza_paver')!.surfaceY).toBe(0.14);
    expect(getLandscapeWalkSurface('garden_bed')!.surfaceY).toBe(0.14);
    expect(getLandscapeWalkSurface('waterfront_deck')!.surfaceY).toBe(0.22);
    expect(getLandscapeWalkSurface('courtyard_hedge')!.surfaceY).toBe(0.08);
    expect(getLandscapeWalkSurface('decor_tree')).toBeNull();

    const hedge = getLandscapeWalkSurface('courtyard_hedge')!;
    expect(hedge.obstacles.length).toBeGreaterThan(0);
    // Arch passage x in [-0.8, 0.8] must stay clear of every solid obstacle at all z in the tile.
    for (let x = -0.8; x <= 0.8 + 1e-6; x += 0.1) {
      for (let z = -4; z <= 4; z += 0.2) {
        for (const ob of hedge.obstacles) {
          const inside =
            Math.abs(x - ob.cx) < ob.hx + 0.25 && Math.abs(z - ob.cz) < ob.hz + 0.25;
          expect(inside, `obstacle at (${ob.cx},${ob.cz}) blocks passage at (${x.toFixed(2)},${z.toFixed(2)})`).toBe(false);
        }
      }
    }

    // Waterfront deck has bench/planter/lamp colliders but keeps its central walking lane clear
    const deck = getLandscapeWalkSurface('waterfront_deck')!;
    for (const x of [-0.8, 0, 0.8]) {
      for (let z = -2.5; z <= 2.0; z += 0.25) {
        for (const ob of deck.obstacles) {
          const inside = Math.abs(x - ob.cx) < ob.hx && Math.abs(z - ob.cz) < ob.hz;
          expect(inside, `deck lane blocked at (${x},${z})`).toBe(false);
        }
      }
    }
  });

  it('商业步行街与滨水木栈道之间的空白连接格绝不能退化为现代黑柏油路', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'creative');
    expect(sim.placeRoadLine(19, 31, 44, 31, 'auto').ok).toBe(true);
    const pedestrianCells = [];
    for (let x = 34; x <= 41; x++) pedestrianCells.push({ x, z: 31 });
    expect(sim.setRoadStyleCells(pedestrianCells, 'pedestrian').ok).toBe(true);
    expect(sim.setRoadStyleCells([{ x: 44, z: 31 }], 'boardwalk').ok).toBe(true);

    const resolve = (x: number, z: number) =>
      resolveEffectiveRoadStyle(
        cellKey(x, z),
        sim.getRoadSet(),
        sim.getRoadSourcesSnapshot(),
        sim.getRoadStylesSnapshot(),
        sim.getState().buildings,
      );

    expect(resolve(41, 31)).toBe('pedestrian');
    expect(resolve(44, 31)).toBe('boardwalk');
    // The two blank connector cells (42,31) & (43,31) bridge the pedestrian/boardwalk family
    for (const x of [42, 43]) {
      const st = resolve(x, 31);
      expect(st, `cell (${x},31) must not turn into asphalt`).not.toBe('modern');
      expect(['boardwalk', 'pedestrian', 'cobble', 'park_path']).toContain(st);
    }
    expect(resolve(42, 31)).toBe(resolve(43, 31));
    expect(['boardwalk', 'pedestrian']).toContain(resolve(42, 31));
  });
});
