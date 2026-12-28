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
  await wait(1100);

  await page.click('button:has-text("开始建城")');
  await wait(800);

  // 1. Place custom editable house at an arbitrary angle (32°) with auto-road enabled!
  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.placeBuilding('house_custom', 17, 27, 0, true, 32);
    window.__livingCity.selectBuilding(1);
    window.__livingCity.setCameraPose({ targetX: -112, targetZ: -20, distance: 46, yaw: -0.45, pitch: 0.56 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 10000 });
  await wait(1100);
  const placed = await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    return { id: b.id, yawDeg: b.yawDeg, hasDesign: Boolean(b.customDesign), roof: b.customDesign?.roofStyle };
  });
  if (placed.yawDeg !== 32 || !placed.hasDesign) {
    throw new Error(`Expected angled custom house, got ${JSON.stringify(placed)}`);
  }
  await page.screenshot({ path: path.join(SHOT_DIR, 'house_01_placed_angled.png'), timeout: 15000 });

  // 2. Open the House Editor Workbench via UI button in InspectorDrawer!
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'house_02_editor_iso.png'), timeout: 15000 });

  // 3. Edit roof -> 法式折坡, pull width wider, switch style -> 法式乡村, switch tab -> 房间门窗 & partition extra bedroom!
  await page.click('button:has-text("法式折坡")');
  await page.click('[data-testid="porch-style-gabled"]');
  await page.click('[data-testid="yard-style-hedge_garden"]');
  const styleButtons = await page.evaluate(() => ({
    porchSelected: (document.querySelector('[data-testid="porch-style-gabled"]')?.className || '').includes('lc-accent'),
    yardSelected: (document.querySelector('[data-testid="yard-style-hedge_garden"]')?.className || '').includes('lc-accent'),
  }));
  if (!styleButtons.porchSelected || !styleButtons.yardSelected) {
    throw new Error(`New porch/yard style buttons did not select: ${JSON.stringify(styleButtons)}`);
  }
  await page.click('button:has-text("法式乡村")');
  await page.click('button:has-text("房间门窗")');
  await page.click('button:has-text("快速隔出卧室")');
  await wait(500);
  await page.click('button:has-text("平面俯视")');
  await wait(700);
  await page.screenshot({ path: path.join(SHOT_DIR, 'house_03_editor_plan.png'), timeout: 15000 });

  // 4. Switch to 家具软装, place a sofa/bed right on the entrance? Test via UI adding a bed & saving later;
  // also verify blocking entrance via saveHouseDesign API rejects cleanly!
  const blockedCheck = await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    const bad = structuredClone(b.customDesign);
    bad.furniture.push({ id: 'e2e_blocker', defId: 'sofa', x: bad.frontDoor.offsetM, z: bad.depthM * 0.5 - 0.72, rotDeg: 0 });
    window.__livingCity.saveHouseDesign(b.id, bad, 32);
    return b.customDesign.furniture.length;
  });
  await wait(500);
  const afterBlocked = await page.evaluate(() => window.__livingCity.getGeometry().buildings[0].customDesign.furniture.length);
  if (afterBlocked !== blockedCheck) {
    throw new Error('Blocked entrance design should NOT have been persisted by Worker!');
  }

  // Reopen editor, switch to eye-level view via UI button inside the house, and capture sunlit window view!
  await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    window.__livingCity.openHouseEditor(b.id);
  });
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await page.click('button:has-text("人眼预览")');
  await wait(1000);
  await page.screenshot({ path: path.join(SHOT_DIR, 'house_04_editor_eye.png'), timeout: 15000 });

  // 5. Commit valid edited design via API & save/reload from IndexedDB, verify persisted editable state!
  await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    const next = structuredClone(b.customDesign);
    next.roofStyle = 'mansard';
    next.widthM = 10.5;
    next.exteriorWallMat = 'stucco_sage';
    next.roofMat = 'slate_blue';
    next.porchStyle = 'stoop';
    next.yardStyle = 'courtyard_stone';
    next.furniture.push({ id: 'e2e_extra_bed', defId: 'bed_single', x: 4.4, z: -1.5, rotDeg: 0 });
    window.__livingCity.saveHouseDesign(b.id, next, 48);
  });
  await wait(600);
  await page.evaluate(() => {
    window.__livingCity.saveSlot('slot_house_e2e');
  });
  await wait(900);
  await page.evaluate(() => {
    window.__livingCity.loadSlot('slot_house_e2e');
  });
  await page.waitForFunction(
    () => window.__livingCity.getGeometry()?.buildings?.[0]?.customDesign?.roofStyle === 'mansard',
    null,
    { timeout: 10000 },
  );
  await wait(900);
  const persisted = await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    return {
      yawDeg: b.yawDeg,
      roofStyle: b.customDesign.roofStyle,
      porchStyle: b.customDesign.porchStyle,
      yardStyle: b.customDesign.yardStyle,
      widthM: b.customDesign.widthM,
      furnCount: b.customDesign.furniture.length,
      housingCap: window.__livingCity.getHud().housingCapacity,
    };
  });
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: -112, targetZ: -20, distance: 42, yaw: -0.45, pitch: 0.56 });
  });
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'house_05_reloaded_mansard.png'), timeout: 15000 });

  if (
    persisted.yawDeg !== 48 ||
    persisted.widthM !== 10.5 ||
    persisted.housingCap !== 3 ||
    persisted.porchStyle !== 'stoop' ||
    persisted.yardStyle !== 'courtyard_stone'
  ) {
    throw new Error(`Persistence mismatch: ${JSON.stringify(persisted)}`);
  }

  // Reopen editor once more to prove saved house remains editable!
  await page.evaluate(() => window.__livingCity.openHouseEditor(1));
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(500);

  if (consoleErrors.length > 0 || pageErrors.length > 0) {
    throw new Error(`Browser errors detected:\nconsole: ${consoleErrors.join('\n')}\npage: ${pageErrors.join('\n')}`);
  }

  console.log('E2E_HOUSE_EDITOR_OK', JSON.stringify({ placed, persisted, perf: await page.evaluate(() => window.__livingCity.getPerf()) }));
} finally {
  if (browser) await browser.close();
  server.close();
}
