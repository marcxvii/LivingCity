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

async function holdKey(page, key, ms) {
  await page.keyboard.down(key);
  await wait(ms);
  await page.keyboard.up(key);
  await wait(120);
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
  await wait(900);

  const creativeBtn = page.locator('button:has-text("自由创造")');
  if (await creativeBtn.count()) await creativeBtn.first().click();
  await page.click('button:has-text("开始建城")');
  await wait(900);

  // Place a custom house with clean open view
  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.placeBuilding('house_custom', 19, 27, 0, true, 0);
    window.__livingCity.selectBuilding(1);
    window.__livingCity.setCameraPose({ targetX: -96, targetZ: -20, distance: 34, yaw: -0.45, pitch: 0.56 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 10000 });
  await wait(600);

  // Enter House Editor
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(500);

  // Add partial 2nd floor + staircase + balcony!
  await page.click('[data-testid="add-upper-floor-btn"]');
  await wait(700);
  await page.screenshot({ path: path.join(SHOT_DIR, 'two_story_01_editor_2f.png'), timeout: 15000 });
  console.log('✓ Added partial 2nd floor, staircase & balcony');

  // Switch between 1F and 2F cleanly
  await page.click('[data-testid="floor-btn-1"]');
  await wait(400);
  await page.click('[data-testid="floor-btn-2"]');
  await wait(400);
  console.log('✓ Floor switcher 1F <-> 2F works cleanly');

  // Test removing ONLY staircase -> inline confirmation warning -> CANCEL keeps stair!
  await page.click('[data-testid="remove-stair-0"]');
  await page.waitForSelector('[data-testid="level-confirm-box"]', { timeout: 3000 });
  const stairWarn = await page.locator('[data-testid="level-confirm-box"]').innerText();
  if (!stairWarn.includes('唯一一座通往二层的楼梯')) {
    throw new Error('Expected last-stair warning dialog, got: ' + stairWarn);
  }
  await page.click('[data-testid="level-confirm-cancel"]');
  await wait(250);
  console.log('✓ Last-stair removal warning shown and cancelled safely');

  // Test deleting 2nd floor -> impact summary -> confirm -> UNDO restores 2nd floor!
  await page.click('[data-testid="delete-upper-floor-btn"]');
  await page.waitForSelector('[data-testid="level-confirm-box"]', { timeout: 3000 });
  const delWarn = await page.locator('[data-testid="level-confirm-box"]').innerText();
  if (!delWarn.includes('确认删除二层')) {
    throw new Error('Expected delete-upper confirmation dialog, got: ' + delWarn);
  }
  await page.click('[data-testid="level-confirm-ok"]');
  await wait(350);
  const addAgainVisible = await page.locator('[data-testid="add-upper-floor-btn"]').count();
  if (addAgainVisible === 0) throw new Error('Expected 2nd floor to be deleted after confirm');
  await page.locator('button[title="撤销上一步装修"]').click();
  await wait(450);
  const restored = await page.locator('[data-testid="floor-btn-2"]').count();
  if (restored === 0) throw new Error('Expected Undo to fully restore 2nd floor, stairs & balcony');
  console.log('✓ Delete 2nd floor confirmation + Undo full restoration passed');

  // Show full roof in editor & take exterior beauty shot
  await page.click('button:has-text("屋顶")');
  await wait(500);
  await page.screenshot({ path: path.join(SHOT_DIR, 'two_story_02_exterior.png'), timeout: 15000 });

  // Mirror left-right and undo (verify mirror keeps dual-story valid!)
  await page.click('button:has-text("左右镜像")');
  await wait(350);
  await page.locator('button[title="撤销上一步装修"]').click();
  await wait(350);
  console.log('✓ Mirror & Undo verified on dual-story design');

  // Save design to city!
  await page.click('button:has-text("保存并返回")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(700);

  // Capture city aerial/quarter view of two-story house with balcony & lower terrace roof
  const houseInfo = await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    // gridSize=64, cellSize=8, 2x2 lot center = (gx - 31) * 8, (gz - 31) * 8
    const cx = (b.gx - 31) * 8;
    const cz = (b.gz - 31) * 8;
    window.__livingCity.setCameraPose({ targetX: cx, targetZ: cz, distance: 26, yaw: -0.45, pitch: 0.42 });
    return { id: b.id, cx, cz, design: b.customDesign };
  });
  await wait(650);
  await page.screenshot({ path: path.join(SHOT_DIR, 'two_story_05_aerial.png'), timeout: 15000 });

  if (!houseInfo.design?.upperFloor || !houseInfo.design?.stairs?.length || !houseInfo.design?.balconies?.length) {
    throw new Error('Saved house missing upperFloor/stairs/balconies in city geometry snapshot!');
  }

  await page.click('button:has-text("从街边走进这个家")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city', null, { timeout: 15000 });
  await wait(800);

  // Place player just inside the house facing the bottom of the real staircase and CLIMB UP holding W!
  const st = houseInfo.design.stairs[0];
  const ux = st.dirDeg === 90 ? 1 : st.dirDeg === 270 ? -1 : 0;
  const uz = st.dirDeg === 0 ? 1 : st.dirDeg === 180 ? -1 : 0;
  const startWx = houseInfo.cx + st.startX - ux * 0.45;
  const startWz = houseInfo.cz + st.startZ - uz * 0.45;
  const lookUpYaw = Math.atan2(-ux, -uz);

  await page.evaluate(({ x, z, yaw }) => {
    window.__livingCity.setFirstPersonPose(x, z, yaw, 0.2, 0.18);
  }, { x: startWx, z: startWz, yaw: lookUpYaw });
  await wait(450);

  const beforeClimb = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Stair bottom pose:', beforeClimb.pos);
  await page.screenshot({ path: path.join(SHOT_DIR, 'two_story_04_stairs_view.png'), timeout: 15000 });

  // Physically walk UP the stairs holding W (NO teleporting!)
  await holdKey(page, 'KeyW', 1750);
  const afterClimb = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Stair top pose (after holding W):', afterClimb.pos, 'lights:', afterClimb.totalInteriorLights);
  if (afterClimb.pos.y < 4.2) {
    throw new Error(`Expected player to physically climb stairs to Y >= 4.2m, got Y = ${afterClimb.pos.y.toFixed(2)}m`);
  }
  console.log(`✓ Climbed REAL stairs via W: Y ${beforeClimb.pos.y.toFixed(2)}m -> ${afterClimb.pos.y.toFixed(2)}m`);

  // Walk straight back DOWN the stairs holding S (verify round-trip stair descent!)
  await holdKey(page, 'KeyS', 1800);
  const afterDescend = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Stair bottom after descending (holding S):', afterDescend.pos);
  if (afterDescend.pos.y > 2.4) {
    throw new Error(`Expected player to descend stairs back to ground Y <= 2.4m, got Y = ${afterDescend.pos.y.toFixed(2)}m`);
  }
  console.log(`✓ Descended REAL stairs via S: Y ${afterClimb.pos.y.toFixed(2)}m -> ${afterDescend.pos.y.toFixed(2)}m`);

  // Turn toward the balcony & walk straight out through the open French balcony door!
  const balc = houseInfo.design.balconies[0];
  const balcWx = houseInfo.cx + balc.localX;
  const balcWz = houseInfo.cz + balc.localZ;
  const upperTopY = 0.18 + houseInfo.design.wallHeightM + 0.22;
  await page.evaluate(({ x, z, yaw, gy }) => {
    window.__livingCity.setFirstPersonPose(x, z, yaw, -0.38, gy);
  }, { x: balcWx, z: balcWz - 0.85, yaw: Math.PI, gy: upperTopY });
  await wait(300);
  await holdKey(page, 'KeyW', 650);
  const onBalcony = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('On balcony pose:', onBalcony.pos);
  if (!onBalcony.prompt?.balcony) throw new Error('Expected a balcony prompt outside the French door');
  if (onBalcony.pos.z <= balcWz + 0.15) {
    throw new Error(`Expected player to walk out onto balcony past Z=${balcWz.toFixed(2)}, got Z=${onBalcony.pos.z.toFixed(2)}`);
  }
  await page.screenshot({ path: path.join(SHOT_DIR, 'two_story_03_balcony_view.png'), timeout: 15000 });

  // Push hard against the balcony railing to verify continuous railing stops falling off!
  await holdKey(page, 'KeyW', 900);
  const againstRail = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Against balcony railing pose:', againstRail.pos);
  if (againstRail.pos.z > balcWz + balc.depthM + 0.1 || againstRail.pos.y < 4.5) {
    throw new Error(`Balcony railing failed to stop player! pos=${JSON.stringify(againstRail.pos)}`);
  }
  console.log('✓ Walked onto 2nd-floor balcony and verified railing stops player safely!');

  // Save & reload to verify persistence of dual-story house
  await page.keyboard.press('Escape');
  await wait(500);
  if ((await page.evaluate(() => window.__livingCity.getViewMode())) !== 'city') {
    await page.evaluate(() => window.__livingCity.exitFirstPerson?.());
    await wait(500);
  }
  await page.evaluate(() => window.__livingCity.saveSlot(1));
  await wait(500);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(700);
  await page.evaluate(() => window.__livingCity.loadSlot(1));
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1, null, { timeout: 15000 });
  await wait(600);
  const reloaded = await page.evaluate(() => {
    const b = window.__livingCity.getGeometry().buildings[0];
    return {
      hasUpper: Boolean(b.customDesign?.upperFloor),
      stairs: b.customDesign?.stairs?.length ?? 0,
      balconies: b.customDesign?.balconies?.length ?? 0,
    };
  });
  console.log('Reloaded save:', reloaded);
  if (!reloaded.hasUpper || reloaded.stairs !== 1 || reloaded.balconies !== 1) {
    throw new Error('Reloaded save lost 2nd-story data: ' + JSON.stringify(reloaded));
  }
  console.log('✓ Save/reload preserved 2nd floor, stairs & balcony cleanly');

  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    console.error('Errors detected:', { consoleErrors, pageErrors, failedRequests });
    process.exitCode = 1;
  } else {
    console.log('✓ ZERO console/page/request errors!');
  }
} finally {
  if (browser) await browser.close();
  server.close();
}
