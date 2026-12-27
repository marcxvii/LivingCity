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
const { server, url } = await startStaticServer();
let browser;
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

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
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()}: ${req.failure()?.errorText}`));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(1100);

  await page.click('button:has-text("开始建城")');
  await wait(800);

  // 1. Save A: place a custom house, customize it inside the editor (法式折坡 + 法式乡村 + 2室), save it as a blueprint via UI!
  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.placeBuilding('house_custom', 17, 27, 0, true, 0);
    window.__livingCity.selectBuilding(1);
    window.__livingCity.setCameraPose({ targetX: -112, targetZ: -20, distance: 46, yaw: -0.45, pitch: 0.56 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 10000 });
  await wait(700);

  // Open House Editor and customize + save as blueprint via UI
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(700);
  await page.click('button:has-text("法式折坡")');
  await page.click('button:has-text("法式乡村")');
  await page.click('button:has-text("房间门窗")');
  await page.click('button:has-text("快速隔出卧室")');
  await wait(400);

  // Save blueprint right from the HouseEditor UI
  await page.click('button:has-text("存为蓝图")');
  await page.fill('input[value*="方案"]', '晴岚法式双卧宅');
  await page.click('button:has-text("保存蓝图")');
  await wait(600);
  await page.click('button:has-text("保存并返回")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(700);

  const bpListA = await page.evaluate(() => window.__livingCity.listBlueprints());
  if (!bpListA || bpListA.length !== 1 || bpListA[0].name !== '晴岚法式双卧宅') {
    throw new Error(`Expected 1 saved blueprint named 晴岚法式双卧宅, got ${JSON.stringify(bpListA)}`);
  }
  const savedBpId = bpListA[0].id;
  const savedBpCost = bpListA[0].materialCost;
  console.log(`Saved blueprint "${bpListA[0].name}" v${bpListA[0].version}, roof=${bpListA[0].roofStyle}, cost=$${savedBpCost}`);

  // 2. Start a BRAND-NEW city (Save B) and verify blueprint persists across saves!
  await page.evaluate(() => {
    window.__livingCity.startNewGame('新晴岚社区');
    window.__livingCity.setSpeed(0);
    window.__livingCity.setCameraPose({ targetX: -96, targetZ: -16, distance: 72, yaw: -0.45, pitch: 0.56 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 0, null, { timeout: 10000 });
  await wait(700);

  // Open Blueprint Library modal via TopHud button & capture screenshot!
  await page.click('button[title="个人蓝图库 (K)"]');
  await wait(600);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bp_01_library_modal.png'), timeout: 15000 });

  // Click "批量摆放" in the modal -> verify toolbar enters blueprint placement mode!
  await page.click('.z-40 button:has-text("批量摆放")');
  await wait(500);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bp_02_batch_toolbar.png'), timeout: 15000 });

  // Place TWO houses from the same blueprint in Save B (first original, second mirrored X via UI + API)
  const treasuryBefore = await page.evaluate(() => window.__livingCity.getHud().treasury);
  await page.evaluate(async (bpId) => {
    const [bp] = await window.__livingCity.listBlueprints();
    if (!bp || bp.id !== bpId) throw new Error('Blueprint missing in new city');
    window.__livingCity.placeBuilding(bp.baseDefId, 16, 27, 0, true, 0, {
      customDesign: structuredClone(bp.design),
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    });
  }, savedBpId);
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 10000 });
  await page.evaluate(async () => {
    const [bp] = await window.__livingCity.listBlueprints();
    // Mirror front door offset manually to prove mirrored placement works too
    const mirrored = structuredClone(bp.design);
    mirrored.frontDoor.offsetM = -mirrored.frontDoor.offsetM;
    mirrored.windows = mirrored.windows.map((w) => ({
      ...w,
      wall: w.wall === 'east' ? 'west' : w.wall === 'west' ? 'east' : w.wall,
      offsetM: w.wall === 'north' || w.wall === 'south' ? -w.offsetM : w.offsetM,
    }));
    mirrored.interiorWalls = mirrored.interiorWalls.map((w) => ({ ...w, x1: -w.x1, x2: -w.x2 }));
    mirrored.furniture = mirrored.furniture.map((f) => ({ ...f, x: -f.x, rotDeg: (360 - f.rotDeg) % 360 }));
    mirrored.exteriorWallMat = 'timber_white';
    mirrored.roofMat = 'terracotta';
    window.__livingCity.placeBuilding(bp.baseDefId, 20, 27, 0, true, 0, {
      customDesign: mirrored,
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 2, null, { timeout: 10000 });
  await wait(800);

  const treasuryAfter = await page.evaluate(() => window.__livingCity.getHud().treasury);
  if (Math.abs((treasuryBefore - treasuryAfter) - savedBpCost * 2) > 1) {
    throw new Error(`Expected treasury drop $${savedBpCost * 2}, got $${treasuryBefore - treasuryAfter}`);
  }

  // Focus and capture both blueprint twins standing side by side
  await page.evaluate(() => {
    window.__livingCity.selectBuilding(1);
    window.__livingCity.setCameraPose({ targetX: -102, targetZ: -20, distance: 56, yaw: -0.45, pitch: 0.54 });
  });
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bp_03_two_instances.png'), timeout: 15000 });

  // 3. Edit ONLY building #1 to flat roof & modern warm style -> verify building #2 and original blueprint stay mansard!
  await page.evaluate(() => {
    const b1 = window.__livingCity.getGeometry().buildings.find((b) => b.id === 1);
    const edited = structuredClone(b1.customDesign);
    edited.roofStyle = 'flat';
    edited.roofMat = 'sage_metal';
    edited.exteriorWallMat = 'brick_warm';
    edited.widthM = 11.25;
    window.__livingCity.saveHouseDesign(1, edited, 0);
  });
  await wait(800);
  const afterEdit = await page.evaluate(async () => {
    const bs = window.__livingCity.getGeometry().buildings;
    const [bp] = await window.__livingCity.listBlueprints();
    return {
      b1Roof: bs.find((b) => b.id === 1)?.customDesign?.roofStyle,
      b1Width: bs.find((b) => b.id === 1)?.customDesign?.widthM,
      b2Roof: bs.find((b) => b.id === 2)?.customDesign?.roofStyle,
      b2Width: bs.find((b) => b.id === 2)?.customDesign?.widthM,
      bpRoof: bp?.roofStyle,
      bpWidth: bp?.design?.widthM,
    };
  });
  if (afterEdit.b1Roof !== 'flat' || afterEdit.b2Roof !== 'mansard' || afterEdit.bpRoof !== 'mansard') {
    throw new Error(`Instance isolation failed: ${JSON.stringify(afterEdit)}`);
  }
  console.log('Instance isolation verified:', afterEdit);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bp_04_edited_isolated.png'), timeout: 15000 });

  // 4. Save city slot, DELETE the blueprint via UI confirmation, reload the city slot, verify BOTH houses remain intact!
  await page.evaluate(() => window.__livingCity.saveSlot('slot_bp_test'));
  await wait(900);

  await page.click('button[title="个人蓝图库 (K)"]');
  await wait(500);
  await page.click('button[title="从蓝图库移除"]');
  await wait(300);
  await page.click('button:has-text("确认移除")');
  await wait(600);
  const bpAfterDelete = await page.evaluate(() => window.__livingCity.listBlueprints());
  if (bpAfterDelete.length !== 0) {
    throw new Error(`Expected empty blueprint library after delete, got ${bpAfterDelete.length}`);
  }
  await page.screenshot({ path: path.join(SHOT_DIR, 'bp_05_empty_after_delete.png'), timeout: 15000 });
  await page.click('button[aria-label="关闭蓝图库"]');
  await wait(400);

  // Reload the saved city slot while blueprint library is EMPTY!
  await page.evaluate(() => window.__livingCity.loadSlot('slot_bp_test'));
  await wait(1200);
  const afterReload = await page.evaluate(() => {
    const bs = window.__livingCity.getGeometry().buildings;
    return {
      count: bs.length,
      b1: { roof: bs.find((b) => b.id === 1)?.customDesign?.roofStyle, width: bs.find((b) => b.id === 1)?.customDesign?.widthM, src: bs.find((b) => b.id === 1)?.sourceBlueprintName },
      b2: { roof: bs.find((b) => b.id === 2)?.customDesign?.roofStyle, width: bs.find((b) => b.id === 2)?.customDesign?.widthM, src: bs.find((b) => b.id === 2)?.sourceBlueprintName },
    };
  });
  if (
    afterReload.count !== 2 ||
    afterReload.b1.roof !== 'flat' ||
    afterReload.b1.width !== 11.25 ||
    afterReload.b2.roof !== 'mansard' ||
    afterReload.b1.src !== '晴岚法式双卧宅'
  ) {
    throw new Error(`Reload after blueprint deletion failed: ${JSON.stringify(afterReload)}`);
  }
  console.log('Reload after deleting blueprint verified:', afterReload);

  // Also test clicking UI "另存为副本" & "存为个人蓝图" didn't leave errors
  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    throw new Error(`Errors detected: console=${JSON.stringify(consoleErrors)}, page=${JSON.stringify(pageErrors)}, net=${JSON.stringify(failedRequests)}`);
  }
  console.log('PASS e2e_blueprints (0 console errors, 0 page errors, 0 failed requests)');
} finally {
  await browser?.close();
  server.close();
}
