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
  await page.waitForTimeout(800);



  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');


  const hud = () => page.evaluate(() => window.__livingCity.getHud());
  const select = async id => {
    await page.evaluate(id => window.__livingCity.selectBuilding(id), id);
    await page.waitForFunction(id => window.__livingCity.getHud().selectedBuilding?.id === id, id);
  };
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('night');
    api.placeRoadLine(18,31,34,31);
    api.placeBuilding('apartment_small',22,32,0,true);
    api.placeBuilding('work_workshop',26,32,0,true);
    api.setCameraPose({ targetX:-72, targetZ:12, distance:41, yaw:0, pitch:0.37 });
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 2);
  await select(1);
  await page.waitForTimeout(1700);
  const capture = async name => {
    await page.waitForTimeout(500);
    const people = (await hud()).selectedBuildingPeople;
    console.log(name, people.map(r => [r.name, r.activity]));
    const shot = await page.screenshot({path:'tests/screenshots/windows-'+name+'.png'});
    // Sample the upper half of each pane, above the balcony rails at this fixed pose.
    const lights = await page.evaluate(async png => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d');
      ctx.drawImage(img, 0, 0);
      return [323, 252, 181, 110].flatMap(y => [618, 720, 822].map(x => {
        const rgba = ctx.getImageData(x - 10, y - 5, 20, 10).data;
        let warm = 0;
        for (let i = 0; i < rgba.length; i += 4) {
          if (rgba[i] > 150 && rgba[i] > rgba[i + 2] + 45) warm++;
        }
        return warm > 70;
      }));
    }, shot.toString('base64'));
    const expected = Array.from({length:12}, (_, i) => people[i]?.activity === 'home_rest');
    assert.deepEqual(lights, expected, name);
    return lights.filter(Boolean).length;
  };
  assert.equal(await capture('empty'),0);
  const advance = async hours => {
    const before = await hud();
    await page.evaluate(n => window.__livingCity.advanceHours(n), hours);
    await page.waitForFunction(h => window.__livingCity.getHud().hour !== h, before.hour);
  };
  await advance(60);
  const resting = await capture('evening');
  await advance(14);
  const working = await capture('work');
  console.log(await page.evaluate(() => window.__livingCity.getPerf()));
  await page.getByText('全部建筑解锁', {exact:true}).first().click();
  await page.getByText(/从第三级起/).waitFor();
  await capture('reputation');
  assert.ok(resting > working);

  // Dedicated youth hostel at night: rooms light up for resting travelers.
  await page.getByRole('button',{name:'关闭发展里程碑'}).click();
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.placeBuilding('lodging_hostel',19,32,0,true);
    api.placeBuilding('park_small',29,32,0,true);
    api.focusOnWorld(-96, 4, 58);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 4);
  let hostelResting = [];
  for (let i = 0; i < 8; i += 1) {
    const h = await hud();
    hostelResting = h.travelers.filter(t => t.lodgingId === 3 && t.stage === 'resting');
    if (hostelResting.length >= 2) break;
    await advance(6);
  }
  console.log('hostel resting', hostelResting.map(t => [t.name, t.stage, t.satisfaction]));
  assert.ok(hostelResting.length >= 2);
  await page.waitForTimeout(1200);
  await page.screenshot({path:'tests/screenshots/windows-lodging.png'});
  assert.deepEqual([...consoleErrors,...pageErrors,...failedRequests],[]);
} finally {
  await browser.close();
  await server.close();
}
