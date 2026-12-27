import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = await createServer({ server: { port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  await mkdir('tests/screenshots', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => {
    pageErrors.push(String(e));
    console.error('[pageerror]', e);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
      console.error('[console.error]', msg.text());
    }
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`${req.method()} ${req.url()}: ${req.failure()?.errorText}`);
    console.error('[requestfailed]', req.url(), req.failure()?.errorText);
  });

  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('button:has-text("开始建城")');
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');

  // Verify mixed_shophouse appears in the Commercial toolbar tab
  await page.click('button[title="商业 (3)"]');
  await page.waitForSelector('button:has-text("街角混合楼")');
  await page.click('button[title="商业 (3)"]');

  // Build sunlit commercial street with mixed_shophouse + cafe + bookstore + housing + plaza
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');

    api.placeRoadLine(19, 31, 34, 31, 'pedestrian');
    api.placeBuilding('mixed_shophouse', 22, 30, 0, true, 0, {
      commercialDesign: {
        version: 1,
        theme: 'cafe_bistro',
        signText: '晴岚混合书咖',
        awningColor: '#2c7a6b',
        facadeColor: '#f3ead9',
        accentColor: '#c98a55',
        outdoorSeats: 6,
        openHoursMode: 'all_day',
      },
    });
    api.placeBuilding('shop_cafe', 25, 30, 0, true, 0, {
      commercialDesign: {
        version: 1,
        theme: 'bakery_warm',
        signText: '麦香露台咖啡',
        awningColor: '#c46448',
        facadeColor: '#f5e7d2',
        accentColor: '#d9a452',
        outdoorSeats: 8,
        openHoursMode: 'morning_cafe',
      },
    });
    api.placeBuilding('shop_bookstore', 28, 30, 0, true, 0, {
      commercialDesign: {
        version: 1,
        theme: 'book_nook',
        signText: '河畔书屋',
        awningColor: '#48627a',
        facadeColor: '#e8e2d4',
        accentColor: '#b57b52',
        outdoorSeats: 4,
        openHoursMode: 'all_day',
      },
    });
    // Residential block + plaza + workshop to generate real wage earners & shoppers (keep front plaza open!)
    api.placeBuilding('house_townhouse', 19, 32, 2, true);
    api.placeBuilding('house_townhouse', 25, 32, 2, true);
    api.placeBuilding('apartment_small', 28, 32, 2, true);
    api.placeBuilding('work_workshop', 31, 32, 2, true);
    api.placeBuilding('plaza_paver', 22, 32, 0, false);
    api.placeBuilding('plaza_paver', 23, 32, 0, false);
    api.placeBuilding('plaza_paver', 24, 30, 0, false);
    api.placeBuilding('garden_bed', 24, 32, 0, false);
    api.placeBuilding('garden_bed', 27, 30, 0, false);
    // Corner quiet/isolated shop for contrast
    api.placeBuilding('shop_convenience', 32, 30, 0, true, 0, {
      commercialDesign: {
        version: 1,
        theme: 'market_corner',
        signText: '街尾便利',
        awningColor: '#994c4c',
        facadeColor: '#efe2ce',
        accentColor: '#d6a45b',
        outdoorSeats: 2,
        openHoursMode: 'evening_bistro',
      },
    });
  });

  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings.length ?? 0) >= 10);

  // Advance simulation 8 days so residents earn wages, autonomously found/own shops, shop, and build 7-day history
  await page.evaluate(() => window.__livingCity.advanceHours(24 * 8));
  await page.waitForFunction(() => (window.__livingCity.getHud()?.day ?? 0) >= 9 && (window.__livingCity.getHud()?.population ?? 0) >= 15);

  // Check daytime noon-ish when shoppers visit cafes
  await page.evaluate(() => window.__livingCity.advanceHours(11));
  await page.waitForTimeout(350);

  const hudBefore = await page.evaluate(() => window.__livingCity.getHud());
  assert.ok(hudBefore.conservationDiff <= 0.02, `conservation diff too high: ${hudBefore.conservationDiff}`);
  const mixed = hudBefore.businessSummaries.find((s) => s.isMixedUse);
  assert.ok(mixed, 'expected a mixed_shophouse business summary');
  console.log('[commerce] day:', hudBefore.day, 'pop:', hudBefore.population, 'diff:', hudBefore.conservationDiff);
  console.log('[commerce] mixed:', JSON.stringify(mixed));
  console.log('[commerce] summaries:', hudBefore.businessSummaries.map((s) => `${s.label}:${s.businessStatus}:owner=${s.ownerName}:revHist=${s.revenueHistory.length}`).join(' | '));

  // Focus unobstructed street-level view directly onto the mixed shophouse + striped awning + patio cafe row
  await page.evaluate(() => {
    const api = window.__livingCity;
    const geo = api.getGeometry();
    const sh = geo.buildings.find((b) => b.defId === 'mixed_shophouse');
    const wx = (sh.gx - 32 + 1.0) * 8;
    const wz = (sh.gz - 32 + 0.5) * 8;
    api.setCameraPose({ targetX: wx + 1, targetZ: wz + 2.2, distance: 26, yaw: -0.28, pitch: 0.3 });
  });
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'tests/screenshots/com_01_street.png' });

  // Select the mixed shophouse and verify inspector drawer shows entrepreneurship & 7-day trend
  const mixedId = mixed.id;
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), mixedId);
  await page.waitForSelector('text=商铺经营与创业');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'tests/screenshots/com_02_inspector.png' });

  // Open Commercial Editor Modal, save as a Commercial Blueprint, and apply
  await page.click('button:has-text("门面与蓝图")');
  await page.waitForSelector('text=门面与露台布置');
  await page.click('button:has-text("8 座")');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'tests/screenshots/com_03_editor.png' });

  await page.click('button:has-text("保存蓝图")');
  await page.waitForTimeout(300);
  await page.click('button:has-text("应用到店铺")');
  await page.waitForTimeout(350);

  // Open Blueprint Library -> Commercial Blueprints tab
  await page.evaluate(() => window.__livingCity.saveSlot('slot_commerce_e2e'));
  await page.waitForTimeout(300);
  await page.keyboard.press('k');
  await page.waitForSelector('button:has-text("商业蓝图")');
  await page.click('button:has-text("商业蓝图")');
  await page.waitForSelector('button:has-text("摆放蓝图")');
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'tests/screenshots/com_04_blueprints.png' });

  // Verify commercial blueprint persisted in IndexedDB
  const cBps = await page.evaluate(() => window.__livingCity.listCommercialBlueprints());
  assert.ok(cBps.length >= 1, 'expected saved commercial blueprint in store');
  console.log('[commerce] saved blueprints:', cBps.map((x) => `${x.name}(${x.outdoorSeats}seats)`));

  // Verify save/load roundtrip preserves commercialDesign & seats
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_commerce_e2e'));
  await page.waitForFunction(() => (window.__livingCity.getHud()?.businessSummaries?.length ?? 0) >= 4);
  const hudAfter = await page.evaluate(() => window.__livingCity.getHud());
  const mixedAfter = hudAfter.businessSummaries.find((s) => s.id === mixedId);
  assert.ok(mixedAfter && mixedAfter.outdoorSeats === 8, `expected reloaded mixed shophouse to have 8 seats, got ${mixedAfter?.outdoorSeats}`);
  assert.ok(hudAfter.conservationDiff <= 0.02, `reloaded conservation diff too high: ${hudAfter.conservationDiff}`);

  assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `console errors: ${consoleErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `failed requests: ${failedRequests.join('; ')}`);
  console.log('[commerce] PASS! seated customers sample:', await page.evaluate(() => window.__livingCity.getSeatedCustomerCount()));
} finally {
  await browser.close();
  await server.close();
}
