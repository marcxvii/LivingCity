import { describe, expect, it } from 'vitest';
import { CitySimulation } from '../src/simulation/cityEngine';
import { cellKey } from '../src/world/roadNetwork';
import { gridToWorldCenter, getTerrainHeight, isWaterCell } from '../src/world/mapConfig';

describe('rear street and shoreline', () => {
  function rearStreet() {
    const sim = CitySimulation.createNew('回路', 123, 'creative');
    sim.placeRoadLine(18, 31, 18, 34);
    sim.placeRoadLine(18, 34, 25, 34);
    return sim;
  }

  it('extends the avenue through the new cross street and undoes both together', () => {
    const sim = rearStreet();
    const original = [...sim.getState().roads];
    const preview = sim.validatePlacement('house_detached', 25, 28, 0, { autoRoad: true });
    const result = sim.placeBuilding('house_detached', 25, 28, 0, { autoRoad: true });
    expect(result.autoRoad?.added).toEqual(preview.autoRoad?.added);
    for (let x = 20; x <= 25; x++) expect(result.autoRoad?.added).toContain(cellKey(x, 31));
    expect(sim.undo().ok).toBe(true);
    expect(sim.getState().roads.sort()).toEqual(original.sort());
  });

  it('keeps a building in the gap intact', () => {
    const sim = rearStreet();
    expect(sim.placeBuilding('house_detached', 22, 31, 0, { autoRoad: false }).ok).toBe(true);
    sim.placeBuilding('house_detached', 25, 28, 0, { autoRoad: true });
    expect(sim.getState().roads).not.toContain(cellKey(22,31));
  });

  it.each([['lake',25,24],['peaks',16,39]] as const)('preserves %s water across a copy and blocks roads', (landscape,x,z) => {
    const sim = CitySimulation.createNew('岸边', 2026, 'creative', landscape);
    const copy = CitySimulation.fromState(structuredClone(sim.getState()));
    expect(copy.getState().landscape).toBe(landscape);
    expect(getTerrainHeight(...gridToWorldCenter(x,z), landscape)).toBeLessThan(-0.65);
    expect(isWaterCell(x,z,landscape)).toBe(true);
    expect(copy.placeBuilding('house_detached',x,z,0).ok).toBe(false);
    expect(copy.placeRoadLine(x,z,x,z).ok).toBe(false);
    for (const k of copy.getState().roads) expect(isWaterCell(k%64,Math.floor(k/64),landscape)).toBe(false);
  });

  it('preserves a legacy home on the future lake site', () => {
    const old = CitySimulation.createNew('原城', 2026, 'creative');
    expect(old.placeBuilding('house_detached',25,24,0,{autoRoad:true}).ok).toBe(true);
    const data = structuredClone(old.getState());
    delete data.landscape;
    const copy = CitySimulation.fromState(data).getState();
    expect(copy.landscape).toBe('valley');
    expect(copy.buildings[0]?.gx).toBe(25);
    expect(copy.roads).toEqual(data.roads);
  });
});
