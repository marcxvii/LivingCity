import { describe, expect, it } from 'vitest';
import { SEASON_DAYS } from '../src/content/seasonsAndCivic';
import { CitySimulation } from '../src/simulation/cityEngine';
import { getSeasonForDay, getEffectiveVisualSeason } from '../src/simulation/seasonsAndCivic';
import type { CitySimState } from '../src/simulation/types';
import { admitResidents } from './helpers/admitResidents';

function createStarterCity(mode: 'life_economy' | 'creative' = 'creative') {
  const sim = CitySimulation.createNew('晴岚湾', 20261227, mode);
  sim.placeRoadLine(10, 31, 24, 31);
  sim.placeBuilding('house_detached', 12, 30, 0);
  sim.placeBuilding('house_townhouse', 14, 30, 0);
  sim.placeBuilding('work_workshop', 17, 30, 0);
  sim.placeBuilding('park_small', 12, 32, 0);
  return sim;
}

describe('02-10 四季、城市特色与公共活动', () => {
  it('calculates 6-day seasons and supports photo-mode season lock without mutating day', () => {
    expect(SEASON_DAYS).toBe(6);
    expect(getSeasonForDay(1)).toMatchObject({ year: 1, season: 'spring', dayOfSeason: 1 });
    expect(getSeasonForDay(6)).toMatchObject({ year: 1, season: 'spring', dayOfSeason: 6 });
    expect(getSeasonForDay(7)).toMatchObject({ year: 1, season: 'summer', dayOfSeason: 1 });
    expect(getSeasonForDay(13)).toMatchObject({ year: 1, season: 'autumn', dayOfSeason: 1 });
    expect(getSeasonForDay(19)).toMatchObject({ year: 1, season: 'winter', dayOfSeason: 1 });
    expect(getSeasonForDay(25)).toMatchObject({ year: 2, season: 'spring', dayOfSeason: 1 });

    const sim = createStarterCity();
    expect(sim.setSeasonLock('winter').ok).toBe(true);
    expect(getEffectiveVisualSeason(sim.getState())).toBe('winter');
    expect(sim.getState().day).toBe(1);
    const snap = sim.buildHudSnapshot(null, null);
    expect(snap.seasonInfo.season).toBe('spring');
    expect(snap.seasonInfo.visualSeason).toBe('winter');
    expect(snap.seasonInfo.seasonLock).toBe('winter');
    expect(sim.setSeasonLock(null).ok).toBe(true);
    expect(getEffectiveVisualSeason(sim.getState())).toBe('spring');
  });

  it('auto-triggers seasonal festival, records real resident attendance, and maintains exact $0.00 conservation', () => {
    const sim = createStarterCity('life_economy');
    admitResidents(sim, 4);
    // Advance until residents arrive and day 5 spring market auto-triggers
    for (let i = 0; i < 6 * 24; i++) {
      sim.advanceHours(1);
    }
    const st = sim.getState();
    expect(st.day).toBeGreaterThanOrEqual(6);
    expect(st.residents.length).toBeGreaterThanOrEqual(2);

    const fest = st.activeFestival;
    if (fest) {
      expect(fest.attendeeIds.length).toBeGreaterThan(0);
      expect(fest.tourismCollected).toBe(0);
    } else {
      // Festival may have already concluded onto history on day 7+
      expect((st.festivalHistory ?? []).length).toBeGreaterThanOrEqual(1);
      expect(st.festivalHistory![0]!.attendeeCount).toBeGreaterThan(0);
    }

    const audit = sim.checkMoneyConservation();
    expect(audit.diff).toBe(0);
  });

  it('supports manual festival launch in both modes with honest funding and conservation', () => {
    const sim = createStarterCity('life_economy');
    sim.advanceHours(24);
    const treasuryBefore = sim.getState().treasury;
    const res = sim.launchFestival('autumn_art_fair');
    expect(res.ok).toBe(true);
    expect(sim.getState().treasury).toBe(treasuryBefore - 80);
    expect(sim.getState().activeFestival?.name).toBe('秋季艺术展');
    // Duplicate launch is rejected while one is active
    expect(sim.launchFestival('winter_lantern').ok).toBe(false);

    // Run 2 days (to Day 4) so manual autumn fair settles cleanly into history before Day 5's Spring Market
    sim.advanceHours(24 * 2);
    expect(sim.getState().day).toBe(4);
    expect(sim.getState().activeFestival).toBeNull();
    expect((sim.getState().festivalHistory ?? []).length).toBe(1);
    expect(sim.getState().festivalHistory![0]!.kind).toBe('autumn_art_fair');
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('enforces max 2 active city specialties and shifts upkeep + property valuations', () => {
    const sim = createStarterCity('creative');
    const home = sim.getState().buildings.find((b) => b.defId === 'house_detached')!;
    const baseVal = sim.getPropertyValuation(home.id)!.estimatedValue;

    expect(sim.toggleSpecialty('garden_city', true).ok).toBe(true);
    expect(sim.toggleSpecialty('university_town', true).ok).toBe(true);
    // Third specialty blocked cleanly
    const third = sim.toggleSpecialty('slow_tourism', true);
    expect(third.ok).toBe(false);
    expect(third.code).toBe('SPECIALTY_LIMIT');

    const boostedVal = sim.getPropertyValuation(home.id)!.estimatedValue;
    expect(boostedVal).toBeGreaterThan(baseVal);

    sim.toggleSpecialty('university_town', false);
    expect(sim.toggleSpecialty('heritage_arts', true).ok).toBe(true);
    sim.setBuildingPreserved(home.id, true);
    const heritageVal = sim.getPropertyValuation(home.id)!.estimatedValue;
    expect(heritageVal).toBeGreaterThan(boostedVal);

    sim.advanceHours(24);
    expect(sim.checkMoneyConservation().diff).toBe(0);
  });

  it('places major civic projects with aura valuation boosts, unlock enforcement, and lossless legacy migration', () => {
    const life = createStarterCity('life_economy');
    // University locked before milestone 2 in life_economy
    expect(life.placeBuilding('project_university', 18, 32, 0).ok).toBe(false);

    const creative = createStarterCity('creative');
    const home = creative.getState().buildings.find((b) => b.defId === 'house_detached')!;
    const beforeVal = creative.getPropertyValuation(home.id)!.estimatedValue;

    expect(creative.placeBuilding('project_university', 17, 32, 0).ok).toBe(true);
    expect(creative.placeBuilding('project_museum', 20, 32, 0).ok).toBe(true);
    expect(creative.placeBuilding('project_concert_hall', 23, 32, 0).ok).toBe(true);
    const afterVal = creative.getPropertyValuation(home.id)!.estimatedValue;
    expect(afterVal).toBeGreaterThan(beforeVal);

    // Undo last project keeps strict conservation
    expect(creative.undo().ok).toBe(true);
    expect(creative.checkMoneyConservation().diff).toBe(0);

    // Save / reload round-trip preserves specialties, season lock & festival history
    creative.toggleSpecialty('heritage_arts', true);
    creative.setSeasonLock('autumn');
    creative.launchFestival('autumn_art_fair');
    const saved = structuredClone(creative.getState());
    const reloaded = CitySimulation.fromState(saved);
    expect(reloaded.getState().seasonLock).toBe('autumn');
    expect(reloaded.getState().activeSpecialties).toEqual(['heritage_arts']);
    expect(reloaded.getState().activeFestival?.kind).toBe('autumn_art_fair');
    expect(reloaded.checkMoneyConservation().diff).toBe(0);

    // Legacy save lacking 02-10 fields migrates cleanly without altering buildings
    const legacy = structuredClone(saved) as Partial<CitySimState>;
    delete legacy.activeSpecialties;
    delete legacy.activeFestival;
    delete legacy.festivalHistory;
    delete legacy.seasonLock;
    const migrated = CitySimulation.fromState(legacy as CitySimState);
    expect(migrated.getState().activeSpecialties).toEqual([]);
    expect(migrated.getState().activeFestival).toBeNull();
    expect(migrated.getState().seasonLock).toBeNull();
    expect(migrated.getState().buildings.length).toBe(saved.buildings.length);
    expect(migrated.checkMoneyConservation().diff).toBe(0);
  });
});
