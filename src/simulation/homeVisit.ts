import { ECONOMY_CONFIG } from '../content/buildings';
import { getWalkableHouseDesign } from '../features/firstPerson/houseWalkGeometry';
import type { HouseDesign } from '../house/houseTypes';
import { getOpeningWorldPos } from '../house/houseValidation';
import { clearance, distance, homeTargets, nearestTarget, type HomeTarget, type Point } from './homeActions';
import type { CitySimState } from './types';

export type HomeCommand = { id: number | null; use?: { key: string; point: Point; level: number } };
type Pose = Point & { id: number; heading: number; seated: boolean; walking: boolean; seat?: string };
export type HomeView = {
  id: number;
  occupants: number;
  homeCount: number;
  lightsOn: boolean;
  openWindows: string[];
  player?: HomeTarget;
  people: Pose[];
};
type Step = Point & { prev?: Step };

function route(d: HouseDesign, start: Point, seats: HomeTarget[], others: Pose[]) {
  const clear = clearance(d);
  const free = (p: Point) => clear(p) && others.every((o) => distance(o, p) > 0.64);
  // Nodes link back to the previous grid point. Never attach these links to a resident or save.
  const queue: Step[] = [start];
  const seen = new Set<string>();
  for (const p of queue) {
    for (const seat of seats) {
      const dx = p.x - seat.x,
        dz = p.z - seat.z;
      const forward = dx * Math.sin(seat.yaw) + dz * Math.cos(seat.yaw);
      const side = dx * Math.cos(seat.yaw) - dz * Math.sin(seat.yaw);
      if (forward < 0.6 || forward > 1.04 || Math.abs(side) > (seat.kind === 'chair' ? 0.24 : 0.65)) continue;
      if (nearestTarget(d, p, 1, [])?.key !== seat.key) continue;
      const path: Point[] = [];
      for (let node: Step | undefined = p; node?.prev; node = node.prev) path.unshift({ x: node.x, z: node.z });
      return { path, seat };
    }
    for (const [dx, dz] of [
      [0.25, 0],
      [-0.25, 0],
      [0, 0.25],
      [0, -0.25],
    ] as const) {
      const next = { x: p.x + dx, z: p.z + dz, prev: p };
      const key = next.x.toFixed(3) + ',' + next.z.toFixed(3);
      if (seen.has(key)) continue;
      seen.add(key);
      if (free(next)) queue.push(next);
    }
  }
}

// A visit belongs to the live simulation. Only physical switch/window settings go into a save.
export class HomeVisit {
  private id: number | null = null;
  private player?: HomeTarget;
  private actors = new Map<number, Pose & { path: Point[]; back: Point[]; target?: HomeTarget }>();
  private layout = '';

  update(state: CitySimState, dt: number, command?: HomeCommand): HomeView | null {
    if (command && command.id !== this.id) {
      this.id = command.id;
      this.layout = '';
      this.player = undefined;
      this.actors.clear();
    }
    if (this.id === null) return null;
    const b = state.buildings.find((b) => b.id === this.id);
    const d = b && getWalkableHouseDesign(b);
    if (!b || !d) return null;
    const layout = JSON.stringify(d);
    if (this.layout !== layout) {
      this.layout = layout;
      this.actors.clear();
      this.player = undefined;
    }
    const residents = state.residents
      .filter((r) => r.homeBuildingId === b.id && r.activity === 'home_rest')
      .sort((a, b) => a.needs.energy - b.needs.energy || a.id - b.id);
    const ids = residents.map((r) => r.id);
    for (const id of this.actors.keys()) if (!ids.includes(id)) this.actors.delete(id);
    const reserved = () => [...this.actors.values()].map((a) => a.seat ?? '');
    const use = command?.use;
    const available = homeTargets(d);
    const controls = {
      lightsOn: !available.some((t) => t.kind === 'lamp') || (b.homeControls?.lightsOn ?? true),
      openWindows: (b.homeControls?.openWindows ?? []).filter((key) =>
        available.some((t) => t.kind === 'window' && t.key === key),
      ),
    };
    if (use) {
      const t = nearestTarget(d, use.point, use.level, reserved());
      if (use.key === 'stand') this.player = undefined;
      else if (!this.player && t && t.key === use.key) {
        if (t.kind === 'window') {
          controls.openWindows = controls.openWindows.includes(t.key)
            ? controls.openWindows.filter((k) => k !== t.key)
            : [...controls.openWindows, t.key];
          b.homeControls = controls;
        } else if (t.kind === 'lamp') {
          controls.lightsOn = !controls.lightsOn;
          b.homeControls = controls;
        } else this.player = t;
      }
    }
    for (const r of residents) {
      const id = r.id;
      const leaving =
        r.workplaceId !== null &&
        state.hour >= ECONOMY_CONFIG.workStartHour - 0.25 &&
        state.hour < ECONOMY_CONFIG.workEndHour;
      const actor = this.actors.get(id);
      if (actor) {
        if (leaving && actor.target) {
          actor.seat = undefined;
          actor.target = undefined;
          actor.seated = false;
          actor.path = actor.back.reverse();
          actor.back = [];
        }
        continue;
      }
      const door = getOpeningWorldPos(d, d.frontDoor);
      const others = [...this.actors.values()];
      const free = clearance(d);
      let start: Point | undefined;
      for (let i = 0; i < 100 && !start; i++) {
        const f = 0.75 + Math.floor(i / 9) * 0.72,
          s = Math.ceil((i % 9) / 2) * (i % 2 ? 0.75 : -0.75);
        const p = { x: door.x + door.nx * f + door.nz * s, z: door.z + door.nz * f - door.nx * s };
        if (free(p) && others.every((o) => distance(o, p) > 0.65 && o.path.every((q) => distance(q, p) > 0.65)))
          start = p;
      }
      if (!start) continue;
      const seats = available.filter(
        (t) =>
          t.level === 1 &&
          (t.kind === 'chair' || t.kind === 'sofa') &&
          t.key !== this.player?.key &&
          !reserved().includes(t.key),
      );
      const plan = !leaving && seats.length ? route(d, start, seats, others) : undefined;
      this.actors.set(id, {
        id,
        ...start,
        heading: Math.atan2(door.nx, door.nz),
        seated: false,
        walking: false,
        back: [],
        seat: plan?.seat.key,
        path: plan?.path ?? [],
        target: plan?.seat,
      });
    }
    for (const a of this.actors.values()) {
      a.walking = false;
      if ((!a.target && !a.path.length) || a.seated || !dt) continue;
      const p = a.path[0];
      const angle = p ? Math.atan2(p.x - a.x, p.z - a.z) : a.target!.yaw;
      const turn = Math.atan2(Math.sin(angle - a.heading), Math.cos(angle - a.heading));
      a.heading += Math.sign(turn) * Math.min(Math.abs(turn), dt * 6);
      if (!p) {
        if (a.target && Math.abs(turn) < 0.1) {
          a.back.push({ x: a.x, z: a.z });
          Object.assign(a, { x: a.target.x, z: a.target.z, seated: true });
        }
        continue;
      }
      if (a.target && (!a.back.length || distance(a, a.back[a.back.length - 1]!) >= 0.24))
        a.back.push({ x: a.x, z: a.z });
      const k = Math.min(1, (dt * 1.2) / Math.max(0.001, distance(a, p)));
      const next = { x: a.x + (p.x - a.x) * k, z: a.z + (p.z - a.z) * k };
      if ([...this.actors.values()].some((o) => o !== a && distance(o, next) < 0.56)) continue;
      Object.assign(a, next, { walking: true });
      if (k === 1) a.path.shift();
    }
    return {
      id: b.id,
      occupants: b.residentIds.length,
      homeCount: ids.length,
      ...controls,
      player: this.player,
      people: [...this.actors.values()].map(({ path, target, back, ...pose }) => pose),
    };
  }
}
