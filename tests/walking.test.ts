import { expect, it } from 'vitest';
import { ECONOMY_CONFIG } from '../src/content/buildings';
import { CitySimulation } from '../src/simulation/cityEngine';
import { gridToWorldCenter } from '../src/world/mapConfig';
import { admitResidents } from './helpers/admitResidents';

function commute() {
  const sim = CitySimulation.createNew('步行测试', 20261227);
  expect(sim.placeRoadLine(19, 31, 27, 31).ok).toBe(true);
  expect(sim.placeRoadLine(27, 31, 27, 35).ok).toBe(true);
  expect(sim.placeBuilding('house_detached', 20, 30, 0).ok).toBe(true);
  expect(sim.placeBuilding('work_workshop', 28, 34, 0).ok).toBe(true);
  admitResidents(sim, 1);
  let person = sim.getState().residents.find(r => r.activity === 'commuting_work');
  for (let i = 0; i < 24 * 4 && !person; i++) {
    sim.advanceHours(0.25);
    person = sim.getState().residents.find(r => r.activity === 'commuting_work');
  }
  expect(person).toBeDefined();
  return { sim, person: person! };
}

it('walks continuously across waypoints and resumes a partial tick from a save', () => {
  const { sim, person } = commute();
  const dt = 0.05 / ECONOMY_CONFIG.realSecondsPerGameHourAt1x;
  const distance = person.moveSpeed * dt;
  expect(distance).toBeGreaterThanOrEqual(0.06);
  expect(distance).toBeLessThanOrEqual(0.076);
  const initial = person.pathIndex;
  for (let i = 0; i < 157; i++) {
    const { x, z, pathIndex } = person;
    sim.advanceHours(dt);
    const turn = person.path[pathIndex]!;
    const walked = person.pathIndex === pathIndex
      ? Math.hypot(person.x - x, person.z - z)
      : Math.hypot(turn.x - x, turn.z - z) + Math.hypot(person.x - turn.x, person.z - turn.z);
    expect(walked).toBeCloseTo(distance, 7);
  }
  expect(person.pathIndex).toBeGreaterThan(initial);
  const restored = CitySimulation.fromState(sim.getState());
  sim.advanceHours(1.5);
  restored.advanceHours(1.5);
  expect(restored.getResidentById(person.id)).toEqual(person);
  expect(restored.currentHour).toBe(sim.currentHour);
});

it('uses the sidewalk around a corner and returns from the actual workplace entrance', () => {
  const { sim, person } = commute();
  const [x, z] = gridToWorldCenter(27, 31);
  const corner = person.path.find(p => p.x > x && p.z < z)!;
  expect(corner.x - x).toBeCloseTo(3.06, 0);
  expect(z - corner.z).toBeCloseTo(3.06, 0);
  sim.advanceHours(5);
  expect(person.activity).toBe('working');
  const oldX = person.x, oldZ = person.z;
  for (let i = 0; i < 16 && person.activity === 'working'; i++) sim.advanceHours(0.25);
  expect(person.activity).toBe('commuting_home');
  expect(person.path.length).toBeGreaterThan(8);
  expect(Math.hypot(person.path[0]!.x - oldX, person.path[0]!.z - oldZ)).toBeLessThan(16);
});
