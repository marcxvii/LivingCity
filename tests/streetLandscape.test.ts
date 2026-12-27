import { describe, expect, it } from 'vitest';
import { CitySimulation } from '../src/simulation/cityEngine';
import {
  classifyRoadCells,
  isWaterfrontRoadCell,
  planCurveRoadCells,
  planFreehandRoadCells,
  resolveEffectiveRoadStyle,
  sampleCurveWorldPoints,
  suggestCurveControlPoint,
} from '../src/world/roadStyles';
import { cellKey } from '../src/world/roadNetwork';
import { BUILDING_DEFS } from '../src/content/buildings';

function assertFourConnected(cells: Array<{ x: number; z: number }>) {
  for (let i = 1; i < cells.length; i++) {
    const dx = Math.abs(cells[i]!.x - cells[i - 1]!.x);
    const dz = Math.abs(cells[i]!.z - cells[i - 1]!.z);
    expect(dx + dz, `cell ${i - 1}->${i} must be orthogonally adjacent`).toBe(1);
  }
}

describe('02-07 街区、庭院与道路曲线/风格规则', () => {
  it('辅助曲线与自由手绘生成的道路严格 4 邻接连续，无斜向断层', () => {
    const start = { x: 19, z: 31 };
    const end = { x: 30, z: 23 };
    const ctrl = suggestCurveControlPoint(start, end, 1);
    const curve = planCurveRoadCells(start, ctrl, end);

    expect(curve[0]).toEqual(start);
    expect(curve[curve.length - 1]).toEqual(end);
    expect(curve.length).toBeGreaterThan(10);
    assertFourConnected(curve);

    const worldPts = sampleCurveWorldPoints(start, ctrl, end, 16);
    expect(worldPts).toHaveLength(17);

    // Sparse diagonal freehand samples should be bridged seamlessly
    const free = planFreehandRoadCells([
      { x: 19, z: 31 },
      { x: 22, z: 29 },
      { x: 25, z: 26 },
      { x: 28, z: 26 },
    ]);
    assertFourConnected(free);
    expect(free[0]).toEqual({ x: 19, z: 31 });
    expect(free[free.length - 1]).toEqual({ x: 28, z: 26 });
  });

  it('材质自动解析能区分滨水栈道、商业步行街、古街石板、公园小径与显式覆写', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'creative');
    // Build a long horizontal avenue stretching east toward Azure River shoreline
    const res = sim.placeRoadLine(19, 31, 45, 31);
    expect(res.ok).toBe(true);

    const roadSet = sim.getRoadSet();
    const sources = sim.getRoadSourcesSnapshot();
    const styles = sim.getRoadStylesSnapshot();

    // Waterfront cell near shore resolves to boardwalk
    let foundBoardwalk = false;
    for (let x = 40; x <= 46; x++) {
      if (isWaterfrontRoadCell(x, 31) && roadSet.has(cellKey(x, 31))) {
        const eff = resolveEffectiveRoadStyle(cellKey(x, 31), roadSet, sources, styles, sim.getState().buildings);
        expect(eff).toBe('boardwalk');
        foundBoardwalk = true;
      }
    }
    expect(foundBoardwalk).toBe(true);

    // Two adjacent commercial shops turn their shared street into pedestrian promenade
    expect(sim.placeBuilding('shop_convenience', 23, 30, 0, { autoRoad: false }).ok).toBe(true);
    expect(sim.placeBuilding('shop_cafe', 24, 30, 0, { autoRoad: false }).ok).toBe(true);
    const pedStyle = resolveEffectiveRoadStyle(
      cellKey(24, 31),
      sim.getRoadSet(),
      sim.getRoadSourcesSnapshot(),
      sim.getRoadStylesSnapshot(),
      sim.getState().buildings,
    );
    expect(pedStyle).toBe('pedestrian');

    // Bookstore triggers cobble street
    expect(sim.placeBuilding('shop_bookstore', 20, 32, 2, { autoRoad: false }).ok).toBe(true);
    const cobbleStyle = resolveEffectiveRoadStyle(
      cellKey(20, 31),
      sim.getRoadSet(),
      sim.getRoadSourcesSnapshot(),
      sim.getRoadStylesSnapshot(),
      sim.getState().buildings,
    );
    expect(cobbleStyle).toBe('cobble');

    // Explicit override wins over automatic inference
    const overrideRes = sim.setRoadStyleCells([{ x: 24, z: 31 }], 'cobble');
    expect(overrideRes.ok).toBe(true);
    expect(
      resolveEffectiveRoadStyle(
        cellKey(24, 31),
        sim.getRoadSet(),
        sim.getRoadSourcesSnapshot(),
        sim.getRoadStylesSnapshot(),
        sim.getState().buildings,
      ),
    ).toBe('cobble');

    // Resetting back to auto restores pedestrian style
    expect(sim.setRoadStyleCells([{ x: 24, z: 31 }], 'auto').ok).toBe(true);
    expect(
      resolveEffectiveRoadStyle(
        cellKey(24, 31),
        sim.getRoadSet(),
        sim.getRoadSourcesSnapshot(),
        sim.getRoadStylesSnapshot(),
        sim.getState().buildings,
      ),
    ).toBe('pedestrian');
  });

  it('曲线铺路支持撤销、锁路保护、拆除后撤销恢复路面材质与旧档无损迁移', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'life_economy');
    const startTreasury = sim.getState().treasury;

    const curve = planCurveRoadCells({ x: 19, z: 31 }, { x: 22, z: 26 }, { x: 27, z: 26 });
    const placed = sim.placeRoadCells(curve, 'pedestrian');
    expect(placed.ok).toBe(true);
    const newCount = placed.placedIds!.length;
    expect(sim.getState().treasury).toBeCloseTo(startTreasury - newCount * BUILDING_DEFS.road.cost, 2);
    expect(sim.getRoadStylesSnapshot()[cellKey(27, 26)]).toBe('pedestrian');

    // Lock a cell on the curve and verify demolish blocks it
    expect(sim.toggleRoadLock(27, 26).ok).toBe(true);
    expect(sim.demolishAtCell(27, 26).ok).toBe(false);

    // Unlock, demolish, and undo -> style must be restored!
    expect(sim.toggleRoadLock(27, 26).ok).toBe(true);
    expect(sim.demolishAtCell(27, 26).ok).toBe(true);
    expect(sim.getRoadSet().has(cellKey(27, 26))).toBe(false);
    expect(sim.undo().ok).toBe(true);
    expect(sim.getRoadSet().has(cellKey(27, 26))).toBe(true);
    expect(sim.getRoadStylesSnapshot()[cellKey(27, 26)]).toBe('pedestrian');

    // Save/load preserves roadStyles
    const reloaded = CitySimulation.fromState(sim.getState());
    expect(reloaded.getRoadStylesSnapshot()[cellKey(27, 26)]).toBe('pedestrian');
    expect(reloaded.buildHudSnapshot(null, null).conservationDiff).toBe(0);

    // Legacy save without roadStyles loads cleanly without modifying manual roads
    const legacy = structuredClone(sim.getState());
    delete legacy.roadStyles;
    const legacyLoaded = CitySimulation.fromState(legacy);
    expect(legacyLoaded.getRoadStylesSnapshot()).toEqual({});
    expect(legacyLoaded.getRoadSet().size).toBe(sim.getRoadSet().size);
  });

  it('庭院与滨水景观构件无需接路且立即可建，计费与撤销严格守恒', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'life_economy');
    const items = ['plaza_paver', 'garden_bed', 'waterfront_deck', 'courtyard_hedge'] as const;
    const initial = sim.getState().treasury;
    let spent = 0;

    for (let i = 0; i < items.length; i++) {
      const defId = items[i]!;
      const res = sim.placeBuilding(defId, 26 + i, 24, 0, { autoRoad: false });
      expect(res.ok, `${defId} should place without road`).toBe(true);
      spent += BUILDING_DEFS[defId].cost;
    }
    expect(sim.getState().treasury).toBeCloseTo(initial - spent, 2);
    expect(sim.buildHudSnapshot(null, null).conservationDiff).toBe(0);

    // Undo all 4 items restores exact treasury
    for (let i = 0; i < items.length; i++) {
      expect(sim.undo().ok).toBe(true);
    }
    expect(sim.getState().treasury).toBeCloseTo(initial, 2);
    expect(sim.buildHudSnapshot(null, null).conservationDiff).toBe(0);
  });

  it('曲线路径遇到水域或建筑正确标为 blocked，不会跨水假连通', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'creative');
    const occupied = new Set<number>([cellKey(22, 30)]);
    const classified = classifyRoadCells(
      [
        { x: 19, z: 31 }, // exists
        { x: 22, z: 30 }, // building
        { x: 48, z: 31 }, // inside river
        { x: 21, z: 31 }, // valid new
      ],
      sim.getRoadSet(),
      occupied,
    );
    expect(classified.map((c) => c.status)).toEqual(['exists', 'blocked', 'blocked', 'new']);
  });

  it('自动支路按正交邻近与整段成片解析：避免单格碎石断层、斜角误触发与孤立石板方块', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'creative');
    // Replicate screenshot topology:
    // - Starter road at z=31, x=0..19 (modern)
    // - Branch north to a single townhouse (building at 14,25; road frontage at 15,26)
    // - Branch south to workshop (16,36 -> 2x1) + single convenience store (18,36 -> 1x1) with road at z=35
    sim.placeRoadLine(15, 26, 15, 35);
    sim.placeRoadLine(15, 35, 19, 35);
    expect(sim.placeBuilding('house_townhouse', 14, 25, 0, { autoRoad: false }).ok).toBe(true);
    expect(sim.placeBuilding('work_workshop', 16, 36, 0, { autoRoad: false }).ok).toBe(true);
    expect(sim.placeBuilding('shop_convenience', 18, 36, 0, { autoRoad: false }).ok).toBe(true);

    const resolve = (x: number, z: number) =>
      resolveEffectiveRoadStyle(
        cellKey(x, z),
        sim.getRoadSet(),
        sim.getRoadSourcesSnapshot(),
        sim.getRoadStylesSnapshot(),
        sim.getState().buildings,
      );

    // Blank connector cells inherit 'modern' cleanly instead of olive gravel
    expect(resolve(15, 29)).toBe('modern');
    expect(resolve(15, 33)).toBe('modern');
    // Lone townhouse dead-end does NOT abruptly turn into an isolated dark cobble square
    expect(resolve(15, 26)).toBe('modern');
    // Workshop + single shop + corner keep unified modern street
    expect(resolve(15, 35)).toBe('modern');
    expect(resolve(16, 35)).toBe('modern');
    expect(resolve(18, 35)).toBe('modern');

    // Adding a second townhouse turns the contiguous historic row into warm cobble!
    expect(sim.placeBuilding('house_townhouse', 12, 25, 0, { autoRoad: false }).ok).toBe(true);
    sim.placeRoadLine(13, 26, 15, 26);
    expect(resolve(13, 26)).toBe('cobble');
    expect(resolve(14, 26)).toBe('cobble');
    expect(resolve(15, 26)).toBe('cobble');

    // Diagonal corner next to a bookstore does NOT trigger cobble
    expect(sim.placeBuilding('shop_bookstore', 10, 30, 0, { autoRoad: false }).ok).toBe(true);
    expect(resolve(10, 31)).toBe('cobble'); // orthogonally adjacent -> cobble
    expect(resolve(9, 31)).toBe('modern');  // diagonal only -> stays modern!
    expect(resolve(11, 31)).toBe('modern'); // diagonal only -> stays modern!

    // Contiguous commercial frontage (2 shops) blooms cleanly across ALL shopfront cells
    sim.placeRoadLine(19, 31, 26, 31);
    expect(sim.placeBuilding('shop_convenience', 23, 30, 0, { autoRoad: false }).ok).toBe(true);
    expect(sim.placeBuilding('shop_cafe', 24, 30, 0, { autoRoad: false }).ok).toBe(true);
    expect(resolve(23, 31)).toBe('pedestrian');
    expect(resolve(24, 31)).toBe('pedestrian');
    expect(resolve(25, 31)).toBe('pedestrian');
  });

  it('两段同风格街区之间 1-4 格空白路会自动桥接为统一材质', () => {
    const sim = CitySimulation.createNew('晴岚湾', 20261227, 'creative');
    sim.placeRoadLine(19, 31, 32, 31);
    expect(sim.placeBuilding('shop_bookstore', 22, 30, 0, { autoRoad: false }).ok).toBe(true);
    expect(sim.placeBuilding('shop_bookstore', 25, 30, 0, { autoRoad: false }).ok).toBe(true);

    const resolve = (x: number, z: number) =>
      resolveEffectiveRoadStyle(
        cellKey(x, z),
        sim.getRoadSet(),
        sim.getRoadSourcesSnapshot(),
        sim.getRoadStylesSnapshot(),
        sim.getState().buildings,
      );

    expect(resolve(22, 31)).toBe('cobble');
    expect(resolve(25, 31)).toBe('cobble');
    // The 2 blank cells between the two bookstores bridge smoothly into cobble!
    expect(resolve(23, 31)).toBe('cobble');
    expect(resolve(24, 31)).toBe('cobble');
  });
});
