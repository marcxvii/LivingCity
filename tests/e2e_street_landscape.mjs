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
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');

  // Verify road toolbar exposes all draw modes & road styles
  await page.click('button[title="交通 (1)"]');
  await page.waitForSelector('button:has-text("辅助曲线")');
  await page.waitForSelector('button:has-text("自由手绘")');
  await page.waitForSelector('button:has-text("材质刷")');
  await page.waitForSelector('button:has-text("滨水栈道")');
  await page.waitForSelector('button:has-text("商业步行街")');
  await page.click('button:has-text("辅助曲线")');
  await page.click('button:has-text("滨水栈道")');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'tests/screenshots/sl_01_toolbar.png' });

  // Verify landscape category exposes all 5 courtyard/waterfront items
  await page.click('button[title="景观 (6)"]');
  for (const label of ['景观树丛', '广场石板', '花坛长椅', '滨水平台', '庭院花篱']) {
    await page.waitForSelector(`button:has-text("${label}")`);
  }
  await page.click('button[title="景观 (6)"]');

  // Build a continuous curved waterfront commercial street + plaza + courtyard!
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');

    // Main straight boulevard approaching river
    api.placeRoadLine(19, 31, 44, 31, 'auto');
    // Graceful curved promenade bending south along the west riverbank!
    const curvePts = [
      { x: 44, z: 31 },
      { x: 44, z: 32 },
      { x: 43, z: 32 },
      { x: 43, z: 33 },
      { x: 43, z: 34 },
      { x: 42, z: 34 },
      { x: 42, z: 35 },
      { x: 42, z: 36 },
      { x: 41, z: 36 },
      { x: 41, z: 37 },
      { x: 41, z: 38 },
      { x: 41, z: 39 },
      { x: 42, z: 39 },
      { x: 42, z: 40 },
    ];
    api.placeRoadCells(curvePts, 'boardwalk');
    // North boardwalk spur connecting toward the arched river footbridge
    api.placeRoadLine(44, 31, 44, 27, 'boardwalk');
    api.placeRoadLine(44, 27, 42, 27, 'cobble');
    // Scenic west residential avenue
    api.placeRoadLine(28, 31, 28, 25, 'avenue');
    // Override commercial hub segment to pedestrian promenade
    api.setRoadStyleCells(
      [
        { x: 34, z: 31 },
        { x: 35, z: 31 },
        { x: 36, z: 31 },
        { x: 37, z: 31 },
        { x: 38, z: 31 },
        { x: 39, z: 31 },
        { x: 40, z: 31 },
        { x: 41, z: 31 },
      ],
      'pedestrian',
    );
    // Lock a corner tile of the boardwalk curve
    // Place continuous commercial row facing south onto the pedestrian promenade
    api.placeBuilding('shop_convenience', 34, 30, 0, false);
    api.placeBuilding('shop_cafe', 35, 30, 0, false);
    api.placeBuilding('shop_bookstore', 37, 30, 0, false);
    api.placeBuilding('shop_restaurant', 38, 30, 0, false);
    api.placeBuilding('plaza_fountain', 40, 29, 0, false);

    // Seamless plaza pavers & waterfront wooden decks connecting shops to the river!
    api.placeBuilding('plaza_paver', 34, 32, 0, false);
    api.placeBuilding('plaza_paver', 35, 32, 0, false);
    api.placeBuilding('garden_bed', 36, 32, 0, false);
    api.placeBuilding('plaza_paver', 37, 32, 0, false);
    api.placeBuilding('plaza_paver', 38, 32, 0, false);
    api.placeBuilding('garden_bed', 39, 32, 0, false);
    api.placeBuilding('waterfront_deck', 45, 31, 0, false);
    api.placeBuilding('waterfront_deck', 45, 30, 0, false);
    api.placeBuilding('waterfront_deck', 44, 33, 0, false);
    api.placeBuilding('waterfront_deck', 44, 34, 0, false);

    // Cozy residential neighborhood with custom courtyard & garden arch!
    api.placeBuilding('house_custom', 29, 25, 0, true);
    api.placeBuilding('courtyard_hedge', 29, 27, 0, false);
    api.placeBuilding('garden_bed', 30, 27, 0, false);
    api.placeBuilding('plaza_paver', 29, 28, 0, false);
    api.placeBuilding('decor_tree', 31, 25, 0, false);
    api.placeBuilding('house_townhouse', 31, 32, 2, false);
    api.placeBuilding('work_workshop', 24, 32, 2, false);
    api.placeBuilding('house_detached', 28, 32, 2, false);
    api.placeBuilding('decor_tree', 33, 30, 0, false);
  });

  await page.waitForFunction(() => (window.__livingCity?.getHud()?.buildingCount ?? 0) >= 20);
  // Advance 5 days so real residents move in and stroll the commercial street!
  await page.evaluate(() => window.__livingCity.advanceHours(24 * 5));
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.population ?? 0) >= 8);
  await page.waitForTimeout(450);

  const hudBefore = await page.evaluate(() => window.__livingCity.getHud());
  const geo = await page.evaluate(() => window.__livingCity.getGeometry());
  assert.equal(hudBefore.conservationDiff, 0, 'Conservation must stay $0.00');
  assert.ok(Object.keys(geo.roadStyles).length >= 10, `Expected persisted roadStyles, got ${Object.keys(geo.roadStyles).length}`);

  // Aerial hero shot showing curved waterfront boardwalk, pedestrian shops & courtyard
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({
      targetX: 60,
      targetZ: 12,
      distance: 140,
      yaw: 0.65,
      pitch: 0.68,
    });
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/screenshots/sl_02_aerial.png' });

  // Low-angle street shot looking down the commercial pedestrian promenade toward the river decks
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({
      targetX: 62,
      targetZ: -2,
      distance: 62,
      yaw: -1.12,
      pitch: 0.36,
    });
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/screenshots/sl_03_street.png' });

  // Close-up of the courtyard hedge arch, custom house & garden bed
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({
      targetX: -14,
      targetZ: -38,
      distance: 46,
      yaw: 0.35,
      pitch: 0.48,
    });
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'tests/screenshots/sl_04_courtyard.png' });

  // Verify save & reload preserves roadStyles and landscape buildings
  await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
  await page.waitForFunction(() => (window.__livingCity?.getHud()?.buildingCount ?? 0) >= 20);
  const geoReloaded = await page.evaluate(() => window.__livingCity.getGeometry());
  assert.equal(
    Object.keys(geoReloaded.roadStyles).length,
    Object.keys(geo.roadStyles).length,
    'roadStyles count must survive save/reload',
  );

  // Wait for FPS counter to settle, then read perf stats
  await page.waitForFunction(() => (window.__livingCity?.getPerf()?.fps ?? 0) > 0, { timeout: 6000 }).catch(() => {});
  const perf = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('E2E_STREET_LANDSCAPE_OK', {
    buildings: hudBefore.buildingCount,
    population: hudBefore.population,
    styledRoads: Object.keys(geo.roadStyles).length,
    conservationDiff: hudBefore.conservationDiff,
    renderer: perf.rendererLabel,
    fps: perf.fps,
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);
} finally {
  await browser.close();
  await server.close();
}
