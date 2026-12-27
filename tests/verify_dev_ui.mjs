import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';

const SHOT_DIR = path.resolve('tests/screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--headless=new', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=d3d11'],
});

const consoleErrors = [];
const pageErrors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto('http://127.0.0.1:5178', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__livingCity), null, { timeout: 25000 });
  await wait(1200);

  const canvasCount = await page.evaluate(() => document.querySelectorAll('canvas').length);
  console.log('DEV CANVAS COUNT (StrictMode check):', canvasCount);
  if (canvasCount !== 1) throw new Error(`Expected exactly 1 canvas in StrictMode, got ${canvasCount}`);

  // Click real "开始建城" button
  await page.click('button:has-text("开始建城")');
  await wait(1200);
  const startHud = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER START:', { roads: startHud.roadCount, buildings: startHud.buildingCount, speed: startHud.speed });
  await page.screenshot({ path: path.join(SHOT_DIR, 'dev_01_start.png'), timeout: 15000 });

  // Switch to Road tool first (new games start directly in Residential with auto-road enabled)
  await page.click('button:has-text("交通")');
  await wait(250);
  // Move mouse to center-ish meadow and drag a road with REAL mouse events!
  await page.mouse.move(620, 440);
  await wait(250);
  await page.screenshot({ path: path.join(SHOT_DIR, 'dev_02_road_hover.png'), timeout: 15000 });

  await page.mouse.down({ button: 'left' });
  await page.mouse.move(900, 440, { steps: 10 });
  await wait(200);
  await page.mouse.up({ button: 'left' });
  await wait(600);

  const afterRoadHud = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER REAL MOUSE ROAD DRAG:', { roads: afterRoadHud.roadCount, treasury: afterRoadHud.treasury });
  if (afterRoadHud.roadCount <= startHud.roadCount) {
    throw new Error(`Road drag failed! roads stayed ${afterRoadHud.roadCount}`);
  }

  // Click real UI category "住宅" -> hover next to road -> click to place!
  await page.click('button:has-text("住宅")');
  await wait(250);
  await page.click('button:has-text("独栋住宅")');
  await wait(250);
  await page.mouse.move(760, 385);
  await wait(350);
  await page.screenshot({ path: path.join(SHOT_DIR, 'dev_03_house_preview.png'), timeout: 15000 });

  await page.mouse.click(760, 385);
  await wait(600);
  const afterHouseHud = await page.evaluate(() => window.__livingCity.getHud());
  console.log('AFTER REAL MOUSE HOUSE CLICK:', { buildings: afterHouseHud.buildingCount, treasury: afterHouseHud.treasury });
  if (afterHouseHud.buildingCount < 1) {
    throw new Error('House click failed to place a building!');
  }
  await page.screenshot({ path: path.join(SHOT_DIR, 'dev_04_house_placed.png'), timeout: 15000 });

  console.log('DEV INTERACTION VERIFY PASSED!', { consoleErrors, pageErrors });
  if (consoleErrors.length || pageErrors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
