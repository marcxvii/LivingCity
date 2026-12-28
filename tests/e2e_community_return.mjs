import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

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
  '.ogg': 'audio/ogg',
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
const { server, url } = await startStaticServer();
let browser;
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

const makeBaseDesign = () => ({
  version: 1,
  widthM: 8.5,
  depthM: 7.5,
  wallHeightM: 3.0,
  roofStyle: 'gable',
  exteriorWallMat: 'stucco_cream',
  roofMat: 'terracotta',
  interiorWallMat: 'plaster_warm',
  floorMat: 'oak_wood',
  frontDoor: { id: 'front', wall: 'south', offsetM: 0, widthM: 1.0, heightM: 2.1, sillM: 0, kind: 'door' },
  windows: [
    { id: 'w1', wall: 'north', offsetM: -1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
    { id: 'w2', wall: 'north', offsetM: 1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
    { id: 'w3', wall: 'south', offsetM: 2.2, widthM: 1.2, heightM: 1.2, sillM: 0.9, kind: 'window' },
  ],
  interiorWalls: [],
  furniture: [
    { id: 'f_bed', defId: 'bed_double', x: -2.4, z: -1.8, rotDeg: 0 },
    { id: 'f_sofa', defId: 'sofa', x: 1.6, z: 0.2, rotDeg: 0 },
  ],
  stylePreset: 'nordic',
});

async function loadFreshPage(page) {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
}

async function reloadAndLoad(page, slotId, waitFor) {
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  const ok = await page.evaluate((id) => window.__livingCity.loadSlot(id), slotId);
  assert.equal(ok, true, `loadSlot(${slotId}) should resolve true`);
  await page.waitForFunction(waitFor, null, { timeout: 15000 });
}

async function sampleRaf(page, frames = 40) {
  return page.evaluate(async (count) => {
    const deltas = [];
    await new Promise((resolve) => {
      let last = performance.now();
      const tick = (now) => {
        deltas.push(now - last);
        last = now;
        if (deltas.length >= count) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const sorted = deltas.slice(1).sort((a, b) => a - b);
    const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    return {
      frames: sorted.length,
      medianMs: Number(at(0.5).toFixed(2)),
      p99Ms: Number(at(0.99).toFixed(2)),
      maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    };
  }, frames);
}

try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--headless=new',
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=d3d11',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      consoleErrors.push(m.text());
      console.error('[console.error]', m.text());
    }
  });
  page.on('pageerror', (e) => {
    pageErrors.push(String(e));
    console.error('[pageerror]', e);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`);
    console.error('[requestfailed]', req.url(), req.failure()?.errorText);
  });

  // ───────────── Scenario A: creative mode, single home ─────────────
  await loadFreshPage(page);
  await page.evaluate(() => {
    window.__livingCity.startNewGame('湖畔独宅', 'creative', 20261228);
  });
  await page.waitForFunction(
    () => {
      const h = window.__livingCity?.getHud();
      return h?.gameMode === 'creative' && h?.day === 1 && h?.buildingCount === 0;
    },
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    const design = {
      version: 1,
      widthM: 8.5,
      depthM: 7.5,
      wallHeightM: 3.0,
      roofStyle: 'gable',
      exteriorWallMat: 'stucco_cream',
      roofMat: 'terracotta',
      interiorWallMat: 'plaster_warm',
      floorMat: 'oak_wood',
      frontDoor: { id: 'front', wall: 'south', offsetM: 0, widthM: 1.0, heightM: 2.1, sillM: 0, kind: 'door' },
      windows: [
        { id: 'w1', wall: 'north', offsetM: -1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
        { id: 'w2', wall: 'north', offsetM: 1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
        { id: 'w3', wall: 'south', offsetM: 2.2, widthM: 1.2, heightM: 1.2, sillM: 0.9, kind: 'window' },
      ],
      interiorWalls: [],
      furniture: [
        { id: 'f_bed', defId: 'bed_double', x: -2.4, z: -1.8, rotDeg: 0 },
        { id: 'f_sofa', defId: 'sofa', x: 1.6, z: 0.2, rotDeg: 0 },
        { id: 'f_chair', defId: 'chair', x: -0.4, z: -2.9, rotDeg: 180 },
      ],
      stylePreset: 'nordic',
    };
    api.placeBuilding('house_custom', 17, 27, 0, true, 0, {
      customDesign: design,
      sourceBlueprintName: '湖畔独宅样板',
    });
  });
  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings?.length ?? 0) === 1, null, { timeout: 10000 });
  await wait(500);
  const homeId = await page.evaluate(() => window.__livingCity.getGeometry().buildings[0].id);

  // Enter the home and look out the north window, then switch to dusk + locked autumn
  const interiorView = await page.evaluate(async (hid) => {
    const api = window.__livingCity;
    await api.enterFirstPersonAtHouse(hid, 'inside');
    await new Promise((r) => setTimeout(r, 500));
    const ws = api.getWalkState();
    api.setFirstPersonPose(ws.pos.x, ws.pos.z - 1.0, 0, -0.02);
    api.setSeasonLock('autumn');
    api.setLightingMode('dusk');
    await new Promise((r) => setTimeout(r, 1200));
    const after = api.getWalkState();
    const hud = api.getHud();
    return {
      insideHouseId: after.insideHouseId,
      inside: after.insideHouseId === hid,
      visualSeason: hud.seasonInfo.visualSeason,
      seasonLock: hud.seasonInfo.seasonLock,
    };
  }, homeId);
  assert.equal(interiorView.inside, true, `Should be inside single home: ${JSON.stringify(interiorView)}`);
  assert.equal(interiorView.visualSeason, 'autumn');
  assert.equal(interiorView.seasonLock, 'autumn');
  await page.screenshot({ path: path.join(SHOT_DIR, 'ret_01_single_home_autumn.png'), timeout: 15000 });

  const designBeforeSave = await page.evaluate(() => {
    const api = window.__livingCity;
    const b = api.getGeometry().buildings[0];
    return {
      buildingCount: api.getHud().buildingCount,
      gameMode: api.getHud().gameMode,
      seasonLock: api.getHud().seasonInfo.seasonLock,
      furnitureCount: b.customDesign.furniture.length,
      chairCount: b.customDesign.furniture.filter((f) => f.defId === 'chair').length,
      widthM: b.customDesign.widthM,
      roofStyle: b.customDesign.roofStyle,
    };
  });
  assert.equal(designBeforeSave.buildingCount, 1, 'Creative single-home scene must stay at exactly one building');
  assert.equal(designBeforeSave.furnitureCount, 3);
  assert.equal(designBeforeSave.chairCount, 1);

  await page.evaluate(() => window.__livingCity.saveSlot('slot_ret_a'));
  await wait(1000);
  await reloadAndLoad(
    page,
    'slot_ret_a',
    () => {
      const h = window.__livingCity?.getHud();
      const b = window.__livingCity?.getGeometry()?.buildings?.[0];
      return h?.gameMode === 'creative' && h?.day === 1 && Boolean(b?.customDesign);
    },
  );
  await page.evaluate(() => window.__livingCity.setSpeed(0));
  await wait(300);
  const designAfterReload = await page.evaluate(() => {
    const api = window.__livingCity;
    const b = api.getGeometry().buildings[0];
    const hud = api.getHud();
    return {
      buildingCount: hud.buildingCount,
      gameMode: hud.gameMode,
      seasonLock: hud.seasonInfo.seasonLock,
      visualSeason: hud.seasonInfo.visualSeason,
      furnitureCount: b.customDesign.furniture.length,
      chairCount: b.customDesign.furniture.filter((f) => f.defId === 'chair').length,
      widthM: b.customDesign.widthM,
      roofStyle: b.customDesign.roofStyle,
      conservationDiff: hud.conservationDiff,
      perf: api.getPerf(),
    };
  });
  assert.equal(designAfterReload.furnitureCount, designBeforeSave.furnitureCount, 'Furniture count must survive reload');
  assert.equal(designAfterReload.chairCount, 1, 'Window-side armchair must survive reload');
  assert.equal(designAfterReload.widthM, designBeforeSave.widthM, 'House width must survive reload');
  assert.equal(designAfterReload.roofStyle, designBeforeSave.roofStyle, 'Roof style must survive reload');
  assert.equal(designAfterReload.seasonLock, 'autumn', 'Autumn season lock must survive reload');
  assert.equal(designAfterReload.buildingCount, 1, 'Reload must keep single home only');

  // ───────────── Scenario B: life economy neighborhood, four seasons / 26 days ─────────────
  await page.evaluate(() => {
    window.__livingCity.startNewGame('四季街坊', 'life_economy', 20261228);
  });
  await page.waitForFunction(
    () => {
      const h = window.__livingCity?.getHud();
      return h?.gameMode === 'life_economy' && h?.day === 1 && h?.buildingCount === 0;
    },
    null,
    { timeout: 15000 },
  );
  await page.evaluate((baseDesign) => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    api.placeRoadLine(8, 31, 20, 31, 'avenue');
    api.placeBuilding('house_custom', 8, 29, 0, true, 0, {
      customDesign: structuredClone(baseDesign),
      sourceBlueprintId: 'bp_ret_street',
      sourceBlueprintName: '四季街坊住宅',
    });
    api.placeBuilding('house_custom', 12, 29, 0, true, 0, {
      customDesign: structuredClone(baseDesign),
      sourceBlueprintId: 'bp_ret_street',
      sourceBlueprintName: '四季街坊住宅',
    });
    api.placeBuilding('work_workshop', 16, 29, 0, true, 0);
    api.placeBuilding('mixed_shophouse', 10, 32, 0, true, 0);
    api.placeBuilding('plaza_paver', 12, 32, 0, false);
    api.placeBuilding('garden_bed', 14, 32, 0, false);
  }, makeBaseDesign());
  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings?.length ?? 0) >= 6, null, { timeout: 10000 });
  await wait(500);
  const builtCount = await page.evaluate(() => window.__livingCity.getHud().buildingCount);
  assert.equal(builtCount, 6, `Neighborhood should contain 6 built objects (2 homes + workshop + shophouse + plaza + garden), got ${builtCount}`);

  const readCheckpoint = (label) =>
    page.evaluate((tag) => {
      const api = window.__livingCity;
      const hud = api.getHud();
      const perf = api.getPerf();
      return {
        checkpoint: tag,
        day: hud.day,
        season: hud.seasonInfo.season,
        seasonName: hud.seasonInfo.seasonName,
        year: hud.seasonInfo.year,
        population: hud.population,
        money: {
          treasury: hud.treasury,
          playerCash: hud.playerCash,
        },
        conservationDiff: hud.conservationDiff,
        buildingsCount: hud.buildingCount,
        geometryBuildings: api.getGeometry()?.buildings?.length ?? null,
        usedJsHeapMb: perf?.usedJsHeapMb ?? null,
        familyCount: hud.familySummaries.length,
        familyEvents: hud.familySummaries.slice(0, 4).map((f) => ({
          familyName: f.familyName,
          members: f.memberCount,
          generations: f.generations,
          homeLabel: f.homeLabel,
          recentMemories: f.recentMemories.slice(0, 2).map((m) => ({ day: m.day, summary: m.summary })),
        })),
        cityChronicleCount: hud.cityChronicle.length,
        cityChronicle: hud.cityChronicle.slice(0, 6).map((c) => ({ day: c.day, category: c.category, title: c.title })),
        recentEvents: hud.recentEvents.slice(0, 5).map((e) => ({ day: e.day, text: e.text })),
        historyDays: hud.history.length,
      };
    }, label);

  const checkpoints = [];
  const targets = [6, 12, 18, 24, 26];
  let currentDay = 1;
  for (const targetDay of targets) {
    await page.evaluate((hours) => window.__livingCity.advanceHours(hours), (targetDay - currentDay) * 24);
    await page.waitForFunction((d) => (window.__livingCity?.getHud()?.day ?? 0) >= d, targetDay, { timeout: 20000 });
    await wait(250);
    const cp = await readCheckpoint(`D${targetDay}`);
    assert.equal(cp.conservationDiff, 0, `Conservation diff must stay 0 at ${cp.checkpoint}, got ${cp.conservationDiff}`);
    assert.equal(cp.buildingsCount, 6, `No expansion/new buildings allowed, got ${cp.buildingsCount} at ${cp.checkpoint}`);
    assert.equal(cp.geometryBuildings, 6, `Geometry buildings must stay 6 at ${cp.checkpoint}`);
    checkpoints.push(cp);
    currentDay = targetDay;
  }

  const seasonByDay = Object.fromEntries(checkpoints.map((c) => [c.day, c.season]));
  assert.equal(seasonByDay[6], 'spring', `Expected D6 spring, got ${seasonByDay[6]}`);
  assert.equal(seasonByDay[12], 'summer', `Expected D12 summer, got ${seasonByDay[12]}`);
  assert.equal(seasonByDay[18], 'autumn', `Expected D18 autumn, got ${seasonByDay[18]}`);
  assert.equal(seasonByDay[24], 'winter', `Expected D24 winter, got ${seasonByDay[24]}`);
  assert.equal(seasonByDay[26], 'spring', `Expected D26 new-year spring, got ${seasonByDay[26]}`);
  const finalCp = checkpoints[checkpoints.length - 1];
  assert.ok(finalCp.population > 0, 'Neighborhood should have real residents by D26');
  assert.ok(finalCp.cityChronicleCount > 0, 'City chronicle should record real history by D26');

  // Switch back to day + winter photo season, save & reload
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    api.setSeasonLock('winter');
    api.focusOnWorld(-140, -8, 112);
  });
  await wait(1300);
  await page.screenshot({ path: path.join(SHOT_DIR, 'ret_02_neighborhood_winter.png'), timeout: 15000 });

  const savedState = await page.evaluate(() => {
    const hud = window.__livingCity.getHud();
    return {
      day: hud.day,
      population: hud.population,
      buildingsCount: hud.buildingCount,
      treasury: hud.treasury,
      playerCash: hud.playerCash,
      conservationDiff: hud.conservationDiff,
      seasonLock: hud.seasonInfo.seasonLock,
      visualSeason: hud.seasonInfo.visualSeason,
    };
  });
  assert.equal(savedState.seasonLock, 'winter');
  assert.equal(savedState.visualSeason, 'winter');
  assert.equal(savedState.conservationDiff, 0);

  await page.evaluate(() => window.__livingCity.openMemoryAlbum('families'));
  await page.waitForSelector('h2:has-text("家庭选择与城市记忆")', { timeout: 5000 });
  await wait(450);
  await page.screenshot({ path: path.join(SHOT_DIR, 'ret_03_memory_album.png'), timeout: 15000 });

  await page.evaluate(() => window.__livingCity.saveSlot('slot_ret_b'));
  await wait(1000);
  await reloadAndLoad(
    page,
    'slot_ret_b',
    () => {
      const h = window.__livingCity?.getHud();
      return h?.day >= 26 && h?.buildingCount === 6;
    },
  );
  await page.evaluate(() => window.__livingCity.setSpeed(0));
  await wait(300);
  const reloadedB = await page.evaluate(() => {
    const api = window.__livingCity;
    const hud = api.getHud();
    return {
      day: hud.day,
      population: hud.population,
      buildingsCount: hud.buildingCount,
      geometryBuildings: api.getGeometry()?.buildings?.length ?? null,
      treasury: hud.treasury,
      playerCash: hud.playerCash,
      conservationDiff: hud.conservationDiff,
      seasonLock: hud.seasonInfo.seasonLock,
      visualSeason: hud.seasonInfo.visualSeason,
      season: hud.seasonInfo.season,
      usedJsHeapMb: api.getPerf()?.usedJsHeapMb ?? null,
    };
  });
  assert.equal(reloadedB.buildingsCount, savedState.buildingsCount, 'Building count must match after reload');
  assert.equal(reloadedB.population, savedState.population, 'Population must match after reload');
  assert.equal(reloadedB.conservationDiff, 0, 'Conservation diff must be 0 after reload');
  assert.equal(reloadedB.treasury, savedState.treasury, 'Treasury must match after reload');
  assert.equal(reloadedB.playerCash, savedState.playerCash, 'Player cash must match after reload');
  assert.equal(reloadedB.seasonLock, 'winter', 'Winter lock must survive reload');

  // 40-frame real RAF sampling
  const raf = await sampleRaf(page, 40);
  const perfInfo = await page.evaluate(() => {
    const p = window.__livingCity.getPerf();
    return p ? { backend: p.backend ?? null, gpu: p.rendererLabel ?? null, fps: p.fps ?? null, usedJsHeapMb: p.usedJsHeapMb ?? null } : null;
  });

  const summary = {
    scenarioA: {
      city: '湖畔独宅',
      mode: 'creative',
      seed: 20261228,
      buildingCount: designAfterReload.buildingCount,
      furnitureCount: designAfterReload.furnitureCount,
      chairCount: designAfterReload.chairCount,
      widthM: designAfterReload.widthM,
      roofStyle: designAfterReload.roofStyle,
      seasonLock: designAfterReload.seasonLock,
      visualSeason: designAfterReload.visualSeason,
      conservationDiff: designAfterReload.conservationDiff,
      usedJsHeapMb: designAfterReload.perf?.usedJsHeapMb ?? null,
    },
    scenarioB: {
      city: '四季街坊',
      mode: 'life_economy',
      seed: 20261228,
      checkpoints,
      savedState,
      reloaded: reloadedB,
    },
    raf,
    perfInfo,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    failedRequests: failedRequests.length,
  };

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('[e2e_community_return] summary:', JSON.stringify(summary, null, 2));
  console.log('[e2e_community_return] PASS!');
} finally {
  await browser?.close();
  server.close();
}
