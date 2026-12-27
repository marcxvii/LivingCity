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
  await page.waitForSelector('button:has-text("开始建城")');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'tests/screenshots/gm_title.png' });

  // ── PATH A: Creative Mode ──
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');

  // Verify civic tab unlocks cathedral with "免费" label
  await page.click('button[title="公共 (5)"]');
  await page.waitForTimeout(250);
  const cathedralBtnText = await page.locator('button:has-text("圣光大教堂")').first().innerText();
  assert.match(cathedralBtnText, /免费/, 'Cathedral should be free in creative mode');
  assert.doesNotMatch(cathedralBtnText, /需达成里程碑/, 'Cathedral should be unlocked on day 1 in creative mode');

  // Build city including cathedral, cafe, workshop, townhouse & custom house
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    api.placeRoadLine(19, 31, 34, 31);
    api.placeBuilding('landmark_cathedral', 22, 23, 0, true);
    api.placeBuilding('house_custom', 19, 32, 0, true);
    api.placeBuilding('house_townhouse', 22, 32, 0, true);
    api.placeBuilding('work_workshop', 25, 32, 0, true);
    api.placeBuilding('shop_cafe', 28, 32, 0, true);
    api.focusOnWorld(-52, -16, 130);
  });
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.buildingCount ?? 0) >= 5);
  await page.waitForTimeout(600);

  const creativeBefore = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(creativeBefore.gameMode, 'creative');
  assert.equal(creativeBefore.treasury, 3800, 'Construction must not deduct treasury in creative mode');
  assert.ok(creativeBefore.creativeWaivedConstruction >= 4000, 'Waived construction cost should be tracked');
  assert.equal(creativeBefore.conservationDiff, 0, 'Four-account conservation diff must be 0');
  await page.screenshot({ path: 'tests/screenshots/gm_creative.png' });

  // Advance 6 days in creative mode -> residents still arrive, work, pay taxes, playerCash untouched
  await page.evaluate(() => window.__livingCity.advanceHours(24 * 6));
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.day ?? 1) >= 7);
  await page.waitForTimeout(300);
  const creativeAfter = await page.evaluate(() => window.__livingCity.getHud());
  assert.ok(creativeAfter.population >= 6, `Expected live residents in creative mode, got ${creativeAfter.population}`);
  assert.ok(creativeAfter.employedCount >= 1, 'Expected real employment in creative mode');
  assert.equal(creativeAfter.playerCash, 1200, 'Creative mode must not mint personal cash');
  assert.equal(creativeAfter.conservationDiff, 0, 'Conservation must stay 0 after 6 days in creative mode');

  // Open ledger modal and capture screenshot showing waived construction line
  await page.evaluate(() => window.__livingCity.openPropertyModal('ledger'));
  await page.waitForSelector('text=创造已免建设费');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'tests/screenshots/gm_ledger.png' });

  // Save creative slot, reload, load slot -> mode and waived cost preserved
  await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');
  const creativeReloaded = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(creativeReloaded.creativeWaivedConstruction, creativeAfter.creativeWaivedConstruction);
  assert.equal(creativeReloaded.conservationDiff, 0);

  // ── PATH B: Life Economy Single Self-Use Home ──
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.startNewGame('晴岚独居', 'life_economy');
  });
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'life_economy' && window.__livingCity?.getHud()?.buildingCount === 0);
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    // Attempt locked cathedral -> must fail
    api.placeBuilding('landmark_cathedral', 22, 23, 0, true);
    // Place single custom house with free auto-road
    api.placeBuilding('house_custom', 19, 32, 0, true);
    api.focusOnWorld(-92, 8, 72);
  });
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.buildingCount ?? 0) === 1);

  const soloBefore = await page.evaluate(() => {
    const api = window.__livingCity;
    const hid = api.getGeometry().buildings[0].id;
    api.setPropertyMode(hid, 'self_use');
    return { hid };
  });
  await page.waitForFunction((hid) => window.__livingCity?.getHud()?.playerHomeBuildingId === hid, soloBefore.hid);

  // Advance 5 days alone with zero shops/workplaces/parks
  await page.evaluate(() => window.__livingCity.advanceHours(24 * 5));
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.day ?? 1) >= 6);
  await page.waitForTimeout(400);
  const soloAfter = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(soloAfter.gameMode, 'life_economy');
  assert.equal(soloAfter.buildingCount, 1, 'Locked cathedral must not have been placed');
  assert.equal(soloAfter.playerHomeBuildingId, soloBefore.hid, 'Solo self-use home must stay intact');
  assert.equal(soloAfter.population, 0, 'Strangers must not move into self-use home');
  assert.equal(soloAfter.conservationDiff, 0);
  assert.equal(soloAfter.treasury < 3800 + 360, true, 'Life economy upkeep/costs must remain real');

  // Verify onboarding expansion nag pill is not shown once player owns self-use home
  const hasNag = await page.locator('text=下一步：建造创意工坊').count();
  assert.equal(hasNag, 0, 'Solo self-use player must not be nagged with forced expansion step');

  await page.evaluate((hid) => window.__livingCity.selectBuilding(hid), soloBefore.hid);
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'tests/screenshots/gm_life_economy.png' });

  console.log('E2E_GAME_MODES_OK', {
    creative: {
      day: creativeAfter.day,
      population: creativeAfter.population,
      employed: creativeAfter.employedCount,
      treasury: creativeAfter.treasury,
      playerCash: creativeAfter.playerCash,
      waived: creativeAfter.creativeWaivedConstruction,
      conservationDiff: creativeAfter.conservationDiff,
    },
    lifeEconomySolo: {
      day: soloAfter.day,
      treasury: soloAfter.treasury,
      playerCash: soloAfter.playerCash,
      playerHomeBuildingId: soloAfter.playerHomeBuildingId,
      conservationDiff: soloAfter.conservationDiff,
    },
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    failedRequests: failedRequests.length,
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join(' | ')}`);
} finally {
  await browser.close();
  await server.close();
}
