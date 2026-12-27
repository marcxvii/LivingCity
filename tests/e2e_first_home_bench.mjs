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
const findings = { uiFlow: {}, perf: {} };

async function samplePerf(page, label, durationMs = 4000, extraStep) {
  await page.evaluate(() => window.__livingCity.resetPerfWindow());
  const start = Date.now();
  while (Date.now() - start < durationMs) {
    if (extraStep) await extraStep();
    await page.waitForTimeout(350);
  }
  const snap = await page.evaluate(() => window.__livingCity.getPerf());
  findings.perf[label] = snap;
  console.log(`[perf:${label}]`, JSON.stringify(snap));
  return snap;
}

try {
  // 1) Normal UI flow walkthrough (1440x900) without debug menu shortcuts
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

  const t0 = Date.now();
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('button:has-text("开始建城")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => Boolean(window.__livingCity?.getHud()));
  const coldStartMs = Date.now() - t0;
  findings.perf.coldStartMs = coldStartMs;
  console.log(`[coldStart] ${coldStartMs} ms`);

  // Check normal UI buttons are visible & discoverable
  const uiChecks = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button')).map((b) => b.textContent?.trim() || '').filter(Boolean);
    return {
      hasResidentialTab: btns.some((t) => t.includes('住宅')),
      hasBlueprintBtn: btns.some((t) => t.includes('蓝图')),
      hasMemoryBtn: btns.some((t) => t.includes('记忆')),
      hasWalkBtn: btns.some((t) => t.includes('漫游') || t.includes('街景')),
    };
  });
  findings.uiFlow.topControls = uiChecks;

  // Click Residential tab in normal Dock and check "自建住宅" exists
  await page.click('button:has-text("住宅")');
  await page.waitForTimeout(250);
  const hasCustomHouseCard = await page.locator('button:has-text("自建住宅")').count();
  findings.uiFlow.hasCustomHouseCard = hasCustomHouseCard > 0;
  assert.ok(hasCustomHouseCard > 0, '自建住宅 card must be directly accessible under 住宅');

  // Record a reproducible starter custom home (1 house, save blueprint, duplicate rent, enter home, save/reload)
  const setup = await page.evaluate(async () => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    const { createDefaultCustomHouseDesign } = await import('/src/house/housePresets.ts');
    const design = createDefaultCustomHouseDesign();
    // Place without manual road first (auto-road connects it for free!)
    api.placeBuilding('house_custom', 21, 29, 0, true, 0, {
      customDesign: design,
      sourceBlueprintName: '首次自建样板',
    });
    api.placeBuilding('house_custom', 25, 29, 0, true, 0, {
      customDesign: design,
      sourceBlueprintName: '首次自建样板',
    });
    api.placeBuilding('work_workshop', 22, 32, 0, true);
    api.placeBuilding('shop_cafe', 25, 32, 0, true);
    api.placeBuilding('park_small', 28, 29, 0, true);
    api.advanceHours(1.5);
    await new Promise((r) => setTimeout(r, 400));
    const houses = api.getGeometry().buildings.filter((b) => b.defId === 'house_custom');
    const homeId = houses[0].id;
    const rentId = houses[1].id;
    api.acquireProperty(homeId);
    api.setPropertyMode(homeId, 'self_use');
    api.acquireProperty(rentId);
    api.setPropertyMode(rentId, 'rent', { askingRentDaily: 9 });
    return { homeId, rentId, roadCount: api.getGeometry().roads.length };
  });
  findings.uiFlow.setup = setup;
  assert.ok(setup.roadCount > 0, 'Auto-road must connect house without manual road drawing');

  // Enter home via Inspector normal button & measure interior perf
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), setup.homeId);
  await page.waitForSelector('button:has-text("从街边走进这个家")');
  const tEnter = Date.now();
  await page.click('button:has-text("从街边走进这个家")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city');
  await page.waitForTimeout(400);
  findings.perf.enterStreetMs = Date.now() - tEnter;

  await samplePerf(page, 'street_idle_1440', 3000);

  await page.evaluate(async (id) => {
    await window.__livingCity.enterFirstPersonAtHouse(id, 'inside');
  }, setup.homeId);
  await samplePerf(page, 'interior_idle_1440', 3000);

  // Return to city & measure camera pan, 1x sim, 20x sim, and 2K festival on/off
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await page.waitForTimeout(300);

  const memBefore = await page.evaluate(() => window.__livingCity.getPerf().usedJsHeapMb ?? null);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(async (id) => {
      await window.__livingCity.enterFirstPersonAtHouse(id, 'inside');
    }, setup.homeId);
    await page.waitForTimeout(180);
    await page.evaluate(() => window.__livingCity.returnToCityMode());
    await page.waitForTimeout(180);
  }
  const memAfter = await page.evaluate(() => window.__livingCity.getPerf().usedJsHeapMb ?? null);
  findings.perf.interiorCyclesHeapMb = { before: memBefore, after: memAfter };
  console.log('[heap:3x_interior_cycles]', findings.perf.interiorCyclesHeapMb);

  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(1);
    api.setCameraPose({ targetX: -65, targetZ: 0, distance: 78, yaw: -0.5, pitch: 0.62 });
  });
  await samplePerf(page, 'city_2k_1x_no_festival', 3500);

  // Camera pan under 2K
  let yawStep = -0.5;
  await samplePerf(page, 'city_2k_pan', 3500, async () => {
    yawStep += 0.14;
    await page.evaluate((y) => {
      window.__livingCity.setCameraPose({ targetX: -65, targetZ: 0, distance: 78, yaw: y, pitch: 0.62 });
    }, yawStep);
  });

  // 20x speed under 2K
  await page.evaluate(() => window.__livingCity.setSpeed(20));
  await samplePerf(page, 'city_2k_20x', 3500);

  // Launch festival and compare 2K frame timing
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(1);
    api.launchFestival('spring_market');
  });
  await page.waitForTimeout(600);
  await samplePerf(page, 'city_2k_1x_festival_on', 3500);

  // Verify SeasonFestivalModal shows calendar/aging conversion text
  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.getAttribute('title')?.includes('四季'));
    if (btn) btn.click();
  });
  await page.waitForTimeout(300);
  const seasonModalText = await page.locator('body').innerText();
  assert.ok(seasonModalText.includes('24 天/年'), 'Season modal must explain 24 days/year calendar');
  assert.ok(seasonModalText.includes('10 天/岁'), 'Season modal must explain 10 days/year resident aging');

  await mkdir('tests/screenshots', { recursive: true });
  await page.screenshot({ path: 'tests/screenshots/02_11_calendar_modal.png' });

  // Verify save & reload keeps telemetry working and zero console/page errors
  await page.evaluate(() => window.__livingCity.saveSlot('slot_0211_check'));
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__livingCity));
  await page.evaluate(() => window.__livingCity.loadSlot('slot_0211_check'));
  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings?.length ?? 0) >= 3);
  await page.waitForTimeout(400);

  const postReloadPerf = await page.evaluate(() => window.__livingCity.getPerf());
  assert.ok(postReloadPerf.sampleCount > 0, 'Frame timing samples must be active after reload');
  assert.ok(typeof postReloadPerf.medianFrameMs === 'number', 'medianFrameMs must be reported');
  assert.ok(typeof postReloadPerf.p99FrameMs === 'number', 'p99FrameMs must be reported');
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);

  console.log('SUMMARY:', JSON.stringify(findings, null, 2));
  console.log('e2e_first_home_bench PASSED!');
} finally {
  await browser.close();
  await server.close();
}
