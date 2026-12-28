import type { Landscape } from '../world/mapConfig';
import type { BuildingDefId } from '../content/buildings';
import type { PolicyId } from '../content/policies';
import type {
  EducationLevel,
  LifeStage,
  PersonalityId,
  RelationshipType,
  ResidentNationality,
} from '../content/residents';
import type { MilestoneRequirement } from '../content/milestones';
import type { AutoRoadPlan, RoadSource } from '../world/autoRoad';
import type { RoadStyleId } from '../world/roadStyles';
import type { HouseDesign } from '../house/houseTypes';
import type { CommercialDesign } from '../content/commercial';
import type { FurnitureDefId } from '../content/furniture';
import type { CitySpecialtyId, FestivalKind, SeasonId } from '../content/seasonsAndCivic';
import type { RngState } from './rng';
import type { TravelerArrivalDiagnosis } from './travelers';

export type SimSpeed = 0 | 1 | 2 | 4 | 20;

export type GameMode = 'life_economy' | 'creative';

export type BusinessStatus = 'active' | 'no_road' | 'no_staff' | 'struggling' | 'suspended' | 'n_a';

export type PropertyMode = 'short_stay' | 'public' | 'self_use' | 'rent' | 'sale';
export type PropertyOwnerKind = 'city' | 'player' | 'resident';
export type HouseholdArchetypeId = 'graduate' | 'family_with_kids' | 'senior' | 'artist' | 'worker';

export interface PropertyState {
  ownerKind: PropertyOwnerKind;
  ownerResidentId?: number;
  mode: PropertyMode;
  askingRentDaily: number;
  askingSalePrice: number;
  lastSalePrice?: number;
  totalRentCollected: number;
  leaseRentDaily?: number;
  tenantFamilyId?: number;
  tenantResidentId?: number;
  /** Actual game day the current tenant household moved in (`02-11`). */
  tenantSinceDay?: number;
  unpaidRentDays?: number;
  listedDay?: number;
  lastSoldDay?: number;
  lastDecisionNote?: string;
}

export interface PropertyTransaction {
  id: number;
  day: number;
  hour: number;
  buildingId: number;
  buildingName: string;
  kind: 'sale' | 'rent' | 'acquire' | 'tax' | 'refund';
  buyerLabel: string;
  sellerLabel: string;
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  note: string;
}

export interface PropertyValuation {
  buildingId: number;
  buildCost: number;
  landValue: number;
  riverViewBonus: number;
  structureValue: number;
  decorValue: number;
  locationBonus: number;
  schoolBonus: number;
  healthBonus: number;
  quietBonus: number;
  commerceBonus: number;
  ageAdjustment: number;
  supplyDemandAdjustment: number;
  estimatedValue: number;
  suggestedDailyRent: number;
  areaM2: number;
  bedroomCount: number;
  bedCapacity: number;
  windowCount: number;
  comfortScore: number;
  breakdown: Array<{ key: string; label: string; value: number }>;
}

export interface PropertyViewingReport {
  archetype: HouseholdArchetypeId;
  label: string;
  householdSize: number;
  requiredBeds: number;
  dailyRentBudget: number;
  purchaseBudget: number;
  eligibleRent: boolean;
  eligibleSale: boolean;
  score: number;
  reasons: string[];
  blockers: string[];
  residentName?: string;
}

export interface ResidentialSummary {
  id: number;
  label: string;
  defId: BuildingDefId;
  sourceBlueprintName?: string;
  gx: number;
  gz: number;
  mode: PropertyMode;
  ownerKind: PropertyOwnerKind;
  occupancy: number;
  capacity: number;
  buildCost: number;
  estimatedValue: number;
  suggestedDailyRent: number;
  askingRentDaily: number;
  askingSalePrice: number;
  lastSalePrice?: number;
  totalRentCollected: number;
  leaseRentDaily?: number;
}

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
  bookingsPaused?: boolean;
  id: number;
  defId: BuildingDefId;
  gx: number;
  gz: number;
  rotation: number; // 0, 1, 2, 3 (×90°)
  /** Optional arbitrary facing angle in degrees (0..359) for free-oriented placement. */
  yawDeg?: number;
  /** Optional player-editable exterior shell, roof, rooms & interior furniture. */
  homeControls?: { lightsOn: boolean; openWindows: string[] };
  customDesign?: HouseDesign;
  /** Whether residents may spend personal savings to add furniture (`02-09`). Protected when `decorLocked` or `self_use`. */
  allowResidentDecor?: boolean;
  /** Player lock protecting hand-crafted interior design from autonomous resident purchases (`02-09`). */
  decorLocked?: boolean;
  /** Heritage preservation flag protecting old buildings from accidental demolition (`02-09`). */
  isPreserved?: boolean;
  /** Day the building was marked as preserved, if any. */
  preservedDay?: number;
  /** Count of furniture pieces residents bought themselves inside this house. */
  residentDecorCount?: number;
  /** Per-building chronicle of moves, births, upgrades, resident decor, and shop milestones. */
  houseHistory?: BuildingHistoryEntry[];
  /** Previous families who lived here and moved on or passed away. */
  formerFamilies?: FormerFamilyRecord[];
  /** Optional customizable storefront theme, sign, awning & outdoor seating (`02-08`). */
  commercialDesign?: CommercialDesign;
  /** Pure provenance metadata when placed from the commercial blueprint library. */
  sourceCommercialBlueprintId?: string;
  sourceCommercialBlueprintName?: string;
  /** Entrepreneur resident who owns/operates this shop (separate from residential property owner). */
  ownerResidentId?: number | null;
  founderName?: string;
  ownerInvestedCapital?: number;
  ownerDividendsPaid?: number;
  entrepreneurSinceDay?: number;
  successionCount?: number;
  /** Whether eligible residents may autonomously invest personal wealth to open/take over this lot. */
  allowEntrepreneurTakeover?: boolean;
  /** Trailing 7-day revenue & customer history for side-by-side shop comparison. */
  revenueHistory?: number[];
  receipts?: import('./cafe').Sale[];
  reopening?: string;
  customerHistory?: number[];
  /** Human-readable explanation of current shop state (thriving, low traffic, suspended, etc.). */
  statusReason?: string;
  /** Pure provenance metadata when placed from the personal blueprint library. */
  sourceBlueprintId?: string;
  sourceBlueprintName?: string;
  /** True if placed under Creative Mode with waived construction cost (demolish refunds $0). */
  builtFree?: boolean;
  /** Optional real estate ownership & market listing state (`02-04`). */
  property?: PropertyState;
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
  nationality?: ResidentNationality;
  familyName?: string;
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
  /** Actual game day this resident moved into their current home (`02-11`). */
  homeMovedInDay?: number;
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
  shopSeat?: number;
  path: Array<{ x: number; z: number }>;
  pathIndex: number;
  moveSpeed: number;
  // Trackers
  activityTimerHours: number;
  unhappyHours: number;
  settlement?: { expectations: BuildingDefId[]; vocation: string; concern?: string; hours: number };
  workHoursToday: number;
  lastWagePaid: number;
  relationships: Record<number, number>;
  relationshipTypes: Record<number, RelationshipType>;
  events: ResidentEvent[];
}

export type FamilyWishKind =
  | 'kids_room'
  | 'study_corner'
  | 'dining_warmth'
  | 'art_decor'
  | 'cozy_living'
  | 'marriage'
  | 'education'
  | 'start_business'
  | 'retirement'
  | 'content';

export interface HouseholdWish {
  kind: FamilyWishKind;
  title: string;
  detail: string;
  desiredFurniture?: FurnitureDefId;
  estimatedCost?: number;
  canAfford: boolean;
}

export type BuildingHistoryKind =
  | 'built'
  | 'move_in'
  | 'move_out'
  | 'stay'
  | 'decor_resident'
  | 'decor_player'
  | 'birth'
  | 'marriage'
  | 'passing'
  | 'upgrade'
  | 'sale'
  | 'moved'
  | 'preserve'
  | 'shop_open'
  | 'shop_inherit'
  | 'festival';

export interface BuildingHistoryEntry {
  id: number;
  day: number;
  hour: number;
  kind: BuildingHistoryKind;
  summary: string;
  actorId?: number;
  actorName?: string;
  cost?: number;
  furnitureDefId?: FurnitureDefId;
}

export interface FormerFamilyRecord {
  familyId: number;
  familyName: string;
  fromDay: number;
  toDay: number;
  note: string;
}

export type CityChronicleCategory = 'family' | 'home' | 'shop' | 'city';

export interface CityChronicleEntry {
  id: number;
  day: number;
  hour: number;
  category: CityChronicleCategory;
  title: string;
  detail: string;
  buildingId?: number;
  familyId?: number;
  residentId?: number;
}

export interface FamilyMemberNode {
  id: number;
  name: string;
  gender: 'male' | 'female';
  age: number;
  lifeStage: LifeStage;
  personality: PersonalityId;
  education: EducationLevel;
  spouseId: number | null;
  parentIds: number[];
  childrenIds: number[];
  homeBuildingId: number;
  workplaceId: number | null;
  wealth: number;
  happiness: number;
  aspiration: string;
  generation: number;
  pinned: boolean;
}

export interface FamilySummary {
  familyId: number;
  familyName: string;
  memberCount: number;
  generations: number;
  totalWealth: number;
  avgHappiness: number;
  homeBuildingId: number | null;
  homeLabel: string;
  sourceBlueprintName?: string;
  isPreservedHome: boolean;
  ownedShops: Array<{ id: number; label: string }>;
  foundedShops: Array<{ id: number; label: string }>;
  wish: HouseholdWish | null;
  residentDecorItems: Array<{ name: string; addedBy: string; day: number }>;
  members: FamilyMemberNode[];
  recentMemories: BuildingHistoryEntry[];
  pinned: boolean;
}

export interface BlueprintTwinComparisonSide {
  buildingId: number;
  label: string;
  defId: BuildingDefId;
  sourceBlueprintId?: string;
  sourceBlueprintName?: string;
  gx: number;
  gz: number;
  builtDay: number;
  isPreserved: boolean;
  decorLocked: boolean;
  allowResidentDecor: boolean;
  familyId: number | null;
  familyName: string;
  occupants: Array<{ id: number; name: string; age: number; lifeStage: LifeStage; personality: PersonalityId; wealth: number }>;
  wish: HouseholdWish | null;
  bedCapacity: number;
  comfortScore: number;
  originalFurnitureCount: number;
  residentAddedFurniture: Array<{ id: string; name: string; addedBy: string; day: number; note?: string }>;
  formerFamilies: FormerFamilyRecord[];
  history: BuildingHistoryEntry[];
}

export interface BlueprintTwinPair {
  key: string;
  blueprintName: string;
  buildingIds: number[];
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
  rentalTax?: number;
  transferTax?: number;
  /** Construction cost waived by Creative Mode (tracked separately; never enters treasury/cash). */
  creativeWaivedConstruction?: number;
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
  visitorRetail?: number;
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

export type Traveler = Pick<Resident, 'id' | 'name' | 'personality' | 'x' | 'z' | 'targetBuildingId' |
  'path' | 'pathIndex' | 'moveSpeed' | 'shopSeat' | 'activity'> & {
  familyName: string;
  nationality: ResidentNationality;
  outfitColor?: number;
  hairColor?: number;
  hobbies: string[];
  vocation: string;
  expectations: BuildingDefId[];
  visited: BuildingDefId[];
  lodgingId: number;
  stage: 'arriving' | 'resting' | 'outbound' | 'visiting' | 'returning' | 'leaving';
  budget: number;
  initialBudget: number;
  stayDaysLeft: number;
  satisfaction: number;
  application?: { renewals: number; persistent: boolean };
  festivalTripId?: number;
  checkoutAt: number;
  nextActionAt: number;
};

export interface CitySimState {
  travelers?: Traveler[];
  nextTravelerId?: number;
  nextArrivalAt?: number;
  landscape?: Landscape;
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
  /** Player personal cash account, strictly separate from public city treasury (`02-04`). */
  playerCash?: number;
  startingPlayerCash?: number;
  playerHomeBuildingId?: number | null;
  propertyTransactions?: PropertyTransaction[];
  /** Play ruleset (`02-06`): finite funds + unlocks vs free construction with live resident economy. */
  gameMode?: GameMode;
  /** Road keys built free under Creative Mode (demolishing always refunds $0). */
  creativeFreeRoads?: number[];
  roads: number[];
  connectedRoads: number[];
  /** Per-cell road provenance; missing entries default to 'manual' to protect legacy saves. */
  roadSources?: Record<number, RoadSource>;
  /** Road cell keys explicitly locked by the player (never auto-pruned). */
  lockedRoads?: number[];
  /** Explicit per-cell road surface style overrides; omitted entries use automatic context styling. */
  roadStyles?: Record<number, RoadStyleId>;
  /** Global toggle allowing eligible residents to autonomously invest savings into shops (`02-08`). */
  entrepreneurshipEnabled?: boolean;
  /** Bookmarked families and residents for the Memory Album (`02-09`). */
  pinnedFamilyIds?: number[];
  pinnedResidentIds?: number[];
  /** Persistent city-wide chronicle of multi-generation milestones (`02-09`). */
  cityChronicle?: CityChronicleEntry[];
  nextMemoryId?: number;
  /** Four Seasons, active public festival & city specialty identity (`02-10`). */
  activeSpecialties?: CitySpecialtyId[];
  activeFestival?: ActiveFestivalState | null;
  festivalHistory?: FestivalHistoryRecord[];
  seasonLock?: SeasonId | null;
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
  reputation: { score: number; happy: number; specialties: number; settled: number; seasons: number };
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

export interface PropertyCompareEntry {
  id: number;
  label: string;
  defId: BuildingDefId;
  sourceBlueprintName?: string;
  gx: number;
  gz: number;
  mode: PropertyMode;
  ownerName: string;
  occupancy: number;
  capacity: number;
  askingRentDaily: number;
  askingSalePrice: number;
  lastSalePrice?: number;
  totalRentCollected: number;
  lastDecisionNote?: string;
  valuation: PropertyValuation;
  viewings: PropertyViewingReport[];
}

export interface BusinessSummary {
  id: number;
  label: string;
  defId: BuildingDefId;
  gx: number;
  gz: number;
  businessStatus: BusinessStatus;
  statusReason: string;
  ownerResidentId: number | null;
  ownerName: string;
  founderName?: string;
  successionCount: number;
  businessFund: number;
  ownerInvestedCapital: number;
  ownerDividendsPaid: number;
  todayCustomers: number;
  lastDayCustomers: number;
  dailyCustomerCap: number;
  todayRevenue: number;
  lastDayRevenue: number;
  daysUnprofitable: number;
  outdoorSeats: number;
  isMixedUse: boolean;
  revenueHistory: number[];
  customerHistory: number[];
  allowEntrepreneurTakeover: boolean;
}

export interface HudSnapshot {
  travelers: (Omit<Traveler, 'path'> & { housing?: string })[];
  travelerDiagnosis: TravelerArrivalDiagnosis;
  cityName: string;
  gameMode: GameMode;
  entrepreneurshipEnabled: boolean;
  creativeWaivedConstruction: number;
  day: number;
  hour: number;
  speed: SimSpeed;
  treasury: number;
  playerCash: number;
  playerHomeBuildingId: number | null;
  conservationDiff: number;
  totalResidentWealth: number;
  totalBusinessFund: number;
  propertyPortfolio: {
    playerOwned: number;
    selfUse: number;
    rentedOccupied: number;
    rentedVacant: number;
    forSale: number;
    soldPrivate: number;
    totalRentCollected: number;
  };
  propertyTransactions: PropertyTransaction[];
  residentialSummaries: ResidentialSummary[];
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
  selectedBuildingValuation: PropertyValuation | null;
  selectedBuildingViewings: PropertyViewingReport[];
  selectedBuildingOwnerName: string | null;
  selectedBusinessOwnerName: string | null;
  businessSummaries: BusinessSummary[];
  /** Multi-generation family summaries, blueprint twins, and chronicle (`02-09`). */
  familySummaries: FamilySummary[];
  blueprintTwinPairs: BlueprintTwinPair[];
  twinHouseSummaries: BlueprintTwinComparisonSide[];
  cityChronicle: CityChronicleEntry[];
  pinnedFamilyIds: number[];
  pinnedResidentIds: number[];
  selectedBuildingWish: HouseholdWish | null;
  /** Four Seasons, Public Festivals & City Specialties (`02-10`). */
  seasonInfo: SeasonCalendarInfo;
  activeSpecialties: CitySpecialtyId[];
  activeFestival: ActiveFestivalState | null;
  festivalHistory: FestivalHistoryRecord[];
  comparePair?: { a: PropertyCompareEntry | null; b: PropertyCompareEntry | null };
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
  commercialDesign?: CommercialDesign;
  sourceBlueprintId?: string;
  sourceBlueprintName?: string;
  sourceCommercialBlueprintId?: string;
  sourceCommercialBlueprintName?: string;
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
  warning?: string;
  cost: number;
  roadConnected: boolean;
  autoRoad?: AutoRoadPlan;
}

export interface ActiveFestivalState {
  id: number;
  kind: FestivalKind;
  name: string;
  season: SeasonId;
  venueBuildingId: number;
  venueLabel: string;
  startedDay: number;
  endsAfterDay: number;
  travelerIds?: number[];
  attendeeIds: number[];
  residentSpendCollected: number;
  tourismCollected: number;
  launchedByPlayer: boolean;
}

export interface FestivalHistoryRecord {
  id: number;
  kind: FestivalKind;
  name: string;
  season: SeasonId;
  day: number;
  venueLabel: string;
  attendeeCount: number;
  residentSpendCollected: number;
  tourismCollected: number;
}

export interface SeasonCalendarInfo {
  year: number;
  season: SeasonId;
  visualSeason: SeasonId;
  seasonName: string;
  shortName: string;
  tagline: string;
  dayOfSeason: number;
  daysPerSeason: number;
  tourismMultiplier: number;
  seasonLock: SeasonId | null;
  upcomingFestivalKind: FestivalKind;
  upcomingFestivalName: string;
}

export type UndoAction =
  | {
      kind: 'remove_building';
      buildingId: number;
      refund: number;
      waivedCost?: number;
      addedAutoRoads?: number[];
      removedAutoRoads?: Array<{ key: number; source: RoadSource }>;
    }
  | {
      kind: 'remove_roads';
      roadKeys: number[];
      refund: number;
      waivedCost?: number;
      freeKeys?: number[];
    }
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
      styles?: Array<{ key: number; style: RoadStyleId }>;
      freeKeys?: number[];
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
      waivedDelta?: number;
    }
  | {
      kind: 'update_commercial_design';
      buildingId: number;
      prevDesign: CommercialDesign | undefined;
      treasuryDelta: number;
      waivedDelta?: number;
    };
