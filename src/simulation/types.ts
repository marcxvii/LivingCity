import type { BuildingDefId } from '../content/buildings';
import type { PersonalityId } from '../content/residents';
import type { MilestoneRequirement } from '../content/milestones';
import type { RngState } from './rng';

export type SimSpeed = 0 | 1 | 2 | 4;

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
  roadConnected: boolean; // adjacent to a road connected to the external highway
  hasAnyAdjacentRoad: boolean;
  builtDay: number;
  // Economy (for commercial & employment)
  businessFund: number;
  businessStatus: BusinessStatus;
  daysUnprofitable: number;
  todayRevenue: number;
  todayPayroll: number;
  todayImports: number;
  todayCustomers: number;
  lastDayRevenue: number;
  lastDayPayroll: number;
  lastDayCustomers: number;
  // Cached occupancy IDs (kept in sync with resident records)
  residentIds: number[];
  workerIds: number[];
  // Aesthetic variant index (0..2) derived deterministically
  variant: number;
  // Cached door/access world XZ
  accessCell: { x: number; z: number } | null;
}

export interface ResidentEvent {
  id: number;
  day: number;
  hour: number;
  text: string;
  kind: 'move' | 'job' | 'money' | 'social' | 'civic' | 'warn';
}

export interface ResidentNeeds {
  energy: number; // 0..100
  hunger: number; // 0..100
  social: number; // 0..100
  fun: number; // 0..100
}

export interface Resident {
  id: number;
  name: string;
  age: number;
  personality: PersonalityId;
  outfitColor: number;
  hairColor: number;
  homeBuildingId: number;
  workplaceId: number | null;
  wealth: number;
  happiness: number; // 0..100
  needs: ResidentNeeds;
  activity: ResidentActivity;
  targetBuildingId: number | null;
  // World position + smooth waypoint path (authoritative for sync & interpolation)
  x: number;
  z: number;
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  moveSpeed: number; // meters per game-hour
  // Timers & state trackers
  activityTimerHours: number;
  unhappyHours: number;
  workHoursToday: number;
  lastWagePaid: number;
  // Social relationships: residentId -> score (0..100)
  relationships: Record<number, number>;
  // Real chronological simulation events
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
  day: number; // starts at 1
  hour: number; // 0..24
  totalHours: number;
  speed: SimSpeed;
  treasury: number;
  // Map occupancy
  roads: number[]; // sorted cellKey array (serialized cleanly)
  connectedRoads: number[]; // BFS-connected cellKey array
  buildings: BuildingInstance[];
  // Entities
  residents: Resident[];
  // ID sequences
  nextBuildingId: number;
  nextResidentId: number;
  nextEventId: number;
  // Economy
  totals: FinancialTotals;
  today: TodayLedger;
  history: DailyLedgerSnapshot[];
  // Progression
  unlockedMilestones: number[];
  // Recent city feed
  cityEvents: CityEventLog[];
}

export interface HudMilestoneInfo {
  currentMilestoneId: number | null; // null = all unlocked
  name: string;
  subtitle: string;
  requirements: MilestoneRequirement[];
  unlockedIds: number[];
  allCompleted: boolean;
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
  activeShops: number;
  strugglingBusinesses: number;
  buildingCount: number;
  roadCount: number;
  milestone: HudMilestoneInfo;
  diagnostics: CityDiagnostic[];
  onboarding: OnboardingStep[];
  recentEvents: CityEventLog[];
  today: TodayLedger;
  totals: FinancialTotals;
  history: DailyLedgerSnapshot[];
  selectedBuilding: BuildingInstance | null;
  selectedResident: Resident | null;
  selectedResidentHomeName: string | null;
  selectedResidentJobName: string | null;
  selectedResidentRelations: Array<{ id: number; name: string; score: number }>;
  selectedBuildingPeople: Array<{ id: number; name: string; role: '住户' | '员工'; happiness: number; activity: ResidentActivity }>;
}

export interface CommandResult {
  ok: boolean;
  code: string;
  message: string;
  cost?: number;
  placedIds?: number[];
  warning?: string;
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
  warning?: string;
  cost: number;
  roadConnected: boolean;
}

export type UndoAction =
  | { kind: 'remove_building'; buildingId: number; refund: number }
  | { kind: 'remove_roads'; roadKeys: number[]; refund: number }
  | { kind: 'restore_building'; building: BuildingInstance; costPaid: number }
  | { kind: 'restore_roads'; roadKeys: number[]; costPaid: number };
