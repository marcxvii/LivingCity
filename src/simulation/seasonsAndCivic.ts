/**
 * Pure simulation helpers for Four Seasons, Real Public Festival Attendance,
 * City Specialties, and Major Civic Projects (`02-10`).
 * Zero DOM / Three.js dependencies.
 */
import { BUILDING_DEFS } from '../content/buildings';
import {
  CITY_SPECIALTY_MAP,
  FESTIVAL_DEFS,
  FESTIVAL_DURATION_DAYS,
  SEASON_DAYS,
  SEASON_DEFS,
  SEASONS_ORDER,
  type CitySpecialtyId,
  type FestivalKind,
  type SeasonId,
} from '../content/seasonsAndCivic';
import type {
  ActiveFestivalState,
  BuildingInstance,
  CitySimState,
  FestivalHistoryRecord,
  Resident,
  SeasonCalendarInfo,
} from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getSeasonForDay(day: number): {
  year: number;
  season: SeasonId;
  seasonIndex: number;
  dayOfSeason: number;
  daysPerSeason: number;
  progress: number;
} {
  const safeDay = Math.max(1, Math.floor(day));
  const yearDays = SEASON_DAYS * SEASONS_ORDER.length;
  const year = Math.floor((safeDay - 1) / yearDays) + 1;
  const dayOfYear = (safeDay - 1) % yearDays;
  const seasonIndex = Math.floor(dayOfYear / SEASON_DAYS);
  const season = SEASONS_ORDER[seasonIndex] ?? 'spring';
  const dayOfSeason = (dayOfYear % SEASON_DAYS) + 1;
  return {
    year,
    season,
    seasonIndex,
    dayOfSeason,
    daysPerSeason: SEASON_DAYS,
    progress: dayOfSeason / SEASON_DAYS,
  };
}

export function getEffectiveVisualSeason(state: Pick<CitySimState, 'day' | 'seasonLock'>): SeasonId {
  if (state.seasonLock) return state.seasonLock;
  return getSeasonForDay(state.day).season;
}

export function computeSpecialtyModifiers(active: readonly CitySpecialtyId[] = []) {
  let dailyUpkeep = 0;
  let healthRegenMultiplier = 1;
  let educationMultiplier = 1;
  let tourismMultiplier = 1;
  let propertyValueBonus = 0;
  let heritageValueBonus = 0;
  let shopSeatBonus = 0;

  for (const id of active) {
    const def = CITY_SPECIALTY_MAP[id];
    if (!def) continue;
    dailyUpkeep += def.dailyUpkeep;
    healthRegenMultiplier *= def.healthRegenMultiplier;
    educationMultiplier *= def.educationMultiplier;
    tourismMultiplier *= def.tourismMultiplier;
    propertyValueBonus += def.propertyValueBonus;
    heritageValueBonus += def.heritageValueBonus;
    shopSeatBonus += def.shopSeatBonus;
  }

  return {
    dailyUpkeep: round2(dailyUpkeep),
    healthRegenMultiplier,
    educationMultiplier,
    tourismMultiplier,
    propertyValueBonus,
    heritageValueBonus,
    shopSeatBonus,
  };
}

/**
 * Picks the best real connected building in the city to host the given festival.
 * Falls back to any connected park/plaza/civic/landmark/mixed building, or any plaza_paver/waterfront_deck.
 */
export function pickFestivalVenue(
  buildings: readonly BuildingInstance[],
  kind: FestivalKind,
): BuildingInstance | null {
  const def = FESTIVAL_DEFS[kind];
  for (const preferred of def.preferredVenues) {
    const match = buildings.find(
      (b) => b.defId === preferred && (b.roadConnected || !BUILDING_DEFS[b.defId].requiresRoad),
    );
    if (match) return match;
  }
  const fallback = buildings.find(
    (b) => b.roadConnected && BUILDING_DEFS[b.defId].category === 'civic',
  );
  if (fallback) return fallback;
  return buildings.find((b) => BUILDING_DEFS[b.defId].category === 'landscape') ?? null;
}

export function createActiveFestival(
  state: CitySimState,
  kind: FestivalKind,
  venue: BuildingInstance,
  launchedByPlayer: boolean,
): ActiveFestivalState {
  const def = FESTIVAL_DEFS[kind];
  return {
    id: state.nextMemoryId ?? 1,
    kind,
    name: def.name,
    season: def.season,
    venueBuildingId: venue.id,
    venueLabel: `${BUILDING_DEFS[venue.defId].name} #${venue.id}`,
    startedDay: state.day,
    endsAfterDay: state.day + FESTIVAL_DURATION_DAYS - 1,
    attendeeIds: [],
    residentSpendCollected: 0,
    tourismCollected: 0,
    launchedByPlayer,
  };
}

/**
 * Records a real resident arriving at the festival venue.
 * Spend is strictly conserved: `resident.wealth -> treasury` (zero money invented).
 * Returns { firstTime, spend, tourism }.
 */
export function recordResidentFestivalVisit(
  state: CitySimState,
  resident: Resident,
  festival: ActiveFestivalState,
): { firstTime: boolean; spend: number; tourism: number } {
  const def = FESTIVAL_DEFS[festival.kind];
  const alreadyAttended = festival.attendeeIds.includes(resident.id);
  if (alreadyAttended) {
    // Still refresh fun/social gently on repeat visit without double-counting headcount
    resident.needs.fun = Math.min(100, resident.needs.fun + def.happinessBonus * 0.25);
    resident.needs.social = Math.min(100, resident.needs.social + def.socialBonus * 0.2);
    return { firstTime: false, spend: 0, tourism: 0 };
  }

  festival.attendeeIds.push(resident.id);

  // Real wealth-constrained spend at festival stalls/tickets
  const spend = resident.wealth >= def.attendeeSpend + 8 ? def.attendeeSpend : 0;
  if (spend > 0) {
    resident.wealth = round2(resident.wealth - spend);
    state.treasury = round2(state.treasury + spend);
    festival.residentSpendCollected = round2(festival.residentSpendCollected + spend);
    state.today.salesTax = round2(state.today.salesTax + spend);
    state.totals.salesTax = round2(state.totals.salesTax + spend);
  }

  // Real outside visitor inflow drawn by each actual resident gathering
  const specMods = computeSpecialtyModifiers(state.activeSpecialties);
  const seasonMult = SEASON_DEFS[getSeasonForDay(state.day).season].tourismMultiplier;
  const tourism = round2(def.tourismPerAttendee * seasonMult * specMods.tourismMultiplier);
  state.treasury = round2(state.treasury + tourism);
  state.today.tourism = round2(state.today.tourism + tourism);
  state.totals.tourism = round2(state.totals.tourism + tourism);
  festival.tourismCollected = round2(festival.tourismCollected + tourism);

  // Authentic resident fulfillment & learning
  resident.needs.fun = Math.min(100, resident.needs.fun + def.happinessBonus);
  resident.needs.social = Math.min(100, resident.needs.social + def.socialBonus);
  if (def.eduBonus > 0) {
    resident.educationProgress = Math.min(100, resident.educationProgress + def.eduBonus);
  }
  resident.happiness = Math.min(100, resident.happiness + Math.round(def.happinessBonus * 0.45));

  return { firstTime: true, spend, tourism };
}

export function archiveActiveFestival(
  state: CitySimState,
  festival: ActiveFestivalState,
): FestivalHistoryRecord {
  const rec: FestivalHistoryRecord = {
    id: festival.id,
    kind: festival.kind,
    name: festival.name,
    season: festival.season,
    day: festival.startedDay,
    venueLabel: festival.venueLabel,
    attendeeCount: festival.attendeeIds.length,
    residentSpendCollected: round2(festival.residentSpendCollected),
    tourismCollected: round2(festival.tourismCollected),
  };
  if (!state.festivalHistory) state.festivalHistory = [];
  state.festivalHistory.unshift(rec);
  if (state.festivalHistory.length > 24) state.festivalHistory.length = 24;
  return rec;
}

export function buildSeasonCalendarInfo(state: CitySimState): SeasonCalendarInfo {
  const cal = getSeasonForDay(state.day);
  const visualSeason = getEffectiveVisualSeason(state);
  const seasonDef = SEASON_DEFS[cal.season];
  return {
    year: cal.year,
    season: cal.season,
    visualSeason,
    seasonName: seasonDef.name,
    shortName: seasonDef.shortName,
    tagline: seasonDef.tagline,
    dayOfSeason: cal.dayOfSeason,
    daysPerSeason: cal.daysPerSeason,
    tourismMultiplier: seasonDef.tourismMultiplier,
    seasonLock: state.seasonLock ?? null,
    upcomingFestivalKind: seasonDef.festivalKind,
    upcomingFestivalName: FESTIVAL_DEFS[seasonDef.festivalKind].name,
  };
}
