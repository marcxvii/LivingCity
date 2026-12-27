import type { BuildingDefId } from '../content/buildings';
import type { PolicyId } from '../content/policies';
import type {
  EducationLevel,
  LifeStage,
  PersonalityId,
  RelationshipType,
} from '../content/residents';
import type { MilestoneRequirement } from '../content/milestones';
import type { AutoRoadPlan, RoadSource } from '../world/autoRoad';
import type { HouseDesign } from '../house/houseTypes';
import type { RngState } from './rng';

export type SimSpeed = 0 | 1 | 2 | 4 | 20;

export type BusinessStatus = 'active' | 'no_road' | 'no_staff' | 'struggling' | 'suspended' | 'n_a';

export type ResidentActivity =
  | 'home_rest'
  | 'commuting_work'
  | 'working'
  | 'commuting_shop'
  | 'shopping'
  | 'commuting_leisure'
  | 'leisure'
  | 'commuting_home';

export interface BuildingInstance {
  id: number;
  defId: BuildingDefId;
  gx: number;
  gz: number;
  rotation: number; // 0, 1, 2, 3 (×90°)
  /** Optional arbitrary facing angle in degrees (0..359) for free-oriented placement. */
  yawDeg?: number;
  /** Optional player-editable exterior shell, roof, rooms & interior furniture. */
  customDesign?: HouseDesign;
  /** Pure provenance metadata when placed from the personal blueprint library. */
  sourceBlueprintId?: string;
  sourceBlueprintName?: string;
  level: 1 | 2 | 3; // autonomous residential upgrade tier!
  upgradeProgress: number; // 0..100
  roadConnected: boolean;
  hasAnyAdjacentRoad: boolean;
  builtDay: number;
  businessFund: number;
  businessStatus: BusinessStatus;
  daysUnprofitable: number;
  suspendedDays: number;
  todayRevenue: number;
  todayPayroll: number;
  todayImports: number;
  todayCustomers: number;
  lastDayRevenue: number;
  lastDayPayroll: number;
  lastDayCustomers: number;
  residentIds: number[];
  workerIds: number[];
  variant: number;
  accessCell: { x: number; z: number } | null;
}

export interface ResidentEvent {
  id: number;
  day: number;
  hour: number;
  text: string;
  kind: 'move' | 'job' | 'money' | 'social' | 'civic' | 'warn' | 'family' | 'edu';
}

export interface ResidentNeeds {
  energy: number;
  hunger: number;
  social: number;
  fun: number;
}

export interface Resident {
  id: number;
  name: string;
  gender: 'male' | 'female';
  age: number;
  ageDaysAccum: number;
  lifeStage: LifeStage;
  personality: PersonalityId;
  outfitColor: number;
  hairColor: number;
  // Family & lineage
  familyId: number;
  spouseId: number | null;
  parentIds: number[];
  childrenIds: number[];
  // Career & education
  homeBuildingId: number;
  workplaceId: number | null;
  jobLevel: 1 | 2 | 3;
  education: EducationLevel;
  educationProgress: number; // 0..100
  // Life metrics
  wealth: number;
  income: number; // latest effective daily wage
  health: number; // 0..100
  happiness: number; // 0..100
  aspiration: string;
  needs: ResidentNeeds;
  activity: ResidentActivity;
  targetBuildingId: number | null;
  // Spatial motion
  x: number;
  z: number;
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  moveSpeed: number;
  // Trackers
  activityTimerHours: number;
  unhappyHours: number;
  workHoursToday: number;
  lastWagePaid: number;
  relationships: Record<number, number>;
  relationshipTypes: Record<number, RelationshipType>;
  events: ResidentEvent[];
}

export interface CityEventLog {
  id: number;
  day: number;
  hour: number;
  text: string;
  severity: 'info' | 'good' | 'warn';
}

export interface FinancialTotals {
  residentArrivals: number;
  exports: number;
  tourism: number;
  milestoneGrants: number;
  startupCapital: number;
  construction: number;
  upkeep: number;
  imports: number;
  residentDepartures: number;
  incomeTax: number;
  salesTax: number;
  propertyTax: number;
}

export interface DailyLedgerSnapshot {
  day: number;
  incomeTax: number;
  salesTax: number;
  propertyTax: number;
  tourism: number;
  exports: number;
  upkeep: number;
  construction: number;
  netTreasury: number;
  population: number;
  avgHappiness: number;
  avgHealth: number;
}

export interface TodayLedger {
  incomeTax: number;
  salesTax: number;
  propertyTax: number;
  tourism: number;
  exports: number;
  upkeep: number;
  construction: number;
}

export interface CityDiagnostic {
  id: string;
  severity: 'warn' | 'critical';
  title: string;
  reason: string;
  suggestion: string;
  focusBuildingId?: number;
  focusWorldPos?: [number, number];
}

export interface OnboardingStep {
  id: string;
  title: string;
  why: string;
  done: boolean;
}

export interface CitySimState {
  schemaVersion: number;
  cityName: string;
  rng: RngState;
  day: number;
  hour: number;
  totalHours: number;
  pendingHours?: number; // Travel already simulated since the last economy tick.
  arrivalCooldownHours?: number;
  speed: SimSpeed;
  treasury: number;
  roads: number[];
  connectedRoads: number[];
  /** Per-cell road provenance; missing entries default to 'manual' to protect legacy saves. */
  roadSources?: Record<number, RoadSource>;
  /** Road cell keys explicitly locked by the player (never auto-pruned). */
  lockedRoads?: number[];
  buildings: BuildingInstance[];
  residents: Resident[];
  activePolicies: PolicyId[];
  nextBuildingId: number;
  nextResidentId: number;
  nextFamilyId: number;
  nextEventId: number;
  totals: FinancialTotals;
  today: TodayLedger;
  history: DailyLedgerSnapshot[];
  unlockedMilestones: number[];
  cityEvents: CityEventLog[];
}

export interface HudMilestoneInfo {
  currentMilestoneId: number | null;
  name: string;
  subtitle: string;
  requirements: MilestoneRequirement[];
  unlockedIds: number[];
  allCompleted: boolean;
}

export interface ResidentListItem {
  id: number;
  name: string;
  age: number;
  lifeStage: LifeStage;
  personality: PersonalityId;
  education: EducationLevel;
  happiness: number;
  health: number;
  wealth: number;
  activity: ResidentActivity;
  hasJob: boolean;
  familyId: number;
  spouseId: number | null;
}

export interface HudSnapshot {
  cityName: string;
  day: number;
  hour: number;
  speed: SimSpeed;
  treasury: number;
  estimatedDailyNet: number;
  lastFullDayNet: number;
  population: number;
  housingCapacity: number;
  employedCount: number;
  jobCapacity: number;
  unemploymentRate: number;
  avgHappiness: number;
  avgHealth: number;
  marriedPairs: number;
  educatedCount: number;
  activeShops: number;
  strugglingBusinesses: number;
  buildingCount: number;
  roadCount: number;
  hasCathedral: boolean;
  cathedralBuildingId: number | null;
  activePolicies: PolicyId[];
  milestone: HudMilestoneInfo;
  diagnostics: CityDiagnostic[];
  onboarding: OnboardingStep[];
  recentEvents: CityEventLog[];
  today: TodayLedger;
  totals: FinancialTotals;
  history: DailyLedgerSnapshot[];
  residentList: ResidentListItem[];
  cathedralVisitors: Array<{ id: number; name: string; outfitColor: number; activity: 'visiting' | 'praying' }>;
  selectedBuilding: BuildingInstance | null;
  selectedResident: Resident | null;
  selectedResidentHomeName: string | null;
  selectedResidentJobName: string | null;
  selectedResidentSpouseName: string | null;
  selectedResidentRelations: Array<{ id: number; name: string; score: number; type: RelationshipType }>;
  selectedBuildingPeople: Array<{ id: number; name: string; role: '住户' | '员工'; happiness: number; activity: ResidentActivity }>;
}

export interface CommandResult {
  ok: boolean;
  code: string;
  message: string;
  cost?: number;
  placedIds?: number[];
  warning?: string;
  autoRoad?: AutoRoadPlan;
}

export interface PlaceBuildingOptions {
  autoRoad?: boolean;
  yawDeg?: number;
  customDesign?: HouseDesign;
  sourceBlueprintId?: string;
  sourceBlueprintName?: string;
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
  warning?: string;
  cost: number;
  roadConnected: boolean;
  autoRoad?: AutoRoadPlan;
}

export type UndoAction =
  | {
      kind: 'remove_building';
      buildingId: number;
      refund: number;
      addedAutoRoads?: number[];
      removedAutoRoads?: Array<{ key: number; source: RoadSource }>;
    }
  | { kind: 'remove_roads'; roadKeys: number[]; refund: number }
  | {
      kind: 'restore_building';
      building: BuildingInstance;
      costPaid: number;
    }
  | {
      kind: 'restore_roads';
      roadKeys: number[];
      costPaid: number;
      sources?: Array<{ key: number; source: RoadSource }>;
    }
  | {
      kind: 'move_building';
      buildingId: number;
      prevGx: number;
      prevGz: number;
      prevRotation: number;
      prevYawDeg?: number;
      addedAutoRoads: number[];
      removedAutoRoads: Array<{ key: number; source: RoadSource }>;
      prevResidentCoords: Array<{ id: number; x: number; z: number }>;
    }
  | {
      kind: 'update_house_design';
      buildingId: number;
      prevDesign: HouseDesign | undefined;
      prevYawDeg: number | undefined;
      treasuryDelta: number;
    };
