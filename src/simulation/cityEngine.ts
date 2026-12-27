import {
  BUILDING_DEFS,
  ECONOMY_CONFIG,
  type BuildingDefId,
} from '../content/buildings';
import { MILESTONES, type MilestoneStats } from '../content/milestones';
import {
  FAMILY_NAMES,
  GIVEN_NAMES,
  HAIR_COLORS,
  OUTFIT_PALETTES,
  PERSONALITIES,
  PERSONALITY_IDS,
} from '../content/residents';
import {
  getFootprintCells,
  getFootprintSize,
  gridToWorldCenter,
  isInsideGrid,
  isWaterCell,
  MAP_CONFIG,
  worldToGrid,
} from '../world/mapConfig';
import {
  cellKey,
  computeConnectedRoads,
  getAdjacentRoadCells,
  getRoadBitmask,
  RoadPathCache,
} from '../world/roadNetwork';
import { nextRandom, pickOne, randInt, randRange } from './rng';
import type {
  BuildingInstance,
  CityDiagnostic,
  CityEventLog,
  CitySimState,
  CommandResult,
  HudSnapshot,
  OnboardingStep,
  PlacementValidation,
  Resident,
  ResidentActivity,
  SimSpeed,
  UndoAction,
} from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function cellDist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

const ACTIVITY_CODES: Record<ResidentActivity, number> = {
  home_rest: 0,
  commuting_work: 1,
  working: 2,
  commuting_shop: 3,
  shopping: 4,
  commuting_leisure: 5,
  leisure: 6,
  commuting_home: 7,
};

export const RESIDENT_SYNC_STRIDE = 8;

export class CitySimulation {
  private state: CitySimState;
  private roadSet = new Set<number>();
  private connectedRoadSet = new Set<number>();
  private cellToBuildingId = new Map<number, number>();
  private pathCache = new RoadPathCache();
  private undoStack: UndoAction[] = [];
  private arrivalCooldownHours = 0;
  private geometryVersion = 1;

  private constructor(state: CitySimState) {
    this.state = state;
    this.rebuildSpatialIndices();
  }

  static createNew(cityName = '晴岚湾', seed = 20261227): CitySimulation {
    const starterRoads: number[] = [];
    for (let x = 0; x <= MAP_CONFIG.starterRoadEndX; x++) {
      starterRoads.push(cellKey(x, MAP_CONFIG.externalEntryCell.z));
    }

    const state: CitySimState = {
      schemaVersion: 1,
      cityName,
      rng: { seed },
      day: 1,
      hour: 7.5,
      totalHours: 0,
      speed: 1,
      treasury: ECONOMY_CONFIG.startingTreasury,
      roads: starterRoads,
      connectedRoads: [...starterRoads],
      buildings: [],
      residents: [],
      nextBuildingId: 1,
      nextResidentId: 1,
      nextEventId: 1,
      totals: {
        residentArrivals: 0,
        exports: 0,
        tourism: 0,
        milestoneGrants: 0,
        startupCapital: 0,
        construction: 0,
        upkeep: 0,
        imports: 0,
        residentDepartures: 0,
        incomeTax: 0,
        salesTax: 0,
        propertyTax: 0,
      },
      today: {
        incomeTax: 0,
        salesTax: 0,
        propertyTax: 0,
        tourism: 0,
        exports: 0,
        upkeep: 0,
        construction: 0,
      },
      history: [],
      unlockedMilestones: [],
      cityEvents: [
        {
          id: 1,
          day: 1,
          hour: 7.5,
          text: `「${cityName}」建立完成！从西侧主干道向外铺设街道，迎接首批居民吧。`,
          severity: 'info',
        },
      ],
    };
    state.nextEventId = 2;

    const sim = new CitySimulation(state);
    sim.refreshConnectivity();
    return sim;
  }

  static fromState(raw: CitySimState): CitySimulation {
    const cloned = structuredClone(raw);
    const sim = new CitySimulation(cloned);
    sim.refreshConnectivity();
    return sim;
  }

  getState(): CitySimState {
    return this.state;
  }

  getGeometryVersion(): number {
    return this.geometryVersion;
  }

  getRoadSet(): ReadonlySet<number> {
    return this.roadSet;
  }

  getRoadMask(gx: number, gz: number): number {
    return getRoadBitmask(this.roadSet, gx, gz);
  }

  getBuildingAtCell(gx: number, gz: number): BuildingInstance | null {
    const id = this.cellToBuildingId.get(cellKey(gx, gz));
    if (id === undefined) return null;
    return this.getBuildingById(id);
  }

  getBuildingById(id: number): BuildingInstance | null {
    return this.state.buildings.find((b) => b.id === id) ?? null;
  }

  getResidentById(id: number): Resident | null {
    return this.state.residents.find((r) => r.id === id) ?? null;
  }

  setCityName(name: string): void {
    const trimmed = name.trim();
    if (trimmed) this.state.cityName = trimmed.slice(0, 20);
  }

  setSpeed(speed: SimSpeed): void {
    this.state.speed = speed;
  }

  private pushCityEvent(text: string, severity: CityEventLog['severity']): void {
    this.state.cityEvents.unshift({
      id: this.state.nextEventId++,
      day: this.state.day,
      hour: this.state.hour,
      text,
      severity,
    });
    if (this.state.cityEvents.length > 40) this.state.cityEvents.length = 40;
  }

  private pushResidentEvent(
    r: Resident,
    text: string,
    kind: Resident['events'][number]['kind'],
  ): void {
    r.events.unshift({
      id: this.state.nextEventId++,
      day: this.state.day,
      hour: this.state.hour,
      text,
      kind,
    });
    if (r.events.length > 28) r.events.length = 28;
  }

  private rebuildSpatialIndices(): void {
    this.roadSet = new Set(this.state.roads);
    this.cellToBuildingId.clear();
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const cells = getFootprintCells(b.gx, b.gz, def.width, def.depth, b.rotation);
      for (const c of cells) {
        this.cellToBuildingId.set(cellKey(c.x, c.z), b.id);
      }
    }
    this.refreshConnectivity();
  }

  private refreshConnectivity(): void {
    this.connectedRoadSet = computeConnectedRoads(this.roadSet);
    this.state.connectedRoads = Array.from(this.connectedRoadSet).sort((a, b) => a - b);
    this.pathCache.invalidate();

    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
      const adjRoads = getAdjacentRoadCells(b.gx, b.gz, w, d, this.roadSet);
      b.hasAnyAdjacentRoad = adjRoads.length > 0;
      const connectedAdj = adjRoads.filter((rc) => this.connectedRoadSet.has(cellKey(rc.x, rc.z)));
      b.roadConnected = !def.requiresRoad || connectedAdj.length > 0;
      b.accessCell = connectedAdj[0] ?? adjRoads[0] ?? null;
      this.updateBuildingBusinessStatus(b);
    }
  }

  private updateBuildingBusinessStatus(b: BuildingInstance): void {
    const def = BUILDING_DEFS[b.defId];
    if (def.jobCapacity <= 0) {
      b.businessStatus = def.requiresRoad && !b.roadConnected ? 'no_road' : 'n_a';
      return;
    }
    if (!b.roadConnected) {
      b.businessStatus = 'no_road';
      return;
    }
    if (b.businessStatus === 'suspended' && b.businessFund < def.wagePerDay) {
      return;
    }
    if (b.workerIds.length === 0) {
      b.businessStatus = 'no_staff';
      return;
    }
    if (b.daysUnprofitable >= 1 || b.businessFund < def.wagePerDay * Math.max(1, b.workerIds.length) * 1.1) {
      b.businessStatus = 'struggling';
      return;
    }
    b.businessStatus = 'active';
  }

  isBuildingUnlocked(defId: BuildingDefId): boolean {
    const def = BUILDING_DEFS[defId];
    if (def.unlockMilestone === 0) return true;
    return this.state.unlockedMilestones.includes(def.unlockMilestone);
  }

  validatePlacement(defId: BuildingDefId, gx: number, gz: number, rotation = 0): PlacementValidation {
    const def = BUILDING_DEFS[defId];
    if (!this.isBuildingUnlocked(defId)) {
      const m = MILESTONES.find((ms) => ms.id === def.unlockMilestone);
      return {
        valid: false,
        reason: `需先达成里程碑「${m?.name ?? def.unlockMilestone}」后解锁`,
        cost: def.cost,
        roadConnected: false,
      };
    }

    const cells = getFootprintCells(gx, gz, def.width, def.depth, rotation);
    for (const c of cells) {
      if (!isInsideGrid(c.x, c.z)) {
        return { valid: false, reason: '超出可建设地图范围', cost: def.cost, roadConnected: false };
      }
      if (isWaterCell(c.x, c.z)) {
        return { valid: false, reason: '无法建在晴岚河水面或河岸斜坡上', cost: def.cost, roadConnected: false };
      }
      const k = cellKey(c.x, c.z);
      if (this.roadSet.has(k)) {
        return { valid: false, reason: '此处已有街道，不能重叠建造', cost: def.cost, roadConnected: false };
      }
      if (this.cellToBuildingId.has(k)) {
        return { valid: false, reason: '此处已有建筑，不能重叠建造', cost: def.cost, roadConnected: false };
      }
    }

    if (this.state.treasury < def.cost) {
      return {
        valid: false,
        reason: `财政资金不足（需 $${def.cost}，当前 $${Math.floor(this.state.treasury)}）`,
        cost: def.cost,
        roadConnected: false,
      };
    }

    const { w, d } = getFootprintSize(def.width, def.depth, rotation);
    const adjRoads = getAdjacentRoadCells(gx, gz, w, d, this.roadSet);
    const roadConnected =
      !def.requiresRoad || adjRoads.some((rc) => this.connectedRoadSet.has(cellKey(rc.x, rc.z)));

    let warning: string | undefined;
    if (def.requiresRoad && !roadConnected) {
      warning =
        adjRoads.length > 0
          ? '所邻街道未连通西侧外部主干道，暂无法运行'
          : '未连接街道 — 建成后居民无法入住或营业，请铺设街道相连';
    }

    return { valid: true, warning, cost: def.cost, roadConnected };
  }

  placeBuilding(defId: BuildingDefId, gx: number, gz: number, rotation = 0): CommandResult {
    if (defId === 'road') {
      return this.placeRoadLine(gx, gz, gx, gz);
    }
    const check = this.validatePlacement(defId, gx, gz, rotation);
    if (!check.valid) {
      return { ok: false, code: 'invalid_placement', message: check.reason ?? '无法放置' };
    }

    const def = BUILDING_DEFS[defId];
    this.state.treasury = round2(this.state.treasury - def.cost);
    this.state.totals.construction = round2(this.state.totals.construction + def.cost);
    this.state.today.construction = round2(this.state.today.construction + def.cost);
    if (def.seedBusinessFund > 0) {
      this.state.totals.startupCapital = round2(this.state.totals.startupCapital + def.seedBusinessFund);
    }

    const building: BuildingInstance = {
      id: this.state.nextBuildingId++,
      defId,
      gx,
      gz,
      rotation: ((rotation % 4) + 4) % 4,
      roadConnected: check.roadConnected,
      hasAnyAdjacentRoad: false,
      builtDay: this.state.day,
      businessFund: def.seedBusinessFund,
      businessStatus: def.jobCapacity > 0 ? 'no_staff' : 'n_a',
      daysUnprofitable: 0,
      todayRevenue: 0,
      todayPayroll: 0,
      todayImports: 0,
      todayCustomers: 0,
      lastDayRevenue: 0,
      lastDayPayroll: 0,
      lastDayCustomers: 0,
      residentIds: [],
      workerIds: [],
      variant: Math.floor(nextRandom(this.state.rng) * 3),
      accessCell: null,
    };

    this.state.buildings.push(building);
    const cells = getFootprintCells(gx, gz, def.width, def.depth, building.rotation);
    for (const c of cells) {
      this.cellToBuildingId.set(cellKey(c.x, c.z), building.id);
    }
    this.refreshConnectivity();
    this.geometryVersion++;
    this.undoStack.push({ kind: 'remove_building', buildingId: building.id, refund: def.cost });
    if (this.undoStack.length > 25) this.undoStack.shift();

    this.pushCityEvent(
      check.warning ? `建造了「${def.name}」（提示：${check.warning}）` : `建造了「${def.name}」（-$${def.cost}）`,
      check.warning ? 'warn' : 'info',
    );
    this.evaluateMilestones();

    return {
      ok: true,
      code: 'placed',
      message: `已建造「${def.name}」`,
      cost: def.cost,
      placedIds: [building.id],
      warning: check.warning,
    };
  }

  /** Compute L-shaped orthogonal road path cells between two grid coordinates. */
  previewRoadLine(x0: number, z0: number, x1: number, z1: number): {
    cells: Array<{ x: number; z: number; status: 'new' | 'exists' | 'blocked' }>;
    newCount: number;
    cost: number;
  } {
    const raw: Array<{ x: number; z: number }> = [];
    const dx = Math.abs(x1 - x0);
    const dz = Math.abs(z1 - z0);
    if (dx >= dz) {
      const sx = x1 >= x0 ? 1 : -1;
      for (let x = x0; x !== x1 + sx; x += sx) raw.push({ x, z: z0 });
      if (z1 !== z0) {
        const sz = z1 > z0 ? 1 : -1;
        for (let z = z0 + sz; z !== z1 + sz; z += sz) raw.push({ x: x1, z });
      }
    } else {
      const sz = z1 >= z0 ? 1 : -1;
      for (let z = z0; z !== z1 + sz; z += sz) raw.push({ x: x0, z });
      if (x1 !== x0) {
        const sx = x1 > x0 ? 1 : -1;
        for (let x = x0 + sx; x !== x1 + sx; x += sx) raw.push({ x, z: z1 });
      }
    }

    let newCount = 0;
    const cells = raw.map((c) => {
      if (!isInsideGrid(c.x, c.z) || isWaterCell(c.x, c.z)) {
        return { ...c, status: 'blocked' as const };
      }
      const k = cellKey(c.x, c.z);
      if (this.cellToBuildingId.has(k)) return { ...c, status: 'blocked' as const };
      if (this.roadSet.has(k)) return { ...c, status: 'exists' as const };
      newCount++;
      return { ...c, status: 'new' as const };
    });
    return { cells, newCount, cost: newCount * BUILDING_DEFS.road.cost };
  }

  placeRoadLine(x0: number, z0: number, x1: number, z1: number): CommandResult {
    const preview = this.previewRoadLine(x0, z0, x1, z1);
    const toPlace = preview.cells.filter((c) => c.status === 'new');
    if (toPlace.length === 0) {
      const blocked = preview.cells.some((c) => c.status === 'blocked');
      return {
        ok: false,
        code: blocked ? 'road_blocked' : 'road_exists',
        message: blocked ? '路径经过水域、边界或已有建筑' : '此处已有街道',
      };
    }
    const totalCost = toPlace.length * BUILDING_DEFS.road.cost;
    if (this.state.treasury < totalCost) {
      return {
        ok: false,
        code: 'insufficient_funds',
        message: `财政资金不足（需 $${totalCost}，当前 $${Math.floor(this.state.treasury)}）`,
      };
    }

    const keys = toPlace.map((c) => cellKey(c.x, c.z));
    for (const k of keys) this.roadSet.add(k);
    this.state.roads = Array.from(this.roadSet).sort((a, b) => a - b);
    this.state.treasury = round2(this.state.treasury - totalCost);
    this.state.totals.construction = round2(this.state.totals.construction + totalCost);
    this.state.today.construction = round2(this.state.today.construction + totalCost);

    this.refreshConnectivity();
    this.geometryVersion++;
    this.undoStack.push({ kind: 'remove_roads', roadKeys: keys, refund: totalCost });
    if (this.undoStack.length > 25) this.undoStack.shift();
    this.evaluateMilestones();

    return {
      ok: true,
      code: 'road_placed',
      message: `铺设了 ${toPlace.length} 段街道（-$${totalCost}）`,
      cost: totalCost,
      placedIds: keys,
    };
  }

  demolishAtCell(gx: number, gz: number): CommandResult {
    if (!isInsideGrid(gx, gz)) {
      return { ok: false, code: 'out_of_bounds', message: '超出地图边界' };
    }
    const k = cellKey(gx, gz);
    if (gx === MAP_CONFIG.externalEntryCell.x && gz === MAP_CONFIG.externalEntryCell.z) {
      return { ok: false, code: 'protected_entry', message: '不能拆除连接外部世界的公路入口' };
    }

    // Demolish road segment
    if (this.roadSet.has(k)) {
      this.roadSet.delete(k);
      this.state.roads = Array.from(this.roadSet).sort((a, b) => a - b);
      const refund = round2(BUILDING_DEFS.road.cost * 0.5);
      this.state.treasury = round2(this.state.treasury + refund);
      this.state.totals.construction = round2(this.state.totals.construction - refund);
      this.refreshConnectivity();
      this.geometryVersion++;
      this.undoStack.push({ kind: 'restore_roads', roadKeys: [k], costPaid: refund });
      if (this.undoStack.length > 25) this.undoStack.shift();
      return { ok: true, code: 'road_demolished', message: `已拆除街道（返还 $${refund}）` };
    }

    const bId = this.cellToBuildingId.get(k);
    if (bId === undefined) {
      return { ok: false, code: 'nothing_here', message: '此处没有可拆除的设施' };
    }
    return this.demolishBuilding(bId, true);
  }

  private demolishBuilding(buildingId: number, recordUndo: boolean): CommandResult {
    const idx = this.state.buildings.findIndex((b) => b.id === buildingId);
    if (idx < 0) return { ok: false, code: 'not_found', message: '建筑不存在' };
    const b = this.state.buildings[idx]!;
    const def = BUILDING_DEFS[b.defId];
    const snapshotForUndo = structuredClone(b);

    // Release workers cleanly
    for (const wid of [...b.workerIds]) {
      const r = this.getResidentById(wid);
      if (r) {
        r.workplaceId = null;
        if (r.activity === 'working' || r.activity === 'commuting_work') {
          r.activity = 'home_rest';
          r.targetBuildingId = r.homeBuildingId;
          r.path = [];
        }
        this.pushResidentEvent(r, `所在「${def.name}」已拆除，暂时失业`, 'warn');
      }
    }

    // Relocate or emigrate residents living here
    for (const rid of [...b.residentIds]) {
      const r = this.getResidentById(rid);
      if (!r) continue;
      const alt = this.findFreeHome(b.id);
      if (alt) {
        r.homeBuildingId = alt.id;
        alt.residentIds.push(r.id);
        this.pushResidentEvent(r, `原住所拆除，迁入「${BUILDING_DEFS[alt.defId].name}」`, 'move');
      } else {
        this.removeResident(r.id, `住所「${def.name}」拆除且无替代房源，离开城市`);
      }
    }

    // Remove remaining business fund out of system & refund 50% construction cost
    if (b.businessFund > 0) {
      this.state.totals.startupCapital = round2(this.state.totals.startupCapital - b.businessFund);
    }
    const refund = round2(def.cost * 0.5);
    this.state.treasury = round2(this.state.treasury + refund);
    this.state.totals.construction = round2(this.state.totals.construction - refund);

    const cells = getFootprintCells(b.gx, b.gz, def.width, def.depth, b.rotation);
    for (const c of cells) this.cellToBuildingId.delete(cellKey(c.x, c.z));
    this.state.buildings.splice(idx, 1);

    this.refreshConnectivity();
    this.geometryVersion++;
    if (recordUndo) {
      this.undoStack.push({ kind: 'restore_building', building: snapshotForUndo, costPaid: refund });
      if (this.undoStack.length > 25) this.undoStack.shift();
    }
    this.pushCityEvent(`拆除了「${def.name}」（返还 $${refund}）`, 'info');
    return { ok: true, code: 'building_demolished', message: `已拆除「${def.name}」（返还 $${refund}）` };
  }

  undo(): CommandResult {
    const action = this.undoStack.pop();
    if (!action) return { ok: false, code: 'undo_empty', message: '没有可撤销的建造操作' };

    if (action.kind === 'remove_building') {
      const b = this.getBuildingById(action.buildingId);
      if (!b) return { ok: false, code: 'undo_stale', message: '目标建筑已不存在' };
      const def = BUILDING_DEFS[b.defId];
      // Refund full original cost cleanly (reverse original placement)
      const res = this.demolishBuilding(b.id, false);
      if (!res.ok) return res;
      const extraRefund = round2(def.cost * 0.5);
      this.state.treasury = round2(this.state.treasury + extraRefund);
      this.state.totals.construction = round2(this.state.totals.construction - extraRefund);
      return { ok: true, code: 'undone', message: `已撤销建造「${def.name}」` };
    }

    if (action.kind === 'remove_roads') {
      for (const k of action.roadKeys) this.roadSet.delete(k);
      this.state.roads = Array.from(this.roadSet).sort((a, b) => a - b);
      this.state.treasury = round2(this.state.treasury + action.refund);
      this.state.totals.construction = round2(this.state.totals.construction - action.refund);
      this.refreshConnectivity();
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: `已撤销 ${action.roadKeys.length} 段街道` };
    }

    if (action.kind === 'restore_roads') {
      for (const k of action.roadKeys) this.roadSet.add(k);
      this.state.roads = Array.from(this.roadSet).sort((a, b) => a - b);
      this.state.treasury = round2(this.state.treasury - action.costPaid);
      this.state.totals.construction = round2(this.state.totals.construction + action.costPaid);
      this.refreshConnectivity();
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: '已恢复拆除的街道' };
    }

    if (action.kind === 'restore_building') {
      const b = action.building;
      b.residentIds = [];
      b.workerIds = [];
      const def = BUILDING_DEFS[b.defId];
      this.state.buildings.push(b);
      for (const c of getFootprintCells(b.gx, b.gz, def.width, def.depth, b.rotation)) {
        this.cellToBuildingId.set(cellKey(c.x, c.z), b.id);
      }
      this.state.treasury = round2(this.state.treasury - action.costPaid);
      this.state.totals.construction = round2(this.state.totals.construction + action.costPaid);
      if (b.businessFund > 0) {
        this.state.totals.startupCapital = round2(this.state.totals.startupCapital + b.businessFund);
      }
      this.refreshConnectivity();
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: `已恢复「${def.name}」` };
    }

    return { ok: false, code: 'undo_unknown', message: '无法撤销' };
  }

  private getBuildingWorldCenter(b: BuildingInstance): [number, number] {
    const def = BUILDING_DEFS[b.defId];
    const { w, d } = getFootprintSize(def.width, def.depth, b.rotation);
    const [x0, z0] = gridToWorldCenter(b.gx, b.gz);
    return [x0 + (w - 1) * MAP_CONFIG.cellSize * 0.5, z0 + (d - 1) * MAP_CONFIG.cellSize * 0.5];
  }

  private findFreeHome(excludeId = -1): BuildingInstance | null {
    const candidates = this.state.buildings.filter((b) => {
      if (b.id === excludeId) return false;
      const def = BUILDING_DEFS[b.defId];
      return def.housingCapacity > 0 && b.roadConnected && b.residentIds.length < def.housingCapacity;
    });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const scoreA = BUILDING_DEFS[a.defId].comfort + this.computeEnvironmentBonus(a);
      const scoreB = BUILDING_DEFS[b.defId].comfort + this.computeEnvironmentBonus(b);
      return scoreB - scoreA;
    });
    return candidates[0] ?? null;
  }

  private computeEnvironmentBonus(b: BuildingInstance): number {
    const [bx, bz] = this.getBuildingWorldCenter(b);
    let bonus = 0;
    for (const other of this.state.buildings) {
      if (other.id === b.id || !other.roadConnected) continue;
      const od = BUILDING_DEFS[other.defId];
      if (od.happinessBonus <= 0 || od.happinessRadiusCells <= 0) continue;
      const [ox, oz] = this.getBuildingWorldCenter(other);
      const distCells = cellDist(bx, bz, ox, oz) / MAP_CONFIG.cellSize;
      if (distCells <= od.happinessRadiusCells) {
        const falloff = 1 - (distCells / od.happinessRadiusCells) * 0.45;
        bonus += od.happinessBonus * falloff;
      }
    }
    return Math.min(42, bonus);
  }

  private spawnResident(home: BuildingInstance): Resident {
    const name = `${pickOne(this.state.rng, FAMILY_NAMES)}${pickOne(this.state.rng, GIVEN_NAMES)}`;
    const personality = pickOne(this.state.rng, PERSONALITY_IDS);
    const startWealth = round2(
      randRange(
        this.state.rng,
        ECONOMY_CONFIG.startingResidentWealthMin,
        ECONOMY_CONFIG.startingResidentWealthMax,
      ),
    );
    const [hx, hz] = this.getBuildingWorldCenter(home);
    const r: Resident = {
      id: this.state.nextResidentId++,
      name,
      age: randInt(this.state.rng, 21, 56),
      personality,
      outfitColor: pickOne(this.state.rng, OUTFIT_PALETTES),
      hairColor: pickOne(this.state.rng, HAIR_COLORS),
      homeBuildingId: home.id,
      workplaceId: null,
      wealth: startWealth,
      happiness: 64,
      needs: {
        energy: randRange(this.state.rng, 68, 92),
        hunger: randRange(this.state.rng, 62, 88),
        social: randRange(this.state.rng, 52, 80),
        fun: randRange(this.state.rng, 54, 82),
      },
      activity: 'home_rest',
      targetBuildingId: home.id,
      x: hx + randRange(this.state.rng, -2, 2),
      z: hz + randRange(this.state.rng, -2, 2),
      path: [],
      pathIndex: 0,
      moveSpeed: randRange(this.state.rng, 44, 54), // ~1.3 cell per 15m tick -> brisk readable diorama walk
      activityTimerHours: randRange(this.state.rng, 0.5, 1.5),
      unhappyHours: 0,
      workHoursToday: 0,
      lastWagePaid: 0,
      relationships: {},
      events: [],
    };

    home.residentIds.push(r.id);
    this.state.residents.push(r);
    this.state.totals.residentArrivals = round2(this.state.totals.residentArrivals + startWealth);
    this.pushResidentEvent(r, `带着 $${Math.round(startWealth)} 积蓄入住「${BUILDING_DEFS[home.defId].name}」`, 'move');
    this.pushCityEvent(`新居民「${r.name}」入住「${BUILDING_DEFS[home.defId].name}」`, 'good');
    return r;
  }

  private removeResident(residentId: number, reason: string): void {
    const idx = this.state.residents.findIndex((r) => r.id === residentId);
    if (idx < 0) return;
    const r = this.state.residents[idx]!;
    const home = this.getBuildingById(r.homeBuildingId);
    if (home) home.residentIds = home.residentIds.filter((id) => id !== r.id);
    if (r.workplaceId !== null) {
      const work = this.getBuildingById(r.workplaceId);
      if (work) work.workerIds = work.workerIds.filter((id) => id !== r.id);
    }
    this.state.totals.residentDepartures = round2(this.state.totals.residentDepartures + r.wealth);
    for (const other of this.state.residents) {
      if (other.id !== r.id && other.relationships[r.id] !== undefined) {
        delete other.relationships[r.id];
      }
    }
    this.state.residents.splice(idx, 1);
    this.pushCityEvent(`居民「${r.name}」${reason}`, 'warn');
  }

  private assignPathToBuilding(r: Resident, target: BuildingInstance): void {
    r.targetBuildingId = target.id;
    const curCell = worldToGrid(r.x, r.z);
    const home = this.getBuildingById(r.homeBuildingId);
    const startRoad = this.roadSet.has(cellKey(curCell.x, curCell.z))
      ? curCell
      : (home?.accessCell ?? curCell);
    const goalRoad = target.accessCell;
    const [tx, tz] = this.getBuildingWorldCenter(target);

    const pts: Array<{ x: number; z: number }> = [];
    if (goalRoad && this.roadSet.has(cellKey(startRoad.x, startRoad.z))) {
      const cellPath = this.pathCache.findPath(this.roadSet, startRoad, goalRoad);
      if (cellPath && cellPath.length > 0) {
        for (let i = 0; i < cellPath.length; i++) {
          const cp = cellPath[i]!;
          const [wx, wz] = gridToWorldCenter(cp.x, cp.z);
          // Slight deterministic sidewalk offset based on resident id so walkers look lively, not stacked!
          const sideOffset = ((r.id % 5) - 2) * 0.55;
          pts.push({ x: wx + sideOffset, z: wz + sideOffset * 0.8 });
        }
      }
    }
    pts.push({
      x: tx + ((r.id % 3) - 1) * 1.4,
      z: tz + (((r.id >> 1) % 3) - 1) * 1.2,
    });
    r.path = pts;
    r.pathIndex = 0;
  }

  private advanceResidentMovement(r: Resident, dtHours: number): boolean {
    if (r.pathIndex >= r.path.length) return true;
    let remaining = r.moveSpeed * dtHours;
    while (remaining > 0 && r.pathIndex < r.path.length) {
      const wp = r.path[r.pathIndex]!;
      const dx = wp.x - r.x;
      const dz = wp.z - r.z;
      const d = Math.hypot(dx, dz);
      if (d <= remaining || d < 0.25) {
        r.x = wp.x;
        r.z = wp.z;
        remaining -= d;
        r.pathIndex++;
      } else {
        r.x += (dx / d) * remaining;
        r.z += (dz / d) * remaining;
        remaining = 0;
      }
    }
    return r.pathIndex >= r.path.length;
  }

  advanceHours(totalHours: number): void {
    const step = ECONOMY_CONFIG.simStepHours;
    let left = totalHours;
    while (left > 1e-6) {
      const dt = Math.min(step, left);
      this.step(dt);
      left -= dt;
    }
  }

  /** Advance one fixed simulation step (pure deterministic update). */
  step(dtHours: number = ECONOMY_CONFIG.simStepHours): void {
    const prevHour = this.state.hour;
    this.state.hour += dtHours;
    this.state.totalHours += dtHours;

    // 1. Evaluate new arrivals (real housing & city attractiveness gated!)
    this.tickArrivals(dtHours);

    // 2. Job matching for unemployed residents
    this.tickJobMatching();

    // 3. Per-resident Utility AI, movement, needs, working, shopping & socializing
    this.tickResidents(dtHours);

    // 4. Daily payroll trigger at 18:00
    if (prevHour < ECONOMY_CONFIG.payrollHour && this.state.hour >= ECONOMY_CONFIG.payrollHour) {
      this.runDailyPayroll();
    }

    // 5. Midnight settlement & day rollover
    if (this.state.hour >= ECONOMY_CONFIG.dayHours) {
      this.state.hour -= ECONOMY_CONFIG.dayHours;
      this.runEndOfDaySettlement();
      this.state.day++;
    }

    // 6. Check milestones (responsive immediately when conditions are met!)
    this.evaluateMilestones();
  }

  private tickArrivals(dtHours: number): void {
    this.arrivalCooldownHours -= dtHours;
    if (this.arrivalCooldownHours > 0) return;
    if (this.state.residents.length >= ECONOMY_CONFIG.maxResidentsPhase1) {
      this.arrivalCooldownHours = 4;
      return;
    }

    const freeHome = this.findFreeHome();
    if (!freeHome) {
      this.arrivalCooldownHours = 1.5;
      return;
    }

    const openJobs = this.getOpenJobSlotCount();
    const envBonus = this.computeEnvironmentBonus(freeHome);
    const cityAvgHappiness =
      this.state.residents.length > 0
        ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / this.state.residents.length
        : 65;

    // Attraction drops if unemployment is bad AND there are no open jobs & low happiness!
    const unemployed = this.state.residents.filter((r) => r.workplaceId === null).length;
    if (this.state.residents.length >= 6 && openJobs === 0 && unemployed >= 4 && envBonus < 10) {
      this.arrivalCooldownHours = 4.0; // City stalled due to lack of jobs!
      return;
    }
    if (this.state.residents.length >= 4 && cityAvgHappiness < 36) {
      this.arrivalCooldownHours = 4.5;
      return;
    }

    // First pioneer wave arrives briskly when connected housing + road exist; slows if no jobs exist
    this.spawnResident(freeHome);
    if (openJobs > 0) {
      this.arrivalCooldownHours = randRange(this.state.rng, 1.3, 2.5);
    } else if (this.state.residents.length < 6) {
      this.arrivalCooldownHours = randRange(this.state.rng, 2.4, 3.8);
    } else {
      this.arrivalCooldownHours = randRange(this.state.rng, 5.5, 8.0);
    }
  }

  private getOpenJobSlotCount(): number {
    let slots = 0;
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.jobCapacity > 0 && b.roadConnected && b.businessStatus !== 'suspended') {
        slots += Math.max(0, def.jobCapacity - b.workerIds.length);
      }
    }
    return slots;
  }

  private tickJobMatching(): void {
    const unemployed = this.state.residents.filter((r) => r.workplaceId === null);
    if (unemployed.length === 0) return;

    const workplaces = this.state.buildings.filter((b) => {
      const def = BUILDING_DEFS[b.defId];
      return (
        def.jobCapacity > 0 &&
        b.roadConnected &&
        b.businessStatus !== 'suspended' &&
        b.workerIds.length < def.jobCapacity &&
        b.businessFund >= def.wagePerDay * 0.8
      );
    });
    if (workplaces.length === 0) return;

    for (const r of unemployed) {
      const home = this.getBuildingById(r.homeBuildingId);
      if (!home) continue;
      const [hx, hz] = this.getBuildingWorldCenter(home);
      const pers = PERSONALITIES[r.personality];

      let best: BuildingInstance | null = null;
      let bestScore = -Infinity;
      for (const wp of workplaces) {
        const wd = BUILDING_DEFS[wp.defId];
        if (wp.workerIds.length >= wd.jobCapacity) continue;
        const [wx, wz] = this.getBuildingWorldCenter(wp);
        const distCells = cellDist(hx, hz, wx, wz) / MAP_CONFIG.cellSize;
        const score = wd.wagePerDay * pers.workWeight - distCells * 0.9;
        if (score > bestScore) {
          bestScore = score;
          best = wp;
        }
      }
      if (best) {
        best.workerIds.push(r.id);
        r.workplaceId = best.id;
        this.updateBuildingBusinessStatus(best);
        this.pushResidentEvent(r, `入职「${BUILDING_DEFS[best.defId].name}」（日薪 $${BUILDING_DEFS[best.defId].wagePerDay}）`, 'job');
      }
    }
  }

  private tickResidents(dtHours: number): void {
    const h = this.state.hour;
    const isWorkWindow = h >= ECONOMY_CONFIG.workStartHour && h < ECONOMY_CONFIG.workEndHour;

    for (const r of [...this.state.residents]) {
      // Passive realistic need decay
      const isResting = r.activity === 'home_rest';
      const isWorking = r.activity === 'working';
      r.needs.energy = clamp(r.needs.energy + (isResting ? 11.5 : -2.4) * dtHours, 0, 100);
      r.needs.hunger = clamp(r.needs.hunger - (isWorking ? 2.1 : 1.55) * dtHours, 0, 100);
      r.needs.social = clamp(r.needs.social - 2.0 * dtHours, 0, 100);
      r.needs.fun = clamp(r.needs.fun - 2.1 * dtHours, 0, 100);

      // Process active movement / dwell states
      if (r.activity === 'commuting_work') {
        const arrived = this.advanceResidentMovement(r, dtHours);
        if (arrived) {
          r.activity = 'working';
          r.activityTimerHours = 1;
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'working') {
        const wp = r.workplaceId !== null ? this.getBuildingById(r.workplaceId) : null;
        if (!wp || !wp.roadConnected || wp.businessStatus === 'suspended' || !isWorkWindow) {
          r.activity = 'commuting_home';
          const home = this.getBuildingById(r.homeBuildingId);
          if (home) this.assignPathToBuilding(r, home);
        } else {
          r.workHoursToday += dtHours;
          const wd = BUILDING_DEFS[wp.defId];
          if (wd.exportRevenuePerWorkerHour > 0) {
            const earned = round2(wd.exportRevenuePerWorkerHour * dtHours);
            wp.businessFund = round2(wp.businessFund + earned);
            wp.todayRevenue = round2(wp.todayRevenue + earned);
            this.state.totals.exports = round2(this.state.totals.exports + earned);
            this.state.today.exports = round2(this.state.today.exports + earned);
          }
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'commuting_shop') {
        const arrived = this.advanceResidentMovement(r, dtHours);
        if (arrived) {
          this.completeShopVisit(r);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'shopping') {
        r.activityTimerHours -= dtHours;
        if (r.activityTimerHours <= 0) {
          this.chooseNextActivity(r, isWorkWindow);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'commuting_leisure') {
        const arrived = this.advanceResidentMovement(r, dtHours);
        if (arrived) {
          r.activity = 'leisure';
          r.activityTimerHours = randRange(this.state.rng, 1.2, 2.2);
          this.trySocializeAtBuilding(r);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'leisure') {
        r.activityTimerHours -= dtHours;
        const venue = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
        if (venue) {
          const vd = BUILDING_DEFS[venue.defId];
          r.needs.fun = clamp(r.needs.fun + (14 + vd.funRestore * 0.25) * dtHours, 0, 100);
          r.needs.social = clamp(r.needs.social + (8 + vd.socialBonus * 0.22) * dtHours, 0, 100);
        }
        if (r.activityTimerHours <= 0 || isWorkWindow) {
          this.chooseNextActivity(r, isWorkWindow);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'commuting_home') {
        const arrived = this.advanceResidentMovement(r, dtHours);
        if (arrived) {
          r.activity = 'home_rest';
          r.activityTimerHours = randRange(this.state.rng, 0.8, 1.8);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      // home_rest: evaluate Utility AI periodically
      r.activityTimerHours -= dtHours;
      if (r.activityTimerHours <= 0 || isWorkWindow) {
        this.chooseNextActivity(r, isWorkWindow);
      }

      // Voluntary housing upgrade check if wealthy!
      if (r.wealth >= ECONOMY_CONFIG.upgradeWealthThreshold && nextRandom(this.state.rng) < 0.04 * dtHours) {
        this.tryHousingUpgrade(r);
      }

      this.updateResidentHappiness(r, dtHours);
    }

    // Handle emigration after unhappiness check
    for (const r of [...this.state.residents]) {
      if (r.unhappyHours >= ECONOMY_CONFIG.emigrationUnhappyHours) {
        this.removeResident(r.id, '因长期生活困窘或幸福度过低而迁出城市');
      }
    }
  }

  private chooseNextActivity(r: Resident, isWorkWindow: boolean): void {
    const pers = PERSONALITIES[r.personality];

    // 1. Work obligation takes priority during work hours if employed at active connected job
    if (isWorkWindow && r.workplaceId !== null) {
      const wp = this.getBuildingById(r.workplaceId);
      if (wp && wp.roadConnected && wp.businessStatus !== 'suspended') {
        r.activity = 'commuting_work';
        this.assignPathToBuilding(r, wp);
        return;
      }
    }

    // Utility scores for shopping vs civic leisure vs resting home
    const shopChoice = this.chooseBestShop(r);
    const shopUrgency =
      shopChoice && r.wealth >= BUILDING_DEFS[shopChoice.defId].itemPrice * pers.spendThrift
        ? (100 - r.needs.hunger) * 1.15 + (100 - r.needs.fun) * (BUILDING_DEFS[shopChoice.defId].funRestore * 0.025) * pers.funWeight
        : -999;

    const civicChoice = this.chooseBestCivicVenue(r);
    const civicUrgency = civicChoice
      ? ((100 - r.needs.social) * pers.socialWeight + (100 - r.needs.fun) * pers.funWeight) * 0.65
      : -999;

    const restUrgency = (100 - r.needs.energy) * 1.05 + (isWorkWindow ? 5 : 22);

    if (shopChoice && shopUrgency >= civicUrgency && shopUrgency >= restUrgency && shopUrgency > 32) {
      r.activity = 'commuting_shop';
      this.assignPathToBuilding(r, shopChoice);
      return;
    }

    if (civicChoice && civicUrgency >= restUrgency && civicUrgency > 34) {
      r.activity = 'commuting_leisure';
      this.assignPathToBuilding(r, civicChoice);
      return;
    }

    const home = this.getBuildingById(r.homeBuildingId);
    if (home && r.targetBuildingId !== home.id) {
      r.activity = 'commuting_home';
      this.assignPathToBuilding(r, home);
    } else {
      r.activity = 'home_rest';
      r.activityTimerHours = randRange(this.state.rng, 1.0, 2.0);
    }
  }

  private chooseBestShop(r: Resident): BuildingInstance | null {
    const shops = this.state.buildings.filter((b) => {
      const d = BUILDING_DEFS[b.defId];
      return (
        d.itemPrice > 0 &&
        b.roadConnected &&
        b.workerIds.length > 0 &&
        b.businessStatus !== 'suspended' &&
        b.todayCustomers < d.dailyCustomerCap &&
        r.wealth >= d.itemPrice
      );
    });
    if (shops.length === 0) return null;

    let best: BuildingInstance | null = null;
    let bestScore = -Infinity;
    for (const s of shops) {
      const sd = BUILDING_DEFS[s.defId];
      const [sx, sz] = this.getBuildingWorldCenter(s);
      const dist = cellDist(r.x, r.z, sx, sz) / MAP_CONFIG.cellSize;
      const value =
        sd.hungerRestore * (1 - r.needs.hunger / 100) +
        sd.funRestore * (1 - r.needs.fun / 100) -
        sd.itemPrice * 0.35 -
        dist * 1.1;
      if (value > bestScore) {
        bestScore = value;
        best = s;
      }
    }
    return best;
  }

  private chooseBestCivicVenue(r: Resident): BuildingInstance | null {
    const venues = this.state.buildings.filter((b) => {
      const d = BUILDING_DEFS[b.defId];
      return d.category === 'civic' && b.roadConnected;
    });
    if (venues.length === 0) return null;

    let best: BuildingInstance | null = null;
    let bestScore = -Infinity;
    for (const v of venues) {
      const vd = BUILDING_DEFS[v.defId];
      const [vx, vz] = this.getBuildingWorldCenter(v);
      const dist = cellDist(r.x, r.z, vx, vz) / MAP_CONFIG.cellSize;
      const score = vd.funRestore + vd.socialBonus * 0.8 - dist * 1.2;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  private completeShopVisit(r: Resident): void {
    const shop = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
    if (!shop || !shop.roadConnected || shop.businessStatus === 'suspended' || shop.workerIds.length === 0) {
      r.activity = 'home_rest';
      r.activityTimerHours = 0.8;
      return;
    }
    const sd = BUILDING_DEFS[shop.defId];
    if (r.wealth < sd.itemPrice) {
      r.activity = 'home_rest';
      r.activityTimerHours = 0.8;
      return;
    }

    // Exact cash conservation split: resident pays price -> salesTax(treasury) + imports(external) + shopRevenue(businessFund)
    const price = sd.itemPrice;
    const salesTax = round2(price * ECONOMY_CONFIG.salesTaxRate);
    const importCost = round2(price * sd.restockCostRatio);
    const netToShop = round2(price - salesTax - importCost);

    r.wealth = round2(r.wealth - price);
    this.state.treasury = round2(this.state.treasury + salesTax);
    this.state.totals.salesTax = round2(this.state.totals.salesTax + salesTax);
    this.state.today.salesTax = round2(this.state.today.salesTax + salesTax);
    this.state.totals.imports = round2(this.state.totals.imports + importCost);

    shop.businessFund = round2(shop.businessFund + netToShop);
    shop.todayRevenue = round2(shop.todayRevenue + netToShop);
    shop.todayImports = round2(shop.todayImports + importCost);
    shop.todayCustomers++;

    r.needs.hunger = clamp(r.needs.hunger + sd.hungerRestore, 0, 100);
    r.needs.fun = clamp(r.needs.fun + sd.funRestore, 0, 100);
    r.needs.social = clamp(r.needs.social + sd.socialBonus * 0.5, 0, 100);
    r.activity = 'shopping';
    r.activityTimerHours = randRange(this.state.rng, 0.7, 1.3);

    this.pushResidentEvent(r, `前往「${sd.name}」消费（-$${price}）`, 'money');
    this.trySocializeAtBuilding(r);
  }

  private trySocializeAtBuilding(r: Resident): void {
    const venueId = r.targetBuildingId;
    if (venueId === null) return;
    const others = this.state.residents.filter(
      (o) => o.id !== r.id && o.targetBuildingId === venueId && (o.activity === 'leisure' || o.activity === 'shopping'),
    );
    if (others.length === 0) return;
    const friend = pickOne(this.state.rng, others);
    const prev = r.relationships[friend.id] ?? 0;
    const next = Math.min(100, prev + randInt(this.state.rng, 8, 16));
    r.relationships[friend.id] = next;
    friend.relationships[r.id] = Math.min(100, (friend.relationships[r.id] ?? 0) + randInt(this.state.rng, 8, 16));
    r.needs.social = clamp(r.needs.social + 16, 0, 100);
    friend.needs.social = clamp(friend.needs.social + 14, 0, 100);

    const v = this.getBuildingById(venueId);
    const vName = v ? BUILDING_DEFS[v.defId].name : '街角';
    if (prev === 0) {
      this.pushResidentEvent(r, `在「${vName}」结识了「${friend.name}」`, 'social');
      this.pushResidentEvent(friend, `在「${vName}」结识了「${r.name}」`, 'social');
    }
  }

  private tryHousingUpgrade(r: Resident): void {
    const curHome = this.getBuildingById(r.homeBuildingId);
    if (!curHome) return;
    const curDef = BUILDING_DEFS[curHome.defId];
    const curScore = curDef.comfort + this.computeEnvironmentBonus(curHome);

    const better = this.state.buildings.find((b) => {
      if (b.id === curHome.id || !b.roadConnected) return false;
      const bd = BUILDING_DEFS[b.defId];
      if (bd.housingCapacity <= 0 || b.residentIds.length >= bd.housingCapacity) return false;
      return bd.comfort + this.computeEnvironmentBonus(b) >= curScore + 10;
    });
    if (!better) return;

    curHome.residentIds = curHome.residentIds.filter((id) => id !== r.id);
    better.residentIds.push(r.id);
    r.homeBuildingId = better.id;
    this.pushResidentEvent(r, `生活改善，搬入更舒适的「${BUILDING_DEFS[better.defId].name}」`, 'move');
    this.pushCityEvent(`居民「${r.name}」经济改善，搬入「${BUILDING_DEFS[better.defId].name}」`, 'good');
  }

  private updateResidentHappiness(r: Resident, dtHours: number): void {
    const home = this.getBuildingById(r.homeBuildingId);
    const homeComfort = home ? BUILDING_DEFS[home.defId].comfort : 40;
    const envBonus = home ? this.computeEnvironmentBonus(home) : 0;
    const needsAvg = (r.needs.energy + r.needs.hunger + r.needs.social + r.needs.fun) * 0.25;
    const jobFactor = r.workplaceId !== null ? 10 : -14;
    const moneyFactor = r.wealth < 25 ? -18 : r.wealth > 300 ? 8 : 2;
    const target = clamp(needsAvg * 0.56 + homeComfort * 0.24 + envBonus * 0.55 + jobFactor + moneyFactor, 5, 100);
    r.happiness += (target - r.happiness) * Math.min(1, dtHours * 0.25);

    if (r.happiness < 35 || (r.wealth < 15 && r.workplaceId === null)) {
      r.unhappyHours += dtHours;
    } else {
      r.unhappyHours = Math.max(0, r.unhappyHours - dtHours * 0.5);
    }
  }

  private runDailyPayroll(): void {
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.jobCapacity <= 0 || !b.roadConnected) continue;
      if (b.workerIds.length === 0) continue;

      let paidAny = false;
      for (const wid of [...b.workerIds]) {
        const r = this.getResidentById(wid);
        if (!r) {
          b.workerIds = b.workerIds.filter((id) => id !== wid);
          continue;
        }
        // Only pay full wage if worker showed up; partial base shift allowed if freshly hired today
        const shiftFactor = r.workHoursToday >= 1 ? Math.min(1, r.workHoursToday / 7) : b.builtDay === this.state.day ? 0.5 : 0.2;
        const grossWage = round2(def.wagePerDay * Math.max(0.25, shiftFactor));

        if (b.businessFund >= grossWage) {
          const tax = round2(grossWage * ECONOMY_CONFIG.incomeTaxRate);
          const netWage = round2(grossWage - tax);
          b.businessFund = round2(b.businessFund - grossWage);
          b.todayPayroll = round2(b.todayPayroll + grossWage);
          r.wealth = round2(r.wealth + netWage);
          r.lastWagePaid = netWage;
          r.workHoursToday = 0;

          this.state.treasury = round2(this.state.treasury + tax);
          this.state.totals.incomeTax = round2(this.state.totals.incomeTax + tax);
          this.state.today.incomeTax = round2(this.state.today.incomeTax + tax);
          paidAny = true;
          this.pushResidentEvent(r, `收到「${def.name}」工资 $${netWage.toFixed(0)}（扣税 $${tax.toFixed(0)}）`, 'money');
        } else {
          // Business genuinely out of cash -> layoff / suspend!
          b.workerIds = b.workerIds.filter((id) => id !== r.id);
          r.workplaceId = null;
          r.workHoursToday = 0;
          b.businessStatus = 'suspended';
          this.pushResidentEvent(r, `「${def.name}」经营资金耗尽停业，被迫离职`, 'warn');
          this.pushCityEvent(`「${def.name}」因资金耗尽暂停营业，需更多客流或收入支撑`, 'warn');
        }
      }

      if (paidAny) {
        if (b.todayRevenue < b.todayPayroll) {
          b.daysUnprofitable++;
        } else {
          b.daysUnprofitable = 0;
        }
      }
      this.updateBuildingBusinessStatus(b);
    }
  }

  private runEndOfDaySettlement(): void {
    // 1. Property tax deducted strictly from residents who can afford it
    for (const r of this.state.residents) {
      const fee = ECONOMY_CONFIG.dailyPropertyTaxPerResident;
      if (r.wealth >= fee) {
        r.wealth = round2(r.wealth - fee);
        this.state.treasury = round2(this.state.treasury + fee);
        this.state.totals.propertyTax = round2(this.state.totals.propertyTax + fee);
        this.state.today.propertyTax = round2(this.state.today.propertyTax + fee);
      }
    }

    // 2. Landmark tourism external inflow (e.g. Cathedral of Sacred Light visitors!)
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.touristRevenuePerDay > 0 && b.roadConnected) {
        this.state.treasury = round2(this.state.treasury + def.touristRevenuePerDay);
        this.state.totals.tourism = round2(this.state.totals.tourism + def.touristRevenuePerDay);
        this.state.today.tourism = round2(this.state.today.tourism + def.touristRevenuePerDay);
      }
    }

    // 3. Building & road upkeep (government maintenance outflow)
    let upkeep = this.state.roads.length * BUILDING_DEFS.road.dailyUpkeep;
    for (const b of this.state.buildings) {
      upkeep += BUILDING_DEFS[b.defId].dailyUpkeep;
      b.lastDayRevenue = b.todayRevenue;
      b.lastDayPayroll = b.todayPayroll;
      b.lastDayCustomers = b.todayCustomers;
      b.todayRevenue = 0;
      b.todayPayroll = 0;
      b.todayImports = 0;
      b.todayCustomers = 0;
      // Gently allow suspended businesses to reopen if player improved surroundings and some capital returned?
      // (Or when a business is empty but road-connected & city grows, external franchise recap keeps nothing fake — players can demolish/rebuild.)
    }
    upkeep = round2(upkeep);
    this.state.treasury = round2(this.state.treasury - upkeep);
    this.state.totals.upkeep = round2(this.state.totals.upkeep + upkeep);
    this.state.today.upkeep = upkeep;

    const taxIn =
      this.state.today.incomeTax +
      this.state.today.salesTax +
      this.state.today.propertyTax +
      this.state.today.tourism;
    const netTreasury = round2(taxIn - this.state.today.upkeep);
    const avgHappiness =
      this.state.residents.length > 0
        ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / this.state.residents.length
        : 0;

    this.state.history.push({
      day: this.state.day,
      incomeTax: this.state.today.incomeTax,
      salesTax: this.state.today.salesTax,
      propertyTax: this.state.today.propertyTax,
      tourism: this.state.today.tourism,
      exports: this.state.today.exports,
      upkeep: this.state.today.upkeep,
      construction: this.state.today.construction,
      netTreasury,
      population: this.state.residents.length,
      avgHappiness: round2(avgHappiness),
    });
    if (this.state.history.length > 30) this.state.history.shift();

    this.state.today = {
      incomeTax: 0,
      salesTax: 0,
      propertyTax: 0,
      tourism: 0,
      exports: 0,
      upkeep: 0,
      construction: 0,
    };
  }

  private getMilestoneStats(): MilestoneStats {
    const pop = this.state.residents.length;
    const employedCount = this.state.residents.filter((r) => r.workplaceId !== null).length;
    const activeWorkplaces = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].category === 'employment' && b.roadConnected,
    ).length;
    const activeShops = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].category === 'commercial' && b.roadConnected && b.businessStatus !== 'suspended',
    ).length;
    const avgHappiness =
      pop > 0 ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / pop : 0;
    const lastHist = this.state.history[this.state.history.length - 1];
    return {
      population: pop,
      employedCount,
      employmentRate: pop > 0 ? employedCount / pop : 0,
      connectedRoadCells: this.connectedRoadSet.size,
      activeWorkplaces,
      activeShops,
      avgHappiness,
      lastFullDayNetIncome: lastHist?.netTreasury ?? 0,
      fullDaysCompleted: this.state.history.length,
    };
  }

  private evaluateMilestones(): void {
    const stats = this.getMilestoneStats();
    for (const m of MILESTONES) {
      if (this.state.unlockedMilestones.includes(m.id)) continue;
      // Milestones unlock in order
      if (m.id > 1 && !this.state.unlockedMilestones.includes(m.id - 1)) break;
      const reqs = m.evaluate(stats);
      if (reqs.every((q) => q.met)) {
        this.state.unlockedMilestones.push(m.id);
        this.state.treasury = round2(this.state.treasury + m.rewardTreasury);
        this.state.totals.milestoneGrants = round2(this.state.totals.milestoneGrants + m.rewardTreasury);
        this.pushCityEvent(
          `🎉 达成里程碑「${m.name}」！获得发展补贴 +$${m.rewardTreasury}，解锁：${m.unlockNames.join('、')}`,
          'good',
        );
      }
    }
  }

  getDiagnostics(): CityDiagnostic[] {
    const out: CityDiagnostic[] = [];
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      const pos = this.getBuildingWorldCenter(b);
      if (def.requiresRoad && !b.roadConnected) {
        out.push({
          id: `no_road_${b.id}`,
          severity: 'critical',
          title: `「${def.name}」未连通街道`,
          reason: b.hasAnyAdjacentRoad ? '相邻街道尚未连接西侧主干道。' : '周围没有铺设任何街道。',
          suggestion: '用街道工具将其与西侧主干道连成一体即可恢复入住/营业。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      } else if (b.businessStatus === 'suspended') {
        out.push({
          id: `suspended_${b.id}`,
          severity: 'critical',
          title: `「${def.name}」资金耗尽停业`,
          reason: '客流或产出不足以支付日常工资，企业被迫停业。',
          suggestion: '拆除并改建至住宅附近，或先增加居民人口与就业收入。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      } else if (b.businessStatus === 'struggling') {
        out.push({
          id: `struggling_${b.id}`,
          severity: 'warn',
          title: `「${def.name}」经营吃紧`,
          reason: `近期营业额 ($${Math.round(b.lastDayRevenue || b.todayRevenue)}) 低于薪酬支出 ($${Math.round(b.lastDayPayroll || b.todayPayroll)})。`,
          suggestion: '在周边增加住宅与就业岗位，让更多有收入的居民前来消费。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      }
    }

    const unemployed = this.state.residents.filter((r) => r.workplaceId === null).length;
    if (this.state.residents.length >= 4 && unemployed / this.state.residents.length > 0.35) {
      out.push({
        id: 'high_unemployment',
        severity: 'warn',
        title: `失业居民偏多（${unemployed} 人）`,
        reason: '就业岗位不足，居民缺乏稳定工资，消费与税收随之下降。',
        suggestion: '建造「创意工坊」或「小型办公室」增加高薪岗位。',
      });
    }

    if (this.state.residents.length >= 6) {
      const avgHappy = this.state.residents.reduce((s, r) => s + r.happiness, 0) / this.state.residents.length;
      if (avgHappy < 55) {
        out.push({
          id: 'low_happiness',
          severity: 'warn',
          title: `居民幸福度偏低（${Math.round(avgHappy)}%）`,
          reason: '缺少公园、商铺休闲场所，或存在较多失业居民。',
          suggestion: '在住宅附近增设「街心公园」「咖啡馆」或「喷泉广场」。',
        });
      }
    }

    if (this.state.treasury < 120) {
      out.push({
        id: 'low_treasury',
        severity: 'critical',
        title: '财政余额紧张',
        reason: '当前资金难以支撑大规模扩建或持续维护费。',
        suggestion: '暂缓新建非必要设施，加速观察税收回流或拆除闲置高维护建筑。',
      });
    }

    return out.slice(0, 6);
  }

  getOnboardingSteps(): OnboardingStep[] {
    const hasExtraRoad = this.connectedRoadSet.size > MAP_CONFIG.starterRoadEndX + 2;
    const hasHome = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].housingCapacity > 0 && b.roadConnected);
    const hasJob = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'employment' && b.roadConnected);
    const hasShop = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'commercial' && b.roadConnected);
    const hasCivic = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'civic' && b.roadConnected);
    return [
      { id: 'road', title: '延伸第一条街道', why: '建筑必须连通西侧主干道才能正常入住与营业', done: hasExtraRoad },
      { id: 'home', title: '建造独栋或联排住宅', why: '吸引携带初始积蓄的新居民迁入', done: hasHome },
      { id: 'job', title: '建造创意工坊提供岗位', why: '居民有工资后才能消费并缴纳个人所得税', done: hasJob },
      { id: 'shop', title: '开设便利店形成内循环', why: '承接居民日常消费并带来商业销售税', done: hasShop },
      { id: 'park', title: '点缀街心公园提升幸福', why: '居民更愿留下交友，并向「初建社区」里程碑迈进', done: hasCivic },
    ];
  }

  /**
   * Exact accounting audit verifying every single dollar is conserved across
   * Treasury + Resident Wealth + Business Funds vs Starting Cash + Net External Flows!
   */
  checkMoneyConservation(): { left: number; right: number; diff: number } {
    const sumWealth = this.state.residents.reduce((s, r) => s + r.wealth, 0);
    const sumBiz = this.state.buildings.reduce((s, b) => s + b.businessFund, 0);
    const left = round2(this.state.treasury + sumWealth + sumBiz);
    const t = this.state.totals;
    const inflow = t.residentArrivals + t.exports + t.tourism + t.milestoneGrants + t.startupCapital;
    const outflow = t.construction + t.upkeep + t.imports + t.residentDepartures;
    const right = round2(ECONOMY_CONFIG.startingTreasury + inflow - outflow);
    return { left, right, diff: round2(Math.abs(left - right)) };
  }

  buildHudSnapshot(selectedBuildingId: number | null, selectedResidentId: number | null): HudSnapshot {
    const stats = this.getMilestoneStats();
    const housingCapacity = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected ? BUILDING_DEFS[b.defId].housingCapacity : 0),
      0,
    );
    const jobCapacity = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected && b.businessStatus !== 'suspended' ? BUILDING_DEFS[b.defId].jobCapacity : 0),
      0,
    );
    const strugglingBusinesses = this.state.buildings.filter(
      (b) => b.businessStatus === 'struggling' || b.businessStatus === 'suspended',
    ).length;

    const currentUpkeep =
      this.state.roads.length * BUILDING_DEFS.road.dailyUpkeep +
      this.state.buildings.reduce((s, b) => s + BUILDING_DEFS[b.defId].dailyUpkeep, 0);
    const tourismEst = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected ? BUILDING_DEFS[b.defId].touristRevenuePerDay : 0),
      0,
    );
    const estDailyIncomeTax = this.state.residents.reduce((s, r) => {
      if (r.workplaceId === null) return s;
      const wp = this.getBuildingById(r.workplaceId);
      if (!wp || wp.businessStatus === 'suspended') return s;
      return s + BUILDING_DEFS[wp.defId].wagePerDay * ECONOMY_CONFIG.incomeTaxRate;
    }, 0);
    const estPropTax = this.state.residents.filter((r) => r.wealth >= ECONOMY_CONFIG.dailyPropertyTaxPerResident).length * ECONOMY_CONFIG.dailyPropertyTaxPerResident;
    const lastHist = this.state.history[this.state.history.length - 1];
    const estimatedDailyNet = round2(
      (lastHist
        ? lastHist.netTreasury
        : estDailyIncomeTax + estPropTax + this.state.today.salesTax + tourismEst - currentUpkeep),
    );

    const nextM = MILESTONES.find((m) => !this.state.unlockedMilestones.includes(m.id)) ?? null;
    const selB = selectedBuildingId !== null ? this.getBuildingById(selectedBuildingId) : null;
    const selR = selectedResidentId !== null ? this.getResidentById(selectedResidentId) : null;

    const selectedBuildingPeople: HudSnapshot['selectedBuildingPeople'] = selB
      ? [
          ...selB.residentIds.map((id) => {
            const r = this.getResidentById(id);
            return r
              ? { id: r.id, name: r.name, role: '住户' as const, happiness: Math.round(r.happiness), activity: r.activity }
              : null;
          }),
          ...selB.workerIds.map((id) => {
            const r = this.getResidentById(id);
            return r
              ? { id: r.id, name: r.name, role: '员工' as const, happiness: Math.round(r.happiness), activity: r.activity }
              : null;
          }),
        ].filter((x): x is NonNullable<typeof x> => x !== null)
      : [];

    const selectedResidentRelations = selR
      ? Object.entries(selR.relationships)
          .map(([idStr, score]) => {
            const other = this.getResidentById(Number(idStr));
            return other ? { id: other.id, name: other.name, score } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.score - a.score)
      : [];

    return {
      cityName: this.state.cityName,
      day: this.state.day,
      hour: this.state.hour,
      speed: this.state.speed,
      treasury: round2(this.state.treasury),
      estimatedDailyNet,
      lastFullDayNet: lastHist?.netTreasury ?? 0,
      population: stats.population,
      housingCapacity,
      employedCount: stats.employedCount,
      jobCapacity,
      unemploymentRate: stats.population > 0 ? 1 - stats.employmentRate : 0,
      avgHappiness: Math.round(stats.avgHappiness),
      activeShops: stats.activeShops,
      strugglingBusinesses,
      buildingCount: this.state.buildings.length,
      roadCount: this.state.roads.length,
      milestone: {
        currentMilestoneId: nextM?.id ?? null,
        name: nextM ? nextM.name : '繁荣小镇已达成',
        subtitle: nextM ? nextM.subtitle : '自由发展并欣赏圣光大教堂！',
        requirements: nextM ? nextM.evaluate(stats) : [],
        unlockedIds: [...this.state.unlockedMilestones],
        allCompleted: nextM === null,
      },
      diagnostics: this.getDiagnostics(),
      onboarding: this.getOnboardingSteps(),
      recentEvents: this.state.cityEvents.slice(0, 12),
      today: { ...this.state.today },
      totals: { ...this.state.totals },
      history: [...this.state.history],
      selectedBuilding: selB ? structuredClone(selB) : null,
      selectedResident: selR ? structuredClone(selR) : null,
      selectedResidentHomeName: selR ? (BUILDING_DEFS[this.getBuildingById(selR.homeBuildingId)?.defId ?? 'house_detached'].name) : null,
      selectedResidentJobName:
        selR && selR.workplaceId !== null
          ? (this.getBuildingById(selR.workplaceId) ? BUILDING_DEFS[this.getBuildingById(selR.workplaceId)!.defId].name : null)
          : null,
      selectedResidentRelations,
      selectedBuildingPeople,
    };
  }

  /** Compact flat typed buffer synced to renderer (zero object garbage per frame). */
  buildResidentSyncBuffer(): Float32Array {
    const arr = new Float32Array(this.state.residents.length * RESIDENT_SYNC_STRIDE);
    for (let i = 0; i < this.state.residents.length; i++) {
      const r = this.state.residents[i]!;
      const o = i * RESIDENT_SYNC_STRIDE;
      let heading = 0;
      if (r.pathIndex < r.path.length) {
        const wp = r.path[r.pathIndex]!;
        heading = Math.atan2(wp.x - r.x, wp.z - r.z);
      }
      arr[o] = r.id;
      arr[o + 1] = r.x;
      arr[o + 2] = r.z;
      arr[o + 3] = r.outfitColor;
      arr[o + 4] = ACTIVITY_CODES[r.activity];
      arr[o + 5] = heading;
      arr[o + 6] = r.happiness;
      arr[o + 7] = r.hairColor;
    }
    return arr;
  }
}
