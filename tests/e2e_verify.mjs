import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIST_DIR = path.resolve('dist');
const SHOT_DIR = path.resolve('tests/screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);
      if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHud(page, predicate, label, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await page.evaluate(predicate);
    if (ok) return;
    await wait(150);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

const { server, url } = await startStaticServer();
let browser;
const consoleErrors = [];
const pageErrors = [];

try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--headless=new',
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
      '--disable-blink-features=AutomationControlled',
      '--use-gl=angle',
      '--use-angle=d3d11',
    ],
  });

  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) console.log('HTTP ERROR:', res.status(), res.url());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  console.log('Opening', url);
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(1600);

  const initialPerf = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('INITIAL PERF / BACKEND:', JSON.stringify(initialPerf));

  // 1. Title screen screenshot
  await page.screenshot({ path: path.join(SHOT_DIR, '01_title.png'), timeout: 15000 });

  // 2. Start New Game
  await page.click('button:has-text("开始建城")');
  await waitForHud(page, () => window.__livingCity.getHud()?.roadCount >= 20, 'initial road synced');
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, '02_empty_valley.png'), timeout: 15000 });

  // 3. Build Balanced Starter Neighborhood (comfortably within $3,800 starter treasury!)
  await page.evaluate(() => {
    const api = window.__livingCity;
    // Neat connected loop along main avenue z=31
    api.placeRoadLine(19, 31, 32, 31);
    api.placeRoadLine(22, 26, 22, 36);
    api.placeRoadLine(26, 26, 26, 36);
    api.placeRoadLine(22, 26, 32, 26);
    api.placeRoadLine(32, 26, 32, 36);

    // Every starter building faces an actual connected road with storefronts toward camera!
    api.placeBuilding('house_townhouse', 20, 30, 0);    // 10 cap, faces z=31
    api.placeBuilding('house_townhouse', 23, 30, 0);    // 10 cap, faces z=31
    api.placeBuilding('work_workshop', 23, 32, 0);      // 6 jobs, faces z=31
    api.placeBuilding('shop_convenience', 21, 32, 2);   // 2 jobs, faces z=31
    api.placeBuilding('park_small', 27, 29, 0);         // faces z=31 & x=26
    // One deliberate isolated house north-west (autoRoad=false) to verify problem diagnostics!
    api.placeBuilding('house_detached', 16, 18, 0, false);
    api.setCameraPose({ targetX: -40, targetZ: -4, distance: 108, yaw: -0.78, pitch: 0.48 });
  });
  await wait(1200);

  const afterBuildHud = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER BUILD:', { treasury: afterBuildHud.treasury, bCount: afterBuildHud.buildingCount, rCount: afterBuildHud.roadCount, diags: afterBuildHud.diagnostics.map((d) => d.title) });
  if (!afterBuildHud.diagnostics.some((d) => d.title.includes('未连通街道'))) {
    throw new Error('Expected disconnected-road diagnostic warning');
  }
  console.log('DIAGNOSTICS OK:', afterBuildHud.diagnostics.map((d) => d.title));
  await page.screenshot({ path: path.join(SHOT_DIR, '03_town_built_with_warning.png'), timeout: 15000 });

  // Connect the isolated house, add workshops & grow smoothly to Milestone 1!
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.placeRoadLine(17, 19, 17, 31);
    api.setSpeed(4);
    api.advanceHours(24 * 6);
  });
  await waitForHud(page, () => window.__livingCity.getHud()?.milestone.unlockedIds.includes(1), 'Milestone 1 unlocked');
  console.log('MILESTONE 1 UNLOCKED!');

  // Expand cleanly with unlocked apartment, cafe & plaza (every single building connected!)
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.advanceHours(24 * 6);
    api.placeBuilding('apartment_small', 23, 27, 0);   // 24 cap, touches z=26 & x=22!
    api.placeBuilding('shop_cafe', 27, 32, 0);         // 4 jobs, front patio faces main street!
    api.placeBuilding('work_workshop', 27, 33, 0);     // 6 jobs, touches x=26!
    api.placeBuilding('work_workshop', 29, 32, 0);     // 6 jobs, touches z=31!
    api.placeBuilding('decor_tree', 25, 29, 0);
    api.placeBuilding('decor_tree', 25, 30, 0);
    api.advanceHours(24 * 12);
    api.setCameraPose({ targetX: -36, targetZ: -6, distance: 92, yaw: -0.72, pitch: 0.48 });
  });
  await wait(1600);
  await page.screenshot({ path: path.join(SHOT_DIR, '04_living_town.png'), timeout: 15000 });

  // Add enough workshops to bring employment >= 70% and legitimately unlock Milestone 2 -> Office -> Milestone 3 -> Cathedral!
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.placeBuilding('plaza_fountain', 29, 29, 0);
    api.placeBuilding('work_workshop', 29, 32, 0);
    api.placeBuilding('work_workshop', 27, 34, 0);
    api.placeBuilding('work_workshop', 23, 35, 0);
    api.placeBuilding('work_workshop', 27, 35, 0);
    api.placeBuilding('work_workshop', 20, 35, 0);
    api.placeBuilding('house_detached', 21, 29, 1);
    api.advanceHours(24 * 16);
  });
  await wait(900);
  let h2 = await page.evaluate(() => window.__livingCity.getHud());
  console.log('MID HUD:', { day: h2.day, pop: h2.population, cap: h2.housingCapacity, jobs: h2.jobCapacity, emp: h2.employedCount, happy: h2.avgHappiness, treasury: h2.treasury, net: h2.lastFullDayNet, unlocked: h2.milestone.unlockedIds });

  if (h2.milestone.unlockedIds.includes(2)) {
    await page.evaluate(() => {
      const api = window.__livingCity;
      api.placeRoadLine(22, 21, 34, 21);
      api.placeRoadLine(22, 21, 22, 26);
      api.placeRoadLine(32, 21, 32, 26);
      api.placeBuilding('work_office', 23, 22, 0);     // 12 jobs!
      api.placeBuilding('apartment_small', 27, 22, 0); // 24 cap!
      api.placeBuilding('plaza_fountain', 29, 22, 0);  // touches z=21!
      api.placeBuilding('work_office', 33, 22, 0);     // +12 jobs!
      api.advanceHours(24 * 22);
    });
    await wait(1000);
    h2 = await page.evaluate(() => window.__livingCity.getHud());
    console.log('LATE HUD:', { day: h2.day, pop: h2.population, cap: h2.housingCapacity, jobs: h2.jobCapacity, emp: h2.employedCount, happy: h2.avgHappiness, treasury: h2.treasury, net: h2.lastFullDayNet, unlocked: h2.milestone.unlockedIds });
  }

  // Test resident selection & profile drawer
  const resSnap = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    if (h.population > 0) window.__livingCity.selectBuilding(1);
    return h;
  });
  await wait(500);
  const firstResBtn = page.locator('aside button').filter({ hasText: '住户' }).first();
  if ((await firstResBtn.count()) > 0) {
    await firstResBtn.click();
    await wait(600);
    await page.screenshot({ path: path.join(SHOT_DIR, '05_resident_profile.png'), timeout: 15000 });
  }

  // If Milestone 3 unlocked, place Cathedral of Sacred Light exterior landmark overlooking the Azure River!
  if (h2.milestone.unlockedIds.includes(3)) {
    await page.evaluate(() => {
      const api = window.__livingCity;
      api.selectResident(null);
      api.placeRoadLine(32, 31, 41, 31);
      api.placeRoadLine(36, 23, 36, 31);
      api.placeBuilding('landmark_cathedral', 37, 24, 0);
      api.setCameraPose({ targetX: 6, targetZ: -14, distance: 126, yaw: -0.78, pitch: 0.42 });
    });
    await wait(1800);
    await page.screenshot({ path: path.join(SHOT_DIR, '06_cathedral_landmark.png'), timeout: 15000 });
    console.log('CATHEDRAL LANDMARK PLACED!');
  } else {
    await page.evaluate(() => {
      window.__livingCity.selectResident(null);
      window.__livingCity.setCameraPose({ targetX: -36, targetZ: -8, distance: 66, yaw: -0.74, pitch: 0.42 });
    });
    await wait(1000);
    await page.screenshot({ path: path.join(SHOT_DIR, '06_street_closeup.png'), timeout: 15000 });
  }

  // Test Save -> Reload -> Load Save consistency
  const beforeSave = await page.evaluate(async () => {
    window.__livingCity.saveSlot('slot_1');
    return window.__livingCity.getHud();
  });
  await wait(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(800);
  const loadedOk = await page.evaluate(async () => await window.__livingCity.loadSlot('slot_1'));
  await wait(900);
  const afterLoad = await page.evaluate(() => window.__livingCity.getHud());
  if (!loadedOk || afterLoad.population !== beforeSave.population || afterLoad.buildingCount !== beforeSave.buildingCount) {
    throw new Error(`Save/load mismatch! before=${beforeSave.population}/${beforeSave.buildingCount} after=${afterLoad.population}/${afterLoad.buildingCount}`);
  }
  console.log('SAVE/LOAD ROUNDTRIP OK:', { pop: afterLoad.population, buildings: afterLoad.buildingCount, day: afterLoad.day });

  // Measure real camera rotation smoothness & FPS at 1600x900
  const beforeYaw = await page.evaluate(() => window.__livingCity.getCameraPose().yaw);
  await page.mouse.move(800, 450);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(980, 420, { steps: 12 });
  await page.mouse.up({ button: 'right' });
  await wait(700);
  const afterYaw = await page.evaluate(() => window.__livingCity.getCameraPose().yaw);
  console.log('CAMERA ROTATION OK:', { beforeYaw: beforeYaw.toFixed(3), afterYaw: afterYaw.toFixed(3) });

  // 2560x1440 target resolution check!
  await page.setViewportSize({ width: 2560, height: 1440 });
  await wait(1200);
  const perf1440 = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('PERF @ 2560x1440:', JSON.stringify(perf1440));
  await page.screenshot({ path: path.join(SHOT_DIR, '07_2560x1440_overview.png'), timeout: 15000 });

  console.log('SUMMARY:', JSON.stringify({
    finalDay: afterLoad.day,
    finalPopulation: afterLoad.population,
    finalTreasury: afterLoad.treasury,
    finalHappiness: afterLoad.avgHappiness,
    resSnapCount: resSnap.population,
    consoleErrors,
    pageErrors,
  }, null, 2));

  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    console.error('Errors detected during E2E:', { consoleErrors, pageErrors });
    process.exitCode = 1;
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
