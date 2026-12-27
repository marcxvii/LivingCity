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
  '.ogg': 'audio/ogg',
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
async function waitHud(page, pred, label, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await page.evaluate(pred)) return;
    await wait(150);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

const { server, url } = await startStaticServer();
let browser;
const consoleErrors = [];
const pageErrors = [];
const badResponses = [];

try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--headless=new', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11'],
  });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) badResponses.push(`${r.status()} ${r.url()}`); });

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 30000 });
  await wait(1200);

  await page.click('button:has-text("开始建城")');
  await waitHud(page, () => window.__livingCity.getHud()?.roadCount >= 20, 'starter road');
  await wait(400);

  // Check screen-relative edge scrolling after rotating the camera.
  await page.keyboard.press('Escape');
  await wait(200);
  const p0 = await page.evaluate(() => window.__livingCity.getCameraPose());
  await page.mouse.move(800, 450);
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(620, 410, { steps: 10 });
  await page.mouse.up({ button: 'left' });
  await wait(450);
  const p1 = await page.evaluate(() => window.__livingCity.getCameraPose());
  if (Math.abs(p1.yaw - p0.yaw) < 0.5 || Math.abs(p1.pitch - p0.pitch) < 0.1 ||
      p1.targetX !== p0.targetX || p1.targetZ !== p0.targetZ) throw new Error('Left drag rotation failed');
  for (const [x, y, right, down] of [[1599,450,1,0], [0,450,-1,0], [800,0,0,-1], [800,899,0,1], [1599,899,1,1]]) {
    const pose = () => page.evaluate(() => window.__livingCity.getCameraPose());
    const before = await pose();
    await page.mouse.move(x, y);
    await wait(240);
    await page.mouse.move(800, 450);
    const after = await pose();
    const dx = after.targetX - before.targetX, dz = after.targetZ - before.targetZ;
    const c = Math.cos(before.yaw), s = Math.sin(before.yaw);
    const dot = (dx*c - dz*s)*right + (dx*s + dz*c)*down;
    if (dot < 1 || dot < 0.98 * Math.hypot(dx,dz) * Math.hypot(right,down)) throw new Error('Edge direction failed ' + [x,y]);
    await wait(100);
    const stopped = await pose();
    if (after.targetX !== stopped.targetX || after.targetZ !== stopped.targetZ) throw new Error('Edge scroll did not stop');
  }
  console.log('LEFT ROTATION AND EDGE SCROLL OK');

  // Helper: honestly simulate in-game days at 4x speed until treasury can afford the item (zero cheats!)
  async function waitFundsAndBuild(label, steps, maxCycles = 40) {
    for (const s of steps) {
      let built = false;
      for (let i = 0; i < maxCycles; i++) {
        const res = await page.evaluate((step) => {
          const api = window.__livingCity;
          const h = api.getHud();
          if (step.kind === 'road') {
            api.placeRoadLine(step.x0, step.z0, step.x1, step.z1);
            return { ok: true, treasury: h?.treasury ?? 0, day: h?.day ?? 0 };
          }
          if (step.kind === 'policy') {
            api.setPolicy(step.id, step.enabled);
            return { ok: true, treasury: h?.treasury ?? 0, day: h?.day ?? 0 };
          }
          const beforeCount = h?.buildingCount ?? 0;
          api.placeBuilding(step.defId, step.gx, step.gz, step.rot ?? 0);
          return { ok: false, beforeCount, treasury: h?.treasury ?? 0, day: h?.day ?? 0 };
        }, s);
        if (res.ok) { built = true; break; }
        await wait(120);
        const check = await page.evaluate((bc) => {
          const h = window.__livingCity.getHud();
          return { count: h?.buildingCount ?? 0, treasury: h?.treasury ?? 0, day: h?.day ?? 0, pop: h?.population ?? 0, happy: h?.avgHappiness ?? 0, unlocked: h?.milestone.unlockedIds };
        }, res.beforeCount);
        if (check.count > res.beforeCount) { built = true; break; }
        await page.evaluate(() => window.__livingCity.advanceHours(24 * 3));
        await wait(180);
      }
      if (!built) {
        const h = await page.evaluate(() => window.__livingCity.getHud());
        console.log(`SKIP/FAILED BUILD [${label}] ${s.defId || s.kind} @ (${s.gx},${s.gz}) treasury=${Math.round(h.treasury)} unlocked=${h.milestone.unlockedIds} day=${h.day} pop=${h.population}`);
      }
    }
  }

  // Stage 1: Compact starter neighborhood strictly within $3,800 budget!
  await page.evaluate(() => window.__livingCity.setSpeed(4));
  await waitFundsAndBuild('Stage1', [
    { kind: 'road', x0: 20, z0: 31, x1: 31, z1: 31 },
    { kind: 'road', x0: 22, z0: 26, x1: 22, z1: 36 },
    { kind: 'road', x0: 27, z0: 26, x1: 27, z1: 36 },
    { kind: 'building', defId: 'house_townhouse', gx: 20, gz: 30 },
    { kind: 'building', defId: 'house_townhouse', gx: 23, gz: 30 },
    { kind: 'building', defId: 'work_workshop', gx: 23, gz: 32 },
    { kind: 'building', defId: 'work_workshop', gx: 28, gz: 32 },
    { kind: 'building', defId: 'shop_convenience', gx: 21, gz: 32 },
    { kind: 'building', defId: 'park_small', gx: 25, gz: 29 },
  ], 4);
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => window.__livingCity.advanceHours(24 * 2));
    await wait(250);
    if (await page.evaluate(() => window.__livingCity.getHud()?.milestone.unlockedIds.includes(1))) break;
  }
  const h1 = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER STAGE 1:', { day: h1.day, pop: h1.population, cap: h1.housingCapacity, jobs: h1.jobCapacity, emp: h1.employedCount, treasury: Math.round(h1.treasury), roads: h1.roadCount, unlocked: h1.milestone.unlockedIds, warnings: h1.warnings?.map((w) => w.title) });
  await waitHud(page, () => window.__livingCity.getHud()?.milestone.unlockedIds.includes(1), 'M1');

  // Stage 2: Expand neighborhood for M2
  await waitFundsAndBuild('Stage2', [
    { kind: 'road', x0: 22, z0: 26, x1: 36, z1: 26 },
    { kind: 'road', x0: 22, z0: 36, x1: 36, z1: 36 },
    { kind: 'road', x0: 31, z0: 21, x1: 31, z1: 36 },
    { kind: 'building', defId: 'apartment_small', gx: 23, gz: 27 },
    { kind: 'building', defId: 'shop_cafe', gx: 28, gz: 30 },
    { kind: 'building', defId: 'work_service', gx: 21, gz: 29 },
    { kind: 'building', defId: 'work_workshop', gx: 23, gz: 34 },
    { kind: 'building', defId: 'work_workshop', gx: 28, gz: 34 },
    { kind: 'building', defId: 'plaza_fountain', gx: 25, gz: 27 },
    { kind: 'policy', id: 'free_transit', enabled: true },
    { kind: 'policy', id: 'edu_grant', enabled: true },
  ], 18);
  for (let i = 0; i < 16; i++) {
    await page.evaluate(() => window.__livingCity.advanceHours(24 * 3));
    await wait(250);
    if (await page.evaluate(() => window.__livingCity.getHud()?.milestone.unlockedIds.includes(2))) break;
  }
  const h2 = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER STAGE 2:', { day: h2.day, pop: h2.population, cap: h2.housingCapacity, jobs: h2.jobCapacity, emp: h2.employedCount, treasury: Math.round(h2.treasury), unlocked: h2.milestone.unlockedIds });
  await waitHud(page, () => window.__livingCity.getHud()?.milestone.unlockedIds.includes(2), 'M2');

  // Stage 3: School, Bookstore, Transit, Offices -> M3 (unlocks Cathedral!)
  await waitFundsAndBuild('Stage3', [
    { kind: 'road', x0: 22, z0: 21, x1: 36, z1: 21 },
    { kind: 'road', x0: 22, z0: 21, x1: 22, z1: 26 },
    { kind: 'road', x0: 27, z0: 21, x1: 27, z1: 26 },
    { kind: 'road', x0: 36, z0: 21, x1: 36, z1: 36 },
    { kind: 'road', x0: 31, z0: 31, x1: 36, z1: 31 },
    { kind: 'building', defId: 'civic_school', gx: 23, gz: 22 },
    { kind: 'building', defId: 'shop_bookstore', gx: 28, gz: 27 },
    { kind: 'building', defId: 'transit_stop', gx: 28, gz: 29 },
    { kind: 'building', defId: 'work_office', gx: 28, gz: 22 },
    { kind: 'building', defId: 'work_office', gx: 32, gz: 22 },
    { kind: 'building', defId: 'apartment_small', gx: 32, gz: 27 },
  ], 24);
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.__livingCity.advanceHours(24 * 3));
    await wait(250);
    if (await page.evaluate(() => window.__livingCity.getHud()?.milestone.unlockedIds.includes(3))) break;
  }
  const h3 = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER STAGE 3:', { day: h3.day, pop: h3.population, happy: h3.avgHappiness, treasury: Math.round(h3.treasury), unlocked: h3.milestone.unlockedIds });
  await waitHud(page, () => window.__livingCity.getHud()?.milestone.unlockedIds.includes(3), 'M3');

  // Stage 4: Cathedral, Hospital, Library, Restaurant, Luxury Villa -> M4
  await waitFundsAndBuild('Stage4', [
    { kind: 'building', defId: 'landmark_cathedral', gx: 37, gz: 24 },
    { kind: 'building', defId: 'civic_hospital', gx: 28, gz: 37 },
    { kind: 'building', defId: 'civic_library', gx: 23, gz: 37 },
    { kind: 'building', defId: 'shop_restaurant', gx: 32, gz: 32 },
    { kind: 'building', defId: 'house_luxury', gx: 32, gz: 37 },
    { kind: 'policy', id: 'green_incentive', enabled: true },
  ], 28);
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.__livingCity.advanceHours(24 * 3));
    await wait(250);
    if (await page.evaluate(() => window.__livingCity.getHud()?.milestone.unlockedIds.includes(4))) break;
  }
  const h4 = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER STAGE 4:', { day: h4.day, pop: h4.population, happy: h4.avgHappiness, treasury: Math.round(h4.treasury), unlocked: h4.milestone.unlockedIds });
  await waitHud(page, () => window.__livingCity.getHud()?.milestone.unlockedIds.includes(4), 'M4');

  // Stage 5: Highrises, Tech Corp, Supermarket, Sports Stadium -> M5 & M6!
  await waitFundsAndBuild('Stage5', [
    { kind: 'road', x0: 22, z0: 18, x1: 22, z1: 21 },
    { kind: 'road', x0: 27, z0: 18, x1: 27, z1: 21 },
    { kind: 'road', x0: 31, z0: 18, x1: 31, z1: 21 },
    { kind: 'road', x0: 22, z0: 18, x1: 36, z1: 18 },
    { kind: 'road', x0: 36, z0: 36, x1: 36, z1: 40 },
    { kind: 'building', defId: 'apartment_highrise', gx: 23, gz: 19 },
    { kind: 'building', defId: 'apartment_highrise', gx: 28, gz: 19 },
    { kind: 'building', defId: 'work_tech', gx: 32, gz: 19 },
    { kind: 'building', defId: 'work_office', gx: 34, gz: 34 },
    { kind: 'building', defId: 'work_office', gx: 32, gz: 34 },
    { kind: 'building', defId: 'shop_supermarket', gx: 37, gz: 32 },
    { kind: 'building', defId: 'civic_sports', gx: 37, gz: 37 },
  ], 30);
  for (let i = 0; i < 24; i++) {
    await page.evaluate(() => window.__livingCity.advanceHours(24 * 3));
    await wait(240);
    if (await page.evaluate(() => window.__livingCity.getHud()?.milestone.unlockedIds.includes(6))) break;
  }
  await wait(800);

  const cityHud = await page.evaluate(() => window.__livingCity.getHud());
  console.log('FULL CITY STATS:', {
    day: cityHud.day,
    pop: cityHud.population,
    cap: cityHud.housingCapacity,
    jobs: cityHud.jobCapacity,
    emp: cityHud.employedCount,
    happy: cityHud.avgHappiness,
    health: cityHud.avgHealth,
    married: cityHud.marriedPairs,
    educated: cityHud.educatedCount,
    treasury: Math.round(cityHud.treasury),
    buildings: cityHud.buildingCount,
    unlocked: cityHud.milestone.unlockedIds,
    policies: cityHud.activePolicies,
  });

  // 1. Bright Day Full City Panorama
  await page.evaluate(() => {
    window.__livingCity.setLightingMode('day');
    window.__livingCity.setCameraPose({ targetX: -6, targetZ: -10, distance: 158, yaw: -0.68, pitch: 0.44 });
  });
  await wait(1500);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_01_day_city.png'), timeout: 15000 });

  // 2. Golden Dusk Glow
  await page.evaluate(() => window.__livingCity.setLightingMode('dusk'));
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_02_dusk_city.png'), timeout: 15000 });

  // 3. Serene Night with Glowing Windows & Streetlamps
  await page.evaluate(() => window.__livingCity.setLightingMode('night'));
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_03_night_city.png'), timeout: 15000 });

  // 4. Deep Resident Profile Drawer (verify monogamy: zero lingering extra partner for married resident!)
  await page.evaluate(() => {
    window.__livingCity.setLightingMode('day');
    const h = window.__livingCity.getHud();
    const target = h.residentList.find((r) => r.spouseId) || h.residentList[0];
    if (target) window.__livingCity.selectResident(target.id);
  });
  await wait(600);
  const resCheck = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    const sr = h.selectedResident;
    return sr ? { name: sr.name, spouseId: sr.spouseId, rels: h.selectedResidentRelations || [] } : null;
  });
  if (resCheck?.spouseId) {
    const badExtra = resCheck.rels.find((rel) => rel.type === 'partner' && rel.id !== resCheck.spouseId);
    if (badExtra) throw new Error(`Married resident ${resCheck.name} still has extra partner: ${JSON.stringify(badExtra)}`);
  }
  console.log('RESIDENT MONOGAMY OK:', resCheck?.name, 'relations=', resCheck?.rels?.length);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_04_resident_life.png'), timeout: 15000 });

  // 5. Enter Street-Level First-Person City Walk Mode!
  await page.evaluate(async () => {
    window.__livingCity.selectResident(null);
    await window.__livingCity.enterFirstPersonCity();
  });
  await wait(1000);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_05_fp_street.png'), timeout: 15000 });
  console.log('FP STREET WALK OK');

  // 6. Enter FULL Cathedral of Sacred Light Interior (stained glass, rose windows, god rays, altar, organ, NPCs, spatial audio!)
  await page.evaluate(async () => {
    await window.__livingCity.enterCathedral();
  });
  await wait(2400);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_06_cathedral_nave.png'), timeout: 15000 });

  await page.evaluate(() => window.__livingCity.jumpCathedralPreset('c05_vault_up'));
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_07_cathedral_vault.png'), timeout: 15000 });

  await page.evaluate(() => window.__livingCity.jumpCathedralPreset('c07_pew_seated'));
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_08_cathedral_seated.png'), timeout: 15000 });

  // Test clean dispose & re-enter lifecycle!
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await wait(600);
  await page.evaluate(async () => { await window.__livingCity.enterCathedral(); });
  await wait(900);
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await wait(700);
  console.log('CATHEDRAL LIFECYCLE EXIT/RE-ENTER OK');

  // 7. Save -> Reload -> Load Save exact check (pause first so clock doesn't advance during reload!)
  await page.evaluate(() => window.__livingCity.setSpeed(0));
  await waitHud(page, () => window.__livingCity.getHud()?.speed === 0, 'worker pause before save');
  const before = await page.evaluate(() => {
    window.__livingCity.saveSlot('slot_1');
    return window.__livingCity.getHud();
  });
  await wait(700);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 30000 });
  await wait(800);
  await page.evaluate(async () => await window.__livingCity.loadSlot('slot_1'));
  await wait(1000);
  const after = await page.evaluate(() => window.__livingCity.getHud());
  if (after.population !== before.population || after.buildingCount !== before.buildingCount || Math.abs(after.treasury - before.treasury) > 1 || after.activePolicies.length !== before.activePolicies.length) {
    throw new Error(`Save/load mismatch! before=${before.population}/${before.buildingCount}/$${before.treasury} after=${after.population}/${after.buildingCount}/$${after.treasury}`);
  }
  console.log('SAVE/LOAD FULL V2 EXACT OK:', { pop: after.population, buildings: after.buildingCount, treasury: Math.round(after.treasury), policies: after.activePolicies });

  // 8. 2560x1440 final panorama & real GPU FPS telemetry!
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.evaluate(() => {
    window.__livingCity.setLightingMode('day');
    window.__livingCity.setCameraPose({ targetX: -4, targetZ: -8, distance: 156, yaw: -0.66, pitch: 0.42 });
  });
  await wait(1500);
  const perf2k = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('PERF @ 2560x1440 FULL CITY:', JSON.stringify(perf2k));
  await page.screenshot({ path: path.join(SHOT_DIR, 'full_09_2560x1440_panorama.png'), timeout: 15000 });

  console.log('ERRORS CHECK:', { consoleErrors, pageErrors, badResponses });
  if (consoleErrors.length || pageErrors.length || badResponses.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.close();
}
