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
  // Default starting ruleset is life_economy (the single Option A opening experience).
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'life_economy');

  const hud = () => page.evaluate(() => window.__livingCity.getHud());
  const advanceHours = async (hours) => {
    const before = await hud();
    const beforeTotal = before.day * 24 + before.hour;
    await page.evaluate((h) => window.__livingCity.advanceHours(h), hours);
    await page.waitForFunction(
      ({ target }) => {
        const h = window.__livingCity?.getHud();
        if (!h) return false;
        return h.day * 24 + h.hour >= target - 0.01;
      },
      { target: beforeTotal + hours },
    );
  };

  const start = await hud();
  assert.equal(start.day, 1);
  assert.ok(Math.abs(start.hour - 7.5) < 0.01, `expected 07:30 start, got ${start.hour}`);
  assert.equal(start.population, 0);
  assert.equal(start.buildingCount, 0);

  // 1. Fresh game onboarding clearly tells the player to build hostel + street park.
  await page.getByText('下一步：建造青年旅社与街心公园').waitFor();
  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.setLightingMode('day');
    window.__livingCity.placeRoadLine(18, 31, 34, 31);
  });

  // 2. Build only the youth hostel -> inspect it and capture the exact blocker.
  await page.evaluate(() => {
    window.__livingCity.placeBuilding('lodging_hostel', 19, 32, 0, true);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 1);
  await page.evaluate(() => window.__livingCity.selectBuilding(1));
  await page.waitForFunction(() => window.__livingCity.getHud().selectedBuilding?.id === 1);
  const panel = page.getByRole('region', { name: '短住旅人' });
  await panel.waitFor();
  await panel.getByText(/街心公园/).first().waitFor();
  const blockerHud = await hud();
  assert.equal(blockerHud.travelerDiagnosis.ready, false);
  assert.ok(blockerHud.travelerDiagnosis.blockers.some((b) => b.includes('街心公园')));
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/screenshots/tv_01_hostel_blocker.png' });
  console.log('tv_01_hostel_blocker OK');

  // 3. Add the street park -> diagnose ready -> 08:00 dispatch -> real arrival + room fee, population stays 0.
  await page.evaluate(() => {
    window.__livingCity.placeBuilding('park_small', 22, 32, 0, true);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 2);
  await page.waitForFunction(() => window.__livingCity.getHud().travelerDiagnosis?.ready === true);
  await advanceHours(1); // 07:30 -> 08:30, crossing the 08:00 departure window
  await page.waitForFunction(() => (window.__livingCity.getHud().travelers?.length ?? 0) >= 1);
  let state = await hud();
  const guest = state.travelers[0];
  assert.ok(guest && guest.name && guest.lodgingId === 1, 'named traveler should head to the hostel');
  assert.equal(guest.stage, 'arriving');
  assert.equal(state.population, 0);

  // Wait for the traveler to actually walk in and pay the room fee.
  for (let i = 0; i < 30; i++) {
    if ((await hud()).totals.tourism > 0) break;
    await advanceHours(1);
  }
  state = await hud();
  assert.ok(state.totals.tourism >= 16, `room fee should enter treasury, got ${state.totals.tourism}`);
  assert.equal(state.population, 0, 'travelers staying in hostel must not become residents automatically');
  assert.equal(state.conservationDiff, 0);
  console.log('Traveler arrived and paid room fee OK', state.travelers[0]?.name, state.totals.tourism);

  // 4. Build house + workshop, wait for the long-stay application, approve manually in the travelers popover.
  await page.evaluate(() => {
    window.__livingCity.placeBuilding('house_detached', 25, 32, 0, true);
    window.__livingCity.placeBuilding('work_workshop', 28, 32, 0, true);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 4);

  let applied = false;
  for (let i = 0; i < 120; i++) {
    state = await hud();
    if (state.travelers.some((t) => t.application)) {
      applied = true;
      break;
    }
    await advanceHours(1);
  }
  assert.ok(applied, 'traveler should submit a long-stay application after a satisfied visit');
  state = await hud();
  assert.equal(state.population, 0);

  const travelerBtn = page.locator('button[title="外来旅人与长居审批"]');
  await travelerBtn.click();
  const dialog = page.getByRole('dialog', { name: '旅人与长居审批' });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: '同意', exact: true }).first().waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/screenshots/tv_02_visa_pending.png' });
  console.log('tv_02_visa_pending OK');

  const appliedName = state.travelers.find((t) => t.application)?.name;
  await dialog.getByRole('button', { name: '同意', exact: true }).first().click();
  await page.waitForFunction(() => window.__livingCity.getHud().population === 1);
  state = await hud();
  assert.equal(state.population, 1, 'manual approval should admit exactly one resident');
  assert.equal(state.conservationDiff, 0);
  assert.ok(!state.travelers.some((t) => t.name === appliedName), 'approved traveler becomes a resident');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'tests/screenshots/tv_03_approved_home.png' });
  console.log('tv_03_approved_home OK', appliedName, 'population', state.population);

  assert.deepEqual([...consoleErrors, ...pageErrors, ...failedRequests], []);
  console.log('Traveler-first onboarding, manual approval & conservation OK');
} finally {
  await browser.close();
  await server.close();
}
