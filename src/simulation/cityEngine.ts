import { landscapes, type Landscape } from '../world/mapConfig';
import { atCounter, cafeApproach, cafePoint, shopSeats, type CafeCommand, type CafeSeat } from './cafe';
import {
  BUILDING_DEFS,
  ECONOMY_CONFIG,
  type BuildingDefId,
} from '../content/buildings';
import { communityReputation, MILESTONES, type MilestoneStats } from '../content/milestones';
import { POLICIES, type PolicyId } from '../content/policies';
import {
  CITY_SPECIALTY_MAP,
  FESTIVAL_AUTO_TRIGGER_DAY,
  FESTIVAL_DEFS,
  MAX_ACTIVE_SPECIALTIES,
  SEASON_DEFS,
  type CitySpecialtyId,
  type FestivalKind,
  type SeasonId,
} from '../content/seasonsAndCivic';
import {
  extractFamilyName,
  formatFamilyLabel,
  HAIR_COLORS,
  inferNationalityFromName,
  OUTFIT_PALETTES,
  PERSONALITIES,
  PERSONALITY_IDS,
  pickMultinationalIdentity,
  type EducationLevel,
  type LifeStage,
  type PersonalityId,
  type RelationshipType,
} from '../content/residents';
import {
  getFootprintCells,
  getFootprintSize,
  gridToWorldCenter,
  isInsideGrid,
  isTerrainBlocked,
  terrainObstacle,
  MAP_CONFIG,
  worldToGrid,
} from '../world/mapConfig';
import {
  getRoadSource as lookupRoadSource,
  planAutoRoad,
  type AutoRoadPlan,
  type BuildingFootprintInput,
  type RoadSource,
} from '../world/autoRoad';
import {
  cellKey,
  computeConnectedRoads,
  getAdjacentRoadCells,
  getRoadBitmask,
  RoadPathCache,
} from '../world/roadNetwork';
import {
  classifyRoadCells,
  ROAD_STYLE_MAP,
  type GridCell,
  type RoadStyleId,
  type RoadStyleSelection,
} from '../world/roadStyles';
import { nextRandom, pickOne, randInt, randRange } from './rng';
import { createCompactHouseDesign, createDefaultCustomHouseDesign } from '../house/housePresets';
import { computeBlueprintPlacementCost } from '../house/houseTransforms';
import type { HouseDesign } from '../house/houseTypes';
import { validateHouseDesign } from '../house/houseValidation';
import {
  computeCommercialDecorCost,
  getCommercialHoursAffinity,
  getDefaultCommercialDesign,
  isCommercialCustomizable,
  normalizeCommercialDesign,
  type CommercialDesign,
} from '../content/commercial';
import {
  appendTrailingHistory,
  buildShopStatusReason,
  computeOwnerDividend,
  computeResidentInvestment,
  getEffectiveCustomerCap,
  getShopDisplayLabel,
  isCommercialLot,
  isMixedUseBuilding,
  pickAutonomousEntrepreneur,
  pickFamilyHeir,
} from './commerce';
import {
  appendBuildingHistory,
  appendCityChronicle,
  buildBlueprintTwinPairs,
  buildBlueprintTwinSide,
  buildFamilySummaries,
  deriveHouseholdWish,
  planResidentFurniturePurchase,
  recordFormerFamily,
} from './familyMemory';
import {
  classifyResidentHousehold,
  compareRental,
  evaluateHouseForProfile,
  evaluatePropertyValuation,
  getDefaultPropertyState,
  getRepresentativeArchetypes,
} from './realEstate';
import {
  archiveActiveFestival,
  buildSeasonCalendarInfo,
  computeSpecialtyModifiers,
  createActiveFestival,
  getSeasonForDay,
  pickFestivalVenue,
  recordResidentFestivalVisit,
} from './seasonsAndCivic';
import { destinationMatchesPersonality, lodging, planTrip } from './travelers';
import type {
  Traveler,
  BuildingInstance,
  BusinessSummary,
  CityDiagnostic,
  CityEventLog,
  CitySimState,
  CommandResult,
  GameMode,
  HudSnapshot,
  OnboardingStep,
  PlaceBuildingOptions,
  PlacementValidation,
  PropertyCompareEntry,
  PropertyMode,
  PropertyState,
  PropertyTransaction,
  PropertyValuation,
  PropertyViewingReport,
  Resident,
  ResidentActivity,
  ResidentialSummary,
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

function deriveLifeStage(age: number): LifeStage {
  if (age < 18) return 'child';
  if (age < 30) return 'youth';
  if (age < 60) return 'adult';
  return 'senior';
}

function deriveAspiration(personality: PersonalityId, stage: LifeStage, hasSpouse: boolean, edu: EducationLevel): string {
  if (stage === 'child') return '完成学业并交到好朋友';
  if (personality === 'scholar' && edu !== 'graduate') return '前往学校或图书馆完成深造';
  if (personality === 'romantic' && !hasSpouse) return '遇见契合的伴侣并组建家庭';
  if (personality === 'thrifty') return '储蓄财富并升级到更舒适住宅';
  if (personality === 'diligent') return '努力工作争取职级晋升';
  if (personality === 'foodie') return '尝遍咖啡馆、餐厅与城市美食';
  if (stage === 'senior') return '在公园或圣光大教堂度过安宁时光';
  return '结识挚友并见证城市繁荣';
}

function jobLevelWageMult(level: 1 | 2 | 3): number {
  return level === 3 ? 1.55 : level === 2 ? 1.25 : 1.0;
}

export function isEditableResidentialDef(defId: BuildingDefId): defId is 'house_custom' | 'house_detached' {
  return defId === 'house_custom' || defId === 'house_detached';
}

export function getEffectiveHousingCap(b: BuildingInstance): number {
  if (b.property?.mode === 'short_stay') return 0;
  return physicalCapacity(b);
}

function physicalCapacity(b: BuildingInstance): number {
  if (b.customDesign) {
    return validateHouseDesign(b.customDesign).bedCapacity;
  }
  const base = BUILDING_DEFS[b.defId].housingCapacity;
  if (base <= 0) return 0;
  if (b.level === 3) return Math.round(base * 1.5);
  if (b.level === 2) return Math.round(base * 1.25);
  return base;
}

export function getEffectiveComfort(b: BuildingInstance): number {
  if (b.customDesign) {
    return validateHouseDesign(b.customDesign).comfortScore;
  }
  const base = BUILDING_DEFS[b.defId].comfort;
  if (base <= 0) return 0;
  return Math.min(100, base + (b.level - 1) * 8);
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

// id, x, z, outfitColor, activityCode, heading, happiness, hairColor, heightScale, inCathedralFlag, targetId, arrivedSeat
export const RESIDENT_SYNC_STRIDE = 13;

export class CitySimulation {
  private state: CitySimState;
  private roadSet = new Set<number>();
  private connectedRoadSet = new Set<number>();
  private roadSourceMap = new Map<number, RoadSource>();
  private lockedRoadSet = new Set<number>();
  private roadStyleMap = new Map<number, RoadStyleId>();
  private creativeFreeRoadSet = new Set<number>();
  private cellToBuildingId = new Map<number, number>();
  private pathCache = new RoadPathCache();
  private undoStack: UndoAction[] = [];
  private arrivalCooldownHours = 0;
  private geometryVersion = 1;

  private constructor(state: CitySimState) {
    this.state = state;
    this.arrivalCooldownHours = state.arrivalCooldownHours ?? 0;
    this.rebuildSpatialIndices();
  }

  static createNew(
    cityName = '晴岚湾',
    seed = 20261227,
    gameMode: GameMode = 'life_economy',
    landscape: Landscape = 'valley',
  ): CitySimulation {
    const starterRoads: number[] = [];
    const starterSources: Record<number, RoadSource> = {};
    for (let x = 0; x <= MAP_CONFIG.starterRoadEndX; x++) {
      const k = cellKey(x, MAP_CONFIG.externalEntryCell.z);
      starterRoads.push(k);
      starterSources[k] = x === MAP_CONFIG.externalEntryCell.x ? 'external' : 'manual';
    }

    const state: CitySimState = {
      schemaVersion: 2,
      landscape,
      cityName,
      gameMode,
      creativeFreeRoads: [],
      rng: { seed },
      day: 1,
      hour: 7.5,
      totalHours: 0,
      arrivalCooldownHours: 0,
      speed: 1,
      treasury: ECONOMY_CONFIG.startingTreasury,
      playerCash: ECONOMY_CONFIG.startingPlayerCash,
      startingPlayerCash: ECONOMY_CONFIG.startingPlayerCash,
      playerHomeBuildingId: null,
      propertyTransactions: [],
      roads: starterRoads,
      connectedRoads: [...starterRoads],
      roadSources: starterSources,
      lockedRoads: [],
      roadStyles: {},
      buildings: [],
      residents: [],
      activePolicies: [],
      nextBuildingId: 1,
      nextResidentId: 1,
      nextFamilyId: 1,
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
        rentalTax: 0,
        transferTax: 0,
        creativeWaivedConstruction: 0,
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
          text:
            gameMode === 'creative'
              ? `「${cityName}」以自由创造模式开启！全部建筑已解锁且免建设预算，居民仍会真实生活、工作与消费。`
              : `「${cityName}」建立完成！直接选择住宅落在草地上，道路会免费自动接好。`,
          severity: 'info',
        },
      ],
    };
    state.nextEventId = 2;

    const sim = new CitySimulation(state);
    sim.refreshConnectivity();
    return sim;
  }

  /** Migrate v1 saves seamlessly into v2 full-life schema! */
  static fromState(raw: CitySimState): CitySimulation {
    const cloned = structuredClone(raw) as CitySimState;
    cloned.schemaVersion = 2;
    if (cloned.landscape !== 'peaks' && !landscapes.some(([id]) => id === cloned.landscape)) cloned.landscape = 'valley';
    cloned.activePolicies = cloned.activePolicies ?? [];
    cloned.arrivalCooldownHours = cloned.arrivalCooldownHours ?? 0;
    cloned.nextFamilyId = cloned.nextFamilyId ?? (cloned.residents.length + 1);
    if (cloned.playerCash === undefined) {
      cloned.playerCash = ECONOMY_CONFIG.startingPlayerCash;
      cloned.startingPlayerCash = ECONOMY_CONFIG.startingPlayerCash;
    } else if (cloned.startingPlayerCash === undefined) {
      cloned.startingPlayerCash = ECONOMY_CONFIG.startingPlayerCash;
    }
    cloned.playerHomeBuildingId = cloned.playerHomeBuildingId ?? null;
    cloned.propertyTransactions = Array.isArray(cloned.propertyTransactions) ? cloned.propertyTransactions : [];
    cloned.gameMode = cloned.gameMode === 'creative' ? 'creative' : 'life_economy';
    cloned.entrepreneurshipEnabled = cloned.entrepreneurshipEnabled !== false;
    cloned.pinnedFamilyIds = Array.isArray(cloned.pinnedFamilyIds) ? cloned.pinnedFamilyIds : [];
    cloned.pinnedResidentIds = Array.isArray(cloned.pinnedResidentIds) ? cloned.pinnedResidentIds : [];
    cloned.cityChronicle = Array.isArray(cloned.cityChronicle) ? cloned.cityChronicle : [];
    cloned.nextMemoryId = cloned.nextMemoryId ?? 1;
    cloned.activeSpecialties = Array.isArray(cloned.activeSpecialties)
      ? cloned.activeSpecialties.filter((id) => id in CITY_SPECIALTY_MAP).slice(0, MAX_ACTIVE_SPECIALTIES)
      : [];
    cloned.activeFestival = cloned.activeFestival ?? null;
    cloned.festivalHistory = Array.isArray(cloned.festivalHistory) ? cloned.festivalHistory : [];
    cloned.seasonLock =
      cloned.seasonLock && cloned.seasonLock in SEASON_DEFS ? cloned.seasonLock : null;
    cloned.creativeFreeRoads = Array.isArray(cloned.creativeFreeRoads)
      ? cloned.creativeFreeRoads.filter((rk) => cloned.roads.includes(rk))
      : [];
    cloned.totals.rentalTax = cloned.totals.rentalTax ?? 0;
    cloned.totals.transferTax = cloned.totals.transferTax ?? 0;
    cloned.totals.creativeWaivedConstruction = cloned.totals.creativeWaivedConstruction ?? 0;
    // Preserve legacy saves: any road without explicit provenance defaults to 'manual' (protected).
    const entryKey = cellKey(MAP_CONFIG.externalEntryCell.x, MAP_CONFIG.externalEntryCell.z);
    const normalizedSources: Record<number, RoadSource> = {};
    for (const rk of cloned.roads) {
      normalizedSources[rk] =
        rk === entryKey ? 'external' : (cloned.roadSources?.[rk] ?? 'manual');
    }
    cloned.roadSources = normalizedSources;
    cloned.lockedRoads = Array.isArray(cloned.lockedRoads)
      ? cloned.lockedRoads.filter((rk) => cloned.roads.includes(rk))
      : [];
    const normalizedStyles: Record<number, RoadStyleId> = {};
    if (cloned.roadStyles) {
      for (const rk of cloned.roads) {
        const st = cloned.roadStyles[rk];
        if (st && st in ROAD_STYLE_MAP && (st as string) !== 'auto') {
          normalizedStyles[rk] = st;
        }
      }
    }
    cloned.roadStyles = normalizedStyles;
    for (const b of cloned.buildings) {
      b.level = b.level ?? 1;
      b.upgradeProgress = b.upgradeProgress ?? 0;
      b.suspendedDays = b.suspendedDays ?? 0;
      b.allowResidentDecor = b.allowResidentDecor !== false;
      b.decorLocked = Boolean(b.decorLocked);
      b.isPreserved = Boolean(b.isPreserved);
      b.residentDecorCount = b.customDesign
        ? b.customDesign.furniture.filter((f) => f.addedByResidentId !== undefined).length
        : (b.residentDecorCount ?? 0);
      b.houseHistory = Array.isArray(b.houseHistory) ? b.houseHistory : [];
      b.formerFamilies = Array.isArray(b.formerFamilies) ? b.formerFamilies : [];
      if (isCommercialCustomizable(b.defId) && !b.commercialDesign) {
        b.commercialDesign = getDefaultCommercialDesign(b.defId);
      }
      if (isCommercialLot(b)) {
        b.allowEntrepreneurTakeover = b.allowEntrepreneurTakeover !== false;
        b.revenueHistory = Array.isArray(b.revenueHistory) ? b.revenueHistory : [];
        b.customerHistory = Array.isArray(b.customerHistory) ? b.customerHistory : [];
        b.statusReason = b.statusReason ?? buildShopStatusReason(b);
      }
    }
    for (const r of cloned.residents) {
      r.gender = r.gender ?? (r.id % 2 === 0 ? 'female' : 'male');
      r.nationality = r.nationality ?? inferNationalityFromName(r.name);
      r.familyName = r.familyName ?? extractFamilyName(r);
      r.ageDaysAccum = r.ageDaysAccum ?? 0;
      r.lifeStage = r.lifeStage ?? deriveLifeStage(r.age);
      r.familyId = r.familyId ?? r.id;
      r.spouseId = r.spouseId ?? null;
      r.parentIds = r.parentIds ?? [];
      r.childrenIds = r.childrenIds ?? [];
      r.jobLevel = r.jobLevel ?? 1;
      r.education = r.education ?? 'basic';
      r.educationProgress = r.educationProgress ?? 0;
      r.health = r.health ?? 84;
      r.income = r.income ?? 0;
      r.relationshipTypes = r.relationshipTypes ?? {};
      r.aspiration = r.aspiration ?? deriveAspiration(r.personality, r.lifeStage, r.spouseId !== null, r.education);
    }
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

  getRoadSource(key: number): RoadSource {
    return lookupRoadSource(this.roadSourceMap, key);
  }

  getLockedRoadSet(): ReadonlySet<number> {
    return this.lockedRoadSet;
  }

  isRoadLocked(gx: number, gz: number): boolean {
    return this.lockedRoadSet.has(cellKey(gx, gz));
  }

  getRoadSourcesSnapshot(): Record<number, RoadSource> {
    const out: Record<number, RoadSource> = {};
    for (const k of this.roadSet) {
      out[k] = this.getRoadSource(k);
    }
    return out;
  }

  getLockedRoadsSnapshot(): number[] {
    return Array.from(this.lockedRoadSet).sort((a, b) => a - b);
  }

  getRoadStylesSnapshot(): Record<number, RoadStyleId> {
    const out: Record<number, RoadStyleId> = {};
    for (const [k, st] of this.roadStyleMap) {
      if (this.roadSet.has(k)) out[k] = st;
    }
    return out;
  }

  private syncRoadMetaToState(): void {
    const out: Record<number, RoadSource> = {};
    const styleOut: Record<number, RoadStyleId> = {};
    for (const k of this.roadSet) {
      out[k] = this.getRoadSource(k);
      const st = this.roadStyleMap.get(k);
      if (st) styleOut[k] = st;
    }
    this.state.roads = Array.from(this.roadSet).sort((a, b) => a - b);
    this.state.roadSources = out;
    this.state.roadStyles = styleOut;
    this.roadStyleMap = new Map(Object.entries(styleOut).map(([k, v]) => [Number(k), v]));
    this.state.lockedRoads = Array.from(this.lockedRoadSet)
      .filter((k) => this.roadSet.has(k))
      .sort((a, b) => a - b);
    this.lockedRoadSet = new Set(this.state.lockedRoads);
    this.state.creativeFreeRoads = Array.from(this.creativeFreeRoadSet)
      .filter((k) => this.roadSet.has(k))
      .sort((a, b) => a - b);
    this.creativeFreeRoadSet = new Set(this.state.creativeFreeRoads);
  }

  private buildFootprintInputs(): BuildingFootprintInput[] {
    return this.state.buildings.map((b) => {
      const def = BUILDING_DEFS[b.defId];
      return {
        id: b.id,
        gx: b.gx,
        gz: b.gz,
        width: def.width,
        depth: def.depth,
        rotation: b.rotation,
        requiresRoad: def.requiresRoad,
      };
    });
  }

  toggleRoadLock(gx: number, gz: number): CommandResult {
    if (!isInsideGrid(gx, gz)) {
      return { ok: false, code: 'out_of_bounds', message: '超出地图边界' };
    }
    const k = cellKey(gx, gz);
    if (!this.roadSet.has(k)) {
      return { ok: false, code: 'no_road', message: '此处没有可锁定的道路' };
    }
    if (this.lockedRoadSet.has(k)) {
      this.lockedRoadSet.delete(k);
      this.syncRoadMetaToState();
      this.geometryVersion++;
      return { ok: true, code: 'road_unlocked', message: `已解锁道路 (${gx}, ${gz})` };
    }
    this.lockedRoadSet.add(k);
    this.syncRoadMetaToState();
    this.geometryVersion++;
    return { ok: true, code: 'road_locked', message: `已锁定道路 (${gx}, ${gz})，自动改路将保留它` };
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

  getGameMode(): GameMode {
    return this.state.gameMode === 'creative' ? 'creative' : 'life_economy';
  }

  isCreative(): boolean {
    return this.getGameMode() === 'creative';
  }

  setGameMode(mode: GameMode): CommandResult {
    const next: GameMode = mode === 'creative' ? 'creative' : 'life_economy';
    if (this.getGameMode() === next) {
      return {
        ok: true,
        code: 'mode_unchanged',
        message: next === 'creative' ? '当前已是「自由创造」模式' : '当前已是「生活经营」模式',
      };
    }
    this.state.gameMode = next;
    this.pushCityEvent(
      next === 'creative'
        ? '已切换为「自由创造」：全部建筑已解锁且免建设预算，居民与企业经济照常运行（免建建筑拆除无退款）'
        : '已切换为「生活经营」：恢复建设预算与里程碑解锁约束（之前免建的建筑拆除仍无退款）',
      'info',
    );
    return {
      ok: true,
      code: 'mode_changed',
      message: next === 'creative' ? '已切换至「自由创造」模式' : '已切换至「生活经营」模式',
    };
  }

  setSpeed(speed: SimSpeed): void {
    this.state.speed = speed;
  }

  hasPolicy(id: PolicyId): boolean {
    return this.state.activePolicies.includes(id);
  }

  setPolicy(id: PolicyId, enabled: boolean): CommandResult {
    const def = POLICIES.find((p) => p.id === id);
    if (!def) return { ok: false, code: 'unknown_policy', message: '未知政策' };
    const exists = this.state.activePolicies.includes(id);
    if (enabled && !exists) {
      this.state.activePolicies.push(id);
      this.pushCityEvent(`已启用城市政策「${def.name}」（${def.effectLabel}）`, 'good');
      return { ok: true, code: 'policy_on', message: `已启用「${def.name}」` };
    }
    if (!enabled && exists) {
      this.state.activePolicies = this.state.activePolicies.filter((p) => p !== id);
      this.pushCityEvent(`已停止城市政策「${def.name}」`, 'info');
      return { ok: true, code: 'policy_off', message: `已停止「${def.name}」` };
    }
    return { ok: true, code: 'policy_noop', message: '政策状态未变' };
  }

  private pushCityEvent(text: string, severity: CityEventLog['severity']): void {
    this.state.cityEvents.unshift({
      id: this.state.nextEventId++,
      day: this.state.day,
      hour: this.state.hour,
      text,
      severity,
    });
    if (this.state.cityEvents.length > 50) this.state.cityEvents.length = 50;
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
    if (r.events.length > 36) r.events.length = 36;
  }

  private rebuildSpatialIndices(): void {
    this.roadSet = new Set(this.state.roads);
    this.roadSourceMap.clear();
    const entryKey = cellKey(MAP_CONFIG.externalEntryCell.x, MAP_CONFIG.externalEntryCell.z);
    for (const k of this.roadSet) {
      const src: RoadSource = k === entryKey ? 'external' : (this.state.roadSources?.[k] ?? 'manual');
      this.roadSourceMap.set(k, src);
    }
    this.lockedRoadSet = new Set(
      (this.state.lockedRoads ?? []).filter((k) => this.roadSet.has(k)),
    );
    this.roadStyleMap.clear();
    if (this.state.roadStyles) {
      for (const k of this.roadSet) {
        const st = this.state.roadStyles[k];
        if (st && st in ROAD_STYLE_MAP && (st as string) !== 'auto') {
          this.roadStyleMap.set(k, st);
        }
      }
    }
    this.creativeFreeRoadSet = new Set(
      (this.state.creativeFreeRoads ?? []).filter((k) => this.roadSet.has(k)),
    );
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

  setEntrepreneurshipEnabled(enabled: boolean): CommandResult {
    this.state.entrepreneurshipEnabled = enabled;
    this.pushCityEvent(
      enabled
        ? '已开启居民自主创业（符合积蓄条件的居民可盘下开放铺位经营）'
        : '已暂停居民自动创业（仍保留手动招募与家族接手）',
      'info',
    );
    return {
      ok: true,
      code: 'entrepreneurship_toggled',
      message: enabled ? '已开启居民自主创业' : '已暂停居民自动创业',
    };
  }

  setBuildingEntrepreneurToggle(buildingId: number, allowed: boolean): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b || !isCommercialLot(b)) {
      return { ok: false, code: 'not_commercial', message: '目标建筑不是商铺或混合楼' };
    }
    b.allowEntrepreneurTakeover = allowed;
    b.statusReason = buildShopStatusReason(b);
    return {
      ok: true,
      code: 'shop_takeover_toggled',
      message: allowed
        ? `「${getShopDisplayLabel(b)}」已开放居民自主创业/接手`
        : `「${getShopDisplayLabel(b)}」已暂停自动招商`,
    };
  }

  updateCommercialDesign(buildingId: number, rawDesign: CommercialDesign): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b || !isCommercialCustomizable(b.defId)) {
      return { ok: false, code: 'not_commercial', message: '目标建筑不支持铺位设计与蓝图' };
    }
    const nextDesign = normalizeCommercialDesign(rawDesign, b.defId);
    const prevDesign = b.commercialDesign ? structuredClone(b.commercialDesign) : undefined;
    const prevCost = computeCommercialDecorCost(prevDesign);
    const nextCost = computeCommercialDecorCost(nextDesign);
    const delta = nextCost - prevCost;
    const creative = this.isCreative();

    let treasuryDelta = 0;
    let waivedDelta = 0;
    if (delta > 0) {
      if (creative) {
        waivedDelta = delta;
        this.state.totals.creativeWaivedConstruction = round2(
          (this.state.totals.creativeWaivedConstruction ?? 0) + delta,
        );
      } else {
        if (this.state.treasury < delta) {
          return {
            ok: false,
            code: 'insufficient_funds',
            message: `扩展露台座位需要 $${delta}，当前财政不足`,
          };
        }
        treasuryDelta = -delta;
        this.state.treasury = round2(this.state.treasury - delta);
        this.state.totals.construction = round2(this.state.totals.construction + delta);
        this.state.today.construction = round2(this.state.today.construction + delta);
      }
    } else if (delta < 0 && !creative && !b.builtFree) {
      const refund = round2(Math.abs(delta) * 0.5);
      treasuryDelta = refund;
      this.state.treasury = round2(this.state.treasury + refund);
      this.state.totals.construction = round2(this.state.totals.construction - refund);
    }

    b.commercialDesign = nextDesign;
    b.statusReason = buildShopStatusReason(b);
    this.geometryVersion++;
    this.undoStack.push({
      kind: 'update_commercial_design',
      buildingId: b.id,
      prevDesign,
      treasuryDelta,
      ...(waivedDelta > 0 ? { waivedDelta } : {}),
    });
    if (this.undoStack.length > 25) this.undoStack.shift();

    const costNote = creative && delta > 0
      ? `（创造模式免收 $${delta}）`
      : treasuryDelta < 0
        ? `（-$${Math.abs(treasuryDelta)}）`
        : treasuryDelta > 0
          ? `（回收 +$${treasuryDelta}）`
          : '';
    this.pushCityEvent(`更新了「${getShopDisplayLabel(b)}」门面与露台布置 ${costNote}`.trim(), 'info');
    return {
      ok: true,
      code: 'commercial_design_updated',
      message: `已保存「${nextDesign.signText}」布置（${nextDesign.outdoorSeats} 个露台位）${costNote}`,
      cost: Math.max(0, delta),
    };
  }

  recruitEntrepreneurForShop(buildingId: number): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b || !isCommercialLot(b)) {
      return { ok: false, code: 'not_commercial', message: '目标建筑不是商铺或混合楼' };
    }
    if (!b.roadConnected) {
      return { ok: false, code: 'no_road', message: '请先接通道路再招募店主' };
    }
    const candidate = pickAutonomousEntrepreneur(b, this.state.residents, this.state.buildings);
    if (!candidate) {
      return {
        ok: false,
        code: 'no_candidate',
        message: '目前没有储蓄充足且尚未开店的居民愿意接手',
      };
    }
    const invest = computeResidentInvestment(candidate, b, false);
    if (invest <= 0) {
      return { ok: false, code: 'insufficient_savings', message: '候选居民积蓄不足以注资开店' };
    }
    // Strictly conserved transfer: resident.wealth -> building.businessFund
    candidate.wealth = round2(candidate.wealth - invest);
    b.businessFund = round2(b.businessFund + invest);
    b.ownerResidentId = candidate.id;
    this.noteInvestment(b, candidate.name + '从积蓄中', invest);
    b.founderName = b.founderName ?? candidate.name;
    b.ownerInvestedCapital = round2((b.ownerInvestedCapital ?? 0) + invest);
    b.entrepreneurSinceDay = this.state.day;
    if (b.businessStatus === 'suspended' && b.businessFund >= BUILDING_DEFS[b.defId].wagePerDay) {
      b.businessStatus = 'no_staff';
      b.daysUnprofitable = 0;
      b.suspendedDays = 0;
    }
    b.statusReason = buildShopStatusReason(b);
    this.pushResidentEvent(candidate, `投入个人积蓄 $${Math.round(invest)} 接手「${getShopDisplayLabel(b)}」创业`, 'job');
    this.pushCityEvent(`招募创业：「${candidate.name}」投入积蓄 $${Math.round(invest)} 经营「${getShopDisplayLabel(b)}」`, 'good');
    return {
      ok: true,
      code: 'entrepreneur_recruited',
      message: `「${candidate.name}」投入个人积蓄 $${Math.round(invest)} 成为「${getShopDisplayLabel(b)}」店主`,
    };
  }

  playerInjectShopCapital(buildingId: number, amount = 160): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b || !isCommercialLot(b)) {
      return { ok: false, code: 'not_commercial', message: '目标建筑不是商铺或混合楼' };
    }
    if (!Number.isFinite(amount)) return { ok:false, code:'invalid_amount', message:'请填写注资金额' };
    const amt = round2(Math.max(40, Math.min(800, amount)));
    const playerCash = this.state.playerCash ?? 0;
    if (playerCash < amt) {
      return {
        ok: false,
        code: 'insufficient_player_cash',
        message: `个人账户不足 $${amt}（当前 $${Math.round(playerCash)}）`,
      };
    }
    // Strictly conserved transfer: playerCash -> building.businessFund
    this.state.playerCash = round2(playerCash - amt);
    b.businessFund = round2(b.businessFund + amt);
    this.noteInvestment(b, '你从个人账户', amt);
    if (b.businessStatus === 'suspended' && b.businessFund >= BUILDING_DEFS[b.defId].wagePerDay) {
      b.businessStatus = 'no_staff';
      b.daysUnprofitable = 0;
      b.suspendedDays = 0;
    }
    this.pushPropertyTx({
      buildingId: b.id,
      buildingName: getShopDisplayLabel(b),
      kind: 'acquire',
      buyerLabel: '玩家个人',
      sellerLabel: getShopDisplayLabel(b),
      grossAmount: amt,
      taxAmount: 0,
      netAmount: amt,
      note: '个人资金扶持注资重启商铺',
    });
    b.statusReason = buildShopStatusReason(b);
    this.pushCityEvent(`玩家从个人账户向「${getShopDisplayLabel(b)}」注资 $${amt} 扶持营业`, 'good');
    return {
      ok: true,
      code: 'capital_injected',
      message: `已从个人账户向「${getShopDisplayLabel(b)}」注资 $${amt}`,
    };
  }

  private potentialCustomers(b: BuildingInstance) {
    const goal = b.accessCell;
    if (!goal || !b.roadConnected) return 0;
    return this.state.residents.filter(r => {
      const home = this.getBuildingById(r.homeBuildingId);
      const start = home?.accessCell;
      return home?.roadConnected && start && r.wealth >= BUILDING_DEFS[b.defId].itemPrice &&
        Math.hypot(start.x - goal.x, start.z - goal.z) <= 12 &&
        this.pathCache.findPath(this.roadSet,start,goal) !== null;
    }).length;
  }

  private noteInvestment(b: BuildingInstance, name: string, amount: number) {
    const count = this.potentialCustomers(b);
    b.reopening = `第${this.state.day}天，${name}投入 $${amount}。附近有 ${count} 位居民能走到这里，也付得起。`;
  }

  private updateBuildingBusinessStatus(b: BuildingInstance): void {
    const def = BUILDING_DEFS[b.defId];
    if (def.jobCapacity <= 0) {
      b.businessStatus = def.requiresRoad && !b.roadConnected ? 'no_road' : 'n_a';
      return;
    }
    if (!b.roadConnected) {
      b.businessStatus = 'no_road';
      if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
      return;
    }
    if ((b.businessStatus === 'suspended' || (isCommercialLot(b) && b.businessStatus === 'no_road'))
      && b.businessFund < def.wagePerDay) {
      b.businessStatus = 'suspended';
      if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
      return;
    }
    if (b.workerIds.length === 0) {
      b.businessStatus = 'no_staff';
      if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
      return;
    }
    if (b.daysUnprofitable >= 1 || b.businessFund < def.wagePerDay * Math.max(1, b.workerIds.length) * 1.1) {
      b.businessStatus = 'struggling';
      if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
      return;
    }
    b.businessStatus = 'active';
    if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
  }

  isBuildingUnlocked(defId: BuildingDefId): boolean {
    if (this.isCreative()) return true;
    const def = BUILDING_DEFS[defId];
    if (def.unlockMilestone === 0) return true;
    return this.state.unlockedMilestones.includes(def.unlockMilestone);
  }

  private computePlacementCost(
    defId: BuildingDefId,
    customDesign?: HouseDesign,
    commercialDesign?: CommercialDesign,
  ): number {
    if (customDesign && isEditableResidentialDef(defId)) {
      return computeBlueprintPlacementCost(defId, customDesign);
    }
    const base = BUILDING_DEFS[defId].cost;
    if (commercialDesign && isCommercialCustomizable(defId)) {
      return base + computeCommercialDecorCost(commercialDesign);
    }
    return base;
  }

  validatePlacement(
    defId: BuildingDefId,
    gx: number,
    gz: number,
    rotation = 0,
    options?: PlaceBuildingOptions,
  ): PlacementValidation {
    const def = BUILDING_DEFS[defId];
    const cost = this.computePlacementCost(defId, options?.customDesign, options?.commercialDesign);
    if (!this.isBuildingUnlocked(defId)) {
      const m = MILESTONES.find((ms) => ms.id === def.unlockMilestone);
      return {
        valid: false,
        reason: `需先达成里程碑「${m?.name ?? def.unlockMilestone}」后解锁`,
        cost,
        roadConnected: false,
      };
    }

    if (options?.customDesign) {
      if (!isEditableResidentialDef(defId)) {
        return { valid: false, reason: '此类建筑不支持蓝图户型', cost, roadConnected: false };
      }
      const ev = validateHouseDesign(options.customDesign);
      if (!ev.valid) {
        const firstErr = ev.issues.find((i) => i.severity === 'error')?.message ?? '蓝图布局存在阻挡或重叠';
        return { valid: false, reason: firstErr, cost, roadConnected: false };
      }
    }

    const cells = getFootprintCells(gx, gz, def.width, def.depth, rotation);
    for (const c of cells) {
      if (!isInsideGrid(c.x, c.z)) {
        return { valid: false, reason: '超出可建设地图范围', cost, roadConnected: false };
      }
      if (isTerrainBlocked(c.x, c.z, this.state.landscape)) {
        return { valid: false, reason: `这里是${terrainObstacle(c.x, c.z, this.state.landscape)}，请换一块平地`, cost, roadConnected: false };
      }
      const k = cellKey(c.x, c.z);
      if (this.roadSet.has(k)) {
        return { valid: false, reason: '此处已有街道，不能重叠建造', cost, roadConnected: false };
      }
      if (this.cellToBuildingId.has(k)) {
        return { valid: false, reason: '此处已有建筑，不能重叠建造', cost, roadConnected: false };
      }
    }

    if (!this.isCreative() && this.state.treasury < cost) {
      return {
        valid: false,
        reason: `财政资金不足（需 $${cost}，当前 $${Math.floor(this.state.treasury)}）`,
        cost,
        roadConnected: false,
      };
    }

    if (options?.autoRoad && def.requiresRoad) {
      const autoRoad = planAutoRoad({
        landscape: this.state.landscape,
        roads: this.roadSet,
        connectedRoads: this.connectedRoadSet,
        roadSources: this.roadSourceMap,
        lockedRoads: this.lockedRoadSet,
        buildings: this.buildFootprintInputs(),
        target: { gx, gz, width: def.width, depth: def.depth, rotation, requiresRoad: def.requiresRoad },
      });
      const warning = autoRoad.connected ? undefined : (autoRoad.blockerReason ?? '未能自动接路');
      return { valid: true, warning, cost, roadConnected: autoRoad.connected, autoRoad };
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

    return { valid: true, warning, cost, roadConnected };
  }

  previewAutoRoadForMove(
    buildingId: number,
    gx: number,
    gz: number,
    rotation?: number,
  ): { valid: boolean; reason?: string; autoRoad?: AutoRoadPlan } {
    const b = this.getBuildingById(buildingId);
    if (!b) return { valid: false, reason: '建筑不存在' };
    const def = BUILDING_DEFS[b.defId];
    const nextRot = ((rotation ?? b.rotation) % 4 + 4) % 4;
    if (gx === b.gx && gz === b.gz && nextRot === b.rotation) {
      return {
        valid: false,
        reason: '建筑仍在原位置',
      };
    }
    const cells = getFootprintCells(gx, gz, def.width, def.depth, nextRot);
    for (const c of cells) {
      if (!isInsideGrid(c.x, c.z)) return { valid: false, reason: '超出可建设地图范围' };
      if (isTerrainBlocked(c.x, c.z, this.state.landscape)) return { valid: false, reason: `这里是${terrainObstacle(c.x, c.z, this.state.landscape)}，请换一块平地` };
      const k = cellKey(c.x, c.z);
      if (this.roadSet.has(k)) return { valid: false, reason: '目标位置已有街道，不能重叠放置' };
      const occId = this.cellToBuildingId.get(k);
      if (occId !== undefined && occId !== b.id) return { valid: false, reason: '目标位置已有其他建筑' };
    }
    const autoRoad = planAutoRoad({
      landscape: this.state.landscape,
      roads: this.roadSet,
      connectedRoads: this.connectedRoadSet,
      roadSources: this.roadSourceMap,
      lockedRoads: this.lockedRoadSet,
      buildings: this.buildFootprintInputs(),
      target: { gx, gz, width: def.width, depth: def.depth, rotation: nextRot, requiresRoad: def.requiresRoad },
      movingBuilding: { id: b.id, prevGx: b.gx, prevGz: b.gz, prevRotation: b.rotation },
    });
    return { valid: true, autoRoad };
  }

  placeBuilding(
    defId: BuildingDefId,
    gx: number,
    gz: number,
    rotation = 0,
    options?: PlaceBuildingOptions,
  ): CommandResult {
    if (defId === 'road') return this.placeRoadLine(gx, gz, gx, gz);
    const check = this.validatePlacement(defId, gx, gz, rotation, options);
    if (!check.valid) {
      return { ok: false, code: 'invalid_placement', message: check.reason ?? '无法放置' };
    }

    const def = BUILDING_DEFS[defId];
    const cost = check.cost;
    const creative = this.isCreative();
    if (creative) {
      this.state.totals.creativeWaivedConstruction = round2(
        (this.state.totals.creativeWaivedConstruction ?? 0) + cost,
      );
    } else {
      this.state.treasury = round2(this.state.treasury - cost);
      this.state.totals.construction = round2(this.state.totals.construction + cost);
      this.state.today.construction = round2(this.state.today.construction + cost);
    }
    if (def.seedBusinessFund > 0) {
      this.state.totals.startupCapital = round2(this.state.totals.startupCapital + def.seedBusinessFund);
    }

    const addedAutoRoads: number[] = [];
    if (check.autoRoad && check.autoRoad.added.length > 0) {
      for (const rk of check.autoRoad.added) {
        if (!this.roadSet.has(rk)) {
          this.roadSet.add(rk);
          this.roadSourceMap.set(rk, 'auto');
          addedAutoRoads.push(rk);
        }
      }
      this.syncRoadMetaToState();
    }

    const normalizedYaw =
      options?.yawDeg !== undefined && Number.isFinite(options.yawDeg)
        ? ((options.yawDeg % 360) + 360) % 360
        : undefined;

    const clonedDesign = options?.customDesign
      ? structuredClone(options.customDesign)
      : defId === 'house_custom'
        ? createDefaultCustomHouseDesign()
        : undefined;

    const commercialDesign = isCommercialCustomizable(defId)
      ? normalizeCommercialDesign(options?.commercialDesign, defId)
      : undefined;

    const building: BuildingInstance = {
      id: this.state.nextBuildingId++,
      defId,
      gx,
      gz,
      rotation: ((rotation % 4) + 4) % 4,
      ...(normalizedYaw !== undefined ? { yawDeg: normalizedYaw } : {}),
      ...(clonedDesign ? { customDesign: clonedDesign } : {}),
      ...(commercialDesign ? { commercialDesign } : {}),
      ...(options?.sourceBlueprintId ? { sourceBlueprintId: options.sourceBlueprintId } : {}),
      ...(options?.sourceBlueprintName ? { sourceBlueprintName: options.sourceBlueprintName } : {}),
      ...(options?.sourceCommercialBlueprintId
        ? { sourceCommercialBlueprintId: options.sourceCommercialBlueprintId }
        : {}),
      ...(options?.sourceCommercialBlueprintName
        ? { sourceCommercialBlueprintName: options.sourceCommercialBlueprintName }
        : {}),
      ...(def.category === 'commercial'
        ? {
            ownerResidentId: null,
            ownerInvestedCapital: 0,
            ownerDividendsPaid: 0,
            successionCount: 0,
            allowEntrepreneurTakeover: true,
            revenueHistory: [],
            customerHistory: [],
          }
        : {}),
      ...(creative ? { builtFree: true } : {}),
      level: 1,
      upgradeProgress: 0,
      roadConnected: check.roadConnected,
      hasAnyAdjacentRoad: false,
      builtDay: this.state.day,
      businessFund: def.seedBusinessFund,
      businessStatus: def.jobCapacity > 0 ? 'no_staff' : 'n_a',
      daysUnprofitable: 0,
      suspendedDays: 0,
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
    for (const c of cells) this.cellToBuildingId.set(cellKey(c.x, c.z), building.id);
    if (def.housingCapacity > 0 || def.category === 'commercial' || def.id === 'landmark_cathedral') {
      const bpTag = options?.sourceBlueprintName ? `（蓝图「${options.sourceBlueprintName}」）` : '';
      appendBuildingHistory(this.state, building, {
        kind: 'built',
        summary: `在第 ${this.state.day} 天落成${bpTag}`,
      });
      if (def.id === 'landmark_cathedral' || options?.sourceBlueprintName) {
        appendCityChronicle(this.state, {
          category: 'home',
          title: `新建筑落成：${def.name}`,
          detail: `「${def.name} #${building.id}」${bpTag}在晴岚湾落成`,
          buildingId: building.id,
        });
      }
    }
    this.refreshConnectivity();
    this.geometryVersion++;
    this.undoStack.push({
      kind: 'remove_building',
      buildingId: building.id,
      refund: creative ? 0 : cost,
      ...(creative ? { waivedCost: cost } : {}),
      addedAutoRoads,
    });
    if (this.undoStack.length > 25) this.undoStack.shift();

    const displayName = options?.sourceBlueprintName ? `${def.name}（${options.sourceBlueprintName}）` : def.name;
    const roadHint = addedAutoRoads.length > 0 ? `（免费自动接路 ${addedAutoRoads.length} 段）` : '';
    const costHint = creative ? '（免建设预算）' : `（-$${cost}）`;
    this.pushCityEvent(
      check.warning
        ? `建造了「${displayName}」（提示：${check.warning}）`
        : `建造了「${displayName}」${roadHint}${costHint}`,
      check.warning ? 'warn' : 'info',
    );
    this.evaluateMilestones();

    return {
      ok: true,
      code: 'placed',
      message: addedAutoRoads.length > 0
        ? `已建造「${displayName}」，免费自动接路 ${addedAutoRoads.length} 段${creative ? '（创造免预算）' : ''}`
        : `已建造「${displayName}」${creative ? '（创造免预算）' : ''}`,
      cost: creative ? 0 : cost,
      placedIds: [building.id],
      warning: check.warning,
      autoRoad: check.autoRoad,
    };
  }

  /** Move an existing building without destroying residents, funds, upgrades, or history. Auto-rerouting is free. */
  moveBuilding(
    buildingId: number,
    gx: number,
    gz: number,
    rotation?: number,
    autoRoadEnabled = true,
    yawDeg?: number,
  ): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标建筑不存在' };
    const def = BUILDING_DEFS[b.defId];
    const prevGx = b.gx;
    const prevGz = b.gz;
    const prevRotation = b.rotation;
    const prevYawDeg = b.yawDeg;
    const nextRot = ((rotation ?? b.rotation) % 4 + 4) % 4;
    const nextYawDeg =
      yawDeg !== undefined && Number.isFinite(yawDeg)
        ? ((yawDeg % 360) + 360) % 360
        : yawDeg === null
          ? undefined
          : b.yawDeg;

    if (gx === prevGx && gz === prevGz && nextRot === prevRotation && nextYawDeg === prevYawDeg) {
      return { ok: false, code: 'no_change', message: '位置和朝向没有变化' };
    }

    const cells = getFootprintCells(gx, gz, def.width, def.depth, nextRot);
    for (const c of cells) {
      if (!isInsideGrid(c.x, c.z)) {
        return { ok: false, code: 'invalid_move', message: '超出可建设地图范围' };
      }
      if (isTerrainBlocked(c.x, c.z, this.state.landscape)) {
        return { ok: false, code: 'invalid_move', message: `这里是${terrainObstacle(c.x, c.z, this.state.landscape)}，请换一块平地` };
      }
      const k = cellKey(c.x, c.z);
      if (this.roadSet.has(k)) {
        return { ok: false, code: 'invalid_move', message: '目标位置已有街道，不能重叠放置' };
      }
      const occId = this.cellToBuildingId.get(k);
      if (occId !== undefined && occId !== b.id) {
        return { ok: false, code: 'invalid_move', message: '目标位置已有其他建筑' };
      }
    }

    let plan: AutoRoadPlan | undefined;
    if (autoRoadEnabled) {
      plan = planAutoRoad({
        landscape: this.state.landscape,
        roads: this.roadSet,
        connectedRoads: this.connectedRoadSet,
        roadSources: this.roadSourceMap,
        lockedRoads: this.lockedRoadSet,
        buildings: this.buildFootprintInputs(),
        target: { gx, gz, width: def.width, depth: def.depth, rotation: nextRot, requiresRoad: def.requiresRoad },
        movingBuilding: { id: b.id, prevGx, prevGz, prevRotation },
      });
    }

    const [oldCx, oldCz] = this.getBuildingWorldCenter(b);
    const oldCells = getFootprintCells(prevGx, prevGz, def.width, def.depth, prevRotation);
    for (const c of oldCells) this.cellToBuildingId.delete(cellKey(c.x, c.z));

    b.gx = gx;
    b.gz = gz;
    b.rotation = nextRot;
    if (nextYawDeg !== undefined) b.yawDeg = nextYawDeg;
    else delete b.yawDeg;
    for (const c of cells) this.cellToBuildingId.set(cellKey(c.x, c.z), b.id);
    const [newCx, newCz] = this.getBuildingWorldCenter(b);

    const addedAutoRoads: number[] = [];
    const removedAutoRoads: Array<{ key: number; source: RoadSource }> = [];
    if (plan) {
      for (const rk of plan.added) {
        if (!this.roadSet.has(rk)) {
          this.roadSet.add(rk);
          this.roadSourceMap.set(rk, 'auto');
          addedAutoRoads.push(rk);
        }
      }
      for (const rk of plan.removed) {
        if (this.roadSet.has(rk) && !this.lockedRoadSet.has(rk) && this.getRoadSource(rk) === 'auto') {
          removedAutoRoads.push({ key: rk, source: 'auto' });
          this.roadSet.delete(rk);
          this.roadSourceMap.delete(rk);
        }
      }
      this.syncRoadMetaToState();
    }

    this.refreshConnectivity();
    this.geometryVersion++;

    const removedSet = new Set(removedAutoRoads.map((x) => x.key));
    const prevResidentCoords: Array<{ id: number; x: number; z: number }> = [];
    this.rerouteResidentsAfterMove(b, oldCx, oldCz, newCx, newCz, removedSet, prevResidentCoords);

    this.undoStack.push({
      kind: 'move_building',
      buildingId: b.id,
      prevGx,
      prevGz,
      prevRotation,
      prevYawDeg,
      addedAutoRoads,
      removedAutoRoads,
      prevResidentCoords,
    });
    if (this.undoStack.length > 25) this.undoStack.shift();

    const parts: string[] = [];
    if (addedAutoRoads.length > 0) parts.push(`新增自动路 ${addedAutoRoads.length} 段`);
    if (removedAutoRoads.length > 0) parts.push(`清理旧支路 ${removedAutoRoads.length} 段`);
    const summary = parts.length > 0 ? `（免费改路：${parts.join('，')}）` : '';
    const warning =
      def.requiresRoad && !b.roadConnected
        ? (plan?.blockerReason ?? '新位置未连通街道，居民暂时无法往返')
        : undefined;

    this.pushCityEvent(
      warning
        ? `移动了「${def.name}」（提示：${warning}）`
        : `移动了「${def.name}」${summary}`,
      warning ? 'warn' : 'info',
    );

    return {
      ok: true,
      code: 'moved',
      message: `已移动「${def.name}」${summary}`,
      cost: 0,
      placedIds: [b.id],
      warning,
      autoRoad: plan,
    };
  }

  /** Save an edited exterior/interior design & optional free orientation yaw on an editable house. */
  updateHouseDesign(buildingId: number, rawDesign: HouseDesign, yawDeg?: number): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标住宅不存在' };
    if (!isEditableResidentialDef(b.defId)) {
      return { ok: false, code: 'not_editable', message: '此类建筑暂不支持室内户型编辑' };
    }

    const design: HouseDesign = structuredClone(rawDesign);
    const ev = validateHouseDesign(design);
    if (!ev.valid) {
      const firstErr = ev.issues.find((i) => i.severity === 'error')?.message ?? '入户门通道被阻挡或布局存在冲突';
      return { ok: false, code: 'invalid_design', message: firstErr };
    }

    if (b.property?.mode === 'short_stay' && !ev.bedCapacity)
      return { ok: false, code: 'no_bed', message: '民宿至少要留一张床' };
    const prevDesign = b.customDesign ? structuredClone(b.customDesign) : undefined;
    const baselineDesign = prevDesign ?? (b.defId === 'house_custom' ? createDefaultCustomHouseDesign() : createCompactHouseDesign());
    const prevEval = validateHouseDesign(baselineDesign);
    const prevYawDeg = b.yawDeg;

    const rawDelta = round2(ev.totalDesignCost - prevEval.totalDesignCost);
    const creative = this.isCreative();
    // In life_economy mode: additions cost full material price; removals refund 50% to avoid money printing.
    // In creative mode: additions are waived (tracked separately); removals NEVER mint cash refunds.
    const treasuryDelta = creative ? 0 : (rawDelta >= 0 ? -rawDelta : round2(Math.abs(rawDelta) * 0.5));
    const waivedDelta = creative && rawDelta > 0 ? rawDelta : 0;
    if (!creative && treasuryDelta < 0 && this.state.treasury + treasuryDelta < 0) {
      return {
        ok: false,
        code: 'insufficient_funds',
        message: `资金不足：本次改造需要额外 $${Math.abs(treasuryDelta)}，当前可用 $${Math.round(this.state.treasury)}`,
      };
    }

    if (creative) {
      if (waivedDelta > 0) {
        this.state.totals.creativeWaivedConstruction = round2(
          (this.state.totals.creativeWaivedConstruction ?? 0) + waivedDelta,
        );
      }
    } else if (treasuryDelta !== 0) {
      this.state.treasury = round2(this.state.treasury + treasuryDelta);
      this.state.totals.construction = round2(this.state.totals.construction - treasuryDelta);
      if (treasuryDelta < 0) {
        this.state.today.construction = round2(this.state.today.construction - treasuryDelta);
      }
    }

    b.customDesign = design;
    b.residentDecorCount = design.furniture.filter((f) => f.addedByResidentId !== undefined).length;
    if (yawDeg !== undefined && Number.isFinite(yawDeg)) {
      b.yawDeg = ((yawDeg % 360) + 360) % 360;
    }
    appendBuildingHistory(this.state, b, {
      kind: 'decor_player',
      summary: `重新布置了户型与装修（${ev.bedroomCount}室 / ${ev.bedCapacity}床 / 舒适${ev.comfortScore}）`,
      actorName: '设计师',
      cost: treasuryDelta < 0 ? Math.abs(treasuryDelta) : undefined,
    });
    this.geometryVersion++;

    this.undoStack.push({
      kind: 'update_house_design',
      buildingId: b.id,
      prevDesign,
      prevYawDeg,
      treasuryDelta,
      ...(waivedDelta > 0 ? { waivedDelta } : {}),
    });
    if (this.undoStack.length > 25) this.undoStack.shift();

    const warning =
      b.residentIds.length > ev.bedCapacity
        ? `当前已有 ${b.residentIds.length} 位住户，新户型床位仅 ${ev.bedCapacity} 个，建议补充床位`
        : undefined;

    const costLabel = creative
      ? (waivedDelta > 0 ? `（免装修差价 $${waivedDelta}）` : '')
      : treasuryDelta < 0
        ? `（装修差价 -$${Math.abs(treasuryDelta)}）`
        : treasuryDelta > 0
          ? `（回收折价 +$${treasuryDelta}）`
          : '';
    this.pushCityEvent(
      `更新了「${BUILDING_DEFS[b.defId].name}」户型与装修：${ev.bedroomCount} 室 / ${ev.bedCapacity} 床${costLabel}`,
      warning ? 'warn' : 'info',
    );

    return {
      ok: true,
      code: 'design_updated',
      message: `已保存住宅设计：${ev.floorAreaM2}㎡ · ${ev.bedroomCount} 室 · ${ev.bedCapacity} 床${costLabel}`,
      cost: treasuryDelta < 0 ? Math.abs(treasuryDelta) : 0,
      placedIds: [b.id],
      warning,
    };
  }

  private rerouteResidentsAfterMove(
    moved: BuildingInstance,
    oldCx: number,
    oldCz: number,
    newCx: number,
    newCz: number,
    removedRoadKeys: ReadonlySet<number>,
    recordPrevCoords?: Array<{ id: number; x: number; z: number }>,
  ): void {
    const dx = newCx - oldCx;
    const dz = newCz - oldCz;

    for (const t of this.state.travelers ?? []) {
      if (t.targetBuildingId === null) continue;
      const target = this.getBuildingById(t.targetBuildingId);
      if (!target) continue;
      if (t.stage === 'resting' || t.stage === 'visiting') {
        if (target.id !== moved.id) continue;
        t.x += dx;
        t.z += dz;
        for (const pt of t.path) { pt.x += dx; pt.z += dz; }
      } else if (target.id === moved.id || removedRoadKeys.size) {
        this.assignPathToBuilding(t, target);
      }
    }

    for (const r of this.state.residents) {
      const insideMoved =
        (r.activity === 'home_rest' && r.homeBuildingId === moved.id) ||
        (r.activity === 'working' && r.workplaceId === moved.id) ||
        ((r.activity === 'shopping' || r.activity === 'leisure') && r.targetBuildingId === moved.id);

      if (insideMoved) {
        recordPrevCoords?.push({ id: r.id, x: r.x, z: r.z });
        r.x += dx;
        r.z += dz;
        r.path = [];
        r.pathIndex = 0;
        continue;
      }

      if (r.activity.startsWith('commuting_')) {
        const headingToMoved = r.targetBuildingId === moved.id;
        const curGrid = worldToGrid(r.x, r.z);
        const onRemoved = removedRoadKeys.has(cellKey(curGrid.x, curGrid.z));
        const pathUsesRemoved =
          removedRoadKeys.size > 0 &&
          r.path.slice(r.pathIndex).some((pt) => {
            const pg = worldToGrid(pt.x, pt.z);
            return removedRoadKeys.has(cellKey(pg.x, pg.z));
          });

        if (headingToMoved || onRemoved || pathUsesRemoved) {
          recordPrevCoords?.push({ id: r.id, x: r.x, z: r.z });
          if (onRemoved && moved.accessCell) {
            const [ax, az] = gridToWorldCenter(moved.accessCell.x, moved.accessCell.z);
            r.x = ax;
            r.z = az;
          }
          const target =
            r.targetBuildingId !== null
              ? this.getBuildingById(r.targetBuildingId)
              : this.getBuildingById(r.homeBuildingId);
          if (target) {
            this.assignPathToBuilding(r, target);
          } else {
            this.headHome(r);
          }
        }
      }
    }
  }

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
      if (!isInsideGrid(c.x, c.z) || isTerrainBlocked(c.x, c.z, this.state.landscape)) return { ...c, status: 'blocked' as const };
      const k = cellKey(c.x, c.z);
      if (this.cellToBuildingId.has(k)) return { ...c, status: 'blocked' as const };
      if (this.roadSet.has(k)) return { ...c, status: 'exists' as const };
      newCount++;
      return { ...c, status: 'new' as const };
    });
    return { cells, newCount, cost: newCount * BUILDING_DEFS.road.cost };
  }

  placeRoadLine(x0: number, z0: number, x1: number, z1: number, styleSelection?: RoadStyleSelection): CommandResult {
    const preview = this.previewRoadLine(x0, z0, x1, z1);
    return this.placeRoadCells(preview.cells, styleSelection);
  }

  placeRoadCells(rawCells: readonly GridCell[], styleSelection?: RoadStyleSelection): CommandResult {
    const classified = classifyRoadCells(rawCells, this.roadSet, new Set(this.cellToBuildingId.keys()), this.state.landscape);
    const toPlace = classified.filter((c) => c.status === 'new');
    const overrideStyle = styleSelection && styleSelection !== 'auto' ? styleSelection : undefined;
    if (toPlace.length === 0) {
      const blocked = classified.some((c) => c.status === 'blocked');
      return {
        ok: false,
        code: blocked ? 'road_blocked' : 'road_exists',
        message: blocked ? '路径经过水域、边界或已有建筑' : '此处已有街道',
      };
    }
    const totalCost = toPlace.length * BUILDING_DEFS.road.cost;
    const creative = this.isCreative();
    if (!creative && this.state.treasury < totalCost) {
      return {
        ok: false,
        code: 'insufficient_funds',
        message: `财政资金不足（需 $${totalCost}，当前 $${Math.floor(this.state.treasury)}）`,
      };
    }

    const keys = toPlace.map((c) => cellKey(c.x, c.z));
    for (const k of keys) {
      this.roadSet.add(k);
      this.roadSourceMap.set(k, 'manual');
      if (overrideStyle) this.roadStyleMap.set(k, overrideStyle);
      if (creative) this.creativeFreeRoadSet.add(k);
    }
    this.syncRoadMetaToState();
    if (creative) {
      this.state.totals.creativeWaivedConstruction = round2(
        (this.state.totals.creativeWaivedConstruction ?? 0) + totalCost,
      );
    } else {
      this.state.treasury = round2(this.state.treasury - totalCost);
      this.state.totals.construction = round2(this.state.totals.construction + totalCost);
      this.state.today.construction = round2(this.state.today.construction + totalCost);
    }

    this.refreshConnectivity();
    this.geometryVersion++;
    this.undoStack.push({
      kind: 'remove_roads',
      roadKeys: keys,
      refund: creative ? 0 : totalCost,
      ...(creative ? { waivedCost: totalCost, freeKeys: keys } : {}),
    });
    if (this.undoStack.length > 25) this.undoStack.shift();
    this.evaluateMilestones();

    const styleSuffix = overrideStyle ? `·${ROAD_STYLE_MAP[overrideStyle].label}` : '';
    return {
      ok: true,
      code: 'road_placed',
      message: creative
        ? `铺设了 ${toPlace.length} 段街道${styleSuffix}（免建设预算）`
        : `铺设了 ${toPlace.length} 段街道${styleSuffix}（-$${totalCost}）`,
      cost: creative ? 0 : totalCost,
      placedIds: keys,
    };
  }

  setRoadStyleCells(cells: readonly GridCell[], styleSelection: RoadStyleSelection): CommandResult {
    let changed = 0;
    for (const c of cells) {
      if (!isInsideGrid(c.x, c.z)) continue;
      const k = cellKey(c.x, c.z);
      if (!this.roadSet.has(k)) continue;
      if (styleSelection === 'auto') {
        if (this.roadStyleMap.delete(k)) changed++;
      } else if (this.roadStyleMap.get(k) !== styleSelection) {
        this.roadStyleMap.set(k, styleSelection);
        changed++;
      }
    }
    if (changed === 0) {
      return {
        ok: false,
        code: 'style_noop',
        message: '此处无街道或路面已是该风格',
      };
    }
    this.syncRoadMetaToState();
    this.geometryVersion++;
    const label = ROAD_STYLE_MAP[styleSelection].label;
    return {
      ok: true,
      code: 'road_styled',
      message: styleSelection === 'auto'
        ? `已将 ${changed} 段街道恢复为环境自动风格`
        : `已将 ${changed} 段街道切换为「${label}」`,
    };
  }

  demolishAtCell(gx: number, gz: number): CommandResult {
    if (!isInsideGrid(gx, gz)) return { ok: false, code: 'out_of_bounds', message: '超出地图边界' };
    const k = cellKey(gx, gz);
    if (gx === MAP_CONFIG.externalEntryCell.x && gz === MAP_CONFIG.externalEntryCell.z) {
      return { ok: false, code: 'protected_entry', message: '不能拆除连接外部世界的公路入口' };
    }

    if (this.roadSet.has(k)) {
      if (this.lockedRoadSet.has(k)) {
        return { ok: false, code: 'locked_road', message: '这段道路已锁定，请先解锁后再拆除' };
      }
      const prevSource = this.getRoadSource(k);
      const prevStyle = this.roadStyleMap.get(k);
      const wasCreativeFree = this.creativeFreeRoadSet.delete(k);
      this.roadSet.delete(k);
      this.roadSourceMap.delete(k);
      this.roadStyleMap.delete(k);
      this.syncRoadMetaToState();
      // Auto-generated roads and Creative-mode free roads cost $0, so demolishing refunds $0.
      const refund = prevSource === 'auto' || wasCreativeFree ? 0 : round2(BUILDING_DEFS.road.cost * 0.5);
      if (refund > 0) {
        this.state.treasury = round2(this.state.treasury + refund);
        this.state.totals.construction = round2(this.state.totals.construction - refund);
      }
      this.refreshConnectivity();
      this.geometryVersion++;
      this.undoStack.push({
        kind: 'restore_roads',
        roadKeys: [k],
        costPaid: refund,
        sources: [{ key: k, source: prevSource }],
        ...(prevStyle ? { styles: [{ key: k, style: prevStyle }] } : {}),
        ...(wasCreativeFree ? { freeKeys: [k] } : {}),
      });
      if (this.undoStack.length > 25) this.undoStack.shift();
      return {
        ok: true,
        code: 'road_demolished',
        message:
          refund > 0
            ? `已拆除街道（返还 $${refund}）`
            : wasCreativeFree
              ? '已拆除免建街道（无退款）'
              : '已清理自动支路（免费生成，无退款）',
      };
    }

    const bId = this.cellToBuildingId.get(k);
    if (bId === undefined) return { ok: false, code: 'nothing_here', message: '此处没有可拆除的设施' };
    return this.demolishBuilding(bId, true);
  }

  togglePinFamily(familyId: number): CommandResult {
    const list = this.state.pinnedFamilyIds ?? (this.state.pinnedFamilyIds = []);
    const idx = list.indexOf(familyId);
    if (idx >= 0) {
      list.splice(idx, 1);
      return { ok: true, code: 'family_unpinned', message: `已取消收藏家庭 #${familyId}` };
    }
    list.push(familyId);
    return { ok: true, code: 'family_pinned', message: `已收藏家庭 #${familyId} 至记忆相册` };
  }

  togglePinResident(residentId: number): CommandResult {
    const r = this.getResidentById(residentId);
    const list = this.state.pinnedResidentIds ?? (this.state.pinnedResidentIds = []);
    const idx = list.indexOf(residentId);
    if (idx >= 0) {
      list.splice(idx, 1);
      return { ok: true, code: 'resident_unpinned', message: `已取消收藏居民「${r?.name ?? `#${residentId}`}」` };
    }
    list.push(residentId);
    return { ok: true, code: 'resident_pinned', message: `已收藏居民「${r?.name ?? `#${residentId}`}」至记忆相册` };
  }

  setBuildingDecorLock(buildingId: number, locked: boolean): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标住宅不存在' };
    if (BUILDING_DEFS[b.defId].housingCapacity <= 0) {
      return { ok: false, code: 'not_residential', message: '仅住宅支持设置装修保护' };
    }
    b.decorLocked = locked;
    b.allowResidentDecor = !locked;
    appendBuildingHistory(this.state, b, {
      kind: 'decor_player',
      summary: locked ? '已锁定室内装修，保护手工设计不被改动' : '已允许住户在预算内自行添置生活家具',
      actorName: '设计师',
    });
    return {
      ok: true,
      code: locked ? 'decor_locked' : 'decor_unlocked',
      message: locked ? '已开启装修保护：居民不会擅自添置或改动家具' : '已允许住户在预算内自行添置生活家具',
    };
  }

  setBuildingPreserved(buildingId: number, preserved: boolean): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标建筑不存在' };
    b.isPreserved = preserved;
    if (preserved) b.preservedDay = this.state.day;
    else delete b.preservedDay;
    const def = BUILDING_DEFS[b.defId];
    appendBuildingHistory(this.state, b, {
      kind: 'preserve',
      summary: preserved ? `列为历史保留老建筑（建于第 ${b.builtDay} 天），受防误拆保护` : '取消了历史保留标记',
    });
    appendCityChronicle(this.state, {
      category: 'city',
      title: preserved ? `老建筑保护：${def.name} #${b.id}` : `取消保护：${def.name} #${b.id}`,
      detail: preserved
        ? `「${def.name} #${b.id}」（建于 D${b.builtDay}）被铭记为历史保留建筑，禁止误拆并留存世代记忆`
        : `「${def.name} #${b.id}」恢复普通建筑状态`,
      buildingId: b.id,
    });
    this.geometryVersion++;
    this.pushCityEvent(
      preserved ? `已将「${def.name} #${b.id}」列为历史保留老建筑` : `已取消「${def.name} #${b.id}」的历史保留标记`,
      preserved ? 'good' : 'info',
    );
    return {
      ok: true,
      code: preserved ? 'building_preserved' : 'building_unpreserved',
      message: preserved ? `「${def.name} #${b.id}」已列入历史保留，受防误拆保护` : `已取消「${def.name} #${b.id}」的历史保留标记`,
    };
  }

  getBlueprintTwinComparison(idA: number, idB: number) {
    const a = this.getBuildingById(idA);
    const b = this.getBuildingById(idB);
    return {
      a: a ? buildBlueprintTwinSide(a, this.state) : null,
      b: b ? buildBlueprintTwinSide(b, this.state) : null,
    };
  }

  private demolishBuilding(buildingId: number, recordUndo: boolean): CommandResult {
    const idx = this.state.buildings.findIndex((b) => b.id === buildingId);
    if (idx < 0) return { ok: false, code: 'not_found', message: '建筑不存在' };
    const b = this.state.buildings[idx]!;
    if (this.state.travelers?.some(t => t.lodgingId === b.id && t.stage !== 'leaving'))
      return { ok: false, code: 'occupied', message: '已有旅人预订，请等退房后再拆除' };
    if (recordUndo && b.isPreserved) {
      return {
        ok: false,
        code: 'building_preserved',
        message: `「${BUILDING_DEFS[b.defId].name} #${b.id}」已列为历史保留老建筑，请先取消保留再拆除`,
      };
    }
    const def = BUILDING_DEFS[b.defId];
    const snapshotForUndo = structuredClone(b);

    for (const wid of [...b.workerIds]) {
      const r = this.getResidentById(wid);
      if (r) {
        r.workplaceId = null;
        r.income = 0;
        this.pushResidentEvent(r, `所在「${def.name}」已拆除，暂时失业`, 'warn');
      }
    }

    for (const rid of [...b.residentIds]) {
      const r = this.getResidentById(rid);
      if (!r) continue;
      const alt = this.findFreeHome(b.id);
      if (alt) {
        this.relocateResidentSingle(r, alt, '原住所拆除迁出');
        this.pushResidentEvent(r, `原住所拆除，迁入「${BUILDING_DEFS[alt.defId].name}」`, 'move');
      } else {
        this.removeResident(r.id, `住所「${def.name}」拆除且无替代房源，离开城市`, false);
      }
    }

    // Route displaced occupants from the old entrance before removing it.
    for (const r of this.state.residents) {
      if (r.targetBuildingId === b.id) this.headHome(r);
    }

    if (b.businessFund > 0) {
      this.state.totals.startupCapital = round2(this.state.totals.startupCapital - b.businessFund);
    }
    if (this.state.playerHomeBuildingId === b.id) {
      this.state.playerHomeBuildingId = null;
    }
    const refund = b.builtFree ? 0 : round2(def.cost * 0.5);
    if (refund > 0) {
      this.state.treasury = round2(this.state.treasury + refund);
      this.state.totals.construction = round2(this.state.totals.construction - refund);
    }

    const cells = getFootprintCells(b.gx, b.gz, def.width, def.depth, b.rotation);
    for (const c of cells) this.cellToBuildingId.delete(cellKey(c.x, c.z));
    this.state.buildings.splice(idx, 1);

    this.refreshConnectivity();
    this.geometryVersion++;
    if (recordUndo) {
      this.undoStack.push({ kind: 'restore_building', building: snapshotForUndo, costPaid: refund });
      if (this.undoStack.length > 25) this.undoStack.shift();
    }
    const refundMsg = refund > 0 ? `（返还 $${refund}）` : '（免建建筑无退款）';
    this.pushCityEvent(`拆除了「${def.name}」${refundMsg}`, 'info');
    return { ok: true, code: 'building_demolished', message: `已拆除「${def.name}」${refundMsg}` };
  }

  undo(): CommandResult {
    const action = this.undoStack.pop();
    if (!action) return { ok: false, code: 'undo_empty', message: '没有可撤销的建造操作' };

    if (action.kind === 'remove_building') {
      const b = this.getBuildingById(action.buildingId);
      if (!b) return { ok: false, code: 'undo_stale', message: '目标建筑已不存在' };
      const def = BUILDING_DEFS[b.defId];
      const wasFree = Boolean(b.builtFree);
      const res = this.demolishBuilding(b.id, false);
      if (!res.ok) { this.undoStack.push(action); return res; }
      if (action.addedAutoRoads && action.addedAutoRoads.length > 0) {
        for (const rk of action.addedAutoRoads) {
          if (this.getRoadSource(rk) === 'auto' && !this.lockedRoadSet.has(rk)) {
            this.roadSet.delete(rk);
            this.roadSourceMap.delete(rk);
          }
        }
        this.syncRoadMetaToState();
        this.refreshConnectivity();
        this.geometryVersion++;
      }
      if (wasFree) {
        if (action.waivedCost) {
          this.state.totals.creativeWaivedConstruction = Math.max(
            0,
            round2((this.state.totals.creativeWaivedConstruction ?? 0) - action.waivedCost),
          );
        }
      } else {
        const extraRefund = round2(action.refund - round2(def.cost * 0.5));
        this.state.treasury = round2(this.state.treasury + extraRefund);
        this.state.totals.construction = round2(this.state.totals.construction - extraRefund);
      }
      return { ok: true, code: 'undone', message: `已撤销建造「${def.name}」` };
    }
    if (action.kind === 'move_building') {
      const b = this.getBuildingById(action.buildingId);
      if (!b) return { ok: false, code: 'undo_stale', message: '目标建筑已不存在' };
      const def = BUILDING_DEFS[b.defId];
      const prevCells = getFootprintCells(action.prevGx, action.prevGz, def.width, def.depth, action.prevRotation);
      for (const c of prevCells) {
        const k = cellKey(c.x, c.z);
        const occId = this.cellToBuildingId.get(k);
        if (occId !== undefined && occId !== b.id) {
          return { ok: false, code: 'undo_blocked', message: '原位置已被新建筑占用，无法撤销移动' };
        }
      }
      const [curCx, curCz] = this.getBuildingWorldCenter(b);
      const curCells = getFootprintCells(b.gx, b.gz, def.width, def.depth, b.rotation);
      for (const c of curCells) this.cellToBuildingId.delete(cellKey(c.x, c.z));

      b.gx = action.prevGx;
      b.gz = action.prevGz;
      b.rotation = action.prevRotation;
      if (action.prevYawDeg !== undefined) b.yawDeg = action.prevYawDeg;
      else delete b.yawDeg;
      for (const c of prevCells) this.cellToBuildingId.set(cellKey(c.x, c.z), b.id);
      const [prevCx, prevCz] = this.getBuildingWorldCenter(b);

      const removedNow = new Set<number>();
      for (const rk of action.addedAutoRoads) {
        if (this.getRoadSource(rk) === 'auto' && !this.lockedRoadSet.has(rk)) {
          this.roadSet.delete(rk);
          this.roadSourceMap.delete(rk);
          removedNow.add(rk);
        }
      }
      for (const item of action.removedAutoRoads) {
        const k = item.key;
        if (!this.cellToBuildingId.has(k) && !this.roadSet.has(k)) {
          this.roadSet.add(k);
          this.roadSourceMap.set(k, item.source);
        }
      }
      this.syncRoadMetaToState();
      this.refreshConnectivity();
      this.geometryVersion++;

      // Re-sync moved/rerouted residents without rolling back subsequent wages or life events.
      const prevMap = new Map(action.prevResidentCoords.map((p) => [p.id, p]));
      this.rerouteResidentsAfterMove(b, curCx, curCz, prevCx, prevCz, removedNow);
      for (const r of this.state.residents) {
        const saved = prevMap.get(r.id);
        if (!saved) continue;
        if (
          (r.activity === 'home_rest' && r.homeBuildingId === b.id) ||
          (r.activity === 'working' && r.workplaceId === b.id) ||
          ((r.activity === 'shopping' || r.activity === 'leisure') && r.targetBuildingId === b.id)
        ) {
          r.x = saved.x;
          r.z = saved.z;
        } else if (r.activity.startsWith('commuting_') && r.targetBuildingId === b.id) {
          this.assignPathToBuilding(r, b);
        }
      }
      return { ok: true, code: 'undone', message: `已撤销移动「${def.name}」并恢复受影响道路` };
    }
    if (action.kind === 'update_house_design') {
      const b = this.getBuildingById(action.buildingId);
      if (!b) return { ok: false, code: 'undo_stale', message: '目标住宅已不存在' };
      if (action.prevDesign) b.customDesign = structuredClone(action.prevDesign);
      else delete b.customDesign;
      if (action.prevYawDeg !== undefined) b.yawDeg = action.prevYawDeg;
      else delete b.yawDeg;
      if (action.treasuryDelta !== 0) {
        this.state.treasury = round2(this.state.treasury - action.treasuryDelta);
        this.state.totals.construction = round2(this.state.totals.construction + action.treasuryDelta);
      }
      if (action.waivedDelta && action.waivedDelta > 0) {
        this.state.totals.creativeWaivedConstruction = Math.max(
          0,
          round2((this.state.totals.creativeWaivedConstruction ?? 0) - action.waivedDelta),
        );
      }
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: `已撤销「${BUILDING_DEFS[b.defId].name}」户型与装修修改` };
    }
    if (action.kind === 'update_commercial_design') {
      const b = this.getBuildingById(action.buildingId);
      if (!b) return { ok: false, code: 'undo_stale', message: '目标商铺已不存在' };
      if (action.prevDesign) b.commercialDesign = structuredClone(action.prevDesign);
      else delete b.commercialDesign;
      if (action.treasuryDelta !== 0) {
        this.state.treasury = round2(this.state.treasury - action.treasuryDelta);
        this.state.totals.construction = round2(this.state.totals.construction + action.treasuryDelta);
      }
      if (action.waivedDelta && action.waivedDelta > 0) {
        this.state.totals.creativeWaivedConstruction = Math.max(
          0,
          round2((this.state.totals.creativeWaivedConstruction ?? 0) - action.waivedDelta),
        );
      }
      b.statusReason = buildShopStatusReason(b);
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: `已撤销「${getShopDisplayLabel(b)}」铺位布置修改` };
    }
    if (action.kind === 'remove_roads') {
      for (const k of action.roadKeys) {
        this.roadSet.delete(k);
        this.roadSourceMap.delete(k);
        this.roadStyleMap.delete(k);
        this.lockedRoadSet.delete(k);
        this.creativeFreeRoadSet.delete(k);
      }
      this.syncRoadMetaToState();
      if (action.refund > 0) {
        this.state.treasury = round2(this.state.treasury + action.refund);
        this.state.totals.construction = round2(this.state.totals.construction - action.refund);
      }
      if (action.waivedCost && action.waivedCost > 0) {
        this.state.totals.creativeWaivedConstruction = Math.max(
          0,
          round2((this.state.totals.creativeWaivedConstruction ?? 0) - action.waivedCost),
        );
      }
      this.refreshConnectivity();
      this.geometryVersion++;
      return { ok: true, code: 'undone', message: `已撤销 ${action.roadKeys.length} 段街道` };
    }
    if (action.kind === 'restore_roads') {
      const sourceLookup = new Map(action.sources?.map((s) => [s.key, s.source]));
      const styleLookup = new Map(action.styles?.map((s) => [s.key, s.style]));
      const freeLookup = new Set(action.freeKeys ?? []);
      for (const k of action.roadKeys) {
        this.roadSet.add(k);
        this.roadSourceMap.set(k, sourceLookup.get(k) ?? 'manual');
        const st = styleLookup.get(k);
        if (st) this.roadStyleMap.set(k, st);
        if (freeLookup.has(k)) this.creativeFreeRoadSet.add(k);
      }
      this.syncRoadMetaToState();
      if (action.costPaid > 0) {
        this.state.treasury = round2(this.state.treasury - action.costPaid);
        this.state.totals.construction = round2(this.state.totals.construction + action.costPaid);
      }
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
      if (action.costPaid > 0) {
        this.state.treasury = round2(this.state.treasury - action.costPaid);
        this.state.totals.construction = round2(this.state.totals.construction + action.costPaid);
      }
      if (b.businessFund > 0) this.state.totals.startupCapital = round2(this.state.totals.startupCapital + b.businessFund);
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

  private findFreeHome(excludeId = -1, allowPublicOnly = false, slots = 1): BuildingInstance | null {
    const candidates = this.state.buildings.filter((b) => {
      if (b.id === excludeId) return false;
      const cap = getEffectiveHousingCap(b);
      if (cap <= 0 || !b.roadConnected || b.residentIds.length + slots > cap) return false;
      const mode = b.property?.mode ?? 'public';
      if (mode === 'self_use' || mode === 'sale') return false;
      if (allowPublicOnly && mode !== 'public') return false;
      return true;
    });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const scoreA = getEffectiveComfort(a) + this.computeEnvironmentBonus(a);
      const scoreB = getEffectiveComfort(b) + this.computeEnvironmentBonus(b);
      return scoreB - scoreA;
    });
    return candidates[0] ?? null;
  }

  private computeEnvironmentBonus(b: BuildingInstance): number {
    const [bx, bz] = this.getBuildingWorldCenter(b);
    let bonus = 0;
    const greenMult = this.hasPolicy('green_incentive') ? 1.2 : 1.0;
    for (const other of this.state.buildings) {
      if (other.id === b.id || !other.roadConnected) continue;
      const od = BUILDING_DEFS[other.defId];
      if (od.happinessBonus <= 0 || od.happinessRadiusCells <= 0) continue;
      const [ox, oz] = this.getBuildingWorldCenter(other);
      const distCells = cellDist(bx, bz, ox, oz) / MAP_CONFIG.cellSize;
      if (distCells <= od.happinessRadiusCells) {
        const falloff = 1 - (distCells / od.happinessRadiusCells) * 0.45;
        bonus += od.happinessBonus * falloff * (od.category === 'civic' || od.category === 'landscape' ? greenMult : 1.0);
      }
    }
    return Math.min(48, bonus);
  }

  private computeTransitMultiplier(wx: number, wz: number): number {
    let mult = this.hasPolicy('free_transit') ? 1.35 : 1.0;
    for (const b of this.state.buildings) {
      if (b.defId !== 'transit_stop' || !b.roadConnected) continue;
      const [bx, bz] = this.getBuildingWorldCenter(b);
      if (cellDist(wx, wz, bx, bz) / MAP_CONFIG.cellSize <= BUILDING_DEFS.transit_stop.happinessRadiusCells) {
        mult += BUILDING_DEFS.transit_stop.transitBoost;
        break;
      }
    }
    return mult;
  }

  private spawnResident(home: BuildingInstance, birthParents?: [Resident, Resident], guest?: Traveler): Resident {
    const gender: 'male' | 'female' = (guest ? guest.id % 2 : nextRandom(this.state.rng) > 0.5) ? 'female' : 'male';
    const identity = guest ?? pickMultinationalIdentity(
      this.state.rng,
      gender,
      birthParents ? birthParents[0] : undefined,
    );
    const name = 'fullName' in identity ? identity.fullName : identity.name;
    const personality = guest?.personality ?? pickOne(this.state.rng, PERSONALITY_IDS);
    const age = birthParents ? 0 : randInt(this.state.rng, 21, 52);
    const lifeStage = deriveLifeStage(age);
    const edu: EducationLevel = birthParents
      ? 'basic'
      : nextRandom(this.state.rng) < 0.25 ? 'college' : 'basic';
    const startWealth = guest ? guest.budget : birthParents
      ? 0
      : round2(
          randRange(
            this.state.rng,
            ECONOMY_CONFIG.startingResidentWealthMin,
            ECONOMY_CONFIG.startingResidentWealthMax,
          ),
        );
    const [hx, hz] = this.getBuildingWorldCenter(home);
    const familyId = birthParents ? birthParents[0].familyId : this.state.nextFamilyId++;

    const r: Resident = {
      id: this.state.nextResidentId++,
      name,
      nationality: identity.nationality,
      familyName: identity.familyName,
      gender,
      age,
      ageDaysAccum: 0,
      lifeStage,
      personality,
      outfitColor: guest?.outfitColor ?? pickOne(this.state.rng, OUTFIT_PALETTES),
      hairColor: guest?.hairColor ?? pickOne(this.state.rng, HAIR_COLORS),
      familyId,
      spouseId: null,
      parentIds: birthParents ? [birthParents[0].id, birthParents[1].id] : [],
      childrenIds: [],
      homeBuildingId: home.id,
      homeMovedInDay: this.state.day,
      workplaceId: null,
      jobLevel: 1,
      education: edu,
      educationProgress: 0,
      wealth: startWealth,
      income: 0,
      health: birthParents ? 96 : randRange(this.state.rng, 78, 95),
      happiness: birthParents ? 82 : 66,
      aspiration: deriveAspiration(personality, lifeStage, false, edu),
      needs: {
        energy: randRange(this.state.rng, 70, 94),
        hunger: randRange(this.state.rng, 64, 90),
        social: randRange(this.state.rng, 54, 82),
        fun: randRange(this.state.rng, 56, 84),
      },
      activity: 'home_rest',
      targetBuildingId: home.id,
      x: hx + randRange(this.state.rng, -2, 2),
      z: hz + randRange(this.state.rng, -2, 2),
      path: [],
      pathIndex: 0,
      moveSpeed: randRange(this.state.rng, 44, 54),
      activityTimerHours: randRange(this.state.rng, 0.5, 1.5),
      unhappyHours: 0,
      workHoursToday: 0,
      lastWagePaid: 0,
      relationships: {},
      relationshipTypes: {},
      events: [],
    };

    home.residentIds.push(r.id);
    this.state.residents.push(r);

    if (birthParents) {
      for (const p of birthParents) {
        p.childrenIds.push(r.id);
        p.relationships[r.id] = 90;
        p.relationshipTypes[r.id] = 'family';
        r.relationships[p.id] = 90;
        r.relationshipTypes[p.id] = 'family';
        this.pushResidentEvent(p, `迎来了新成员「${r.name}」的诞生`, 'family');
      }
      this.pushResidentEvent(r, `在「${BUILDING_DEFS[home.defId].name}」出生，与父母开始新生活`, 'family');
      this.pushCityEvent(`新生命诞生！「${birthParents[0].name}」与「${birthParents[1].name}」迎来了「${r.name}」`, 'good');
      appendBuildingHistory(this.state, home, {
        kind: 'birth',
        summary: `「${birthParents[0].name}」与「${birthParents[1].name}」迎来新生儿「${r.name}」`,
        actorName: r.name,
      });
      appendCityChronicle(this.state, {
        category: 'family',
        title: `新生命诞生：${r.name}`,
        detail: `「${birthParents[0].name}」与「${birthParents[1].name}」在「${BUILDING_DEFS[home.defId].name} #${home.id}」迎接新成员`,
        buildingId: home.id,
        familyId: r.familyId,
        residentId: r.id,
      });
    } else {
      this.state.totals.residentArrivals = round2(this.state.totals.residentArrivals + startWealth);
      this.pushResidentEvent(r, `带着 $${Math.round(startWealth)} 积蓄入住「${BUILDING_DEFS[home.defId].name}」`, 'move');
      this.pushCityEvent(`新居民「${r.name}」入住「${BUILDING_DEFS[home.defId].name}」`, 'good');
      appendBuildingHistory(this.state, home, {
        kind: 'move_in',
        summary: `「${r.name}」携积蓄 $${Math.round(startWealth)} 入住此宅`,
        actorName: r.name,
      });
    }
    return r;
  }

  private removeResident(residentId: number, reason: string, inheritToFamily: boolean): void {
    const idx = this.state.residents.findIndex((r) => r.id === residentId);
    if (idx < 0) return;
    const r = this.state.residents[idx]!;
    const home = this.getBuildingById(r.homeBuildingId);
    if (home) {
      home.residentIds = home.residentIds.filter((id) => id !== r.id);
      const famLeft = home.residentIds.some((id) => this.getResidentById(id)?.familyId === r.familyId);
      appendBuildingHistory(this.state, home, {
        kind: inheritToFamily ? 'passing' : 'move_out',
        summary: `「${r.name}」${reason}`,
        actorName: r.name,
      });
      if (!famLeft) {
        recordFormerFamily(
          home,
          r.familyId,
          formatFamilyLabel(r),
          this.getResidentMovedInDay(r, home),
          this.state.day,
          reason,
        );
      }
      this.releaseVacatedLeaseIfNeeded(home, r.id);
    }
    if (r.workplaceId !== null) {
      const work = this.getBuildingById(r.workplaceId);
      if (work) work.workerIds = work.workerIds.filter((id) => id !== r.id);
    }

    // Exact cash-conserving inheritance or emigration!
    let inherited = false;
    if (inheritToFamily && r.wealth > 0) {
      const heirs: Resident[] = [];
      if (r.spouseId !== null) {
        const sp = this.getResidentById(r.spouseId);
        if (sp) heirs.push(sp);
      }
      if (heirs.length === 0) {
        for (const cid of r.childrenIds) {
          const ch = this.getResidentById(cid);
          if (ch) heirs.push(ch);
        }
      }
      if (heirs.length > 0) {
        const share = round2(r.wealth / heirs.length);
        let assigned = 0;
        heirs.forEach((h, i) => {
          const amt = i === heirs.length - 1 ? round2(r.wealth - assigned) : share;
          h.wealth = round2(h.wealth + amt);
          assigned = round2(assigned + amt);
          this.pushResidentEvent(h, `继承了亲人「${r.name}」的遗产 $${Math.round(amt)}`, 'family');
        });
        inherited = true;
      }
    }
    if (!inherited) {
      this.state.totals.residentDepartures = round2(this.state.totals.residentDepartures + r.wealth);
    }

    // Immediate family/friend business succession when a shop owner passes away!
    for (const b of this.state.buildings) {
      if (b.ownerResidentId === r.id) {
        const heir = inheritToFamily
          ? pickFamilyHeir(b, r, this.state.residents.filter((x) => x.id !== r.id), this.state.buildings)
          : null;
        if (heir) {
          const invest = computeResidentInvestment(heir, b, true);
          if (invest > 0) {
            heir.wealth = round2(heir.wealth - invest);
            this.noteInvestment(b, heir.name + '从积蓄中', invest);
            b.businessFund = round2(b.businessFund + invest);
            b.ownerInvestedCapital = round2((b.ownerInvestedCapital ?? 0) + invest);
          }
          b.ownerResidentId = heir.id;
          b.successionCount = (b.successionCount ?? 0) + 1;
          b.entrepreneurSinceDay = this.state.day;
          if (b.businessStatus === 'suspended' && b.businessFund >= BUILDING_DEFS[b.defId].wagePerDay) {
            b.businessStatus = 'no_staff';
            b.daysUnprofitable = 0;
            b.suspendedDays = 0;
          }
          this.pushResidentEvent(
            heir,
            `接手亲友「${r.name}」的「${getShopDisplayLabel(b)}」${invest > 0 ? `并注资 $${Math.round(invest)}` : ''}`,
            'family',
          );
          this.pushCityEvent(
            `家族传承：「${heir.name}」接手了「${getShopDisplayLabel(b)}」${invest > 0 ? `（投入个人积蓄 $${Math.round(invest)}）` : ''}`,
            'good',
          );
          appendBuildingHistory(this.state, b, {
            kind: 'shop_inherit',
            summary: `「${heir.name}」接手「${r.name}」留下的「${getShopDisplayLabel(b)}」`,
            actorName: heir.name,
            cost: invest > 0 ? invest : undefined,
          });
          appendCityChronicle(this.state, {
            category: 'shop',
            title: `家族继承老店：${getShopDisplayLabel(b)}`,
            detail: `「${heir.name}」继承了亲人「${r.name}」的店铺${invest > 0 ? `并投入积蓄 $${Math.round(invest)}` : ''}`,
            buildingId: b.id,
            familyId: heir.familyId,
            residentId: heir.id,
          });
        } else {
          b.ownerResidentId = null;
          this.pushCityEvent(`「${getShopDisplayLabel(b)}」原店主离开，铺位已开放招募新经营者`, 'warn');
        }
        b.statusReason = buildShopStatusReason(b);
      }
    }

    for (const other of this.state.residents) {
      if (other.id !== r.id) {
        if (other.spouseId === r.id) other.spouseId = null;
        if (other.relationships[r.id] !== undefined) delete other.relationships[r.id];
        if (other.relationshipTypes[r.id] !== undefined) delete other.relationshipTypes[r.id];
        other.childrenIds = other.childrenIds.filter((id) => id !== r.id);
      }
    }
    this.state.residents.splice(idx, 1);
    this.pushCityEvent(`居民「${r.name}」${reason}`, inherited ? 'info' : 'warn');
  }

  private assignPathToBuilding(r: Resident | Traveler, target: BuildingInstance): boolean {
    const curCell = worldToGrid(r.x, r.z);
    const key = cellKey(curCell.x, curCell.z);
    const originId = this.cellToBuildingId.get(key) ?? r.targetBuildingId;
    const origin = originId === null ? null : this.getBuildingById(originId);
    r.targetBuildingId = target.id;
    const startRoad = this.roadSet.has(key) ? curCell : (origin?.accessCell ?? curCell);
    const goalRoad = target.accessCell;
    const [tx, tz] = this.getBuildingWorldCenter(target);

    const pts: Array<{ x: number; z: number }> = [];
    if ((origin !== target || this.roadSet.has(key)) && goalRoad && this.roadSet.has(cellKey(startRoad.x, startRoad.z))) {
      const cellPath = this.pathCache.findPath(this.roadSet, startRoad, goalRoad);
      if (!cellPath && 'stage' in r) return false;
      if (cellPath && cellPath.length > 0) {
        // Keep to the departure side of the street. Intersect the two
        // offset sidewalks at bends instead of cutting through the road.
        const first = cellPath[0]!;
        const next = cellPath[1] ?? first;
        const [fx, fz] = gridToWorldCenter(first.x, first.z);
        const side = Math.sign((r.z - fz) * (next.x - first.x) - (r.x - fx) * (next.z - first.z)) || 1;
        const offset = side * (3 + (r.id % 4) * 0.04);
        for (let i = 0; i < cellPath.length; i++) {
          const cp = cellPath[i]!;
          const prev = cellPath[i - 1] ?? cp;
          const after = cellPath[i + 1] ?? cp;
          const [wx, wz] = gridToWorldCenter(cp.x, cp.z);
          pts.push({
            x: wx - Math.sign(after.z - prev.z) * offset,
            z: wz + Math.sign(after.x - prev.x) * offset,
          });
        }
      }
    }
    if (origin?.defId === 'shop_cafe') {
      const seat = r.shopSeat === undefined ? undefined : shopSeats(origin)[r.shopSeat];
      const aisle = seat && seat.z > 0 ? 4 : 0.6;
      pts.unshift(cafePoint(origin,0,aisle), ...cafeApproach(origin,pts[0]).reverse());
      if (seat) pts.unshift(cafePoint(origin,seat.x,aisle));
      else if (origin.workerIds.includes(r.id) && r.shopSeat === undefined) {
        pts.unshift(cafePoint(origin,2.85,-2.7),cafePoint(origin,2.85,0.5));
      }
    }
    r.shopSeat = undefined;
    if (target.defId === 'shop_cafe') {
      pts.push(...cafeApproach(target,pts.at(-1)), cafePoint(target,0,0.5));
      if (r.activity === 'commuting_work') {
        const station = target.workerIds.indexOf(r.id);
        pts.push(cafePoint(target,2.85,0.5),cafePoint(target,2.85,-2.7),
          cafePoint(target,(station - 1.5) * 0.92,-2.7));
      } else pts.push(cafePoint(target,(r.id % 5 - 2) * 0.63,-0.95));
    } else pts.push({ x: tx + ((r.id % 3) - 1) * 1.4, z: tz + (((r.id >> 1) % 3) - 1) * 1.2 });
    r.path = pts;
    r.pathIndex = 0;
    return true;
  }

  private advanceResidentMovement(r: Resident | Traveler, dtHours: number): void {
    if (r.pathIndex >= r.path.length) return;
    const speedMult = this.computeTransitMultiplier(r.x, r.z);
    let remaining = r.moveSpeed * speedMult * dtHours;
    while (remaining > 0 && r.pathIndex < r.path.length) {
      const wp = r.path[r.pathIndex]!;
      const dx = wp.x - r.x;
      const dz = wp.z - r.z;
      const d = Math.hypot(dx, dz);
      if (d <= remaining) {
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
  }

  get currentHour(): number {
    return this.state.hour + (this.state.pendingHours ?? 0);
  }

  // Travel follows elapsed time. Decisions, payroll and RNG keep their fixed cadence.
  advanceHours(totalHours: number): void {
    const step = ECONOMY_CONFIG.simStepHours;
    let left = totalHours;
    while (left > 1e-12) {
      const pending = this.state.pendingHours ?? 0;
      const dt = Math.min(step - pending, left);
      for (const r of this.state.residents) {
        if (r.activity.startsWith('commuting_') || r.activity === 'shopping') this.advanceResidentMovement(r, dt);
      }
      for (const t of this.state.travelers ?? []) this.advanceResidentMovement(t, dt);
      left -= dt;
      this.state.pendingHours = pending + dt;
      if (this.state.pendingHours >= step - 1e-12) {
        this.state.pendingHours = 0;
        this.tickEconomy(step);
      }
    }
  }

  private canVisit(b: BuildingInstance, budget: number) {
    const price = BUILDING_DEFS[b.defId].itemPrice;
    return b.roadConnected && b.accessCell && (!price || (budget >= price && b.workerIds.length &&
      b.businessStatus !== 'suspended' && b.todayCustomers < this.shopLimit(b) && this.freeSeat(b) >= 0));
  }

  private settlementHome(t: Traveler) {
    if (this.state.residents.length >= ECONOMY_CONFIG.maxResidentsPhase1) return null;
    // A new tenant must have at least three days of rent in hand.
    return this.findFreeHome(-1, true) ?? this.state.buildings.find(b =>
      b.property?.mode === 'rent' && !b.residentIds.length && b.roadConnected &&
      getEffectiveHousingCap(b) > 0 && b.property.askingRentDaily * 3 <= t.budget);
  }

  decideStay(id: number, accept: boolean): CommandResult {
    const t = this.state.travelers?.find(g => g.id === id);
    if (!t?.application || t.stage !== 'resting' || t.checkoutAt <= this.state.totalHours)
      return { ok: false, code: 'expired', message: '这份申请已失效' };
    if (!accept) {
      delete t.application;
      t.checkoutAt = this.state.totalHours;
      t.stayDaysLeft = 0;
      t.nextActionAt = 0;
      return { ok: true, code: 'declined', message: `已婉拒${t.name}的申请` };
    }
    const home = this.settlementHome(t);
    if (!home) return { ok: false, code: 'no_home', message: '暂无合适的长住房，申请仍保留' };
    const resident = this.spawnResident(home, undefined, t);
    resident.settlement = { expectations: [...t.expectations], vocation: t.vocation, hours: 0 };
    resident.x = t.x;
    resident.z = t.z;
    resident.targetBuildingId = t.lodgingId;
    resident.activity = 'commuting_home';
    this.assignPathToBuilding(resident, home);
    const p = home.property;
    if (p?.mode === 'rent') {
      p.tenantResidentId = resident.id;
      p.tenantFamilyId = resident.familyId;
      p.tenantSinceDay = this.state.day;
      p.leaseRentDaily = p.askingRentDaily;
      p.unpaidRentDays = 0;
      p.lastDecisionNote = `${t.name}签下长租，每天 $${p.askingRentDaily}`;
    }
    this.state.travelers = this.state.travelers!.filter(g => g.id !== id);
    return { ok: true, code: 'settled', message: `${t.name}在${BUILDING_DEFS[home.defId].name}安了家` };
  }

  private tickTravelers() {
    const s = this.state;
    const now = s.totalHours;
    const entry = MAP_CONFIG.externalEntryCell;
    const guests = s.travelers ?? [];
    s.travelers = guests.filter(t => {
      if (t.stage === 'leaving') return t.pathIndex < t.path.length;
      const home = this.getBuildingById(t.lodgingId);
      const room = home && lodging(home);
      if (!room || !home) return false;
      if (!home.roadConnected || !home.accessCell) {
        if (t.checkoutAt) this.pushCityEvent(`${t.name} 因住处断路提前结束了行程`, 'warn');
        return false;
      }
      const target = t.targetBuildingId === null ? null : this.getBuildingById(t.targetBuildingId);
      const returnHome = () => {
        delete t.festivalTripId;
        t.stage = 'returning';
        t.activity = 'commuting_home';
        return this.assignPathToBuilding(t, home);
      };
      if (!target?.roadConnected || !target.accessCell) return returnHome();
      if (t.checkoutAt) t.stayDaysLeft = Math.max(0, Math.ceil((t.checkoutAt - now) / 24));
      if (t.pathIndex < t.path.length || now < t.nextActionAt) return true;
      if (t.stage === 'visiting') return returnHome();
      if (t.stage === 'outbound') {
        const fest = s.activeFestival;
        if (!t.stayDaysLeft) return returnHome();
        if (t.festivalTripId !== undefined) {
          const trip = t.festivalTripId;
          delete t.festivalTripId;
          if (!fest || fest.id !== trip || target.id !== fest.venueBuildingId) return returnHome();
        }
        if (fest && fest.venueBuildingId === target.id && !fest.travelerIds?.includes(t.id)) {
          const price = FESTIVAL_DEFS[fest.kind].tourismPerAttendee;
          if (t.budget >= price) {
            this.chargeTraveler(t, price);
            s.treasury = round2(s.treasury + price);
            fest.tourismCollected += price;
            (fest.travelerIds ??= []).push(t.id);
            this.pushCityEvent(`${t.name}在${fest.name}花了 $${price}`, 'good');
          }
        }
        if (!t.expectations.includes(target.defId) || t.visited.includes(target.defId)) {
          t.activity = 'leisure';
          t.stage = 'visiting';
          t.nextActionAt = now + 2;
          return true;
        }
        if (!this.canVisit(target, t.budget)) return returnHome();
        const price = BUILDING_DEFS[target.defId].itemPrice;
        if (price) {
          this.chargeTraveler(t, price);
          s.today.visitorRetail = round2((s.today.visitorRetail ?? 0) + price);
          this.recordSale(target, t.name);
          this.takeShopSeat(t, target);
        }
        t.activity = price ? 'shopping' : 'leisure';
        t.stage = 'visiting';
        t.visited.push(target.defId);
        t.satisfaction = Math.min(100, t.satisfaction + 24 +
          (destinationMatchesPersonality(t.personality, target.defId) ? 6 : 0));
        t.nextActionAt = now + 2;
        return true;
      }
      if (t.stage === 'arriving') {
        const fee = room.rate * t.stayDaysLeft;
        if (fee > t.budget) return false;
        this.chargeTraveler(t, fee);
        s.treasury = round2(s.treasury + fee);
        home.todayRevenue += fee;
        t.checkoutAt = now + 24 * t.stayDaysLeft;
      }
      if (t.stage !== 'resting') {
        t.stage = 'resting';
        t.activity = 'home_rest';
        t.nextActionAt = now + 1;
        return true;
      }
      if (t.stayDaysLeft && !t.application && t.satisfaction >= 58 &&
          t.expectations.length && t.expectations.every(goal => t.visited.includes(goal))) {
        t.application = { renewals: 0, persistent: t.satisfaction >= 92 };
        this.pushCityEvent(`${t.name}想留下来，请到${BUILDING_DEFS[home.defId].name}查看长居申请`, 'good');
      }
      if (t.application && t.stayDaysLeft) return true;
      if (!t.stayDaysLeft) {
        const a = t.application;
        if (a && a.renewals < (a.persistent ? 3 : 1) && t.budget >= room.rate) {
          this.chargeTraveler(t, room.rate);
          s.treasury = round2(s.treasury + room.rate);
          home.todayRevenue += room.rate;
          a.renewals++;
          t.checkoutAt = now + 24;
          t.stayDaysLeft = 1;
          this.pushCityEvent(`${t.name}又续住了一晚，还在等长居答复`, 'warn');
          return true;
        }
        if (a) this.pushCityEvent(`${t.name}没等到答复，退房离开了`, 'warn');
        delete t.application;
        const route = this.pathCache.findPath(this.roadSet, home.accessCell, entry);
        if (!route) return false;
        t.stage = 'leaving';
        t.activity = 'commuting_leisure';
        t.targetBuildingId = null;
        t.pathIndex = 0;
        t.path = route.map(cell => {
          const [x, z] = gridToWorldCenter(cell.x, cell.z);
          return { x, z };
        });
        return true;
      }
      if (s.hour >= 8 && s.hour < 19) {
        const fest = s.activeFestival;
        if (fest && !fest.travelerIds?.includes(t.id) && t.budget >= FESTIVAL_DEFS[fest.kind].tourismPerAttendee) {
          const venue = this.getBuildingById(fest.venueBuildingId);
          if (venue?.roadConnected && this.assignPathToBuilding(t, venue)) {
            t.festivalTripId = fest.id;
            t.stage = 'outbound';
            t.activity = 'commuting_leisure';
            return true;
          }
        }
        for (const goal of t.expectations) {
          if (t.visited.includes(goal)) continue;
          const place = s.buildings.find(b => b.defId === goal && this.canVisit(b, t.budget));
          if (!place) continue;
          t.stage = 'outbound';
          t.activity = 'commuting_leisure';
          return this.assignPathToBuilding(t, place);
        }
      }
      return true;
    });

    if (now < (s.nextArrivalAt ?? 0) || s.hour < 8 || s.hour >= 17) return;
    const activeGuests = s.travelers;
    const vacancies = s.buildings.filter(b => {
      const room = lodging(b);
      return room && !b.bookingsPaused && b.roadConnected && b.accessCell &&
        activeGuests.filter(t => t.lodgingId === b.id && t.stage !== 'leaving').length < room.beds;
    });
    if (!vacancies.length) return;
    const available = new Set(s.buildings.filter(b => this.canVisit(b, Infinity)).map(b => b.defId));
    const id = s.nextTravelerId ?? 1000000;
    for (let i = 0; i < vacancies.length; i++) {
      const home = vacancies[(id + i) % vacancies.length]!;
      const t = planTrip(home, available, id, s.rng.seed ^ Math.imul(id, 2654435761), gridToWorldCenter(entry.x, entry.z));
      if (!t || !this.assignPathToBuilding(t, home)) continue;
      s.travelers.push(t);
      s.nextTravelerId = id + 1;
      s.nextArrivalAt = now + 3;
      break;
    }
  }

  private chargeTraveler(t: Traveler, amount: number) {
    t.budget = round2(t.budget - amount);
    const s = this.state;
    s.totals.tourism = round2(s.totals.tourism + amount);
    s.today.tourism = round2(s.today.tourism + amount);
  }

  private tickEconomy(dtHours: number): void {
    const prevHour = this.state.hour;
    this.state.hour += dtHours;
    this.state.totalHours += dtHours;

    this.tickArrivals(dtHours);
    this.tickJobMatching();
    this.tickResidents(dtHours);
    this.tickTravelers();

    if (prevHour < ECONOMY_CONFIG.payrollHour && this.state.hour >= ECONOMY_CONFIG.payrollHour) {
      this.runDailyPayroll();
    }
    if ((prevHour < 10 && this.state.hour >= 10) || (prevHour < 16 && this.state.hour >= 16)) {
      this.tickPropertyMarket();
    }

    if (this.state.hour >= ECONOMY_CONFIG.dayHours) {
      this.state.hour -= ECONOMY_CONFIG.dayHours;
      this.runEndOfDaySettlement();
      this.runDailyLifeAndEvolution();
      this.state.day++;
      this.runSeasonalFestivalTick();
    }

    this.evaluateMilestones();
  }

  private checkSettlement(r: Resident, dt: number) {
    const stay = r.settlement!;
    const missing = stay.expectations.find(id => !this.state.buildings.some(b =>
      b.defId === id && b.roadConnected && b.businessStatus !== 'suspended'));
    const reason = missing ? `去不了${BUILDING_DEFS[missing].name}`
      : r.workplaceId === null && r.lifeStage !== 'senior' ? '一直没找到工作'
      : r.happiness < 35 ? '过得不开心' : undefined;
    if (stay.concern !== reason) {
      stay.hours = 0;
      stay.concern = reason;
    }
    if (!reason) return;
    const before = stay.hours;
    stay.hours += dt;
    if (before < 24 && stay.hours >= 24) {
      const note = `${r.name}${reason}，再过两天还没好转就要搬走了`;
      this.pushResidentEvent(r, note, 'move');
      this.pushCityEvent(note, 'warn');
    }
    if (stay.hours >= 72) this.removeResident(r.id, `因${reason}，搬回了家乡`, false);
  }

  private tickArrivals(dtHours: number): void {
    this.arrivalCooldownHours -= dtHours;
    this.state.arrivalCooldownHours = this.arrivalCooldownHours;
    if (this.arrivalCooldownHours > 0) return;
    if (this.state.residents.length >= ECONOMY_CONFIG.maxResidentsPhase1) {
      this.arrivalCooldownHours = 4;
      this.state.arrivalCooldownHours = 4;
      return;
    }

    const freeHome = this.findFreeHome(-1, true);
    const pending = this.state.travelers?.filter(t => t.application) ?? [];
    if (pending.length) {
      const vacancies = this.state.buildings.reduce((n, b) =>
        b.roadConnected && (b.property?.mode ?? 'public') === 'public'
          ? n + Math.max(0, getEffectiveHousingCap(b) - b.residentIds.length) : n, 0);
      if (vacancies <= pending.length && pending.some(t => this.settlementHome(t))) return;
    }
    if (!freeHome) {
      // Check if there is a vacant rent listing that an arriving resident can genuinely afford
      const rentHome = this.findAffordableRentalForArrival();
      if (!rentHome) {
        this.arrivalCooldownHours = 1.5;
        this.state.arrivalCooldownHours = 1.5;
        return;
      }
      const openJobsR = this.getOpenJobSlotCount();
      const newbie = this.spawnResident(rentHome.building);
      const rp = this.ensurePropertyState(rentHome.building);
      rp.tenantResidentId = newbie.id;
      rp.tenantFamilyId = newbie.familyId;
      rp.tenantSinceDay = this.state.day;
      rp.leaseRentDaily = rp.askingRentDaily;
      rp.unpaidRentDays = 0;
      rp.lastDecisionNote = `新住户「${newbie.name}」认可租金 $${rp.askingRentDaily}/日（可承受 $${Math.round(rentHome.budget)}/日），已签约入住`;
      this.pushResidentEvent(newbie, `以 $${rp.askingRentDaily}/日 承租「${BUILDING_DEFS[rentHome.building.defId].name}」`, 'move');
      this.arrivalCooldownHours =
        openJobsR > 0 ? randRange(this.state.rng, 1.4, 2.5) : randRange(this.state.rng, 3.0, 5.0);
      this.state.arrivalCooldownHours = this.arrivalCooldownHours;
      return;
    }

    const openJobs = this.getOpenJobSlotCount();
    const envBonus = this.computeEnvironmentBonus(freeHome);
    const avgHappy =
      this.state.residents.length > 0
        ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / this.state.residents.length
        : 65;

    const unemployed = this.state.residents.filter((r) => r.lifeStage !== 'child' && r.workplaceId === null).length;
    if (this.state.residents.length >= 6 && openJobs === 0 && unemployed >= 4 && envBonus < 10) {
      this.arrivalCooldownHours = 4.0;
      this.state.arrivalCooldownHours = 4.0;
      return;
    }
    if (this.state.residents.length >= 4 && avgHappy < 36) {
      this.arrivalCooldownHours = 4.5;
      this.state.arrivalCooldownHours = 4.5;
      return;
    }

    this.spawnResident(freeHome);
    this.arrivalCooldownHours =
      openJobs > 0
        ? randRange(this.state.rng, 1.2, 2.3)
        : this.state.residents.length < 6
          ? randRange(this.state.rng, 2.3, 3.6)
          : randRange(this.state.rng, 5.2, 7.8);
    this.state.arrivalCooldownHours = this.arrivalCooldownHours;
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
    const unemployed = this.state.residents.filter(
      (r) => r.workplaceId === null && r.lifeStage !== 'child' && r.age < 72,
    );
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
        const eduFit = wp.defId === 'work_tech' && r.education !== 'basic' ? 14 : 0;
        const score = wd.wagePerDay * pers.workWeight + eduFit - distCells * 0.9;
        if (score > bestScore) {
          bestScore = score;
          best = wp;
        }
      }
      if (best) {
        best.workerIds.push(r.id);
        r.workplaceId = best.id;
        r.jobLevel = r.education === 'graduate' ? 3 : r.education === 'college' ? 2 : 1;
        r.income = round2(BUILDING_DEFS[best.defId].wagePerDay * jobLevelWageMult(r.jobLevel));
        this.updateBuildingBusinessStatus(best);
        this.pushResidentEvent(
          r,
          `入职「${BUILDING_DEFS[best.defId].name}」（Lv.${r.jobLevel}，日薪 $${Math.round(r.income)}）`,
          'job',
        );
      }
    }
  }

  private tickResidents(dtHours: number): void {
    const h = this.state.hour;
    const isWorkWindow = h >= ECONOMY_CONFIG.workStartHour && h < ECONOMY_CONFIG.workEndHour;
    const specMods = computeSpecialtyModifiers(this.state.activeSpecialties);
    const seasonHealthBonus = SEASON_DEFS[getSeasonForDay(this.state.day).season].healthRegenBonus;
    const eduPolicyMult = (this.hasPolicy('edu_grant') ? 1.6 : 1.0) * specMods.educationMultiplier;
    const greenHealthMult = (this.hasPolicy('green_incentive') ? 1.4 : 1.0) * specMods.healthRegenMultiplier * (1 + seasonHealthBonus);

    for (const r of [...this.state.residents]) {
      const isResting = r.activity === 'home_rest';
      const isWorking = r.activity === 'working';
      r.needs.energy = clamp(r.needs.energy + (isResting ? 11.5 : -2.35) * dtHours, 0, 100);
      r.needs.hunger = clamp(r.needs.hunger - (isWorking ? 2.1 : 1.55) * dtHours, 0, 100);
      r.needs.social = clamp(r.needs.social - 1.95 * dtHours, 0, 100);
      r.needs.fun = clamp(r.needs.fun - 2.05 * dtHours, 0, 100);

      // Gentle health evolution (keeps young/adult residents healthy; seniors naturally age toward peaceful passing)
      const ageWear = r.age >= 70 ? 0.55 : r.age >= 55 ? 0.22 : 0.03;
      const hungerWear = r.needs.hunger < 18 ? 0.45 : 0;
      r.health = clamp(r.health - (ageWear + hungerWear) * dtHours * 0.45, 0, 100);

      if (r.activity === 'commuting_work') {
        if (r.pathIndex >= r.path.length) {
          r.activity = 'working';
          r.activityTimerHours = 1;
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'working') {
        const wp = r.workplaceId !== null ? this.getBuildingById(r.workplaceId) : null;
        if (!wp || !wp.roadConnected || wp.businessStatus === 'suspended' || !isWorkWindow) {
          this.headHome(r);
        } else {
          r.workHoursToday += dtHours;
          const wd = BUILDING_DEFS[wp.defId];
          if (wd.exportRevenuePerWorkerHour > 0) {
            const mult = jobLevelWageMult(r.jobLevel);
            const earned = round2(wd.exportRevenuePerWorkerHour * mult * dtHours);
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
        if (r.pathIndex >= r.path.length) this.completeShopVisit(r);
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'shopping') {
        r.activityTimerHours -= dtHours;
        const venue = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
        if (venue) {
          const vd = BUILDING_DEFS[venue.defId];
          if (vd.educationBonus > 0) {
            this.gainEducation(r, vd.educationBonus * 0.28 * eduPolicyMult * PERSONALITIES[r.personality].eduGainMult * dtHours);
          }
        }
        if (r.activityTimerHours <= 0) this.chooseNextActivity(r, isWorkWindow);
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'commuting_leisure') {
        if (r.pathIndex >= r.path.length) {
          r.activity = 'leisure';
          r.activityTimerHours = randRange(this.state.rng, 1.3, 2.4);
          this.trySocializeAtBuilding(r);
          const venue = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
          if (venue?.defId === 'landmark_cathedral') {
            this.pushResidentEvent(r, '步入「圣光大教堂」静坐祈福，心境安宁', 'civic');
          }
          // Real attendance at active seasonal public festival (`02-10`)
          if (this.state.activeFestival && venue && venue.id === this.state.activeFestival.venueBuildingId) {
            const visit = recordResidentFestivalVisit(this.state, r, this.state.activeFestival);
            if (visit.firstTime) {
              const spendNote = visit.spend > 0 ? `，消费 $${Math.round(visit.spend)}` : '';
              this.pushResidentEvent(r, `参加「${this.state.activeFestival.name}」${spendNote}，满载欢笑`, 'civic');
            }
          }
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
          if (vd.healthBonus > 0) {
            r.health = clamp(r.health + vd.healthBonus * 0.26 * greenHealthMult * dtHours, 0, 100);
          }
          if (vd.educationBonus > 0) {
            this.gainEducation(r, vd.educationBonus * 0.34 * eduPolicyMult * PERSONALITIES[r.personality].eduGainMult * dtHours);
          }
        }
        if (r.activityTimerHours <= 0 || (isWorkWindow && r.workplaceId !== null)) {
          this.chooseNextActivity(r, isWorkWindow);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      if (r.activity === 'commuting_home') {
        if (r.pathIndex >= r.path.length) {
          r.activity = 'home_rest';
          r.activityTimerHours = randRange(this.state.rng, 0.8, 1.8);
        }
        this.updateResidentHappiness(r, dtHours);
        continue;
      }

      r.activityTimerHours -= dtHours;
      if (r.activityTimerHours <= 0 || isWorkWindow) this.chooseNextActivity(r, isWorkWindow);

      if (r.wealth >= ECONOMY_CONFIG.upgradeWealthThreshold && nextRandom(this.state.rng) < 0.04 * dtHours) {
        this.tryHousingUpgrade(r);
      }

      this.updateResidentHappiness(r, dtHours);
    }

    for (const r of [...this.state.residents]) {
      if (r.health <= 0) {
        this.removeResident(r.id, '因健康状况恶化安详离世', true);
      } else if (r.settlement) {
        this.checkSettlement(r, dtHours);
      } else if (r.unhappyHours >= ECONOMY_CONFIG.emigrationUnhappyHours && r.lifeStage !== 'child') {
        this.removeResident(r.id, '因长期生活困窘或幸福度过低而迁出城市', false);
      }
    }
  }

  private gainEducation(r: Resident, delta: number): void {
    if (r.education === 'graduate') return;
    r.educationProgress += delta;
    if (r.educationProgress >= 100) {
      r.educationProgress = 0;
      const next: EducationLevel = r.education === 'basic' ? 'college' : 'graduate';
      r.education = next;
      const newLevel: 1 | 2 | 3 = next === 'graduate' ? 3 : 2;
      if (r.jobLevel < newLevel) {
        r.jobLevel = newLevel;
        if (r.workplaceId !== null) {
          const wp = this.getBuildingById(r.workplaceId);
          if (wp) r.income = round2(BUILDING_DEFS[wp.defId].wagePerDay * jobLevelWageMult(r.jobLevel));
        }
      }
      r.aspiration = deriveAspiration(r.personality, r.lifeStage, r.spouseId !== null, r.education);
      this.pushResidentEvent(
        r,
        next === 'college' ? '完成高等教育进修，职级与薪资获得提升' : '成长为研究学者，晋升至高阶岗位',
        'edu',
      );
      this.pushCityEvent(`居民「${r.name}」完成了${next === 'college' ? '高等教育' : '研究进修'}！`, 'good');
    }
  }

  private chooseNextActivity(r: Resident, isWorkWindow: boolean): void {
    const pers = PERSONALITIES[r.personality];

    // Urgent hospital visit if health low!
    if (r.health < 52) {
      const clinic = this.state.buildings.find((b) => b.defId === 'civic_hospital' && b.roadConnected);
      if (clinic) {
        r.activity = 'commuting_leisure';
        this.assignPathToBuilding(r, clinic);
        return;
      }
    }

    if (isWorkWindow && r.workplaceId !== null) {
      const wp = this.getBuildingById(r.workplaceId);
      if (wp && wp.roadConnected && wp.businessStatus !== 'suspended') {
        r.activity = 'commuting_work';
        this.assignPathToBuilding(r, wp);
        return;
      }
    }

    // Children prioritize school during daytime
    if (isWorkWindow && r.lifeStage === 'child') {
      const school = this.state.buildings.find((b) => b.defId === 'civic_school' && b.roadConnected);
      if (school) {
        r.activity = 'commuting_leisure';
        this.assignPathToBuilding(r, school);
        return;
      }
    }

    const shopChoice = this.chooseBestShop(r);
    const shopUrgency =
      shopChoice && r.wealth >= BUILDING_DEFS[shopChoice.defId].itemPrice * pers.spendThrift
        ? (100 - r.needs.hunger) * 1.15 + (100 - r.needs.fun) * (BUILDING_DEFS[shopChoice.defId].funRestore * 0.025) * pers.funWeight
        : -999;

    // Prefer live seasonal public festival as the resident's leisure choice without starving urgent shopping!
    if (this.state.activeFestival) {
      const festVenue = this.getBuildingById(this.state.activeFestival.venueBuildingId);
      const alreadyVisited = this.state.activeFestival.attendeeIds.includes(r.id);
      if (
        festVenue &&
        !alreadyVisited &&
        r.needs.hunger > 35 &&
        shopUrgency < 70 &&
        (!isWorkWindow || r.lifeStage === 'senior' || nextRandom(this.state.rng) < 0.25)
      ) {
        r.activity = 'commuting_leisure';
        this.assignPathToBuilding(r, festVenue);
        return;
      }
    }

    const civicChoice = this.chooseBestCivicVenue(r);
    const civicUrgency = civicChoice
      ? ((100 - r.needs.social) * pers.socialWeight + (100 - r.needs.fun) * pers.funWeight + (r.personality === 'scholar' ? 24 : 0)) * 0.65
      : -999;

    const restUrgency = (100 - r.needs.energy) * 1.05 + (isWorkWindow ? 5 : 22);

    if (shopChoice && shopUrgency >= civicUrgency && shopUrgency >= restUrgency && shopUrgency > 32) {
      r.activity = 'commuting_shop';
      this.assignPathToBuilding(r, shopChoice);
      return;
    }

    if (civicChoice && civicUrgency >= restUrgency && civicUrgency > 32) {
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
        b.todayCustomers < this.shopLimit(b) &&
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
      const eduBoost = r.personality === 'scholar' && sd.educationBonus > 0 ? 18 : 0;
      const hoursAff = s.commercialDesign
        ? getCommercialHoursAffinity(s.commercialDesign.openHoursMode, this.currentHour)
        : 1.0;
      const seatingBoost = s.commercialDesign ? Math.max(0, s.commercialDesign.outdoorSeats - 2) * 1.4 : 0;
      const value =
        (sd.hungerRestore * (1 - r.needs.hunger / 100) +
          sd.funRestore * (1 - r.needs.fun / 100) +
          eduBoost +
          seatingBoost) *
          hoursAff -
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
    const venues = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].category === 'civic' && b.roadConnected,
    );
    if (venues.length === 0) return null;

    let best: BuildingInstance | null = null;
    let bestScore = -Infinity;
    for (const v of venues) {
      const vd = BUILDING_DEFS[v.defId];
      const [vx, vz] = this.getBuildingWorldCenter(v);
      const dist = cellDist(r.x, r.z, vx, vz) / MAP_CONFIG.cellSize;
      const eduW = r.personality === 'scholar' || r.education === 'basic' ? vd.educationBonus * 1.1 : 0;
      const cathW = v.defId === 'landmark_cathedral' ? (r.personality === 'romantic' || r.lifeStage === 'senior' ? 36 : 18) : 0;
      const score = vd.funRestore + vd.socialBonus * 0.8 + eduW + cathW - dist * 1.1;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  private headHome(r: Resident): void {
    const home = this.getBuildingById(r.homeBuildingId);
    if (!home) return;
    r.activity = 'commuting_home';
    this.assignPathToBuilding(r, home);
  }

  // A visit ends on load. Only completed payments belong in the save.
  cafeSeat: CafeSeat | null = null;

  private freeSeat(shop: BuildingInstance) {
    const busy = new Set(this.state.residents.filter(r =>
      r.activity === 'shopping' && r.targetBuildingId === shop.id).map(r => r.shopSeat));
    for (const t of this.state.travelers ?? [])
      if (t.activity === 'shopping' && t.targetBuildingId === shop.id) busy.add(t.shopSeat);
    if (this.cafeSeat?.id === shop.id) busy.add(this.cafeSeat.index);
    return shopSeats(shop).findIndex((_,i) => !busy.has(i));
  }

  private shopLimit(shop: BuildingInstance) {
    return getEffectiveCustomerCap(shop) + computeSpecialtyModifiers(this.state.activeSpecialties).shopSeatBonus;
  }

  orderCoffee(cmd: CafeCommand): string {
    if (!cmd) {
      this.cafeSeat = null;
      return '';
    }
    const shop = this.getBuildingById(cmd.id);
    if (!shop || shop.defId !== 'shop_cafe' || !atCounter(cmd.x,cmd.z))
      return '请到柜台前点单';
    if (this.cafeSeat) return '已经点过咖啡了';
    if (!shop.roadConnected || shop.businessStatus === 'suspended' || !shop.workerIds.length)
      return '店里暂时没人接单，稍后再来吧';
    if (shop.todayCustomers >= this.shopLimit(shop)) return '今天的咖啡卖完了，明天再来吧';
    const price = BUILDING_DEFS.shop_cafe.itemPrice;
    if ((this.state.playerCash ?? 0) < price) return '个人账户余额不足，没扣钱';
    const index = this.freeSeat(shop);
    if (index < 0) return '店里和露台都坐满了，等有人离开再来吧';
    this.state.playerCash = round2(this.state.playerCash! - price);
    this.cafeSeat = { id: shop.id, index };
    this.recordSale(shop, '玩家');
    return '';
  }

  private recordSale(shop: BuildingInstance, buyer: string) {
    const sd = BUILDING_DEFS[shop.defId];
    const salesTaxRate = this.hasPolicy('tax_relief') ? 0.07 : ECONOMY_CONFIG.salesTaxRate;
    const price = sd.itemPrice;
    const salesTax = round2(price * salesTaxRate);
    const importCost = round2(price * sd.restockCostRatio);
    const netToShop = round2(price - salesTax - importCost);

    this.state.treasury = round2(this.state.treasury + salesTax);
    this.state.totals.salesTax = round2(this.state.totals.salesTax + salesTax);
    this.state.today.salesTax = round2(this.state.today.salesTax + salesTax);
    this.state.totals.imports = round2(this.state.totals.imports + importCost);

    shop.businessFund = round2(shop.businessFund + netToShop);
    shop.todayRevenue = round2(shop.todayRevenue + netToShop);
    shop.todayImports = round2(shop.todayImports + importCost);
    shop.todayCustomers++;

    shop.receipts = [...(shop.receipts ?? []).slice(-99), {
      day: this.state.day, hour: this.currentHour, buyer, price, tax: salesTax, cost: importCost, net: netToShop,
    }];
  }

  private takeShopSeat(r: Traveler | Resident, shop: BuildingInstance) {
    r.shopSeat = this.freeSeat(shop);
    if (shop.defId === 'shop_cafe' && r.shopSeat >= 0) {
      const seat = shopSeats(shop)[r.shopSeat]!;
      const aisle = seat.z > 0 ? 4 : 0.6;
      r.path = [cafePoint(shop,0,aisle), cafePoint(shop,seat.x,aisle), cafePoint(shop,seat.x,seat.z)];
      r.pathIndex = 0;
    }
  }

  private completeShopVisit(r: Resident): void {
    const shop = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
    if (!shop || !shop.roadConnected || shop.businessStatus === 'suspended' || shop.workerIds.length === 0) {
      this.headHome(r);
      return;
    }
    const sd = BUILDING_DEFS[shop.defId];
    if (r.wealth < sd.itemPrice) {
      this.headHome(r);
      return;
    }

    if (shop.todayCustomers >= this.shopLimit(shop)) {
      this.headHome(r);
      return;
    }
    r.wealth = round2(r.wealth - sd.itemPrice);
    this.recordSale(shop, r.name);
    this.takeShopSeat(r, shop);
    r.needs.hunger = clamp(r.needs.hunger + sd.hungerRestore, 0, 100);
    r.needs.fun = clamp(r.needs.fun + sd.funRestore, 0, 100);
    r.needs.social = clamp(r.needs.social + sd.socialBonus * 0.5, 0, 100);
    r.activity = 'shopping';
    r.activityTimerHours = randRange(this.state.rng, 0.7, 1.3);

    this.pushResidentEvent(r, `前往「${getShopDisplayLabel(shop)}」消费（-$${sd.itemPrice}）`, 'money');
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
    const boost = randInt(this.state.rng, 4, 10) + PERSONALITIES[r.personality].romanceBonus * 0.25;
    const next = Math.min(100, Math.round(prev + boost));
    r.relationships[friend.id] = next;
    friend.relationships[r.id] = Math.min(100, Math.round((friend.relationships[r.id] ?? 0) + boost));
    r.needs.social = clamp(r.needs.social + 16, 0, 100);
    friend.needs.social = clamp(friend.needs.social + 14, 0, 100);

    const v = this.getBuildingById(venueId);
    const vName = v ? BUILDING_DEFS[v.defId].name : '街角';
    if (prev === 0) {
      r.relationshipTypes[friend.id] = 'acquaintance';
      friend.relationshipTypes[r.id] = 'acquaintance';
      this.pushResidentEvent(r, `在「${vName}」结识了「${friend.name}」`, 'social');
      this.pushResidentEvent(friend, `在「${vName}」结识了「${r.name}」`, 'social');
      return;
    }

    // Deepen friendship / romance -> marriage!
    const rType = r.relationshipTypes[friend.id];
    if (rType === 'acquaintance' && next >= 45) {
      r.relationshipTypes[friend.id] = 'friend';
      friend.relationshipTypes[r.id] = 'friend';
      this.pushResidentEvent(r, `与「${friend.name}」成为挚友`, 'social');
      this.pushResidentEvent(friend, `与「${r.name}」成为挚友`, 'social');
    } else if (
      rType === 'friend' &&
      next >= 68 &&
      r.spouseId === null &&
      friend.spouseId === null &&
      r.lifeStage !== 'child' &&
      friend.lifeStage !== 'child' &&
      r.familyId !== friend.familyId
    ) {
      r.relationshipTypes[friend.id] = 'partner';
      friend.relationshipTypes[r.id] = 'partner';
      this.pushResidentEvent(r, `与「${friend.name}」确立恋爱关系`, 'family');
      this.pushResidentEvent(friend, `与「${r.name}」确立恋爱关系`, 'family');
    } else if (
      rType === 'partner' &&
      next >= 84 &&
      r.spouseId === null &&
      friend.spouseId === null
    ) {
      r.spouseId = friend.id;
      friend.spouseId = r.id;
      friend.familyId = r.familyId;
      r.relationshipTypes[friend.id] = 'spouse';
      friend.relationshipTypes[r.id] = 'spouse';
      // Clear any other lingering romantic partner tags so married residents stay faithful in the UI!
      for (const [oidStr, rt] of Object.entries(r.relationshipTypes)) {
        const oid = Number(oidStr);
        if (oid !== friend.id && rt === 'partner') {
          r.relationshipTypes[oid] = 'friend';
          const ex = this.getResidentById(oid);
          if (ex && ex.relationshipTypes[r.id] === 'partner') ex.relationshipTypes[r.id] = 'friend';
        }
      }
      for (const [oidStr, rt] of Object.entries(friend.relationshipTypes)) {
        const oid = Number(oidStr);
        if (oid !== r.id && rt === 'partner') {
          friend.relationshipTypes[oid] = 'friend';
          const ex = this.getResidentById(oid);
          if (ex && ex.relationshipTypes[friend.id] === 'partner') ex.relationshipTypes[friend.id] = 'friend';
        }
      }
      r.aspiration = deriveAspiration(r.personality, r.lifeStage, true, r.education);
      friend.aspiration = deriveAspiration(friend.personality, friend.lifeStage, true, friend.education);
      // Move into better home together if room permits
      const hA = this.getBuildingById(r.homeBuildingId);
      const hB = this.getBuildingById(friend.homeBuildingId);
      if (hA && hB && hA.id !== hB.id && hA.residentIds.length < getEffectiveHousingCap(hA)) {
        this.relocateResidentSingle(friend, hA, '成家迁出');
      }
      this.pushResidentEvent(r, `与「${friend.name}」喜结连理，组建家庭`, 'family');
      this.pushResidentEvent(friend, `与「${r.name}」喜结连理，组建家庭`, 'family');
      this.pushCityEvent(`居民「${r.name}」与「${friend.name}」结成伴侣，开启家庭生活`, 'good');
      if (hA) {
        appendBuildingHistory(this.state, hA, {
          kind: 'marriage',
          summary: `「${r.name}」与「${friend.name}」结成伴侣，在此组建新家庭`,
          actorName: r.name,
        });
      }
      appendCityChronicle(this.state, {
        category: 'family',
        title: `喜结连理：${r.name} & ${friend.name}`,
        detail: `两人在晴岚湾组建家庭${hA ? `，安家于「${BUILDING_DEFS[hA.defId].name} #${hA.id}」` : ''}`,
        buildingId: hA?.id,
        familyId: r.familyId,
        residentId: r.id,
      });
    }
  }

  private tryHousingUpgrade(r: Resident): void {
    const curHome = this.getBuildingById(r.homeBuildingId);
    if (!curHome || r.lifeStage === 'child' || (curHome.property?.mode ?? 'public') !== 'public') return;
    if (this.getCoResidentHousehold(r).length > 1) return;
    const curScore = getEffectiveComfort(curHome) + this.computeEnvironmentBonus(curHome);

    const better = this.state.buildings.find((b) => {
      if (b.id === curHome.id || !b.roadConnected) return false;
      const cap = getEffectiveHousingCap(b);
      if (cap <= 0 || b.residentIds.length >= cap) return false;
      const mode = b.property?.mode ?? 'public';
      if (mode !== 'public') return false;
      return getEffectiveComfort(b) + this.computeEnvironmentBonus(b) >= curScore + 10;
    });
    if (!better) return;

    this.relocateResidentSingle(r, better, '改善住房迁出');
    this.pushResidentEvent(r, `生活改善，搬入「${BUILDING_DEFS[better.defId].name}」`, 'move');
    this.pushCityEvent(`居民「${r.name}」经济改善，迁入「${BUILDING_DEFS[better.defId].name}」`, 'good');
  }

  private updateResidentHappiness(r: Resident, dtHours: number): void {
    const home = this.getBuildingById(r.homeBuildingId);
    const homeComfort = home ? getEffectiveComfort(home) : 40;
    const envBonus = home ? this.computeEnvironmentBonus(home) : 0;
    const needsAvg = (r.needs.energy + r.needs.hunger + r.needs.social + r.needs.fun) * 0.25;
    const jobFactor = r.lifeStage === 'child' ? 8 : r.workplaceId !== null ? 10 : -14;
    const moneyFactor = r.wealth < 25 ? -16 : r.wealth > 300 ? 8 : 2;
    const familyFactor = r.spouseId !== null ? 6 : 0;
    const healthFactor = r.health < 45 ? -16 : r.health > 80 ? 4 : 0;
    const policyBonus = (this.hasPolicy('edu_grant') ? 3 : 0) + (this.hasPolicy('green_incentive') ? 2 : 0);
    const target = clamp(
      needsAvg * 0.50 + homeComfort * 0.20 + envBonus * 0.52 + jobFactor + moneyFactor + familyFactor + healthFactor + policyBonus,
      5,
      100,
    );
    r.happiness += (target - r.happiness) * Math.min(1, dtHours * 0.25);

    if (r.happiness < 35 || (r.wealth < 15 && r.workplaceId === null && r.lifeStage !== 'child')) {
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

      for (const wid of [...b.workerIds]) {
        const r = this.getResidentById(wid);
        if (!r) {
          b.workerIds = b.workerIds.filter((id) => id !== wid);
          continue;
        }
        const shiftFactor = r.workHoursToday >= 1 ? Math.min(1, r.workHoursToday / 7) : b.builtDay === this.state.day ? 0.5 : 0.2;
        const grossWage = round2(def.wagePerDay * jobLevelWageMult(r.jobLevel) * Math.max(0.25, shiftFactor));

        if (b.businessFund >= grossWage) {
          const tax = round2(grossWage * ECONOMY_CONFIG.incomeTaxRate);
          const netWage = round2(grossWage - tax);
          b.businessFund = round2(b.businessFund - grossWage);
          b.todayPayroll = round2(b.todayPayroll + grossWage);
          r.wealth = round2(r.wealth + netWage);
          r.lastWagePaid = netWage;
          r.income = round2(def.wagePerDay * jobLevelWageMult(r.jobLevel));
          r.workHoursToday = 0;

          this.state.treasury = round2(this.state.treasury + tax);
          this.state.totals.incomeTax = round2(this.state.totals.incomeTax + tax);
          this.state.today.incomeTax = round2(this.state.today.incomeTax + tax);
          this.pushResidentEvent(r, `收到「${def.name}」工资 $${Math.round(netWage)}（扣税 $${Math.round(tax)}）`, 'money');
        } else {
          b.workerIds = b.workerIds.filter((id) => id !== r.id);
          r.workplaceId = null;
          r.income = 0;
          r.workHoursToday = 0;
          b.businessStatus = 'suspended';
          this.pushResidentEvent(r, `「${def.name}」资金耗尽停业，被迫离职`, 'warn');
          this.pushCityEvent(`「${def.name}」因资金耗尽暂停营业，等待周边客流恢复后接手重启`, 'warn');
        }
      }

      this.updateBuildingBusinessStatus(b);
    }
  }

  /** Phase 2 & 3 daily evolution: aging, births, peaceful passing, residential upgrades & franchise recovery! */
  private runDailyLifeAndEvolution(): void {
    // 1. Aging
    for (const r of [...this.state.residents]) {
      r.ageDaysAccum += 1;
      if (r.ageDaysAccum >= ECONOMY_CONFIG.daysPerResidentYear) {
        r.ageDaysAccum = 0;
        r.age += 1;
        const nextStage = deriveLifeStage(r.age);
        if (nextStage !== r.lifeStage) {
          r.lifeStage = nextStage;
          r.aspiration = deriveAspiration(r.personality, r.lifeStage, r.spouseId !== null, r.education);
          if (nextStage === 'youth') this.pushResidentEvent(r, '长大成年，开始踏入职场追求理想', 'family');
          if (nextStage === 'senior') this.pushResidentEvent(r, '步入长者阶段，享受安宁退休时光', 'family');
        }
        if (r.age >= 82 && nextRandom(this.state.rng) < 0.35) {
          this.removeResident(r.id, `享年 ${r.age} 岁，安详离世`, true);
        }
      }
    }

    // 2. Family births (married healthy couples with room at home!)
    const seenPairs = new Set<string>();
    for (const r of [...this.state.residents]) {
      if (r.spouseId === null || r.age < 20 || r.age > 48 || r.childrenIds.length >= 2) continue;
      const sp = this.getResidentById(r.spouseId);
      if (!sp || sp.childrenIds.length >= 2) continue;
      const key = r.id < sp.id ? `${r.id}:${sp.id}` : `${sp.id}:${r.id}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);

      const home = this.getBuildingById(r.homeBuildingId);
      if (!home || home.residentIds.length >= getEffectiveHousingCap(home)) continue;
      if (r.health >= 65 && sp.health >= 65 && r.happiness >= 60 && this.state.residents.length < ECONOMY_CONFIG.maxResidentsPhase1) {
        if (nextRandom(this.state.rng) < 0.14) {
          this.spawnResident(home, [r, sp]);
        }
      }
    }

    // 3. Autonomous Residential Upgrading (real wealth + environment driven!)
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.housingCapacity <= 0 || !b.roadConnected || b.level >= 3 || b.residentIds.length === 0) continue;
      const occ = b.residentIds.map((id) => this.getResidentById(id)).filter((x): x is Resident => x !== null);
      if (occ.length === 0) continue;
      const avgWealth = occ.reduce((s, r) => s + r.wealth, 0) / occ.length;
      const env = this.computeEnvironmentBonus(b);
      const targetWealth = ECONOMY_CONFIG.buildingUpgradeAvgWealth * (b.level === 2 ? 1.45 : 1.0);
      if (avgWealth >= targetWealth && env >= (b.level === 2 ? 20 : 12)) {
        b.upgradeProgress += 36;
        if (b.upgradeProgress >= 100) {
          b.upgradeProgress = 0;
          b.level = (b.level + 1) as 2 | 3;
          this.geometryVersion++;
          this.pushCityEvent(`「${def.name}」居民富裕且环境优美，自主升级为 Lv.${b.level}！`, 'good');
          appendBuildingHistory(this.state, b, {
            kind: 'upgrade',
            summary: `因住户富裕且周边优美，住宅升级为 Lv.${b.level}`,
          });
          appendCityChronicle(this.state, {
            category: 'home',
            title: `住宅焕新：${def.name} Lv.${b.level}`,
            detail: `住户齐心经营，「${def.name} #${b.id}」自主提升为 Lv.${b.level}`,
            buildingId: b.id,
          });
        }
      } else {
        b.upgradeProgress = Math.max(0, b.upgradeProgress - 10);
      }
    }

    // 3b. Adult children moving out independently when ready (leaving family memories in the old home!)
    for (const r of [...this.state.residents]) {
      if (r.age < 20 || r.parentIds.length === 0 || r.wealth < 35) continue;
      const curHome = this.getBuildingById(r.homeBuildingId);
      if (!curHome) continue;
      const livesWithParent = r.parentIds.some((pid) => curHome.residentIds.includes(pid));
      if (!livesWithParent) continue;
      const altHome = this.findFreeHome(curHome.id, true);
      if (!altHome) continue;
      if (nextRandom(this.state.rng) < 0.32) {
        this.relocateResidentSingle(r, altHome, '子女独立迁出');
        appendBuildingHistory(this.state, curHome, {
          kind: 'move_out',
          summary: `子女「${r.name}」长大成人，搬往「${BUILDING_DEFS[altHome.defId].name} #${altHome.id}」独立生活`,
          actorName: r.name,
        });
        appendBuildingHistory(this.state, altHome, {
          kind: 'move_in',
          summary: `「${r.name}」从父母家中独立迁入，开启新生活`,
          actorName: r.name,
        });
        appendCityChronicle(this.state, {
          category: 'family',
          title: `子女独立：${r.name} 搬入新家`,
          detail: `离开「${BUILDING_DEFS[curHome.defId].name} #${curHome.id}」，在「${BUILDING_DEFS[altHome.defId].name} #${altHome.id}」开启独立生活`,
          buildingId: altHome.id,
          familyId: r.familyId,
          residentId: r.id,
        });
        this.pushResidentEvent(r, `长大搬出父母家，迁入「${BUILDING_DEFS[altHome.defId].name}」独立生活`, 'move');
        this.geometryVersion++;
      }
    }

    // 3c. Resident self-decorating (`02-09`): strictly conserved personal savings -> external furniture imports!
    // Respects `decorLocked`, `allowResidentDecor === false`, and player `self_use` homes.
    for (const b of this.state.buildings) {
      if (!b.customDesign || b.residentIds.length === 0) continue;
      if (b.decorLocked || b.allowResidentDecor === false || b.property?.mode === 'self_use') continue;
      // Cadence: at most one piece per house every 2 game days so growth feels organic and readable
      if ((this.state.day + b.id) % 2 !== 0) continue;
      const occupants = b.residentIds
        .map((id) => this.getResidentById(id))
        .filter((x): x is Resident => x !== null);
      const plan = planResidentFurniturePurchase(b, occupants, this.state.day, this.state.nextMemoryId ?? 1);
      if (!plan) continue;
      const buyer = this.getResidentById(plan.buyerId);
      if (!buyer || buyer.wealth < plan.cost) continue;

      // Exact money conservation: buyer.wealth -> totals.imports (external furniture supplier)
      buyer.wealth = round2(buyer.wealth - plan.cost);
      this.state.totals.imports = round2(this.state.totals.imports + plan.cost);
      b.customDesign = plan.nextDesign;
      b.residentDecorCount = (b.residentDecorCount ?? 0) + 1;
      appendBuildingHistory(this.state, b, {
        kind: 'decor_resident',
        summary: plan.reason,
        actorName: plan.buyerName,
        cost: plan.cost,
        furnitureDefId: plan.item.defId,
      });
      appendCityChronicle(this.state, {
        category: 'home',
        title: `住户添置家具：${plan.buyerName}`,
        detail: `在「${BUILDING_DEFS[b.defId].name} #${b.id}」${plan.reason}`,
        buildingId: b.id,
        familyId: buyer.familyId,
        residentId: buyer.id,
      });
      this.pushResidentEvent(buyer, plan.reason, 'money');
      this.geometryVersion++;
    }

    // 4. Autonomous Resident Entrepreneurship, Family Succession!

    const autoEntreOn = this.state.entrepreneurshipEnabled !== false;
    for (const b of this.state.buildings) {
      if (!isCommercialLot(b) || !b.roadConnected) {
        b.suspendedDays = 0;
        if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
        continue;
      }

      if (b.businessStatus === 'suspended') {
        b.suspendedDays += 1;
        if (!this.potentialCustomers(b)) {
          b.statusReason = '附近没有能到店又付得起的居民，暂时没人接手';
          continue;
        }
        // 4a. Try family/friend succession first if there was a real owner!
        if (b.ownerResidentId) {
          const prevOwner = this.getResidentById(b.ownerResidentId);
          if (prevOwner) {
            const heir = pickFamilyHeir(b, prevOwner, this.state.residents, this.state.buildings);
            if (heir) {
              const invest = computeResidentInvestment(heir, b, true);
              if (invest > 0) {
                heir.wealth = round2(heir.wealth - invest);
                this.noteInvestment(b, heir.name + '从积蓄中', invest);
                b.businessFund = round2(b.businessFund + invest);
                b.ownerInvestedCapital = round2((b.ownerInvestedCapital ?? 0) + invest);
                b.ownerResidentId = heir.id;
                b.successionCount = (b.successionCount ?? 0) + 1;
                b.entrepreneurSinceDay = this.state.day;
                b.daysUnprofitable = 0;
                b.suspendedDays = 0;
                b.businessStatus = 'no_staff';
                b.statusReason = buildShopStatusReason(b);
                this.pushResidentEvent(heir, `接手家人「${prevOwner.name}」的「${getShopDisplayLabel(b)}」并投入 $${Math.round(invest)} 续营`, 'family');
                this.pushCityEvent(`家族接手：「${heir.name}」投入积蓄 $${Math.round(invest)} 重启了「${getShopDisplayLabel(b)}」`, 'good');
                continue;
              }
            }
          }
        }
        // 4b. Try autonomous resident entrepreneur takeover (real personal savings -> businessFund)
        if (autoEntreOn && b.allowEntrepreneurTakeover !== false && b.suspendedDays >= 1) {
          const founder = pickAutonomousEntrepreneur(b, this.state.residents, this.state.buildings);
          if (founder) {
            const invest = computeResidentInvestment(founder, b, false);
            if (invest > 0) {
              founder.wealth = round2(founder.wealth - invest);
              this.noteInvestment(b, founder.name + '从积蓄中', invest);
              b.businessFund = round2(b.businessFund + invest);
              b.ownerResidentId = founder.id;
              b.founderName = b.founderName ?? founder.name;
              b.ownerInvestedCapital = round2((b.ownerInvestedCapital ?? 0) + invest);
              b.entrepreneurSinceDay = this.state.day;
              b.daysUnprofitable = 0;
              b.suspendedDays = 0;
              b.businessStatus = 'no_staff';
              b.statusReason = buildShopStatusReason(b);
              this.pushResidentEvent(founder, `投入个人积蓄 $${Math.round(invest)} 盘下停业的「${getShopDisplayLabel(b)}」创业`, 'job');
              this.pushCityEvent(`自主创业：「${founder.name}」投入 $${Math.round(invest)} 重启了「${getShopDisplayLabel(b)}」`, 'good');
              continue;
            }
          }
        }

      } else {
        b.suspendedDays = 0;
        // Newly opened unowned shop: let an eligible resident volunteer to invest & become owner!
        if (autoEntreOn && b.allowEntrepreneurTakeover !== false && !b.ownerResidentId && this.state.residents.length >= 2) {
          const founder = pickAutonomousEntrepreneur(b, this.state.residents, this.state.buildings);
          if (founder) {
            const invest = computeResidentInvestment(founder, b, false);
            if (invest >= 90) {
              founder.wealth = round2(founder.wealth - invest);
              b.businessFund = round2(b.businessFund + invest);
              b.ownerResidentId = founder.id;
              this.noteInvestment(b, founder.name + '从积蓄中', invest);
              b.founderName = founder.name;
              b.ownerInvestedCapital = round2((b.ownerInvestedCapital ?? 0) + invest);
              b.entrepreneurSinceDay = this.state.day;
              this.pushResidentEvent(founder, `投入个人积蓄 $${Math.round(invest)} 成为「${getShopDisplayLabel(b)}」店主`, 'job');
              this.pushCityEvent(`自主创业：「${founder.name}」投入积蓄 $${Math.round(invest)} 入股经营「${getShopDisplayLabel(b)}」`, 'good');
              appendBuildingHistory(this.state, b, {
                kind: 'shop_open',
                summary: `「${founder.name}」投入积蓄 $${Math.round(invest)} 成为店主`,
                actorName: founder.name,
                cost: invest,
              });
              appendCityChronicle(this.state, {
                category: 'shop',
                title: `自主创业：${getShopDisplayLabel(b)}`,
                detail: `居民「${founder.name}」以个人积蓄 $${Math.round(invest)} 开业经营`,
                buildingId: b.id,
                familyId: founder.familyId,
                residentId: founder.id,
              });
            }
          }
        }
      }
      b.statusReason = buildShopStatusReason(b);
    }
  }

  private runEndOfDaySettlement(): void {
    // 0. Collect daily rent strictly from OCCUPIED rental properties. Vacant listings earn $0.
    this.settleDailyRents();

    // 1. Property tax deducted strictly from residents who can afford it
    for (const r of this.state.residents) {
      if (r.lifeStage === 'child') continue;
      const fee = ECONOMY_CONFIG.dailyPropertyTaxPerResident;
      if (r.wealth >= fee) {
        r.wealth = round2(r.wealth - fee);
        this.state.treasury = round2(this.state.treasury + fee);
        this.state.totals.propertyTax = round2(this.state.totals.propertyTax + fee);
        this.state.today.propertyTax = round2(this.state.today.propertyTax + fee);
      }
    }

    // 2. Landmark & major project tourism external inflow (scaled by Season & City Specialty!)
    const specMods = computeSpecialtyModifiers(this.state.activeSpecialties);
    const seasonMult = SEASON_DEFS[getSeasonForDay(this.state.day).season].tourismMultiplier;
    for (const b of this.state.buildings) {
      const def = BUILDING_DEFS[b.defId];
      if (def.touristRevenuePerDay > 0 && b.roadConnected) {
        const rev = round2(def.touristRevenuePerDay * seasonMult * specMods.tourismMultiplier);
        this.state.treasury = round2(this.state.treasury + rev);
        this.state.totals.tourism = round2(this.state.totals.tourism + rev);
        this.state.today.tourism = round2(this.state.today.tourism + rev);
      }
    }

    // 3. Building + road + active policy upkeep + owner dividends & 7-day shop history
    let upkeep = this.state.roads.length * BUILDING_DEFS.road.dailyUpkeep;
    for (const b of this.state.buildings) {
      upkeep += BUILDING_DEFS[b.defId].dailyUpkeep;
      if (isCommercialLot(b)) {
        // Real conserved profit dividend from profitable owned shop surplus -> owner personal wealth
        if (b.ownerResidentId) {
          const owner = this.getResidentById(b.ownerResidentId);
          if (owner) {
            const div = computeOwnerDividend(b);
            if (div > 0 && b.businessFund >= div) {
              b.businessFund = round2(b.businessFund - div);
              owner.wealth = round2(owner.wealth + div);
              b.ownerDividendsPaid = round2((b.ownerDividendsPaid ?? 0) + div);
              this.pushResidentEvent(owner, `收到「${getShopDisplayLabel(b)}」经营分红 +$${Math.round(div)}`, 'money');
            }
          }
        }
        b.revenueHistory = appendTrailingHistory(b.revenueHistory, b.todayRevenue, 7);
        b.customerHistory = appendTrailingHistory(b.customerHistory, b.todayCustomers, 7);
      }
      if (b.todayPayroll > 0) {
        b.daysUnprofitable = b.todayRevenue < b.todayPayroll ? b.daysUnprofitable + 1 : 0;
      }
      b.lastDayRevenue = b.todayRevenue;
      b.lastDayPayroll = b.todayPayroll;
      b.lastDayCustomers = b.todayCustomers;
      b.todayRevenue = 0;
      b.todayPayroll = 0;
      b.todayImports = 0;
      b.todayCustomers = 0;
      this.updateBuildingBusinessStatus(b);
      if (isCommercialLot(b)) b.statusReason = buildShopStatusReason(b);
    }
    for (const pid of this.state.activePolicies) {
      upkeep += POLICIES.find((p) => p.id === pid)?.dailyCost ?? 0;
    }
    upkeep += specMods.dailyUpkeep;
    upkeep = round2(upkeep);
    this.state.treasury = round2(this.state.treasury - upkeep);
    this.state.totals.upkeep = round2(this.state.totals.upkeep + upkeep);
    this.state.today.upkeep = upkeep;

    const taxIn =
      this.state.today.incomeTax +
      this.state.today.salesTax +
      this.state.today.propertyTax +
      this.state.today.tourism - (this.state.today.visitorRetail ?? 0);
    const netTreasury = round2(taxIn - this.state.today.upkeep);
    const pop = this.state.residents.length;
    const avgHappiness = pop > 0 ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / pop : 0;
    const avgHealth = pop > 0 ? this.state.residents.reduce((s, r) => s + r.health, 0) / pop : 0;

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
      population: pop,
      avgHappiness: round2(avgHappiness),
      avgHealth: round2(avgHealth),
    });
    if (this.state.history.length > 40) this.state.history.shift();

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
    const adults = this.state.residents.filter((r) => r.lifeStage !== 'child');
    const employedCount = adults.filter((r) => r.workplaceId !== null).length;
    const activeWorkplaces = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].category === 'employment' && b.roadConnected,
    ).length;
    const shops = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].category === 'commercial' && b.roadConnected && b.businessStatus !== 'suspended',
    );
    const distinctShopTypes = new Set(shops.map((s) => s.defId)).size;
    const avgHappiness = pop > 0 ? this.state.residents.reduce((s, r) => s + r.happiness, 0) / pop : 0;
    const lastHist = this.state.history[this.state.history.length - 1];
    return {
      happyNeighbors: this.state.residents.filter(r => r.happiness >= 80).length,
      settledNeighbors: this.state.residents.filter(r => r.settlement).length,
      specialtyCount: this.state.activeSpecialties?.length ?? 0,
      festivalSeasons: new Set(this.state.festivalHistory?.filter(f => f.attendeeCount > 0).map(f => f.season)).size,
      population: pop,
      employedCount,
      employmentRate: adults.length > 0 ? employedCount / adults.length : 0,
      connectedRoadCells: this.connectedRoadSet.size,
      activeWorkplaces,
      activeShops: shops.length,
      avgHappiness,
      lastFullDayNetIncome: lastHist?.netTreasury ?? 0,
      fullDaysCompleted: this.state.history.length,
      hasSchoolOrLibrary: this.state.buildings.some((b) => (b.defId === 'civic_school' || b.defId === 'civic_library') && b.roadConnected),
      hasHospital: this.state.buildings.some((b) => b.defId === 'civic_hospital' && b.roadConnected),
      hasTechOrOffice: this.state.buildings.some((b) => (b.defId === 'work_office' || b.defId === 'work_tech') && b.roadConnected),
      hasCathedral: this.state.buildings.some((b) => b.defId === 'landmark_cathedral' && b.roadConnected),
      distinctShopTypes,
    };
  }

  private evaluateMilestones(): void {
    const stats = this.getMilestoneStats();
    for (const m of MILESTONES) {
      if (this.state.unlockedMilestones.includes(m.id)) continue;
      if (m.id > 1 && !this.state.unlockedMilestones.includes(m.id - 1)) break;
      const reqs = m.evaluate(stats);
      if (reqs.every((q) => q.met)) {
        this.state.unlockedMilestones.push(m.id);
        this.state.treasury = round2(this.state.treasury + m.rewardTreasury);
        this.state.totals.milestoneGrants = round2(this.state.totals.milestoneGrants + m.rewardTreasury);
        this.pushCityEvent(
          `达成里程碑「${m.name}」！补贴 +$${m.rewardTreasury}，解锁：${m.unlockNames.join('、')}`,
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
        const isSoloSelfHome =
          b.property?.mode === 'self_use' && this.state.buildings.length === 1;
        out.push({
          id: `no_road_${b.id}`,
          severity: isSoloSelfHome ? 'warn' : 'critical',
          title: isSoloSelfHome ? `「${def.name}」当前独立离路` : `「${def.name}」未连通街道`,
          reason: isSoloSelfHome
            ? '作为单栋自住小屋可以正常装修和居住；若想迎接邻居或方便通勤，再接通道路即可。'
            : b.hasAnyAdjacentRoad
              ? '相邻街道尚未连接西侧主干道。'
              : '周围没有铺设任何街道。',
          suggestion: isSoloSelfHome
            ? '可保持隐居状态，或移至靠路位置自动接通街道。'
            : '用街道工具将其与西侧主干道连成一体即可恢复入住/营业。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      } else if (b.businessStatus === 'suspended') {
        out.push({
          id: `suspended_${b.id}`,
          severity: 'critical',
          title: `「${def.name}」资金耗尽停业`,
          reason: '客流或产出不足以支付日常工资。',
          suggestion: '等待街区复苏后新经营者接手，或开启「小微商铺减税」政策、增建住宅。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      } else if (b.businessStatus === 'struggling') {
        out.push({
          id: `struggling_${b.id}`,
          severity: 'warn',
          title: `「${def.name}」经营吃紧`,
          reason: `近期营业额 ($${Math.round(b.lastDayRevenue || b.todayRevenue)}) 低于薪酬支出 ($${Math.round(b.lastDayPayroll || b.todayPayroll)})。`,
          suggestion: '增加周边住宅或启用减税政策帮助渡过培育期。',
          focusBuildingId: b.id,
          focusWorldPos: pos,
        });
      }
    }

    const adults = this.state.residents.filter((r) => r.lifeStage !== 'child');
    const unemployed = adults.filter((r) => r.workplaceId === null).length;
    if (adults.length >= 4 && unemployed / adults.length > 0.35) {
      out.push({
        id: 'high_unemployment',
        severity: 'warn',
        title: `失业居民偏多（${unemployed} 人）`,
        reason: '就业岗位不足，缺乏工资导致消费与税收同步下滑。',
        suggestion: '建造工坊、服务中心、办公室或科技企业提供更多岗位。',
      });
    }

    if (this.state.residents.length >= 6) {
      const avgHappy = this.state.residents.reduce((s, r) => s + r.happiness, 0) / this.state.residents.length;
      if (avgHappy < 55) {
        out.push({
          id: 'low_happiness',
          severity: 'warn',
          title: `居民幸福度偏低（${Math.round(avgHappy)}%）`,
          reason: '缺少公园、文化医疗设施，或存在较多失业。',
          suggestion: '增设公园、咖啡馆、喷泉广场、医院或圣光大教堂。',
        });
      }
      const avgHealth = this.state.residents.reduce((s, r) => s + r.health, 0) / this.state.residents.length;
      if (avgHealth < 62) {
        out.push({
          id: 'low_health',
          severity: 'warn',
          title: `居民平均健康偏低（${Math.round(avgHealth)}%）`,
          reason: '城市医疗或绿色运动空间不足。',
          suggestion: '建造「医院」「体育场」或启用「绿色街区激励」。',
        });
      }
    }

    if (!this.isCreative() && this.state.treasury < 120) {
      out.push({
        id: 'low_treasury',
        severity: 'critical',
        title: '财政余额紧张',
        reason: '当前资金难以支撑扩建或每日维护。',
        suggestion: '暂缓扩建或暂停高开销政策，加速观察税收回流。',
      });
    }
    return out.slice(0, 6);
  }

  getOnboardingSteps(): OnboardingStep[] {
    const hasHome = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].housingCapacity > 0 && b.roadConnected);
    const hasJob = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'employment' && b.roadConnected);
    const hasShop = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'commercial' && b.roadConnected);
    const hasCivic = this.state.buildings.some((b) => BUILDING_DEFS[b.defId].category === 'civic' && b.roadConnected);
    return [
      { id: 'home', title: '直接建造独栋或联排住宅', why: '无需先铺路，系统会自动免费接通主干道并迎接新居民', done: hasHome },
      { id: 'job', title: '建造创意工坊提供岗位', why: '居民有工资后才能消费并缴纳个人所得税', done: hasJob },
      { id: 'shop', title: '开设便利店形成内循环', why: '承接居民日常消费并带来销售税收', done: hasShop },
      { id: 'park', title: '点缀街心公园提升幸福', why: '居民健康交友并向「初建社区」里程碑迈进', done: hasCivic },
    ];
  }

  private getOwnerLabel(prop: PropertyState): string {
    if (prop.ownerKind === 'player') return '玩家个人';
    if (prop.ownerKind === 'resident' && prop.ownerResidentId !== undefined) {
      return this.getResidentById(prop.ownerResidentId)?.name ?? '居民业主';
    }
    return '市政府';
  }

  private pushPropertyTx(tx: Omit<PropertyTransaction, 'id' | 'day' | 'hour'>): void {
    if (!this.state.propertyTransactions) this.state.propertyTransactions = [];
    this.state.propertyTransactions.unshift({
      id: this.state.nextEventId++,
      day: this.state.day,
      hour: round2(this.state.hour),
      ...tx,
    });
    if (this.state.propertyTransactions.length > 80) {
      this.state.propertyTransactions.length = 80;
    }
  }

  /** Settle active festival end or auto-start seasonal public event on day 5 of each 6-day season. */
  private runSeasonalFestivalTick(): void {
    const active = this.state.activeFestival;
    if (active && this.state.day > active.endsAfterDay) {
      const rec = archiveActiveFestival(this.state, active);
      this.state.activeFestival = null;
      this.pushCityEvent(
        `「${rec.name}」圆满落幕：${rec.attendeeCount} 位居民到场，集市消费 $${Math.round(rec.residentSpendCollected)}，带动游客 $${Math.round(rec.tourismCollected)}`,
        'good',
      );
      appendCityChronicle(this.state, {
        category: 'city',
        title: `${rec.name}圆满结束`,
        detail: `举办于「${rec.venueLabel}」，共 ${rec.attendeeCount} 位真实居民到场，消费 $${Math.round(rec.residentSpendCollected)} / 游客 $${Math.round(rec.tourismCollected)}`,
      });
      this.geometryVersion++;
    }

    if (!this.state.activeFestival && this.state.residents.length >= 2) {
      const cal = getSeasonForDay(this.state.day);
      if (cal.dayOfSeason === FESTIVAL_AUTO_TRIGGER_DAY) {
        const kind = SEASON_DEFS[cal.season].festivalKind;
        const venue = pickFestivalVenue(this.state.buildings, kind);
        if (venue) {
          const fest = createActiveFestival(this.state, kind, venue, false);
          this.state.nextMemoryId = (this.state.nextMemoryId ?? 1) + 1;
          this.state.activeFestival = fest;
          this.pushCityEvent(`四季庆典：「${fest.name}」已在「${fest.venueLabel}」启幕，居民正陆续前往！`, 'good');
          appendBuildingHistory(this.state, venue, {
            kind: 'festival',
            summary: `承办「${fest.name}」，迎接全城居民与访客`,
          });
          appendCityChronicle(this.state, {
            category: 'city',
            title: `庆典启幕：${fest.name}`,
            detail: `在「${fest.venueLabel}」举办第 ${cal.year} 年${SEASON_DEFS[cal.season].name}庆典，为期 2 天`,
            buildingId: venue.id,
          });
          this.geometryVersion++;
        }
      }
    }
  }

  toggleSpecialty(id: CitySpecialtyId, enabled: boolean): CommandResult {
    if (!(id in CITY_SPECIALTY_MAP)) return { ok: false, code: 'INVALID_SPECIALTY', message: '未知的城市特色方向' };
    if (!this.state.activeSpecialties) this.state.activeSpecialties = [];
    const def = CITY_SPECIALTY_MAP[id];
    const has = this.state.activeSpecialties.includes(id);
    if (enabled && !has) {
      if (this.state.activeSpecialties.length >= MAX_ACTIVE_SPECIALTIES) {
        return {
          ok: false,
          code: 'SPECIALTY_LIMIT',
          message: `最多同时推行 ${MAX_ACTIVE_SPECIALTIES} 项城市特色，请先关闭其中一项再切换`,
        };
      }
      this.state.activeSpecialties.push(id);
      this.pushCityEvent(`确立城市特色：「${def.name}」（每日养护 $${def.dailyUpkeep}）`, 'good');
      appendCityChronicle(this.state, {
        category: 'city',
        title: `确立城市特色：${def.name}`,
        detail: `${def.tagline}（${def.tradeoff}）`,
      });
      return { ok: true, code: 'OK', message: `已开启城市特色「${def.name}」` };
    }
    if (!enabled && has) {
      this.state.activeSpecialties = this.state.activeSpecialties.filter((x) => x !== id);
      this.pushCityEvent(`取消城市特色：「${def.name}」`, 'info');
      return { ok: true, code: 'OK', message: `已取消城市特色「${def.name}」` };
    }
    return { ok: true, code: 'OK', message: `城市特色状态未变化` };
  }

  launchFestival(kind?: FestivalKind): CommandResult {
    if (this.state.activeFestival) {
      return {
        ok: false,
        code: 'FESTIVAL_ACTIVE',
        message: `「${this.state.activeFestival.name}」正在举办中，结束后可举办下一场`,
      };
    }
    const targetKind = kind ?? SEASON_DEFS[getSeasonForDay(this.state.day).season].festivalKind;
    const def = FESTIVAL_DEFS[targetKind];
    const venue = pickFestivalVenue(this.state.buildings, targetKind);
    if (!venue) {
      return {
        ok: false,
        code: 'NO_VENUE',
        message: '当前城市还没有可举办活动的广场、公园、商业或景观场地',
      };
    }
    const isCreative = this.getGameMode() === 'creative';
    if (!isCreative && this.state.treasury < def.launchFee) {
      return {
        ok: false,
        code: 'NO_FUNDS',
        message: `筹办「${def.name}」需要 $${def.launchFee} 公共经费，当前财政不足`,
      };
    }
    if (isCreative) {
      this.state.totals.creativeWaivedConstruction = round2(
        (this.state.totals.creativeWaivedConstruction ?? 0) + def.launchFee,
      );
    } else {
      this.state.treasury = round2(this.state.treasury - def.launchFee);
      this.state.totals.upkeep = round2(this.state.totals.upkeep + def.launchFee);
      this.state.today.upkeep = round2(this.state.today.upkeep + def.launchFee);
    }
    const fest = createActiveFestival(this.state, targetKind, venue, true);
    this.state.nextMemoryId = (this.state.nextMemoryId ?? 1) + 1;
    this.state.activeFestival = fest;
    this.geometryVersion++;
    this.pushCityEvent(`筹办公共活动：「${fest.name}」在「${fest.venueLabel}」正式开幕！`, 'good');
    appendBuildingHistory(this.state, venue, {
      kind: 'festival',
      summary: `举办「${fest.name}」`,
      cost: isCreative ? 0 : def.launchFee,
    });
    appendCityChronicle(this.state, {
      category: 'city',
      title: `筹办庆典：${fest.name}`,
      detail: `在「${fest.venueLabel}」启幕，为期 2 天${isCreative ? '（创造模式免场地费）' : `（场地费 $${def.launchFee}）`}`,
      buildingId: venue.id,
    });
    return {
      ok: true,
      code: 'OK',
      message: `「${fest.name}」已在「${fest.venueLabel}」盛大开幕`,
      cost: isCreative ? 0 : def.launchFee,
    };
  }

  setSeasonLock(season: SeasonId | null): CommandResult {
    this.state.seasonLock = season && season in SEASON_DEFS ? season : null;
    const label = this.state.seasonLock ? SEASON_DEFS[this.state.seasonLock].name : '跟随游戏时间';
    return { ok: true, code: 'OK', message: `季节外观已切换为：${label}` };
  }

  getValuationContext() {
    const housingCapacity = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected ? getEffectiveHousingCap(b) : 0),
      0,
    );
    return {
      landscape: this.state.landscape,
      buildings: this.state.buildings,
      day: this.state.day,
      totalPopulation: this.state.residents.length,
      totalHousingCapacity: housingCapacity,
      activeSpecialties: this.state.activeSpecialties ?? [],
    };
  }

  getPropertyValuation(buildingId: number): PropertyValuation | null {
    const b = this.getBuildingById(buildingId);
    if (!b || BUILDING_DEFS[b.defId].housingCapacity <= 0) return null;
    return evaluatePropertyValuation(b, this.getValuationContext());
  }

  private ensurePropertyState(b: BuildingInstance): PropertyState {
    if (!b.property) {
      const val = evaluatePropertyValuation(b, this.getValuationContext());
      b.property = getDefaultPropertyState(b, val);
    }
    return b.property;
  }

  getPropertyViewings(buildingId: number): PropertyViewingReport[] {
    const b = this.getBuildingById(buildingId);
    if (!b || BUILDING_DEFS[b.defId].housingCapacity <= 0) return [];
    const val = evaluatePropertyValuation(b, this.getValuationContext());
    const checkMode = b.property?.mode === 'sale' ? 'sale' : 'rent';
    return getRepresentativeArchetypes().map((profile) =>
      evaluateHouseForProfile(b, val, profile, this.state.buildings, { checkMode }),
    );
  }

  compareBuildings(idA: number, idB: number): {
    a: { building: BuildingInstance; valuation: PropertyValuation; viewings: PropertyViewingReport[] } | null;
    b: { building: BuildingInstance; valuation: PropertyValuation; viewings: PropertyViewingReport[] } | null;
  } {
    const ctx = this.getValuationContext();
    const buildEntry = (id: number) => {
      const b = this.getBuildingById(id);
      if (!b || BUILDING_DEFS[b.defId].housingCapacity <= 0) return null;
      const valuation = evaluatePropertyValuation(b, ctx);
      const checkMode = b.property?.mode === 'sale' ? 'sale' : 'rent';
      const viewings = getRepresentativeArchetypes().map((profile) =>
        evaluateHouseForProfile(b, valuation, profile, this.state.buildings, { checkMode }),
      );
      return { building: b, valuation, viewings };
    };
    return { a: buildEntry(idA), b: buildEntry(idB) };
  }

  /** Purchase a city-owned residential deed using the player's personal account (playerCash -> treasury). */
  acquirePropertyForPlayer(buildingId: number): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标建筑不存在' };
    if (BUILDING_DEFS[b.defId].housingCapacity <= 0) {
      return { ok: false, code: 'not_residential', message: '目前仅支持住宅类房产产权变更' };
    }
    const val = evaluatePropertyValuation(b, this.getValuationContext());
    const prop = this.ensurePropertyState(b);
    if (prop.ownerKind === 'player') {
      return { ok: false, code: 'already_owned', message: '该房产已在你的个人名下' };
    }
    if (prop.ownerKind === 'resident') {
      return { ok: false, code: 'private_owned', message: '该房产已被居民购入，不能强行回收' };
    }
    const price = val.buildCost;
    const cash = this.state.playerCash ?? 0;
    if (cash < price) {
      return {
        ok: false,
        code: 'insufficient_personal_cash',
        message: `个人账户余额不足（购入产权需 $${price}，当前个人余额 $${Math.floor(cash)}）`,
      };
    }
    this.state.playerCash = round2(cash - price);
    this.state.treasury = round2(this.state.treasury + price);
    prop.ownerKind = 'player';
    delete prop.ownerResidentId;
    prop.lastSalePrice = price;
    prop.lastSoldDay = this.state.day;
    this.pushPropertyTx({
      buildingId: b.id,
      buildingName: BUILDING_DEFS[b.defId].name,
      kind: 'acquire',
      buyerLabel: '玩家个人',
      sellerLabel: '市政府',
      grossAmount: price,
      taxAmount: 0,
      netAmount: price,
      note: '按建设造价从市政府购入个人产权',
    });
    this.pushCityEvent(`玩家个人以 $${price} 购入「${BUILDING_DEFS[b.defId].name}」产权（资金转入公共财政）`, 'good');
    this.geometryVersion++;
    return { ok: true, code: 'acquired', message: `已购入「${BUILDING_DEFS[b.defId].name}」产权（个人 -$${price} → 公共财政）`, cost: price };
  }

  setBookingsPaused(id: number, paused: boolean): CommandResult {
    const b = this.getBuildingById(id);
    if (!b || !lodging(b)) return { ok: false, code: 'no_rooms', message: '这里没有短住房间' };
    b.bookingsPaused = paused;
    return { ok: true, code: 'bookings', message: paused ? '暂停接单，已预订的旅人仍可入住' : '已恢复接待旅人' };
  }

  setPropertyMode(
    buildingId: number,
    mode: PropertyMode,
    opts?: { askingRentDaily?: number; askingSalePrice?: number },
  ): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标建筑不存在' };
    if (BUILDING_DEFS[b.defId].housingCapacity <= 0) {
      return { ok: false, code: 'not_residential', message: '仅住宅支持设置自住、出租或出售' };
    }
    const val = evaluatePropertyValuation(b, this.getValuationContext());
    const prop = this.ensurePropertyState(b);
    if (mode === 'short_stay' && (!isEditableResidentialDef(b.defId) || b.residentIds.length || !physicalCapacity(b)))
      return { ok: false, code: 'unavailable', message: '只能把有床位的空置独栋或自建住宅改成民宿' };
    if (mode !== 'short_stay' && this.state.travelers?.some(t => t.lodgingId === b.id && t.stage !== 'leaving'))
      return { ok: false, code: 'occupied', message: '已有旅人预订，请等退房后再更改用途' };
    if (prop.ownerKind === 'resident' && mode !== prop.mode) {
      return { ok: false, code: 'private_owned', message: '该房产已出售给居民业主，受私人产权保护' };
    }

    if (mode === 'self_use') {
      if (b.residentIds.length > 0 && prop.mode !== 'self_use') {
        return { ok: false, code: 'occupied', message: '房屋当前有住户入住，请先等待搬离或改选其他空房设为自住' };
      }
      if (prop.ownerKind !== 'player') {
        if (this.isCreative()) {
          prop.ownerKind = 'player';
          delete prop.ownerResidentId;
          prop.lastSalePrice = 0;
          prop.lastSoldDay = this.state.day;
        } else {
          const acq = this.acquirePropertyForPlayer(buildingId);
          if (!acq.ok) return acq;
        }
      }
      if (this.state.playerHomeBuildingId != null && this.state.playerHomeBuildingId !== b.id) {
        const oldHome = this.getBuildingById(this.state.playerHomeBuildingId);
        if (oldHome?.property && oldHome.property.mode === 'self_use') {
          oldHome.property.mode = 'public';
        }
      }
      prop.mode = 'self_use';
      delete prop.leaseRentDaily;
      delete prop.tenantResidentId;
      delete prop.tenantFamilyId;
      prop.lastDecisionNote = '已设为玩家私人自住住宅（不对外招租，不产生租金收入）';
      this.state.playerHomeBuildingId = b.id;
      this.geometryVersion++;
      return { ok: true, code: 'mode_self_use', message: `已将「${BUILDING_DEFS[b.defId].name}」设为个人自住` };
    }

    if (this.state.playerHomeBuildingId === b.id) {
      this.state.playerHomeBuildingId = null;
    }

    if (mode !== prop.mode) delete b.bookingsPaused;
    prop.mode = mode;
    prop.listedDay = this.state.day;
    if (mode === 'rent') {
      prop.askingRentDaily = Math.max(1, Math.round(opts?.askingRentDaily ?? prop.askingRentDaily ?? val.suggestedDailyRent));
      prop.lastDecisionNote = b.residentIds.length > 0
        ? `已在住，当前租金挂牌 $${prop.askingRentDaily}/日`
        : `挂牌待租中（$${prop.askingRentDaily}/日），空置期间无租金收入`;
      if (b.residentIds.length > 0 && prop.leaseRentDaily === undefined) {
        const firstResident = this.getResidentById(b.residentIds[0]!);
        prop.leaseRentDaily = prop.askingRentDaily;
        prop.tenantResidentId = b.residentIds[0];
        prop.tenantFamilyId = firstResident?.familyId;
        prop.tenantSinceDay =
          prop.tenantSinceDay ??
          (firstResident ? this.getResidentMovedInDay(firstResident, b) : this.state.day);
      }
      this.geometryVersion++;
      return { ok: true, code: 'mode_rent', message: `已挂牌出租（$${prop.askingRentDaily}/日，空置无收益）` };
    }
    if (mode === 'sale') {
      prop.askingSalePrice = Math.max(50, Math.round(opts?.askingSalePrice ?? prop.askingSalePrice ?? val.estimatedValue));
      prop.lastDecisionNote = `挂牌出售中（$${prop.askingSalePrice}），成交前无收入`;
      this.geometryVersion++;
      return { ok: true, code: 'mode_sale', message: `已挂牌出售（$${prop.askingSalePrice}，未成交无收益）` };
    }

    // public
    delete prop.leaseRentDaily;
    delete prop.tenantResidentId;
    delete prop.tenantFamilyId;
    if (mode === 'short_stay') {
      prop.lastDecisionNote = '短租民宿每晚 $16，旅人入住时预付房费';
      this.geometryVersion++;
      return { ok: true, code: 'short_stay', message: prop.lastDecisionNote };
    }
    prop.lastDecisionNote = '已恢复公有开放入住';
    this.geometryVersion++;
    return { ok: true, code: 'mode_public', message: `已将「${BUILDING_DEFS[b.defId].name}」恢复开放入住` };
  }

  updatePropertyPrice(
    buildingId: number,
    opts: { askingRentDaily?: number; askingSalePrice?: number },
  ): CommandResult {
    const b = this.getBuildingById(buildingId);
    if (!b) return { ok: false, code: 'not_found', message: '目标建筑不存在' };
    const prop = this.ensurePropertyState(b);
    if (opts.askingRentDaily !== undefined && Number.isFinite(opts.askingRentDaily)) {
      prop.askingRentDaily = Math.max(1, Math.min(500, Math.round(opts.askingRentDaily)));
      if (prop.mode === 'rent' && b.residentIds.length === 0) {
        prop.lastDecisionNote = `挂牌待租中（$${prop.askingRentDaily}/日），空置期间无租金收入`;
      }
    }
    if (opts.askingSalePrice !== undefined && Number.isFinite(opts.askingSalePrice)) {
      prop.askingSalePrice = Math.max(50, Math.min(50000, Math.round(opts.askingSalePrice)));
      if (prop.mode === 'sale') {
        prop.lastDecisionNote = `挂牌出售中（$${prop.askingSalePrice}），成交前无收入`;
      }
    }
    return {
      ok: true,
      code: 'price_updated',
      message: prop.mode === 'sale'
        ? `挂牌售价已调整为 $${prop.askingSalePrice}`
        : `挂牌日租已调整为 $${prop.askingRentDaily}/日`,
    };
  }

  private findAffordableRentalForArrival(): { building: BuildingInstance; budget: number } | null {
    const rentHomes = this.state.buildings.filter((b) => {
      const cap = getEffectiveHousingCap(b);
      return cap > 0 && b.roadConnected && b.residentIds.length === 0 && b.property?.mode === 'rent';
    });
    if (rentHomes.length === 0) return null;
    // Realistic newcomer budget range derived from starting wage & savings (never rigged to always accept!)
    const avgJobWage = this.state.buildings.some((b) => b.defId === 'work_office' || b.defId === 'work_tech') ? 38 : 28;
    const newcomerNetIncome = avgJobWage * (1 - ECONOMY_CONFIG.incomeTaxRate);
    const newcomerBudget = round2(newcomerNetIncome * 0.48 + ECONOMY_CONFIG.startingResidentWealthMax * 0.015);
    const ctx = this.getValuationContext();

    for (const h of rentHomes) {
      const prop = this.ensurePropertyState(h);
      const val = evaluatePropertyValuation(h, ctx);
      if (prop.askingRentDaily <= newcomerBudget && val.bedCapacity >= 1) {
        return { building: h, budget: newcomerBudget };
      }
      prop.lastDecisionNote = `新住户看房后放弃：租金 $${prop.askingRentDaily}/日 高于预算 $${Math.round(newcomerBudget)}/日`;
    }
    return null;
  }

  private getResidentMovedInDay(r: Resident, home: BuildingInstance): number {
    return r.homeMovedInDay ?? home.property?.tenantSinceDay ?? home.builtDay;
  }

  private releaseVacatedLeaseIfNeeded(oldHome: BuildingInstance, departingId?: number): void {
    const prop = oldHome.property;
    if (!prop || prop.mode !== 'rent') return;
    const tenantStillInside =
      prop.tenantResidentId !== undefined &&
      oldHome.residentIds.includes(prop.tenantResidentId);
    const familyStillInside =
      prop.tenantFamilyId !== undefined &&
      oldHome.residentIds.some((id) => this.getResidentById(id)?.familyId === prop.tenantFamilyId);

    if (oldHome.residentIds.length === 0 || (!tenantStillInside && !familyStillInside)) {
      const wasTenant = departingId !== undefined && prop.tenantResidentId === departingId;
      delete prop.tenantResidentId;
      delete prop.tenantFamilyId;
      delete prop.leaseRentDaily;
      delete prop.tenantSinceDay;
      prop.unpaidRentDays = 0;
      prop.lastDecisionNote = wasTenant
        ? '原租户已退租迁出，房源恢复空置待租'
        : '房源当前空置待租，空置期间无租金收入';
    } else if (!tenantStillInside) {
      // Another member of the same co-resident household stayed behind; transfer lease anchor to them
      const remaining = oldHome.residentIds
        .map((id) => this.getResidentById(id))
        .find((x): x is Resident => x !== null && x.familyId === prop.tenantFamilyId);
      prop.tenantResidentId = remaining?.id ?? oldHome.residentIds[0];
    }
  }

  /** Returns only residents who ACTUALLY live with `head` (never pulls out already-independent adult children). */
  private getCoResidentHousehold(head: Resident): Resident[] {
    const homeId = head.homeBuildingId;
    const members: Resident[] = [head];
    const seen = new Set<number>([head.id]);
    if (head.spouseId !== null) {
      const sp = this.getResidentById(head.spouseId);
      if (sp && sp.homeBuildingId === homeId && !seen.has(sp.id)) {
        seen.add(sp.id);
        members.push(sp);
      }
    }
    for (const cid of head.childrenIds) {
      const ch = this.getResidentById(cid);
      if (ch && ch.homeBuildingId === homeId && !seen.has(ch.id)) {
        seen.add(ch.id);
        members.push(ch);
      }
    }
    return members;
  }

  private relocateResidentSingle(m: Resident, targetHome: BuildingInstance, reason: string): boolean {
    return this.relocateHousehold([m], targetHome, reason, 'move_in');
  }

  /** Atomically relocates co-resident members; returns false with zero state mutation if capacity is insufficient. */
  private relocateHousehold(
    members: readonly Resident[],
    targetHome: BuildingInstance,
    reason: string,
    historyKind: 'move_in' | 'sale' = 'move_in',
    detail?: string,
  ): boolean {
    if (members.length === 0) return false;
    const uniqueMembers: Resident[] = [];
    const seen = new Set<number>();
    for (const m of members) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        uniqueMembers.push(m);
      }
    }

    const cap = getEffectiveHousingCap(targetHome);
    const neededSlots = uniqueMembers.filter((m) => !targetHome.residentIds.includes(m.id)).length;
    if (targetHome.residentIds.length + neededSlots > cap) {
      return false;
    }

    const affectedOldHomes = new Map<number, BuildingInstance>();
    const recordedFormerKeys = new Set<string>();

    for (const m of uniqueMembers) {
      const oldH = this.getBuildingById(m.homeBuildingId);
      if (oldH && oldH.id !== targetHome.id) {
        const movedInDay = this.getResidentMovedInDay(m, oldH);
        oldH.residentIds = oldH.residentIds.filter((id) => id !== m.id);
        affectedOldHomes.set(oldH.id, oldH);
        const famKey = `${oldH.id}:${m.familyId}`;
        const stillThere = oldH.residentIds.some((id) => this.getResidentById(id)?.familyId === m.familyId);
        if (!stillThere && !recordedFormerKeys.has(famKey)) {
          recordedFormerKeys.add(famKey);
          recordFormerFamily(oldH, m.familyId, formatFamilyLabel(m), movedInDay, this.state.day, reason);
        }
        appendBuildingHistory(this.state, oldH, {
          kind: 'move_out',
          actorId: m.id,
          summary: detail
            ? `${m.name} 搬去了 #${targetHome.id}。${detail}。`
            : `「${m.name}」因${reason}，搬往「${BUILDING_DEFS[targetHome.defId].name} #${targetHome.id}」`,
          actorName: m.name,
        });
      }
      if (!targetHome.residentIds.includes(m.id)) {
        targetHome.residentIds.push(m.id);
      }
      m.homeBuildingId = targetHome.id;
      m.homeMovedInDay = this.state.day;
    }

    for (const oldH of affectedOldHomes.values()) {
      this.releaseVacatedLeaseIfNeeded(oldH, uniqueMembers[0]?.id);
    }

    if (historyKind === 'move_in') {
      const lead = uniqueMembers[0]!;
      appendBuildingHistory(this.state, targetHome, {
        kind: 'move_in',
        actorId: lead.id,
        summary: detail
          ? `${uniqueMembers.map(m => m.name).join('、')} 搬了进来。${detail}。`
          : uniqueMembers.length > 1
            ? `「${lead.name}」等 ${uniqueMembers.length} 名同住家人迁入此宅`
            : `「${lead.name}」迁入此宅`,
        actorName: lead.name,
      });
    }
    return true;
  }

  private tickPropertyMarket(): void {
    const ctx = this.getValuationContext();
    const saleHomes = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].housingCapacity > 0 && b.roadConnected && b.property?.mode === 'sale' && b.property.ownerKind !== 'resident',
    );
    const rentHomes = this.state.buildings.filter(
      (b) => BUILDING_DEFS[b.defId].housingCapacity > 0 && b.roadConnected && b.property?.mode === 'rent' && b.residentIds.length === 0,
    );

    // 1. Evaluate FOR SALE homes against real households (one house per evaluation pass)
    for (const house of saleHomes) {
      const prop = this.ensurePropertyState(house);
      const val = evaluatePropertyValuation(house, ctx);
      let bestBuyer: { r: Resident; score: number; budget: number; reasons: string[]; spouse?: Resident } | null = null;
      let bestRejection = '暂无合适买家';
      let highestBudgetSeen = -1;

      for (const r of this.state.residents) {
        if (r.lifeStage === 'child') continue;
        // Skip already homeowners
        const curHome = this.getBuildingById(r.homeBuildingId);
        if (curHome?.property?.ownerKind === 'resident' && curHome.property.ownerResidentId === r.id) continue;
        const spouse = r.spouseId !== null ? this.getResidentById(r.spouseId) : undefined;
        if (spouse && spouse.id < r.id) continue; // evaluate couple once

        const profile = classifyResidentHousehold(r, this.state.residents, this.state.buildings);
        const report = evaluateHouseForProfile(house, val, profile, this.state.buildings, {
          askingSalePrice: prop.askingSalePrice,
          checkMode: 'sale',
        });

        if (report.eligibleSale) {
          if (!bestBuyer || report.score > bestBuyer.score) {
            bestBuyer = {
              r,
              spouse: spouse ?? undefined,
              score: report.score,
              budget: profile.purchaseBudget,
              reasons: report.reasons,
            };
          }
        } else if (profile.purchaseBudget > highestBudgetSeen) {
          highestBudgetSeen = profile.purchaseBudget;
          bestRejection = `${r.name}（${profile.label}）放弃：${report.blockers[0] ?? '条件不匹配'}`;
        }
      }

      if (bestBuyer) {
        const price = prop.askingSalePrice;
        const buyer = bestBuyer.r;
        const spouse = bestBuyer.spouse;
        const household = this.getCoResidentHousehold(buyer);
        const cap = getEffectiveHousingCap(house);
        const neededSlots = household.filter((m) => !house.residentIds.includes(m.id)).length;
        if (house.residentIds.length + neededSlots > cap) {
          prop.lastDecisionNote = `${buyer.name} 放弃：床位不足（实际同住 ${household.length} 人，当前容量 ${cap}）`;
          continue;
        }
        const totalAvailable = buyer.wealth + (spouse?.wealth ?? 0);
        if (totalAvailable < price) continue;

        // Move household atomically FIRST (guaranteed to fit after capacity check above)
        if (!this.relocateHousehold(household, house, '购置新宅迁出', 'sale')) continue;

        // Exact cash transfer from buyer (+ spouse if joint) to seller, with 5% transfer tax to city treasury
        const tax = round2(price * ECONOMY_CONFIG.propertyTransferTaxRate);
        const netToSeller = round2(price - tax);
        let buyerPaid = Math.min(buyer.wealth, price);
        buyer.wealth = round2(buyer.wealth - buyerPaid);
        const remain = round2(price - buyerPaid);
        if (remain > 0 && spouse) {
          spouse.wealth = round2(spouse.wealth - remain);
        }

        const sellerLabel = this.getOwnerLabel(prop);
        if (prop.ownerKind === 'player') {
          this.state.playerCash = round2((this.state.playerCash ?? 0) + netToSeller);
          this.state.treasury = round2(this.state.treasury + tax);
        } else {
          // City is seller: net + tax both end up in treasury (= full price)
          this.state.treasury = round2(this.state.treasury + price);
        }
        this.state.totals.transferTax = round2((this.state.totals.transferTax ?? 0) + tax);

        prop.ownerKind = 'resident';
        prop.ownerResidentId = buyer.id;
        prop.lastSalePrice = price;
        prop.lastSoldDay = this.state.day;
        prop.mode = 'public'; // now owner-occupied private home
        delete prop.tenantResidentId;
        delete prop.tenantFamilyId;
        delete prop.leaseRentDaily;
        delete prop.tenantSinceDay;
        prop.unpaidRentDays = 0;
        prop.lastDecisionNote = `${buyer.name} 以 $${price} 购入（估值 $${val.estimatedValue}，${bestBuyer.reasons[0] ?? '条件契合'}）`;

        this.pushPropertyTx({
          buildingId: house.id,
          buildingName: BUILDING_DEFS[house.defId].name,
          kind: 'sale',
          buyerLabel: buyer.name,
          sellerLabel,
          grossAmount: price,
          taxAmount: tax,
          netAmount: netToSeller,
          note: `交易过户税 $${tax}（5%）`,
        });
        this.pushResidentEvent(buyer, `以 $${price} 购入「${BUILDING_DEFS[house.defId].name}」成为业主`, 'move');
        this.pushCityEvent(`房产成交！「${buyer.name}」以 $${price} 从${sellerLabel}购入「${BUILDING_DEFS[house.defId].name}」`, 'good');
        appendBuildingHistory(this.state, house, {
          kind: 'sale',
          summary: `「${buyer.name}」以 $${price} 购入此宅成为私人业主`,
          actorName: buyer.name,
          cost: price,
        });
        this.geometryVersion++;
      } else {
        prop.lastDecisionNote = bestRejection;
      }
    }

    if (!rentHomes.length) return;
    const listings = rentHomes.map(house => ({
      house, val: evaluatePropertyValuation(house, ctx), prop: this.ensurePropertyState(house),
    }));
    const candidates = this.state.residents.flatMap(r => {
      if (r.lifeStage === 'child') return [];
      const home = this.getBuildingById(r.homeBuildingId);
      if (!home || home.property?.ownerKind === 'resident') return [];
      const spouse = r.spouseId !== null ? this.getResidentById(r.spouseId) : null;
      if (spouse && spouse.homeBuildingId === home.id && spouse.id < r.id) return [];
      const profile = classifyResidentHousehold(r, this.state.residents, this.state.buildings);
      const val = evaluatePropertyValuation(home, ctx);
      return listings.map(({ house, val: offer }) => ({
        r, home, house, ...compareRental(home, val, house, offer, profile, this.state.buildings),
      }));
    });
    // Resolve competing bids once per market round. Never sign two leases for the same family.
    candidates.sort((a, b) => Number(!!a.obstacle) - Number(!!b.obstacle)
      || b.gain - a.gain || b.score - a.score || a.r.id - b.r.id || a.house.id - b.house.id);
    const moved = new Set<number>();
    for (const { r, home, house, obstacle, detail } of candidates) {
      if (obstacle || moved.has(r.id) || house.residentIds.length) continue;
      const members = this.getCoResidentHousehold(r);
      if (members.some(m => moved.has(m.id))) continue;
      if (!this.relocateHousehold(members, house, '换租迁出', 'move_in', detail)) continue;
      for (const m of members) moved.add(m.id);
      const prop = this.ensurePropertyState(house);
      prop.tenantResidentId = r.id;
      prop.tenantFamilyId = r.familyId;
      prop.tenantSinceDay = this.state.day;
      prop.leaseRentDaily = prop.askingRentDaily;
      prop.unpaidRentDays = 0;
      prop.lastDecisionNote = `${r.name} 从 #${home.id} 搬来。${detail}。`;
      this.pushResidentEvent(r, `迁入「${BUILDING_DEFS[house.defId].name}」。${detail}。`, 'move');
      this.geometryVersion++;
    }
    const reviewed = new Set<number>();
    const explained = new Set<number>();
    for (const { r, home, house, obstacle, detail } of candidates) {
      if (moved.has(r.id)) continue;
      if (obstacle && !house.residentIds.length && !explained.has(house.id)) {
        house.property!.lastDecisionNote = `${r.name} 放弃租房，${obstacle}。`;
        explained.add(house.id);
      }
      if (reviewed.has(r.id)) continue;
      reviewed.add(r.id);
      // Only keep the latest comparison per resident during this stay. Repeated
      // viewings must not push purchases or former households out of the log.
      const summary = `${r.name} 看过 #${house.id} 后决定留下。${obstacle ?? '房子已租给别人'}。${detail}。`;
      const previous = home.houseHistory?.find(e => e.actorId === r.id && (e.kind === 'stay' || e.kind === 'move_in' || e.kind === 'move_out'));
      if (previous?.kind === 'stay') {
        if (previous.summary === summary) continue;
        home.houseHistory = home.houseHistory!.filter(e => e !== previous);
      }
      appendBuildingHistory(this.state, home, { kind: 'stay', actorId: r.id, actorName: r.name, summary });
    }
    for (const { house, prop } of listings) {
      if (!house.residentIds.length && !explained.has(house.id)) prop.lastDecisionNote = '暂无合适租客';
    }
  }

  private settleDailyRents(): void {
    for (const b of this.state.buildings) {
      const prop = b.property;
      if (!prop || prop.mode !== 'rent') continue;
      // Vacant rental properties strictly earn $0!
      if (b.residentIds.length === 0) {
        delete prop.tenantResidentId;
        delete prop.tenantFamilyId;
        delete prop.leaseRentDaily;
        delete prop.tenantSinceDay;
        continue;
      }
      const rent = prop.leaseRentDaily ?? prop.askingRentDaily;
      if (rent <= 0) continue;
      const payer =
        (prop.tenantResidentId !== undefined ? this.getResidentById(prop.tenantResidentId) : null) ??
        this.getResidentById(b.residentIds[0]!);
      if (!payer) continue;

      if (payer.wealth >= rent) {
        payer.wealth = round2(payer.wealth - rent);
        const tax = prop.ownerKind === 'city' ? 0 : round2(rent * ECONOMY_CONFIG.rentalTaxRate);
        const net = round2(rent - tax);
        if (prop.ownerKind === 'player') {
          this.state.playerCash = round2((this.state.playerCash ?? 0) + net);
          this.state.treasury = round2(this.state.treasury + tax);
        } else if (prop.ownerKind === 'resident' && prop.ownerResidentId !== undefined) {
          const owner = this.getResidentById(prop.ownerResidentId);
          if (owner) {
            owner.wealth = round2(owner.wealth + net);
            this.state.treasury = round2(this.state.treasury + tax);
          } else {
            this.state.treasury = round2(this.state.treasury + rent);
          }
        } else {
          this.state.treasury = round2(this.state.treasury + rent);
        }
        this.state.totals.rentalTax = round2((this.state.totals.rentalTax ?? 0) + tax);
        prop.totalRentCollected = round2(prop.totalRentCollected + rent);
        prop.unpaidRentDays = 0;
        this.pushPropertyTx({
          buildingId: b.id,
          buildingName: BUILDING_DEFS[b.defId].name,
          kind: 'rent',
          buyerLabel: payer.name,
          sellerLabel: this.getOwnerLabel(prop),
          grossAmount: rent,
          taxAmount: tax,
          netAmount: net,
          note: tax > 0 ? `含租赁所得税 $${tax}（10%）` : '市属公租直接入库',
        });
      } else {
        prop.unpaidRentDays = (prop.unpaidRentDays ?? 0) + 1;
        prop.lastDecisionNote = `租客「${payer.name}」资金不足，已欠租 ${prop.unpaidRentDays} 天（当日实收 $0）`;
        if (prop.unpaidRentDays >= 2) {
          const members = this.getCoResidentHousehold(payer);
          const alt = this.findFreeHome(b.id, true, members.length);
          if (alt && this.relocateHousehold(members, alt, '欠租迁出', 'move_in')) {
            this.pushResidentEvent(payer, `因无法负担租金搬出「${BUILDING_DEFS[b.defId].name}」`, 'warn');
          }
        }
      }
    }
  }

  checkMoneyConservation(): { left: number; right: number; diff: number } {
    const sumWealth = this.state.residents.reduce((s, r) => s + r.wealth, 0);
    const sumBiz = this.state.buildings.reduce((s, b) => s + b.businessFund, 0);
    const playerCash = this.state.playerCash ?? 0;
    const startingPlayerCash = this.state.startingPlayerCash ?? 0;
    const left = round2(this.state.treasury + playerCash + sumWealth + sumBiz);
    const t = this.state.totals;
    const inflow = t.residentArrivals + t.exports + t.tourism + t.milestoneGrants + t.startupCapital;
    const outflow = t.construction + t.upkeep + t.imports + t.residentDepartures;
    const right = round2(ECONOMY_CONFIG.startingTreasury + startingPlayerCash + inflow - outflow);
    return { left, right, diff: round2(Math.abs(left - right)) };
  }

  buildHudSnapshot(
    selectedBuildingId: number | null,
    selectedResidentId: number | null,
    compareIdA: number | null = null,
    compareIdB: number | null = null,
  ): HudSnapshot {
    const stats = this.getMilestoneStats();
    const housingCapacity = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected ? getEffectiveHousingCap(b) : 0),
      0,
    );
    const jobCapacity = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected && b.businessStatus !== 'suspended' ? BUILDING_DEFS[b.defId].jobCapacity : 0),
      0,
    );
    const strugglingBusinesses = this.state.buildings.filter(
      (b) => b.businessStatus === 'struggling' || b.businessStatus === 'suspended',
    ).length;
    const cathedral = this.state.buildings.find((b) => b.defId === 'landmark_cathedral' && b.roadConnected) ?? null;

    const currentUpkeep =
      this.state.roads.length * BUILDING_DEFS.road.dailyUpkeep +
      this.state.buildings.reduce((s, b) => s + BUILDING_DEFS[b.defId].dailyUpkeep, 0) +
      this.state.activePolicies.reduce((s, id) => s + (POLICIES.find((p) => p.id === id)?.dailyCost ?? 0), 0);
    const tourismEst = this.state.buildings.reduce(
      (s, b) => s + (b.roadConnected ? BUILDING_DEFS[b.defId].touristRevenuePerDay : 0),
      0,
    );
    const estIncomeTax = this.state.residents.reduce((s, r) => s + r.income * ECONOMY_CONFIG.incomeTaxRate, 0);
    const estPropTax =
      this.state.residents.filter((r) => r.lifeStage !== 'child' && r.wealth >= ECONOMY_CONFIG.dailyPropertyTaxPerResident).length *
      ECONOMY_CONFIG.dailyPropertyTaxPerResident;
    const lastHist = this.state.history[this.state.history.length - 1];
    const estimatedDailyNet = round2(
      lastHist ? lastHist.netTreasury : estIncomeTax + estPropTax + this.state.today.salesTax + tourismEst - currentUpkeep,
    );

    const avgHealth =
      stats.population > 0
        ? Math.round(this.state.residents.reduce((s, r) => s + r.health, 0) / stats.population)
        : 0;
    const marriedPairs = Math.floor(this.state.residents.filter((r) => r.spouseId !== null).length / 2);
    const educatedCount = this.state.residents.filter((r) => r.education !== 'basic').length;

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
            const type: RelationshipType = selR.relationshipTypes[Number(idStr)] ?? 'acquaintance';
            return other ? { id: other.id, name: other.name, score, type } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => b.score - a.score)
      : [];

    const cathedralVisitors = cathedral
      ? this.state.residents
          .filter((r) => r.targetBuildingId === cathedral.id && (r.activity === 'leisure' || r.activity === 'commuting_leisure'))
          .slice(0, 8)
          .map((r) => ({
            id: r.id,
            name: r.name,
            outfitColor: r.outfitColor,
            activity: (r.activity === 'leisure' ? 'praying' : 'visiting') as 'visiting' | 'praying',
          }))
      : [];

    const ctx = this.getValuationContext();
    const audit = this.checkMoneyConservation();
    const totalResidentWealth = round2(this.state.residents.reduce((s, r) => s + r.wealth, 0));
    const totalBusinessFund = round2(this.state.buildings.reduce((s, b) => s + b.businessFund, 0));
    const propertyPortfolio = {
      playerOwned: 0,
      selfUse: 0,
      rentedOccupied: 0,
      rentedVacant: 0,
      forSale: 0,
      soldPrivate: 0,
      totalRentCollected: 0,
    };
    const residentialSummaries: ResidentialSummary[] = [];
    for (const b of this.state.buildings) {
      if (BUILDING_DEFS[b.defId].housingCapacity <= 0) continue;
      const val = evaluatePropertyValuation(b, ctx);
      const p = b.property;
      const mode: PropertyMode = p?.mode ?? 'public';
      const ownerKind = p?.ownerKind ?? 'city';
      if (ownerKind === 'player') propertyPortfolio.playerOwned++;
      if (ownerKind === 'resident') propertyPortfolio.soldPrivate++;
      if (mode === 'self_use') propertyPortfolio.selfUse++;
      if (mode === 'rent') {
        if (b.residentIds.length > 0) propertyPortfolio.rentedOccupied++;
        else propertyPortfolio.rentedVacant++;
      }
      if (mode === 'sale') propertyPortfolio.forSale++;
      propertyPortfolio.totalRentCollected = round2(
        propertyPortfolio.totalRentCollected + (p?.totalRentCollected ?? 0),
      );
      residentialSummaries.push({
        id: b.id,
        label: `${BUILDING_DEFS[b.defId].name} #${b.id}${b.sourceBlueprintName ? ` (${b.sourceBlueprintName})` : ''}`,
        defId: b.defId,
        sourceBlueprintName: b.sourceBlueprintName,
        gx: b.gx,
        gz: b.gz,
        mode,
        ownerKind,
        occupancy: b.residentIds.length,
        capacity: getEffectiveHousingCap(b),
        buildCost: val.buildCost,
        estimatedValue: val.estimatedValue,
        suggestedDailyRent: val.suggestedDailyRent,
        askingRentDaily: p?.askingRentDaily ?? val.suggestedDailyRent,
        askingSalePrice: p?.askingSalePrice ?? val.estimatedValue,
        lastSalePrice: p?.lastSalePrice,
        totalRentCollected: p?.totalRentCollected ?? 0,
        leaseRentDaily: p?.leaseRentDaily,
      });
    }
    const selectedBuildingValuation =
      selB && BUILDING_DEFS[selB.defId].housingCapacity > 0
        ? evaluatePropertyValuation(selB, ctx)
        : null;
    const selectedBuildingViewings =
      selB && selectedBuildingValuation
        ? getRepresentativeArchetypes().map((profile) =>
            evaluateHouseForProfile(selB, selectedBuildingValuation, profile, this.state.buildings, {
              checkMode: selB.property?.mode === 'sale' ? 'sale' : 'rent',
            }),
          )
        : [];
    const selectedBuildingOwnerName =
      selB && BUILDING_DEFS[selB.defId].housingCapacity > 0
        ? selB.property
          ? this.getOwnerLabel(selB.property)
          : '市政府'
        : null;
    const selectedBusinessOwnerName =
      selB && selB.ownerResidentId
        ? (this.getResidentById(selB.ownerResidentId)?.name ?? '前店主')
        : null;
    const selectedBuildingWish =
      selB && BUILDING_DEFS[selB.defId].housingCapacity > 0
        ? deriveHouseholdWish(
            selB,
            selB.residentIds
              .map((id) => this.getResidentById(id))
              .filter((x): x is Resident => x !== null),
          )
        : null;
    const familySummaries = buildFamilySummaries(this.state);
    const blueprintTwinPairs = buildBlueprintTwinPairs(this.state);
    const twinHouseSummaries = this.state.buildings
      .filter((b) => BUILDING_DEFS[b.defId].housingCapacity > 0)
      .slice(0, 32)
      .map((b) => buildBlueprintTwinSide(b, this.state));
    const businessSummaries: BusinessSummary[] = this.state.buildings
      .filter((b) => isCommercialLot(b))
      .map((b) => ({
        id: b.id,
        label: getShopDisplayLabel(b),
        defId: b.defId,
        gx: b.gx,
        gz: b.gz,
        businessStatus: b.businessStatus,
        statusReason: b.statusReason ?? buildShopStatusReason(b),
        ownerResidentId: b.ownerResidentId ?? null,
        ownerName: b.ownerResidentId ? (this.getResidentById(b.ownerResidentId)?.name ?? '前店主') : '开放招商',
        founderName: b.founderName,
        successionCount: b.successionCount ?? 0,
        businessFund: round2(b.businessFund),
        ownerInvestedCapital: round2(b.ownerInvestedCapital ?? 0),
        ownerDividendsPaid: round2(b.ownerDividendsPaid ?? 0),
        todayCustomers: b.todayCustomers,
        lastDayCustomers: b.lastDayCustomers,
        dailyCustomerCap: getEffectiveCustomerCap(b),
        todayRevenue: round2(b.todayRevenue),
        lastDayRevenue: round2(b.lastDayRevenue),
        daysUnprofitable: b.daysUnprofitable,
        outdoorSeats: b.commercialDesign?.outdoorSeats ?? 2,
        isMixedUse: isMixedUseBuilding(b),
        revenueHistory: [...(b.revenueHistory ?? [])],
        customerHistory: [...(b.customerHistory ?? [])],
        allowEntrepreneurTakeover: b.allowEntrepreneurTakeover !== false,
      }));
    const makeCompareEntry = (id: number | null): PropertyCompareEntry | null => {
      if (id === null) return null;
      const b = this.getBuildingById(id);
      if (!b || BUILDING_DEFS[b.defId].housingCapacity <= 0) return null;
      const val = evaluatePropertyValuation(b, ctx);
      const checkMode = b.property?.mode === 'sale' ? 'sale' : 'rent';
      const viewings = getRepresentativeArchetypes().map((profile) =>
        evaluateHouseForProfile(b, val, profile, this.state.buildings, { checkMode }),
      );
      return {
        id: b.id,
        label: `${BUILDING_DEFS[b.defId].name} #${b.id}${b.sourceBlueprintName ? ` (${b.sourceBlueprintName})` : ''}`,
        defId: b.defId,
        sourceBlueprintName: b.sourceBlueprintName,
        gx: b.gx,
        gz: b.gz,
        mode: b.property?.mode ?? 'public',
        ownerName: b.property ? this.getOwnerLabel(b.property) : '市政府',
        occupancy: b.residentIds.length,
        capacity: getEffectiveHousingCap(b),
        askingRentDaily: b.property?.askingRentDaily ?? val.suggestedDailyRent,
        askingSalePrice: b.property?.askingSalePrice ?? val.estimatedValue,
        lastSalePrice: b.property?.lastSalePrice,
        totalRentCollected: b.property?.totalRentCollected ?? 0,
        lastDecisionNote: b.property?.lastDecisionNote,
        valuation: val,
        viewings,
      };
    };
    const comparePair =
      compareIdA !== null || compareIdB !== null
        ? { a: makeCompareEntry(compareIdA), b: makeCompareEntry(compareIdB) }
        : undefined;

    return {
      cityName: this.state.cityName,
      gameMode: this.getGameMode(),
      entrepreneurshipEnabled: this.state.entrepreneurshipEnabled !== false,
      creativeWaivedConstruction: round2(this.state.totals.creativeWaivedConstruction ?? 0),
      day: this.state.day,
      hour: this.currentHour,
      speed: this.state.speed,
      treasury: round2(this.state.treasury),
      playerCash: round2(this.state.playerCash ?? 0),
      playerHomeBuildingId: this.state.playerHomeBuildingId ?? null,
      conservationDiff: audit.diff,
      totalResidentWealth,
      totalBusinessFund,
      propertyPortfolio,
      propertyTransactions: (this.state.propertyTransactions ?? []).slice(0, 40),
      residentialSummaries,
      estimatedDailyNet,
      lastFullDayNet: lastHist?.netTreasury ?? 0,
      travelers: (this.state.travelers ?? []).map(t => {
        const { path, ...guest } = t;
        const home = t.application && this.settlementHome(t);
        return { ...guest, housing: home ? `${BUILDING_DEFS[home.defId].name} #${home.id}` +
          (home.property?.mode === 'rent' ? `，每天 $${home.property.askingRentDaily}` : '') : undefined };
      }),
      population: stats.population,
      housingCapacity,
      employedCount: stats.employedCount,
      jobCapacity,
      unemploymentRate: stats.population > 0 ? 1 - stats.employmentRate : 0,
      avgHappiness: Math.round(stats.avgHappiness),
      avgHealth,
      marriedPairs,
      educatedCount,
      activeShops: stats.activeShops,
      strugglingBusinesses,
      buildingCount: this.state.buildings.length,
      roadCount: this.state.roads.length,
      hasCathedral: cathedral !== null,
      cathedralBuildingId: cathedral?.id ?? null,
      activePolicies: [...this.state.activePolicies],
      milestone: {
        reputation: {
          score: communityReputation(stats), happy: stats.happyNeighbors, specialties: stats.specialtyCount,
          settled: stats.settledNeighbors, seasons: stats.festivalSeasons,
        },
        currentMilestoneId: nextM?.id ?? null,
        name: nextM ? nextM.name : '万象微城已达成',
        subtitle: nextM ? nextM.subtitle : '全部发展阶段已圆满达成！',
        requirements: nextM ? nextM.evaluate(stats) : [],
        unlockedIds: [...this.state.unlockedMilestones],
        allCompleted: nextM === null,
      },
      diagnostics: this.getDiagnostics(),
      onboarding: this.getOnboardingSteps(),
      recentEvents: this.state.cityEvents.slice(0, 14),
      today: { ...this.state.today },
      totals: { ...this.state.totals },
      history: [...this.state.history],
      residentList: this.state.residents.slice(0, 120).map((r) => ({
        id: r.id,
        name: r.name,
        age: r.age,
        lifeStage: r.lifeStage,
        personality: r.personality,
        education: r.education,
        happiness: Math.round(r.happiness),
        health: Math.round(r.health),
        wealth: Math.round(r.wealth),
        activity: r.activity,
        hasJob: r.workplaceId !== null,
        familyId: r.familyId,
        spouseId: r.spouseId,
      })),
      cathedralVisitors,
      selectedBuilding: selB ? structuredClone(selB) : null,
      selectedBuildingValuation,
      selectedBuildingViewings,
      selectedBuildingOwnerName,
      selectedBusinessOwnerName,
      businessSummaries,
      familySummaries,
      blueprintTwinPairs,
      twinHouseSummaries,
      cityChronicle: (this.state.cityChronicle ?? []).slice(0, 80),
      pinnedFamilyIds: [...(this.state.pinnedFamilyIds ?? [])],
      pinnedResidentIds: [...(this.state.pinnedResidentIds ?? [])],
      selectedBuildingWish,
      seasonInfo: buildSeasonCalendarInfo(this.state),
      activeSpecialties: [...(this.state.activeSpecialties ?? [])],
      activeFestival: this.state.activeFestival ? structuredClone(this.state.activeFestival) : null,
      festivalHistory: [...(this.state.festivalHistory ?? [])],
      comparePair,
      selectedResident: selR ? structuredClone(selR) : null,
      selectedResidentHomeName: selR
        ? BUILDING_DEFS[this.getBuildingById(selR.homeBuildingId)?.defId ?? 'house_detached'].name
        : null,
      selectedResidentJobName:
        selR && selR.workplaceId !== null
          ? (this.getBuildingById(selR.workplaceId) ? BUILDING_DEFS[this.getBuildingById(selR.workplaceId)!.defId].name : null)
          : null,
      selectedResidentSpouseName:
        selR && selR.spouseId !== null ? (this.getResidentById(selR.spouseId)?.name ?? null) : null,
      selectedResidentRelations,
      selectedBuildingPeople,
    };
  }

  buildResidentSyncBuffer(): Float32Array {
    const people = [...this.state.residents, ...(this.state.travelers ?? [])];
    const arr = new Float32Array(people.length * RESIDENT_SYNC_STRIDE);
    for (let i = 0; i < people.length; i++) {
      const r = people[i]!;
      const o = i * RESIDENT_SYNC_STRIDE;
      let heading = 0;
      if (r.pathIndex < r.path.length) {
        const wp = r.path[r.pathIndex]!;
        heading = Math.atan2(wp.x - r.x, wp.z - r.z);
      }
      const target = r.targetBuildingId !== null ? this.getBuildingById(r.targetBuildingId) : null;
      arr[o] = r.id;
      arr[o + 1] = r.x;
      arr[o + 2] = r.z;
      arr[o + 3] = r.outfitColor ?? OUTFIT_PALETTES[r.id % OUTFIT_PALETTES.length]!;
      arr[o + 4] = ACTIVITY_CODES[r.activity];
      arr[o + 12] = 'stage' in r ? r.lodgingId : r.homeBuildingId;
      arr[o + 5] = heading;
      arr[o + 6] = 'stage' in r ? r.satisfaction : r.happiness;
      arr[o + 7] = r.hairColor ?? HAIR_COLORS[r.id % HAIR_COLORS.length]!;
      arr[o + 8] = !('stage' in r) && r.lifeStage === 'child' ? 0.68 : 1.0;
      arr[o + 9] = target?.defId === 'landmark_cathedral' ? 1 : 0;
      arr[o + 10] = target?.id ?? -1;
      arr[o + 11] = r.activity === 'working' && target?.defId === 'shop_cafe' ? -2
        : r.pathIndex >= r.path.length ? r.shopSeat ?? -1 : -1;
    }
    return arr;
  }
}
