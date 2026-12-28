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

// house_custom lot max = 12 × 11m → spanM = 12, svgSize = 312, pad = 28
const SPAN_M = 12;
const SVG_SIZE = 312;

async function localToClient(page, lx, lz) {
  const box = await page.locator('[data-testid="house-plan-svg"]').boundingBox();
  assert.ok(box, 'house plan svg not visible');
  const scale = (SVG_SIZE - 56) / SPAN_M;
  const sx = SVG_SIZE * 0.5 + lx * scale;
  const sy = SVG_SIZE * 0.5 + lz * scale;
  return { x: box.x + (sx / SVG_SIZE) * box.width, y: box.y + (sy / SVG_SIZE) * box.height };
}

async function readFurniture(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-item-id]')).map((el) => ({
      id: el.getAttribute('data-item-id'),
      defId: el.getAttribute('data-def-id'),
      x: Number(el.getAttribute('data-local-x')),
      z: Number(el.getAttribute('data-local-z')),
    })),
  );
}

async function readValuation(page) {
  const txt = await page.locator('[data-testid="evaluation-estimated-value"]').innerText();
  return Number(txt.replace(/[^0-9.-]/g, ''));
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

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => Boolean(window.__livingCity?.getHud()), null, { timeout: 15000 });
  await wait(600);

  // Place one custom house, open its editor through the inspector UI, add a partition bedroom wall
  await page.evaluate(() => {
    const lc = window.__livingCity;
    lc.setSpeed(0);
    lc.setLightingMode('day');
    lc.placeBuilding('house_custom', 17, 27, 0, true, 0);
  });
  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings?.length ?? 0) === 1, null, { timeout: 10000 });
  const houseId = await page.evaluate(() => window.__livingCity.getGeometry().buildings[0].id);
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), houseId);
  await page.waitForSelector('button:has-text("编辑户型与装修")', { timeout: 8000 });
  await page.click('button:has-text("编辑户型与装修")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'house_editor', null, { timeout: 10000 });
  await wait(700);

  // 02-19 polish: right floorplan panel must stay <= 340px and never overflow horizontally
  const panelMetrics = await page.evaluate(() => {
    const svg = document.querySelector('[data-testid="house-plan-svg"]');
    const panel = svg?.closest('.lc-panel');
    if (!svg || !panel) return null;
    const svgRect = svg.getBoundingClientRect();
    const panelRect = panel.getBoundingClientRect();
    return {
      panelWidth: panelRect.width,
      panelScrollWidth: panel.scrollWidth,
      panelClientWidth: panel.clientWidth,
      svgWidth: svgRect.width,
      svgLeft: svgRect.left,
      svgRight: svgRect.right,
      panelLeft: panelRect.left,
      panelRight: panelRect.right,
    };
  });
  assert.ok(panelMetrics, 'Floorplan panel should exist');
  assert.ok(panelMetrics.panelWidth <= 340.5, `Floorplan panel must stay <= 340px, got ${panelMetrics.panelWidth}`);
  assert.ok(panelMetrics.panelScrollWidth <= panelMetrics.panelClientWidth + 1, `Panel should not overflow horizontally: ${JSON.stringify(panelMetrics)}`);
  assert.ok(panelMetrics.svgWidth <= 312.5, `Floorplan SVG must stay 312px wide, got ${panelMetrics.svgWidth}`);
  assert.ok(panelMetrics.svgLeft >= panelMetrics.panelLeft && panelMetrics.svgRight <= panelMetrics.panelRight, `SVG must stay inside panel: ${JSON.stringify(panelMetrics)}`);

  await page.click('button:has-text("房间门窗")');
  await page.click('button:has-text("快速隔出卧室")');
  await wait(300);
  const wallCountAfterPartition = await page.locator('[data-testid="house-plan-svg"] g line').count();

  // Add one chair from the catalog (also syncs the furniture sample), then sample it via the eyedropper tool
  await page.click('button:has-text("家具软装")');
  await page.click('button:has-text("客厅")');
  await page.click('button:has-text("窗边扶手椅")');
  await wait(300);
  let items = await readFurniture(page);
  const catalogChair = items.find((it) => it.defId === 'chair');
  assert.ok(catalogChair, 'Catalog chair should have been added to the plan');

  await page.click('[data-testid="tool-eyedropper"]');
  assert.equal(await page.locator('[data-testid="tool-eyedropper"]').getAttribute('aria-pressed'), 'true');
  const chairPt = await localToClient(page, catalogChair.x, catalogChair.z);
  await page.mouse.click(chairPt.x, chairPt.y);
  await page.waitForSelector('[data-testid="active-sample-pill"]', { timeout: 5000 });
  const samplePillText = await page.locator('[data-testid="active-sample-pill"]').innerText();
  assert.ok(samplePillText.includes('窗边扶手椅'), `Sample pill should show chair sample: ${samplePillText}`);
  assert.equal(
    await page.locator('[data-testid="tool-continuous-furniture"]').getAttribute('aria-pressed'),
    'true',
    'Eyedropper on furniture should auto-switch to continuous_furniture',
  );

  // Continuous placement: probe two adjacent free floor spots, brush stays active
  const countBefore = items.length;
  const valuationBefore = await readValuation(page);
  const candidateSpots = [
    [1.2, 0.8],
    [1.2, -0.5],
    [1.25, 2.0],
    [1.25, 2.7],
    [-2.0, 2.6],
    [2.6, 0.2],
    [-2.4, -0.4],
    [0.9, 2.2],
  ];
  const placedSpots = [];
  for (const [lx, lz] of candidateSpots) {
    if (placedSpots.length >= 2) break;
    const pt = await localToClient(page, lx, lz);
    await page.mouse.move(pt.x, pt.y);
    await wait(110);
    const warnVisible = await page.locator('[data-testid="furn-preview-warn"]').count();
    const ghostVisible = await page.locator('[data-testid="furniture-ghost-preview"]').count();
    if (warnVisible > 0 || ghostVisible === 0) continue;
    const beforeCount = (await readFurniture(page)).length;
    await page.mouse.click(pt.x, pt.y);
    await wait(240);
    const afterItems = await readFurniture(page);
    if (afterItems.length === beforeCount + 1) {
      const last = afterItems[afterItems.length - 1];
      placedSpots.push({ lx: last.x, lz: last.z, id: last.id });
    }
  }
  items = await readFurniture(page);
  assert.equal(placedSpots.length, 2, `Continuous placement should place 2 chairs, got ${placedSpots.length}`);
  assert.equal(items.length, countBefore + 2, `Continuous placement should add 2 chairs: ${items.length} vs ${countBefore}`);
  const valuationAfterPlace = await readValuation(page);
  assert.ok(valuationAfterPlace > valuationBefore, `Valuation should rise after placing (${valuationBefore} → ${valuationAfterPlace})`);
  assert.equal(
    await page.locator('[data-testid="tool-continuous-furniture"]').getAttribute('aria-pressed'),
    'true',
    'Brush should remain active after placing',
  );
  console.log('[e2e_build_tools] placedSpots:', JSON.stringify(placedSpots));

  // Hover a valid spot to show ghost preview for the screenshot
  for (const [lx, lz] of candidateSpots) {
    const pt = await localToClient(page, lx, lz);
    await page.mouse.move(pt.x, pt.y);
    await wait(140);
    if ((await page.locator('[data-testid="furn-preview-warn"]').count()) === 0 &&
        (await page.locator('[data-testid="furniture-ghost-preview"]').count()) > 0) {
      break;
    }
  }
  await wait(160);
  assert.ok(await page.locator('[data-testid="furniture-ghost-preview"]').count(), 'Ghost preview should be visible while hovering');
  await page.screenshot({ path: path.join(SHOT_DIR, 'bt_01_eyedropper_continuous.png'), timeout: 15000 });

  // Hold Alt → snap bypass badge appears; release → restored
  await page.keyboard.down('Alt');
  await page.waitForSelector('[data-testid="snap-alt-badge"]', { timeout: 3000 });
  const altBadge = await page.locator('[data-testid="snap-alt-badge"]').innerText();
  assert.ok(altBadge.includes('自由'), `Alt badge should show 自由(Alt), got ${altBadge}`);
  await page.keyboard.up('Alt');
  await page.waitForFunction(() => !document.querySelector('[data-testid="snap-alt-badge"]'), null, { timeout: 3000 });

  // Esc exits the active brush (without closing the editor)
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="tool-continuous-furniture"]')?.getAttribute('aria-pressed') === 'false',
    null,
    { timeout: 3000 },
  );
  assert.equal(await page.evaluate(() => window.__livingCity.getViewMode()), 'house_editor');

  // Marquee select the two freshly placed chairs from a blank corner of the plan
  const spotA = placedSpots[0];
  const spotB = placedSpots[1];
  const boxMinX = Math.min(spotA.lx, spotB.lx) - 0.45;
  const boxMaxX = Math.max(spotA.lx, spotB.lx) + 0.45;
  const boxMinZ = Math.min(spotA.lz, spotB.lz) - 0.45;
  const boxMaxZ = Math.max(spotA.lz, spotB.lz) + 0.45;
  // Sweep strictly between the partition wall (x=0.6) and the bed (x>=1.9), avoiding desk (z>=2.62).
  const start = await localToClient(page, boxMaxX + 0.02, Math.min(boxMaxZ - 0.1, 2.2));
  const end = await localToClient(page, Math.max(boxMinX, 0.72), Math.max(boxMinZ, -0.75));
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) {
    await page.mouse.move(start.x + ((end.x - start.x) * i) / 8, start.y + ((end.y - start.y) * i) / 8);
    await wait(30);
  }
  assert.ok(await page.locator('[data-testid="marquee-rect"]').count(), 'Marquee rectangle should be rendered while dragging');
  await page.mouse.up();
  await page.waitForSelector('[data-testid="selection-summary"]', { timeout: 4000 });
  const selectionText = await page.locator('[data-testid="selection-summary"]').innerText();
  assert.ok(selectionText.includes('已选 2 件'), `Marquee should select 2 chairs, got: ${selectionText}`);
  await wait(250);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bt_02_marquee_selected.png'), timeout: 15000 });

  // Group drag with Alt (bypass snap) straight into the interior partition wall → conflict → atomic cancel
  items = await readFurniture(page);
  const beforeDragJson = JSON.stringify(items);
  // Pick the placed chair closer to the solid lower wall segment (z < 0.3) as anchor
  const anchorSpot = [spotA, spotB].sort((a, b) => a.lz - b.lz)[0];
  const dragStart = await localToClient(page, anchorSpot.lx, anchorSpot.lz);
  // Move toward the vertical interior wall at x = 0.6 at the same z → solid wall collision
  const targetX = 0.6;
  const dragEnd = await localToClient(page, targetX, anchorSpot.lz);
  await page.keyboard.down('Alt');
  await page.mouse.move(dragStart.x, dragStart.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i += 1) {
    await page.mouse.move(
      dragStart.x + ((dragEnd.x - dragStart.x) * i) / 8,
      dragStart.y + ((dragEnd.y - dragStart.y) * i) / 8,
    );
    await wait(35);
  }
  await wait(180);
  const conflictBannerCount = await page.locator('[data-testid="group-conflict-banner"]').count();
  const conflictGhostCount = await page.locator('[data-testid="group-conflict-ghost"]').count();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await wait(260);
  const afterDragItems = await readFurniture(page);
  assert.equal(JSON.stringify(afterDragItems), beforeDragJson, 'Conflicting group move must restore exact original positions (zero partial move)');
  assert.ok(conflictBannerCount > 0, 'Conflict banner should appear while dragging into the interior wall');
  assert.ok(conflictGhostCount > 0, 'Red conflict ghost rings should render during conflict drag');
  const conflictMsg = await page.locator('section[aria-label="已选对象操作"] p[role="alert"]').innerText().catch(() => '');
  assert.ok(conflictMsg.includes('取消') || conflictMsg.includes('冲突'), `Expected clear conflict message, got: ${conflictMsg}`);
  // Duplicate amber notice should be suppressed while selection bar shows the same conflict in red
  const duplicateNoticeVisible = await page.evaluate((msg) => {
    const nodes = Array.from(document.querySelectorAll('div'));
    return nodes.some((el) => {
      const style = getComputedStyle(el);
      return style.backgroundColor === 'rgb(253, 243, 222)' && el.textContent?.includes(msg);
    });
  }, conflictMsg);
  assert.equal(duplicateNoticeVisible, false, 'Conflict message must not be duplicated in top amber notice while red selection alert is visible');
  await page.screenshot({ path: path.join(SHOT_DIR, 'bt_03_group_wall_cancel.png'), timeout: 15000 });

  // Group delete → count and valuation drop; Undo → exact restore
  const countBeforeDelete = afterDragItems.length;
  const valuationBeforeDelete = await readValuation(page);
  await page.click('[data-testid="group-delete"]');
  await page.waitForFunction(
    (expected) => document.querySelectorAll('[data-item-id]').length === expected,
    countBeforeDelete - 2,
    { timeout: 4000 },
  );
  const valuationAfterDelete = await readValuation(page);
  assert.ok(valuationAfterDelete < valuationBeforeDelete, `Valuation should drop after group delete (${valuationBeforeDelete} → ${valuationAfterDelete})`);
  await page.click('[data-testid="undo-btn"]');
  await page.waitForFunction(
    (expected) => document.querySelectorAll('[data-item-id]').length === expected,
    countBeforeDelete,
    { timeout: 4000 },
  );
  const valuationRestored = await readValuation(page);
  assert.equal(valuationRestored, valuationBeforeDelete, 'Undo must exactly restore valuation after group delete');
  await wait(200);
  const postUndoText = await page.locator('body').innerText();
  assert.ok(postUndoText.includes('已撤销上一步操作'), 'Undo should refresh the notice to 已撤销上一步操作');
  assert.equal(postUndoText.includes('已删除 2 件家具'), false, 'Undo must clear the stale 已删除 2 件家具 notice');

  // Switch to 3/4 cutaway 3D view for restore screenshot
  await page.click('button:has-text("3/4 立体")');
  await page.click('button:has-text("切顶")');
  await wait(900);
  await page.screenshot({ path: path.join(SHOT_DIR, 'bt_04_undo_restored_3d.png'), timeout: 15000 });

  // RAF timing sample (60 frames)
  const raf = await page.evaluate(async () => {
    const deltas = [];
    await new Promise((resolve) => {
      let last = performance.now();
      const tick = (now) => {
        deltas.push(now - last);
        last = now;
        if (deltas.length >= 60) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const sorted = deltas.slice(1).sort((a, b) => a - b);
    const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    return {
      samples: sorted.length,
      medianMs: Number(at(0.5).toFixed(2)),
      p99Ms: Number(at(0.99).toFixed(2)),
      maxMs: Number(sorted[sorted.length - 1].toFixed(2)),
    };
  });
  const perfInfo = await page.evaluate(() => window.__livingCity.getPerf?.() ?? null);

  const summary = {
    wallCountAfterPartition,
    samplePillText,
    chairsAddedByContinuous: placedSpots.length,
    placedSpots,
    valuationBefore,
    valuationAfterPlace,
    valuationAfterDelete,
    valuationRestored,
    marqueeSelection: selectionText,
    conflictBannerCount,
    conflictGhostCount,
    conflictMsg,
    duplicateNoticeVisible,
    panelMetrics,
    furnitureCountBeforeDelete: countBeforeDelete,
    raf,
    perfInfo: perfInfo ? { backend: perfInfo.backend ?? perfInfo.gpuBackend ?? null, fps: perfInfo.fps ?? null } : null,
    consoleErrors: consoleErrors.length,
    pageErrors: pageErrors.length,
    failedRequests: failedRequests.length,
  };

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('[e2e_build_tools] summary:', JSON.stringify(summary, null, 2));
  console.log('[e2e_build_tools] PASS!');
} finally {
  await browser?.close();
  server.close();
}
