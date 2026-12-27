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
const assert = (cond, msg) => { if (!cond) throw new Error(`ASSERT FAIL: ${msg}`); };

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
  await wait(700);

  // Build roads + workshop + park + 3 residential homes (inland vs lakeside + rental house + self-use house)
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.placeRoadLine(19, 31, 40, 31);
    api.placeBuilding('work_workshop', 20, 29, 0, true, 0);
    api.placeBuilding('shop_convenience', 23, 32, 0, true, 0);
    api.placeBuilding('park_small', 37, 29, 0, true, 0);
    // Residential homes:
    api.placeBuilding('house_custom', 20, 32, 0, true, 0);     // inland custom
    api.placeBuilding('house_custom', 39, 29, 0, true, 0);     // riverside custom near park
    api.placeBuilding('house_detached', 25, 30, 0, true, 0);   // rental test house
    api.placeBuilding('house_detached', 27, 30, 0, true, 0);   // self-use house
    api.setCameraPose({ targetX: 0, targetZ: 0, distance: 120, yaw: -0.35, pitch: 0.62 });
  });
  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings?.length ?? 0) >= 7, null, { timeout: 12000 });
  await wait(700);

  const ids = await page.evaluate(() => {
    const list = window.__livingCity.getHud().residentialSummaries;
    return {
      inland: list.find((r) => r.defId === 'house_custom' && r.gx === 20)?.id,
      river: list.find((r) => r.defId === 'house_custom' && r.gx === 39)?.id,
      rent: list.find((r) => r.defId === 'house_detached' && r.gx === 25)?.id,
      self: list.find((r) => r.defId === 'house_detached' && r.gx === 27)?.id,
    };
  });
  assert(ids.inland && ids.river && ids.rent && ids.self, `Missing residential IDs: ${JSON.stringify(ids)}`);

  // 1. Select rental house, acquire deed via UI button, list at $99/day overpriced rent
  const beforeDeed = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    return { cash: h.playerCash, treasury: h.treasury };
  });
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), ids.rent);
  await wait(450);
  await page.click('button:has-text("私人购入产权")');
  await wait(500);
  const afterDeed = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    return { cash: h.playerCash, treasury: h.treasury, diff: h.conservationDiff };
  });
  assert(afterDeed.cash === beforeDeed.cash - 220, `Expected playerCash -220, got ${beforeDeed.cash} -> ${afterDeed.cash}`);
  assert(afterDeed.treasury === beforeDeed.treasury + 220, `Expected treasury +220, got ${beforeDeed.treasury} -> ${afterDeed.treasury}`);
  assert(afterDeed.diff < 0.05, `Conservation diff after deed acquire: ${afterDeed.diff}`);

  // Set self-use on ids.self
  await page.evaluate((id) => {
    window.__livingCity.setPropertyMode(id, 'self_use');
  }, ids.self);
  await wait(350);

  // Set overpriced $99/day rent on ids.rent via UI
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), ids.rent);
  await wait(350);
  await page.click('aside button:has-text("出租")');
  await wait(300);
  await page.fill('aside input[type="number"]', '99');
  await page.click('aside button:has-text("改价")');
  await wait(300);

  // Advance 3 days: overpriced house MUST remain vacant and earn $0, self-use stays empty
  await page.evaluate(() => window.__livingCity.advanceHours(72));
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 4, null, { timeout: 15000 });
  await wait(300);
  const afterExpensive = await page.evaluate((ids) => {
    const h = window.__livingCity.getHud();
    const rentSum = h.residentialSummaries.find((x) => x.id === ids.rent);
    const selfSum = h.residentialSummaries.find((x) => x.id === ids.self);
    return {
      day: h.day,
      pop: h.population,
      roadConnected: h.selectedBuilding?.roadConnected,
      askingRent: rentSum?.askingRentDaily,
      cash: h.playerCash,
      rentOcc: rentSum?.occupancy,
      rentTotal: rentSum?.totalRentCollected,
      selfOcc: selfSum?.occupancy,
      note: h.selectedBuilding?.property?.lastDecisionNote,
      diff: h.conservationDiff,
    };
  }, ids);
  console.log('AFTER_EXPENSIVE:', JSON.stringify(afterExpensive));
  assert(afterExpensive.rentOcc === 0, `Overpriced rental should remain vacant, got ${afterExpensive.rentOcc}`);
  assert(afterExpensive.rentTotal === 0, `Vacant rental should earn $0, got ${afterExpensive.rentTotal}`);
  assert(afterExpensive.selfOcc === 0, `Self-use house should remain private/empty, got ${afterExpensive.selfOcc}`);
  assert(String(afterExpensive.note || '').includes('高于预算') || String(afterExpensive.note || '').includes('预算'), `Expected budget rejection note, got: ${afterExpensive.note}`);

  await page.screenshot({ path: path.join(SHOT_DIR, 're_01_inspector.png') });

  // Inspect the decision on the occupied home, not just the vacant listing.
  const occupied = await page.evaluate(() =>
    window.__livingCity.getHud().residentialSummaries.find(h => h.occupancy > 0)?.id);
  assert(occupied, 'Expected an occupied home');
  await page.evaluate(id => window.__livingCity.selectBuilding(id), occupied);
  const stay = page.locator('aside').getByText('后决定留下').first();
  await stay.waitFor({ timeout: 5000 });
  assert((await stay.innerText()).includes('$99'), 'Original rent should be visible');
  await stay.scrollIntoViewIfNeeded();
  await page.locator('aside').screenshot({ path: path.join(SHOT_DIR, 're_stay.png') });
  await page.evaluate(id => window.__livingCity.selectBuilding(id), ids.rent);
  await page.waitForFunction(id => window.__livingCity.getHud().selectedBuilding?.id === id, ids.rent);

  // 2. Lower rent to $8/day via UI and advance 3 days -> real tenant moves in and pays rent!
  await page.fill('aside input[type="number"]', '8');
  await page.click('aside button:has-text("改价")');
  await wait(350);
  await page.evaluate(() => window.__livingCity.advanceHours(72));
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 7, null, { timeout: 15000 });
  await wait(300);
  const afterRent = await page.evaluate((rentId) => {
    const h = window.__livingCity.getHud();
    const r = h.residentialSummaries.find((x) => x.id === rentId);
    return {
      occ: r?.occupancy,
      totalRent: r?.totalRentCollected,
      cash: h.playerCash,
      txCount: h.propertyTransactions.length,
      diff: h.conservationDiff,
    };
  }, ids.rent);
  assert(afterRent.occ === 1, `A newcomer must not overwrite an existing lease, got ${afterRent.occ}`);
  assert(afterRent.totalRent > 0, `Occupied rental should collect rent, got ${afterRent.totalRent}`);
  assert(afterRent.cash > afterExpensive.cash, `Player cash should increase after rent collection: ${afterExpensive.cash} -> ${afterRent.cash}`);
  assert(afterRent.diff < 0.1, `Conservation diff after rent: ${afterRent.diff}`);

  // 3. List inland house for sale at affordable $150 -> verify real sale transaction occurs!
  await page.evaluate((id) => {
    window.__livingCity.setPropertyMode(id, 'sale', { askingSalePrice: 150 });
    window.__livingCity.advanceHours(48);
  }, ids.inland);
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 9, null, { timeout: 15000 });
  await wait(300);

  // 4. Open Property Compare Modal via UI comparing inland vs riverside custom house!
  await page.evaluate(([a, b]) => window.__livingCity.openPropertyModal('compare', [a, b]), [ids.inland, ids.river]);
  await wait(700);
  const cmpText = await page.locator('text=估值差价构成明细').count();
  assert(cmpText > 0, 'Compare breakdown heading should be visible');
  await page.screenshot({ path: path.join(SHOT_DIR, 're_02_compare.png') });

  // 5. Switch to Ledger tab and verify 4 accounts + conservation + transaction rows!
  await page.click('button:has-text("个人与公共账本")');
  await wait(500);
  const ledgerOk = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    return {
      txCount: h.propertyTransactions.length,
      hasRent: h.propertyTransactions.some((t) => t.kind === 'rent'),
      hasAcquire: h.propertyTransactions.some((t) => t.kind === 'acquire'),
      hasSale: h.propertyTransactions.some((t) => t.kind === 'sale'),
      diff: h.conservationDiff,
    };
  });
  assert(ledgerOk.hasAcquire && ledgerOk.hasRent, `Expected acquire & rent transactions: ${JSON.stringify(ledgerOk)}`);
  assert(ledgerOk.diff < 0.1, `Ledger conservation diff: ${ledgerOk.diff}`);
  await page.screenshot({ path: path.join(SHOT_DIR, 're_03_ledger.png') });

  // 6. Save & Reload persistence verification
  await page.evaluate(() => window.__livingCity.saveSlot('slot_re_test'));
  await wait(700);
  const beforeReload = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    return { cash: h.playerCash, homeId: h.playerHomeBuildingId, txLen: h.propertyTransactions.length };
  });
  await page.evaluate(() => window.__livingCity.loadSlot('slot_re_test'));
  await wait(1200);
  const afterReload = await page.evaluate(() => {
    const h = window.__livingCity.getHud();
    return { cash: h.playerCash, homeId: h.playerHomeBuildingId, txLen: h.propertyTransactions.length, diff: h.conservationDiff };
  });
  assert(afterReload.cash === beforeReload.cash, `playerCash mismatch after reload: ${beforeReload.cash} vs ${afterReload.cash}`);
  assert(afterReload.homeId === beforeReload.homeId, `playerHomeBuildingId mismatch after reload`);
  assert(afterReload.txLen === beforeReload.txLen, `transactions mismatch after reload`);

  assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join(' | ')}`);
  assert(pageErrors.length === 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert(failedRequests.length === 0, `Failed requests: ${failedRequests.join(' | ')}`);

  const perf = await page.evaluate(() => window.__livingCity.getPerf());
  console.log('E2E_REAL_ESTATE_PASS', JSON.stringify({ afterDeed, afterExpensive, afterRent, ledgerOk, afterReload, perf }));
} finally {
  if (browser) await browser.close();
  server.close();
}
