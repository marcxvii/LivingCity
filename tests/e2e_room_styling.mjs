import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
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

async function snap(page, name, tag) {
  const t0 = Date.now();
  await page.screenshot({ path: path.join(SHOT_DIR, name), timeout: 20000 });
  timings[tag] = Date.now() - t0;
  const stat = fs.statSync(path.join(SHOT_DIR, name));
  console.log(`✓ ${tag}: ${name} (${stat.size} bytes, ${timings[tag]}ms)`);
  if (stat.size < 8000) throw new Error(`Screenshot ${name} looks empty/black (${stat.size} bytes)`);
}

// Drag from canvas center (or given anchor) by a relative pixel amount in safe chunks.
async function dragCanvasBy(page, dx, dy, anchor = { x: 800, y: 450 }) {
  let remainingX = dx;
  let remainingY = dy;
  let guard = 0;
  while ((Math.abs(remainingX) > 0.5 || Math.abs(remainingY) > 0.5) && guard < 12) {
    guard += 1;
    const stepX = Math.max(-320, Math.min(320, remainingX));
    const stepY = Math.max(-220, Math.min(220, remainingY));
    remainingX -= stepX;
    remainingY -= stepY;
    await page.mouse.move(anchor.x, anchor.y);
    await page.mouse.down();
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(anchor.x + (stepX * i) / steps, anchor.y + (stepY * i) / steps);
      await wait(12);
    }
    await page.mouse.up();
    await wait(60);
  }
  await wait(180);
}

async function getDecorState(page) {
  return page.evaluate(() => window.__livingCity.getFirstPersonDecorState?.() ?? null);
}

// Aim the first-person eye camera at a point in local house coordinates (floor-relative Y in meters).
async function aimAtLocal(page, targetX, targetY, targetZ) {
  const EYE_Y = 1.56;
  for (let attempt = 0; attempt < 4; attempt++) {
    const st = await getDecorState(page);
    if (!st) throw new Error('First-person decor state unavailable');
    const dx = targetX - st.localX;
    const dz = targetZ - st.localZ;
    const horiz = Math.hypot(dx, dz);
    const wantYaw = Math.atan2(-dx, -dz);
    const wantPitch = Math.atan2(targetY - EYE_Y, Math.max(0.05, horiz));
    let dYaw = wantYaw - st.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const dPitch = wantPitch - st.pitch;
    if (Math.abs(dYaw) < 0.025 && Math.abs(dPitch) < 0.025) break;
    const mx = -dYaw / 0.0045;
    const my = -dPitch / 0.0045;
    await dragCanvasBy(page, mx, my);
  }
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
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()}: ${req.failure()?.errorText}`));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 30000 });
  await wait(1000);

  // Creative mode bootstrap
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

  // Open house editor
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(700);

  // Close-up orbit/zoom: iso view looking into the living room (coffee table + props)
  await page.mouse.move(820, 460);
  await page.mouse.wheel(0, -560);
  await wait(120);
  await page.mouse.move(820, 460);
  await page.mouse.wheel(0, -560);
  await wait(550);

  // 1. Switch to 搭配 tab
  await page.click('[data-testid="tab-style"]');
  await page.waitForSelector('[data-testid="room-style-panel"]', { timeout: 5000 });
  await wait(450);
  console.log('✓ 搭配 tab & room-style-panel visible (精简 default)');
  const complexityText = await page.locator('[data-testid="ui-complexity-toggle"]').innerText();
  assert.ok(complexityText.includes('精简'), `Expected default simple mode, got ${complexityText}`);

  // Screenshot 1: 3D view + 搭配 tab
  await snap(page, 'rs_01_style_panel.png', 'rs_01_style_panel');

  // 2. Apply mood preset (暖阳奶木)
  await page.click('[data-testid="mood-preset-warm_cream_oak"]');
  await wait(450);
  const accentOptions = await page.locator('[data-testid="wall-face-select"] option', { hasText: '背景墙' }).count();
  assert.ok(accentOptions >= 1, 'Mood preset should create an accent wall face');
  console.log('✓ Mood preset applied, accent wall options:', accentOptions);

  // 3. Single wall face material change (south interior face #1 -> 海雾蓝护墙)
  const faceSelect = page.locator('[data-testid="wall-face-select"]');
  const faceValues = await faceSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
  const targetFace = faceValues.find((v) => v.startsWith('ext:')) ?? faceValues[0];
  assert.ok(targetFace, 'No editable exterior wall face found');
  await faceSelect.selectOption(targetFace);
  await wait(200);
  await page.locator('button[aria-label*="海雾蓝护墙"]').first().click();
  await wait(350);
  const faceIdx = Number(targetFace.split(':')[1]);
  const indicatorCount = await page.locator(`[data-testid="wall-face-indicator-${faceIdx}"]`).count();
  assert.ok(indicatorCount >= 1, `Expected wall face indicator for ${targetFace}`);
  console.log('✓ Single wall face material changed:', targetFace, 'indicator count:', indicatorCount);

  // 4. Furniture recolor: select sofa on 2D plan, then recolor via 搭配 panel
  await page.locator('[data-testid="furniture-item-f_sofa_1"]').click({ force: true });
  await wait(350);
  await page.click('[data-testid="tab-style"]');
  await wait(300);
  await page.locator('[data-testid="room-style-panel"] button[aria-label*="换成陶土赤褐"]').first().click();
  await wait(350);
  const sofaActive = await page
    .locator('[data-testid="room-style-panel"] button[aria-pressed="true"][aria-label*="陶土赤褐"]')
    .count();
  assert.ok(sofaActive >= 1, 'Expected sofa color swatch active in quick panel');
  console.log('✓ Sofa recolored via 搭配 panel');

  // 5. Add tabletop props onto coffee table (2 of 3 slots; 3rd placed later in first-person)
  const hostSelect = page.locator('[data-testid="prop-host-select"]');
  const hostValues = await hostSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value));
  const hostValue = hostValues[0];
  assert.ok(hostValue, 'Expected at least one tabletop host');
  await hostSelect.selectOption(hostValue);
  await wait(200);
  await page.click('[data-testid="add-prop-prop_vase"]');
  await wait(250);
  await page.click('[data-testid="add-prop-prop_books"]');
  await wait(300);
  const dotsAfterAdd = await page.locator('[data-testid^="prop-dot-"]').count();
  assert.equal(dotsAfterAdd, 2, `Expected 2 tabletop prop dots, got ${dotsAfterAdd}`);
  console.log('✓ Added 2 tabletop props on host', hostValue);

  // 6. Drag coffee table on 2D plan and verify mounted props follow
  const table = page.locator('[data-testid="furniture-item-f_ct_1"]');
  const tableBeforeAttr = await table.evaluate((el) => ({
    x: el.getAttribute('data-local-x'),
    z: el.getAttribute('data-local-z'),
  }));
  const propTransformBefore = await page
    .locator('[data-testid^="prop-dot-"]')
    .first()
    .evaluate((el) => el.parentElement?.getAttribute('transform'));
  const tbox = await table.boundingBox();
  assert.ok(tbox, 'Coffee table bbox not found');
  const tcx = tbox.x + tbox.width * 0.5;
  const tcy = tbox.y + tbox.height * 0.5;
  await page.mouse.move(tcx, tcy);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(tcx + i * 2.5, tcy);
    await wait(25);
  }
  await page.mouse.up();
  await wait(450);
  const tableAfterAttr = await table.evaluate((el) => ({
    x: el.getAttribute('data-local-x'),
    z: el.getAttribute('data-local-z'),
  }));
  const propTransformAfter = await page
    .locator('[data-testid^="prop-dot-"]')
    .first()
    .evaluate((el) => el.parentElement?.getAttribute('transform'));
  console.log('Coffee table drag:', JSON.stringify({ tableBeforeAttr, tableAfterAttr, propTransformBefore, propTransformAfter }));
  assert.notEqual(tableAfterAttr.x, tableBeforeAttr.x, 'Coffee table should move in X');
  assert.notEqual(propTransformAfter, propTransformBefore, 'Mounted props should follow the moved host');
  assert.equal(await page.locator('[data-testid^="prop-dot-"]').count(), 2, 'Props should remain mounted');
  console.log('✓ Coffee table moved and mounted props followed');

  // 7. Screenshot 2: mood preset + single face compare + coffee table props close-up
  await page.click('[data-testid="tab-style"]');
  await wait(300);
  // Orbit slightly & zoom closer to the living room tabletop
  await page.mouse.move(820, 460);
  await page.mouse.wheel(0, -420);
  await wait(200);
  await dragCanvasBy(page, 40, -12, { x: 820, y: 460 });
  await wait(500);
  await snap(page, 'rs_02_mood_and_props.png', 'rs_02_mood_and_props');

  // 8. Switch to 沉浸装修 (first-person eye mode) via style panel button
  await page.click('[data-testid="enter-fp-decor-btn"]');
  await page.waitForSelector('[data-testid="fp-decor-hud"]', { timeout: 8000 });
  await wait(1100);
  const st0 = await getDecorState(page);
  assert.ok(st0, 'getFirstPersonDecorState should return state');
  console.log('FP decor state initial:', JSON.stringify({ localX: st0.localX, localZ: st0.localZ, yaw: st0.yaw, hit: st0.hit?.kind }));
  await snap(page, 'rs_03_fp_decor_idle.png', 'rs_03_fp_decor_idle');

  // 9. Press R -> 6-slot radial wheel opens
  await page.keyboard.press('KeyR');
  await page.waitForSelector('[data-testid="fp-radial-wheel"]', { timeout: 4000 });
  const wheelSlotCount = await page.locator('[data-testid="fp-radial-wheel"] [data-testid^="fp-wheel-"]').count();
  assert.equal(wheelSlotCount, 6, `Expected 6 wheel slots, got ${wheelSlotCount}`);
  await wait(350);
  await snap(page, 'rs_04_fp_radial_wheel.png', 'rs_04_fp_radial_wheel');
  console.log('✓ Radial wheel opened with 6 slots');

  // Esc closes wheel without leaving eye mode
  await page.keyboard.press('Escape');
  await wait(250);
  assert.equal(await page.locator('[data-testid="fp-radial-wheel"]').count(), 0, 'Esc should close wheel');
  assert.equal(await page.locator('[data-testid="fp-decor-hud"]').count(), 1, 'Esc should keep eye mode active');

  // 10. Press 1 -> paint wall mode; aim at north interior wall, select blue wall material, click to paint
  await page.keyboard.press('1');
  await wait(250);
  await page.waitForSelector('[data-testid="fp-wall-mat-wainscot_blue"]', { timeout: 4000 });
  await page.click('[data-testid="fp-wall-mat-wainscot_blue"]');
  await wait(150);
  await aimAtLocal(page, -4.3, 1.65, 2.2);
  let aimState = await getDecorState(page);
  console.log('Wall aim hit:', JSON.stringify({ kind: aimState?.hit?.kind, faceKey: aimState?.hit?.faceKey, label: aimState?.hit?.label }));
  assert.equal(aimState?.hit?.kind, 'wall_face', `Expected wall_face hit, got ${JSON.stringify(aimState?.hit)}`);
  await page.mouse.click(800, 450);
  await wait(450);
  const paintToast = await page.locator('[data-testid="fp-undo-toast"]').innerText();
  console.log('Paint toast:', paintToast);
  assert.ok(paintToast.includes('已刷为'), `Expected paint toast, got ${paintToast}`);
  console.log('✓ Painted aimed wall face in first-person:', aimState.hit.faceKey);

  // 11. Press 4 -> place_prop mode; pick candle; aim at coffee table top; click to place
  await page.keyboard.press('4');
  await wait(300);
  await page.waitForSelector('[data-testid="fp-prop-item-prop_candle"]', { timeout: 4000 });
  await page.click('[data-testid="fp-prop-item-prop_candle"]');
  await wait(200);
  const movedTable = tableAfterAttr;
  const txLocal = Number(movedTable.x);
  const tzLocal = Number(movedTable.z);
  await aimAtLocal(page, txLocal, 0.42, tzLocal);
  aimState = await getDecorState(page);
  console.log('Tabletop aim hit:', JSON.stringify({ kind: aimState?.hit?.kind, host: aimState?.hit?.hostId, preview: aimState?.preview }));
  assert.equal(aimState?.hit?.kind, 'surface', `Expected surface hit, got ${JSON.stringify(aimState?.hit)}`);
  assert.equal(aimState?.preview?.valid, true, `Expected valid prop preview, got ${JSON.stringify(aimState?.preview)}`);
  await page.mouse.click(800, 450);
  await wait(550);
  const propToast = await page.locator('[data-testid="fp-undo-toast"]').innerText();
  console.log('Prop toast:', propToast);
  assert.ok(propToast.includes('桌面') || propToast.includes('稳稳'), `Expected prop placement toast, got ${propToast}`);
  assert.ok(propToast.includes('撤销'), 'Expected undo button on placement toast');
  console.log('✓ Placed tabletop prop on coffee table in first-person');

  // Screenshot 5: after painting + placing prop, with undo toast visible
  await snap(page, 'rs_05_fp_painted_and_prop.png', 'rs_05_fp_painted_and_prop');

  // 12. Q eyedropper sampling + Ctrl+Z undo / Ctrl+Y redo
  await page.keyboard.press('KeyQ');
  await wait(250);
  await page.waitForSelector('[data-testid="fp-eyedropper-label"]', { timeout: 3000 });
  await aimAtLocal(page, -4.3, 1.65, 2.2);
  await page.mouse.click(800, 450);
  await wait(450);
  const sampleToast = await page.locator('[data-testid="fp-undo-toast"]').innerText();
  console.log('Eyedropper toast:', sampleToast);
  assert.ok(sampleToast.includes('取样'), `Expected eyedropper toast, got ${sampleToast}`);

  await page.keyboard.press('Control+KeyZ');
  await wait(350);
  const undoToast = await page.locator('[data-testid="fp-undo-toast"]').innerText();
  assert.ok(undoToast.includes('已撤销'), `Expected undo toast, got ${undoToast}`);
  await page.keyboard.press('Control+KeyY');
  await wait(350);
  const redoToast = await page.locator('[data-testid="fp-undo-toast"]').innerText();
  assert.ok(redoToast.includes('已重做'), `Expected redo toast, got ${redoToast}`);
  console.log('✓ Eyedropper Q + Ctrl+Z / Ctrl+Y verified');

  // 13. Save from HUD and verify persisted design carries wall faces, tints and mounted props
  await page.click('[data-testid="fp-save-btn"]');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(800);
  const saved = await page.evaluate(() => {
    const b = window.__livingCity.getHud()?.selectedBuilding;
    const d = b?.customDesign;
    if (!d) return null;
    return {
      wallFaces: d.wallFaceMaterials ?? null,
      sofaTint: d.furniture.find((f) => f.id === 'f_sofa_1')?.colorOverride ?? null,
      props: d.furniture.filter((f) => String(f.defId).startsWith('prop_')).map((f) => ({
        id: f.id,
        defId: f.defId,
        parentId: f.parentId ?? null,
        x: f.x,
        z: f.z,
      })),
      coffeeTable: d.furniture.find((f) => f.id === 'f_ct_1') ?? null,
    };
  });
  console.log('Saved design summary:', JSON.stringify(saved));
  assert.ok(saved, 'Saved custom design missing');
  assert.ok(saved.wallFaces && Object.keys(saved.wallFaces).length >= 2, 'Expected per-face wall materials saved');
  assert.equal(saved.sofaTint, '#c47a5e', `Expected sofa earth tint saved, got ${saved.sofaTint}`);
  assert.equal(saved.props.length, 3, `Expected 3 props saved (2 plan + 1 first-person), got ${saved.props.length}`);
  assert.ok(saved.props.every((p) => p.parentId === 'f_ct_1'), 'All props should stay mounted on coffee table');
  assert.ok(saved.coffeeTable && Number(saved.coffeeTable.x) !== -2.4, 'Moved coffee table position should persist');
  console.log('✓ Saved design persisted wall faces, tints, and 3 mounted props');

  if (consoleErrors.length || pageErrors.length || failedRequests.length) {
    throw new Error(
      `Errors found: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)} req=${JSON.stringify(failedRequests)}`,
    );
  }
  const perf = await page.evaluate(() => {
    const p = window.__livingCity.getPerf?.() ?? null;
    return p
      ? { backend: p.backend ?? null, rendererLabel: p.rendererLabel ?? null, fps: p.fps ?? null, usedJsHeapMb: p.usedJsHeapMb ?? null }
      : null;
  });
  console.log('GPU/Perf:', JSON.stringify(perf));
  console.log('Key frame timings (ms):', JSON.stringify(timings));
  console.log('consoleErrors:', consoleErrors.length, 'pageErrors:', pageErrors.length, 'failedRequests:', failedRequests.length);
  console.log('✓ ALL 02-21 room styling E2E checks PASSED with zero errors!');
} finally {
  if (browser) await browser.close();
  server.close();
}
