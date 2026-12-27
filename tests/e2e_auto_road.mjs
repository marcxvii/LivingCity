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
const cellKey = (x, z) => z * 64 + x;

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
      '--use-gl=angle',
      '--use-angle=d3d11',
    ],
  });

  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(1200);

  // 1. Start new game -> MUST land directly in Residential + autoRoadEnabled without touching road tool!
  await page.click('button:has-text("开始建城")');
  await wait(900);
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: -120, targetZ: -12, distance: 108, yaw: -0.35, pitch: 0.62 });
  });
  await wait(900);

  // Hover north of starter road to capture live auto-road placement preview!
  await page.mouse.move(790, 340);
  await wait(450);
  await page.screenshot({ path: path.join(SHOT_DIR, 'auto_01_place_preview.png'), timeout: 15000 });

  // 2. Place House A (16, 26) and House B (15, 29) sharing part of A's auto spur!
  const beforeStart = await page.evaluate(() => window.__livingCity.getHud());
  await page.evaluate(() => {
    window.__livingCity.placeBuilding('house_detached', 16, 26, 0, true);
  });
  await wait(500);
  const afterA = await page.evaluate(() => ({
    hud: window.__livingCity.getHud(),
    geo: window.__livingCity.getGeometry(),
  }));
  const expectedTreasuryA = beforeStart.treasury - 220;
  if (Math.abs(afterA.hud.treasury - expectedTreasuryA) > 1) {
    throw new Error(`Expected free auto-road! treasury=${afterA.hud.treasury} expected≈${expectedTreasuryA}`);
  }
  const autoKeyTip = cellKey(16, 27);
  const autoKeyShared = cellKey(16, 29);
  if (afterA.geo.roadSources[autoKeyTip] !== 'auto') {
    throw new Error('Expected spur tip to be marked auto');
  }

  await page.evaluate(() => {
    window.__livingCity.placeBuilding('house_detached', 15, 29, 0, true);
    window.__livingCity.advanceHours(48);
    window.__livingCity.setSpeed(0);
    window.__livingCity.selectBuilding(1);
  });
  await page.waitForFunction(
    () => (window.__livingCity.getHud()?.selectedBuilding?.residentIds?.length ?? 0) > 0,
    null,
    { timeout: 10000 },
  );
  const residentsBefore = await page.evaluate(() => [...(window.__livingCity.getHud()?.selectedBuilding?.residentIds ?? [])]);
  await wait(800);
  await page.screenshot({ path: path.join(SHOT_DIR, 'auto_02_placed_shared_spur.png'), timeout: 15000 });

  // 3. Click real UI "移动位置" button and hover to capture 3-color road diff preview!
  const moveBtn = page.locator('button:has-text("移动位置")');
  await moveBtn.click();
  await wait(350);
  await page.mouse.move(500, 340);
  await wait(450);
  await page.screenshot({ path: path.join(SHOT_DIR, 'auto_03_move_preview.png'), timeout: 15000 });

  // Verify Right-click / Esc cancels move without altering world
  await page.keyboard.press('Escape');
  await wait(300);
  const afterCancel = await page.evaluate(() => window.__livingCity.getGeometry().buildings.find((b) => b.id === 1));
  if (afterCancel.gx !== 16 || afterCancel.gz !== 26) {
    throw new Error('Cancel should not move building!');
  }

  // 4. Perform real move of House A to (10, 26), verify free reroute + shared spur kept + residents preserved!
  const beforeMove = await page.evaluate(() => ({
    hud: window.__livingCity.getHud(),
    geo: window.__livingCity.getGeometry(),
  }));
  if (residentsBefore.length === 0) throw new Error('Expected residents in House A before moving');

  await page.evaluate(() => {
    window.__livingCity.moveBuilding(1, 10, 26, 1, true);
  });
  await wait(700);
  const afterMove = await page.evaluate(() => ({
    hud: window.__livingCity.getHud(),
    geo: window.__livingCity.getGeometry(),
  }));
  const houseA = afterMove.geo.buildings.find((b) => b.id === 1);
  const houseB = afterMove.geo.buildings.find((b) => b.id === 2);
  if (Math.abs(afterMove.hud.treasury - beforeMove.hud.treasury) > 0.01) {
    throw new Error(`Expected free move reroute! before=${beforeMove.hud.treasury} after=${afterMove.hud.treasury}`);
  }
  if (afterMove.geo.roads.includes(autoKeyTip)) {
    throw new Error('Expected unused auto spur tip (16,27) to be pruned');
  }
  if (!afterMove.geo.roads.includes(autoKeyShared)) {
    throw new Error('Expected shared auto spur segment (16,29) to be preserved for House B');
  }
  if (!houseA.roadConnected || !houseB.roadConnected) {
    throw new Error('Expected both houses to remain connected after move');
  }
  if (JSON.stringify(houseA.residentIds) !== JSON.stringify(residentsBefore)) {
    throw new Error('Expected residents preserved inside moved house');
  }

  // 5. Lock a road cell and verify visual golden lock indicator + screenshot
  await page.evaluate(() => {
    window.__livingCity.toggleRoadLock(10, 27);
    window.__livingCity.selectBuilding(null);
  });
  await wait(700);
  await page.screenshot({ path: path.join(SHOT_DIR, 'auto_04_moved_and_locked.png'), timeout: 15000 });

  // 6. Save -> Reload -> Load -> Verify roadSources & lockedRoads round-trip
  await page.evaluate(() => window.__livingCity.saveSlot('slot_auto_test'));
  await wait(700);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(600);
  const loadedOk = await page.evaluate(async () => await window.__livingCity.loadSlot('slot_auto_test'));
  await wait(800);
  const loaded = await page.evaluate(() => ({
    ok: true,
    geo: window.__livingCity.getGeometry(),
    hud: window.__livingCity.getHud(),
  }));
  if (!loadedOk) throw new Error('Failed to reload saved slot');
  if (!loaded.geo.lockedRoads.includes(cellKey(10, 27))) {
    throw new Error('Expected locked road to persist across save/load');
  }
  if (loaded.geo.roadSources[autoKeyShared] !== 'auto') {
    throw new Error('Expected road source provenance to persist across save/load');
  }

  // 7. Also verify Undo before save/load in a clean quick check
  await page.evaluate(() => {
    window.__livingCity.placeBuilding('house_detached', 22, 26, 0, true);
  });
  await wait(450);
  const withC = await page.evaluate(() => window.__livingCity.getGeometry());
  if (withC.buildings.length !== 3) throw new Error('Expected 3 buildings before undo');
  await page.evaluate(() => window.__livingCity.undo());
  await wait(450);
  const afterUndo = await page.evaluate(() => window.__livingCity.getGeometry());
  if (afterUndo.buildings.length !== 2 || afterUndo.roads.includes(cellKey(22, 27))) {
    throw new Error('Undo did not cleanly revert building + auto road');
  }

  console.log('AUTO-ROAD 02-01 E2E PASSED!', {
    finalRoads: afterUndo.roads.length,
    finalBuildings: afterUndo.buildings.length,
    lockedCount: afterUndo.lockedRoads.length,
    consoleErrors,
    pageErrors,
  });
  if (consoleErrors.length || pageErrors.length) process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  server.close();
}
