import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = await createServer({ server: { port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  await mkdir('tests/screenshots', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => {
    pageErrors.push(String(e));
    console.error('[pageerror]', e);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error('[console.error]', msg.text());
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`);
    console.error('[requestfailed]', req.url(), req.failure()?.errorText);
  });

  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('button:has-text("自由创造")');
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => Boolean(window.__livingCity?.getHud()));

  // Build civic heart: university, museum, concert hall, fountain plaza, homes & workshop
  await page.evaluate(() => {
    const lc = window.__livingCity;
    lc.setSpeed(0);
    lc.setLightingMode('day');
    lc.placeRoadLine(8, 31, 24, 31, 'avenue');
    lc.placeBuilding('house_townhouse', 8, 30, 0, true);
    lc.placeBuilding('house_detached', 10, 30, 0, true);
    lc.placeBuilding('work_workshop', 11, 30, 0, true);
    lc.placeBuilding('plaza_fountain', 13, 29, 0, true);
    lc.placeBuilding('project_university', 15, 29, 0, true);
    lc.placeBuilding('project_museum', 18, 29, 0, true);
    lc.placeBuilding('project_concert_hall', 21, 29, 0, true);
    lc.placeBuilding('mixed_shophouse', 13, 32, 0, true);
    lc.placeBuilding('plaza_paver', 15, 32, 0, false);
    lc.placeBuilding('plaza_paver', 16, 32, 0, false);
    lc.placeBuilding('garden_bed', 17, 32, 0, false);
    lc.toggleSpecialty('garden_city', true);
    lc.toggleSpecialty('heritage_arts', true);
    lc.launchFestival('spring_market');
  });

  await page.waitForFunction(
    () => (window.__livingCity.getGeometry()?.buildings.length ?? 0) >= 11 &&
      window.__livingCity.getHud().activeSpecialties.length === 2 &&
      Boolean(window.__livingCity.getHud().activeFestival),
    { timeout: 10000 },
  );

  // Advance simulation so real residents arrive and attend the Spring Market
  await page.evaluate(() => {
    window.__livingCity.advanceHours(48);
  });
  await page.waitForFunction(
    () => window.__livingCity.getHud().population >= 4,
    { timeout: 10000 },
  );
  // Advance another 18 hours so residents walk into the live Spring Market
  await page.evaluate(() => {
    window.__livingCity.advanceHours(18);
  });
  await page.waitForTimeout(700);

  const springHud = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(springHud.conservationDiff, 0, 'Spring conservation diff must be $0.00');
  assert.equal(springHud.activeSpecialties.length, 2, 'Two specialties should be active');

  // Focus camera nicely across the 3 major projects & live Spring Market (dismiss build grid)
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    window.__livingCity.focusOnWorld(-118, -6, 98);
    window.__livingCity.setSeasonLock('spring');
    if (!window.__livingCity.getHud().activeFestival) window.__livingCity.launchFestival('spring_market');
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/screenshots/sc_01_spring_aerial.png' });

  // Open Season & Civic modal and capture screenshot
  await page.evaluate(() => window.__livingCity.openSeasonModal('seasons'));
  await page.waitForTimeout(450);
  await page.screenshot({ path: 'tests/screenshots/sc_02_modal.png' });
  await page.click('button[aria-label="关闭"]');
  await page.waitForTimeout(250);

  // Switch to Autumn photo-lock & capture golden maple foliage + sky
  await page.evaluate(() => {
    const lc = window.__livingCity;
    lc.setSeasonLock('autumn');
    lc.setLightingMode('dusk');
    lc.focusOnWorld(-118, -6, 96);
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/screenshots/sc_03_autumn_art.png' });

  // Switch to Winter photo-lock & trigger Winter Lantern Festival to inspect snow + glowing lanterns
  await page.evaluate(() => {
    const lc = window.__livingCity;
    lc.setSeasonLock('winter');
    lc.setLightingMode('dusk');
    lc.advanceHours(48); // settle previous festival into history
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const lc = window.__livingCity;
    if (!lc.getHud().activeFestival) lc.launchFestival('winter_lantern');
    lc.advanceHours(14);
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'tests/screenshots/sc_04_winter_lantern.png' });

  const winterHud = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(winterHud.conservationDiff, 0, 'Winter conservation diff must be $0.00');
  assert.ok(
    (winterHud.activeFestival?.attendeeIds.length ?? 0) > 0 ||
      winterHud.festivalHistory.some((h) => h.attendeeCount > 0),
    'At least one festival must record real resident attendance',
  );

  // Enter first-person view right beside the active festival venue
  if (winterHud.activeFestival) {
    await page.evaluate(() => window.__livingCity.enterFestivalFirstPerson());
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'tests/screenshots/sc_05_fp_festival.png' });
    await page.evaluate(() => window.__livingCity.returnToCityMode());
    await page.waitForTimeout(400);
  }

  // Save to slot_1, reload, load slot_1, verify state persists cleanly
  await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => Boolean(window.__livingCity?.getHud()));
  await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
  await page.waitForFunction(
    () => window.__livingCity.getHud().seasonInfo.seasonLock === 'winter' &&
      window.__livingCity.getHud().activeSpecialties.length === 2,
    { timeout: 10000 },
  );

  const reloaded = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(reloaded.conservationDiff, 0, 'Reloaded conservation diff must be $0.00');
  assert.deepEqual(
    reloaded.activeSpecialties.sort(),
    ['garden_city', 'heritage_arts'],
    'Specialties must survive save/load',
  );

  const perf = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('[e2e_seasons_civic] PASS', {
    day: reloaded.day,
    pop: reloaded.population,
    season: reloaded.seasonInfo.season,
    visualSeason: reloaded.seasonInfo.visualSeason,
    activeSpecialties: reloaded.activeSpecialties,
    festivalHistoryCount: reloaded.festivalHistory.length,
    activeFestivalAttendees: reloaded.activeFestival?.attendeeIds.length ?? 0,
    conservationDiff: reloaded.conservationDiff,
    backend: perf.backend,
    fps: perf.fps,
    frameMs: perf.frameMs,
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);
} finally {
  await browser.close();
  await server.close();
}
