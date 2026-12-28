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
const timings = {};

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

async function snap(page, name, tag) {
  const t0 = Date.now();
  await page.screenshot({ path: path.join(SHOT_DIR, name), timeout: 20000 });
  timings[tag] = Date.now() - t0;
  const stat = fs.statSync(path.join(SHOT_DIR, name));
  console.log(`✓ ${tag}: ${name} (${stat.size} bytes, ${timings[tag]}ms)`);
  if (stat.size < 8000) throw new Error(`Screenshot ${name} looks empty/black (${stat.size} bytes)`);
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
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()}: ${req.failure()?.errorText}`));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 30000 });
  await wait(1000);

  // Creative mode start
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

  // Open editor
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(600);

  // Pre-select west exterior wall so the bay stays clear of the north-east wing drag below.
  await page.locator('[data-testid="wall-edge-3"]').dispatchEvent('click');
  await wait(200);
  await page.click('button:has-text("轮廓屋顶")');
  await wait(250);

  // 1. Asymmetric roof + tuning
  await page.click('[data-testid="roof-style-asymmetric"]');
  await wait(250);
  await page.locator('[data-testid="asymmetric-bias-slider"]').fill('0.3');
  await wait(120);
  await page.locator('[data-testid="asymmetric-clerestory-slider"]').fill('0.45');
  await wait(250);
  const sliderState = await page.evaluate(() => ({
    bias: document.querySelector('[data-testid="asymmetric-bias-slider"]')?.value,
    clerestory: document.querySelector('[data-testid="asymmetric-clerestory-slider"]')?.value,
  }));
  console.log('Asymmetric sliders:', JSON.stringify(sliderState));
  if (sliderState.bias !== '0.3' || sliderState.clerestory !== '0.45') {
    throw new Error(`Unexpected slider state: ${JSON.stringify(sliderState)}`);
  }
  const hasRidgePlan = await page.locator('[data-testid="plan-asym-ridge"]').count();
  if (hasRidgePlan === 0) throw new Error('Expected asymmetric ridge dashed line in 2D plan');

  // 2. Arched porch
  await page.click('[data-testid="porch-style-arched"]');
  await wait(250);
  const hasArchPlan = await page.locator('[data-testid="plan-arched-porch"]').count();
  if (hasArchPlan === 0) throw new Error('Expected arched porch mark in 2D plan');

  // 3. Add featured trapezoid bay window with bench
  await page.click('[data-testid="add-bay-window-btn"]');
  await wait(350);
  const bayPlanCount = await page.locator('[data-testid="bay-plan-0"]').count();
  if (bayPlanCount === 0) throw new Error('Expected bay window polygon in 2D plan');
  const baySeatClass = await page.locator('[data-testid="bay-seat-0"]').getAttribute('class');
  console.log('Bay seat toggle class has active accent:', Boolean(baySeatClass && baySeatClass.includes('lc-accent')));

  // 4. Show roof view & screenshot hs_01
  await page.click('button:has-text("屋顶")');
  await wait(700);
  await snap(page, 'hs_01_editor_exterior.png', 'hs_01_editor_exterior');

  // 5. Drag north-east wing outward ~1.5m (safely inside ±5.5m lot edge: -3.75 - 1.5 = -5.25m) to form L-shaped house
  await dragBy(page, page.locator('[data-testid="edge-0-w_r"]'), 0, -28);
  try {
    await page.waitForSelector('text=L 形翼楼 · 6 段外墙', { timeout: 5000 });
  } catch (err) {
    await page.screenshot({ path: path.join(SHOT_DIR, 'hs_debug_lshape_fail.png'), timeout: 15000 });
    const txt = await page.locator('body').innerText();
    console.log('DEBUG body:', txt.slice(0, 1200));
    throw err;
  }
  await wait(650);
  const bayAfterWing = await page.locator('[data-testid="bay-plan-0"]').count();
  if (bayAfterWing === 0) throw new Error('Bay window disappeared after L-wing drag!');
  await snap(page, 'hs_02_lshape_autotrim.png', 'hs_02_lshape_autotrim');

  // 6. Mirror left-right; ridge/bay flip, porch stays clear
  await page.click('button:has-text("左右镜像")');
  await wait(650);
  const mirroredStillL = await page.locator('text=L 形翼楼 · 6 段外墙').count();
  if (mirroredStillL === 0) throw new Error('Mirroring lost L-shape footprint');
  await snap(page, 'hs_03_mirrored_porch.png', 'hs_03_mirrored_porch');

  // 7. Save & verify persisted CitySimulation state via HUD selected building clone
  await page.click('button:has-text("保存并返回")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(800);
  const saved = await page.evaluate(() => {
    const b = window.__livingCity.getHud()?.selectedBuilding;
    const d = b?.customDesign;
    return b && d
      ? {
          id: b.id,
          gx: b.gx,
          gz: b.gz,
          yawDeg: b.yawDeg ?? 0,
          bayCount: d.bayWindows?.length ?? 0,
          bay: d.bayWindows?.[0] ?? null,
          porchStyle: d.porchStyle ?? null,
          roofStyle: d.roofStyle,
          roofConfig: d.roofConfig ?? null,
          footprintLen: d.footprint?.length ?? 4,
          widthM: d.widthM,
          depthM: d.depthM,
          footprint: d.footprint ?? null,
        }
      : null;
  });
  console.log('Saved design summary:', JSON.stringify(saved));
  if (!saved) throw new Error('Saved building/customDesign not found in HUD');
  if (saved.bayCount !== 1) throw new Error(`Expected 1 bay window saved, got ${saved.bayCount}`);
  if (!saved.bay || saved.bay.seatBench !== true || (saved.bay.style ?? 'trapezoid') !== 'trapezoid') {
    throw new Error(`Bay handcrafted properties not preserved: ${JSON.stringify(saved.bay)}`);
  }
  if (saved.porchStyle !== 'arched') throw new Error(`Expected arched porch, got ${saved.porchStyle}`);
  if (saved.roofStyle !== 'asymmetric') throw new Error(`Expected asymmetric roof, got ${saved.roofStyle}`);
  if (!saved.roofConfig || Math.abs(saved.roofConfig.ridgeBias - 0.3) > 0.021 || Math.abs(saved.roofConfig.clerestoryDropM - 0.45) > 0.051) {
    throw new Error(`Asymmetric roof config lost: ${JSON.stringify(saved.roofConfig)}`);
  }
  if (saved.footprintLen !== 6) throw new Error(`Expected 6-edge L footprint, got ${saved.footprintLen}`);

  // 8. Walk from street into the house; capture arched porch close-up
  const bId = saved.id;
  await page.click('button:has-text("从街边走进这个家")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city', null, { timeout: 15000 });
  await wait(800);
  // Position at the doorway using the app's real door spawn for a crisp porch close-up
  await page.evaluate((id) => window.__livingCity.enterFirstPersonAtHouse(id, 'door'), bId);
  await wait(700);
  await snap(page, 'hs_04_arched_stoop.png', 'hs_04_arched_stoop');

  // Hold W to walk through the front door into the home
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    (id) => window.__livingCity.getWalkState().insideHouseId === id,
    bId,
    { timeout: 9000 },
  );
  await wait(250);
  await page.keyboard.up('KeyW');
  await wait(350);
  const insideState = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Walk state inside house:', JSON.stringify({ insideHouseId: insideState.insideHouseId, pos: insideState.pos }));
  if (insideState.insideHouseId !== bId) throw new Error('Expected to walk inside the shaped house');

  // 9. Move to the interior bay window side (mirrored bay wall) for close-up + collision check
  const bayInfo = {
    id: saved.id,
    gx: saved.gx,
    gz: saved.gz,
    yawDeg: saved.yawDeg ?? 0,
    bay: saved.bay,
    footprint: saved.footprint,
    widthM: saved.widthM,
    depthM: saved.depthM,
  };
  if (!bayInfo.bay) throw new Error('Bay info missing for interior shot');
  // house_custom is 2×2 cells (gridSize=64, cellSize=8): center = (gx - 32 + 1) * 8
  const cx = (bayInfo.gx - 32 + 1) * 8;
  const cz = (bayInfo.gz - 32 + 1) * 8;
  const yawRad = (bayInfo.yawDeg * Math.PI) / 180;
  const localToWorld = (lx, lz) => ({
    x: cx + lx * Math.cos(yawRad) + lz * Math.sin(yawRad),
    z: cz - lx * Math.sin(yawRad) + lz * Math.cos(yawRad),
  });
  // Mirrored bay is expected on east wall (+X); fall back to west if needed.
  const wall = bayInfo.bay.wall;
  const bayWallX =
    wall === 'east' ? bayInfo.widthM * 0.5 : wall === 'west' ? -bayInfo.widthM * 0.5 : bayInfo.bay.localX ?? 0;
  const bayZ =
    bayInfo.bay.localZ ??
    (wall === 'north' ? -bayInfo.depthM * 0.5 : wall === 'south' ? bayInfo.depthM * 0.5 : 0);
  const inwardSign = bayWallX >= 0 ? -1 : 1;
  const standLocalX = bayWallX + inwardSign * 1.85;
  const standLocalZ = bayZ;
  const standWorld = localToWorld(standLocalX, standLocalZ);
  // Look toward the bay wall (outward along X)
  const lookDx = bayWallX >= 0 ? 1 : -1;
  const camYaw = Math.atan2(-(lookDx * Math.cos(yawRad)), -(-lookDx * Math.sin(yawRad)));
  await page.evaluate(
    ({ x, z, yaw }) => window.__livingCity.setFirstPersonPose(x, z, yaw, -0.06),
    { x: standWorld.x, z: standWorld.z, yaw: camYaw },
  );
  await wait(750);
  await snap(page, 'hs_05_interior_bay.png', 'hs_05_interior_bay');

  // Walk straight into the bay alcove: collision must stop before the outer glazing.
  await page.keyboard.down('KeyW');
  await wait(1300);
  await page.keyboard.up('KeyW');
  await wait(350);
  const bayWalk = await page.evaluate(() => window.__livingCity.getWalkState());
  const localAfter = {
    x:
      (bayWalk.pos.x - cx) * Math.cos(yawRad) -
      (bayWalk.pos.z - cz) * Math.sin(yawRad),
    z:
      (bayWalk.pos.x - cx) * Math.sin(yawRad) +
      (bayWalk.pos.z - cz) * Math.cos(yawRad),
  };
  const outerBayX = bayWallX + inwardSign * -(bayInfo.bay.depthM + 0.08);
  console.log(
    'Bay collision walk:',
    JSON.stringify({
      insideHouseId: bayWalk.insideHouseId,
      localAfter,
      bayWallX,
      depthM: bayInfo.bay.depthM,
    }),
  );
  if (bayWalk.insideHouseId !== bId) throw new Error('Player escaped house while walking into bay alcove');
  const outsideBound = bayWallX >= 0 ? outerBayX + 0.12 : outerBayX - 0.12;
  const blocked = bayWallX >= 0 ? localAfter.x <= outsideBound : localAfter.x >= outsideBound;
  if (!blocked) {
    throw new Error(
      `Player walked out through bay window: localX=${localAfter.x.toFixed(2)} boundary=${outsideBound.toFixed(2)}`,
    );
  }
  const reachedBay = Math.abs(localAfter.x - bayWallX) < 0.45;
  if (!reachedBay) {
    console.log('Note: player did not reach bay plane fully, localX=', localAfter.x);
  }

  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    throw new Error(
      `Errors found: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)} req=${JSON.stringify(failedRequests)}`,
    );
  }
  const perf = await page.evaluate(() => {
    const p = window.__livingCity.getPerf?.() ?? null;
    return p
      ? {
          backend: p.backend ?? p.gpuBackend ?? null,
          rendererLabel: p.rendererLabel ?? null,
          fps: p.fps ?? null,
          usedJsHeapMb: p.usedJsHeapMb ?? null,
        }
      : null;
  });
  console.log('GPU/Perf:', JSON.stringify(perf));
  console.log('Key frame timings (ms):', JSON.stringify(timings));
  console.log('consoleErrors:', consoleErrors.length, 'pageErrors:', pageErrors.length, 'failedRequests:', failedRequests.length);
  console.log('✓ ALL 02-20 E2E checks PASSED with zero errors!');
} finally {
  if (browser) await browser.close();
  server.close();
}
