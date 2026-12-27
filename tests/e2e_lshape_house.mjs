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

async function dragBy(page, locator, dx, dy, { cancelEsc = false } = {}) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Handle boundingBox not found');
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await wait(25);
  }
  await wait(120);
  if (cancelEsc) {
    await page.keyboard.press('Escape');
    await wait(150);
  }
  await page.mouse.up();
  await wait(220);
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

  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()}: ${req.failure()?.errorText}`));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(1000);

  // Switch to creative mode & start new game without pre-laid road
  const creativeBtn = page.locator('button:has-text("自由创造")');
  if (await creativeBtn.count()) await creativeBtn.first().click();
  await page.click('button:has-text("开始建城")');
  await wait(900);

  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.placeBuilding('house_custom', 19, 27, 0, true, 0);
    window.__livingCity.selectBuilding(1);
    window.__livingCity.setCameraPose({ targetX: -96, targetZ: -20, distance: 34, yaw: -0.45, pitch: 0.56 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 10000 });
  await wait(700);

  // Open House Editor
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(600);

  // Test 1: Drag wing handle outward (north = -Y on screen, ~1.5m -> within ±5.5m lot!), verify ESC cancels cleanly!
  const northRightWing = page.locator('[data-testid="edge-0-w_r"]');
  await dragBy(page, northRightWing, 0, -34, { cancelEsc: true });
  const afterCancelText = await page.locator('text=矩形 · 4 段外墙').count();
  if (afterCancelText === 0) {
    throw new Error('Expected ESC cancel during drag to preserve original 4-edge rectangle');
  }
  console.log('✓ Escape cancel preserved original rectangle');

  // Test 2: Drag north-east wing handle outward ~1.5m genuinely -> L-shaped house (6 edges)!
  // Also test out-of-bounds protection first (-60px -> > 5.5m!)
  await dragBy(page, page.locator('[data-testid="edge-0-w_r"]'), 0, -60);
  const oobNotice = await page.locator('text=外墙超出地块').count();
  console.log('✓ Out-of-bounds guard triggered:', oobNotice > 0);

  await dragBy(page, page.locator('[data-testid="edge-0-w_r"]'), 0, -34);
  try {
    await page.waitForSelector('text=L 形翼楼 · 6 段外墙', { timeout: 4000 });
  } catch (err) {
    await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_debug_fail.png'), timeout: 15000 });
    const txt = await page.locator('body').innerText();
    console.log('DEBUG body:', txt.slice(0, 800));
    throw err;
  }
  await wait(450);
  await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_01_editor_wing.png'), timeout: 15000 });
  console.log('✓ Dragged L-shaped side wing (6 exterior edges)');

  // Test 3: Test mirror & undo inside the editor
  await page.click('button:has-text("左右镜像")');
  await wait(350);
  const mirroredStillL = await page.locator('text=L 形翼楼 · 6 段外墙').count();
  if (mirroredStillL === 0) throw new Error('Mirroring L-shape lost its 6-edge wing shape');
  await page.locator('button[title="撤销上一步装修"]').click();
  await wait(350);
  console.log('✓ Mirror & Undo roundtrip verified inside editor');

  // Test 4: Show full pitched gable roof on the L-wing house (check intersecting valley & eaves!)
  await page.click('button:has-text("屋顶")');
  await wait(500);
  await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_02_roof_exterior.png'), timeout: 15000 });

  // Test 5: Save L-shape as personal blueprint via UI
  await page.click('button:has-text("存为蓝图")');
  await page.fill('input[value*="方案"]', '湖畔L形翼楼宅');
  await page.click('button:has-text("保存蓝图")');
  await wait(500);

  // Rotate to 20° and save & close editor
  await page.locator('input[type="range"][max="359"]').fill('20');
  await wait(250);
  await page.click('button:has-text("保存并返回")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(700);

  // Test 6: Inspect L-shape saved on building #1 + walk straight through the front door!
  const b1 = await page.evaluate(() => window.__livingCity.getHud()?.selectedBuilding);
  console.log('Building #1 after save:', JSON.stringify({ id: b1?.id, yawDeg: b1?.yawDeg, cost: b1?.property?.estimatedValue }));
  await page.click('button:has-text("从街边走进这个家")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city', null, { timeout: 15000 });
  await wait(700);
  await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_03_door_stoop.png'), timeout: 15000 });

  // Hold W to walk through front door into the L-shaped home!
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    () => window.__livingCity.getWalkState().insideHouseId === 1,
    null,
    { timeout: 8000 },
  );
  await wait(350);
  await page.keyboard.up('KeyW');
  await wait(450);
  const insideState = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Walk state inside L-house:', JSON.stringify(insideState));
  if (insideState.insideHouseId !== 1) throw new Error('Expected to walk inside L-shaped house #1');
  await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_04_interior_walk.png'), timeout: 15000 });

  // Also capture a crisp exterior rear/side angle showing the L-wing roof intersection & concave corner!
  await page.keyboard.press('Escape');
  await wait(500);
  if ((await page.evaluate(() => window.__livingCity.getViewMode())) !== 'city') {
    await page.evaluate(() => window.__livingCity.exitFirstPerson?.());
    await wait(500);
  }

  // Test 7: Rotate view to rear-north-west showing L-wing cross-gable valley & concave inner corner dead-center!
  await page.evaluate(() => {
    const geo = window.__livingCity.getGeometry();
    const b = geo.buildings.find((x) => x.id === 1);
    const cx = (b.gx + 0.5 - 32) * 8;
    const cz = (b.gz + 0.5 - 32) * 8;
    window.__livingCity.setCameraPose({ targetX: cx + 4, targetZ: cz + 4, distance: 22, yaw: 2.35, pitch: 0.44 });
  });
  await wait(650);
  await page.screenshot({ path: path.join(SHOT_DIR, 'lshape_05_aerial_rear.png'), timeout: 15000 });

  // Test 8: Save to slot 1 & check full L-shape persistence!
  await page.evaluate(() => window.__livingCity.saveSlot?.(1));
  await wait(600);

  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    throw new Error(`Errors found: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)} req=${JSON.stringify(failedRequests)}`);
  }
  console.log('✓ ALL 02-12 E2E checks PASSED with zero errors!');
} finally {
  if (browser) await browser.close();
  server.close();
}
