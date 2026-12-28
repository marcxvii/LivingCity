import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const button = (name) => page.getByRole('button', { name, exact: true }).click();
  const shot = async (name) => {
    await page.waitForTimeout(850);
    await page.screenshot({ path: 'tests/screenshots/landscape_' + name + '.jpg', quality: 93 });
  };

  await page.goto(server.resolvedUrls.local[0]);

  console.log(await page.evaluate(async () => (await navigator.gpu.requestAdapter())?.info.vendor));
  for (const [id, label] of [
    ['forest', '远古秘林'],
    ['desert', '黄金沙漠与遗迹'],
    ['glacier', '极地冰川雪峰'],
    ['volcano', '熔岩火山荒'],
    ['sky', '云海浮空岛屿'],
    ['coast', '黄金海岸'],
    ['lake', '花湖草甸'],
  ]) {
    await button(label);
    await page.waitForTimeout(650);
    await shot(id);
    if (id === 'lake') break;
    await button('自由创造');
    await button('开始建城');
    await page.waitForFunction((id) => window.__livingCity.getGeometry().landscape === id, id);
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const a = window.__livingCity;
      a.setSpeed(0);
      for (const x of [22, 21, 20, 19]) a.placeBuilding('house_detached', x, 29, 3, true);
    });
    await page.waitForFunction(() => window.__livingCity.getGeometry().buildings.length === 4);
    const saved = await page.evaluate(() => window.__livingCity.getGeometry().connectedRoads);
    assert.equal(saved.length, 24);
    if (id === 'glacier') {
      await page.evaluate(() => {
        const a = window.__livingCity;
        a.setLightingMode('night');
        a.setCameraPose({ targetX: -82, targetZ: -40, distance: 72, pitch: 0.04, yaw: -1.57 });
      });
      await shot('aurora');
    }
    await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
    await page.getByText('已保存存档').waitFor();
    await page.reload();
    await page.getByText('开始建城').waitFor();
    await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
    await page.waitForFunction((id) => window.__livingCity.getGeometry().landscape === id, id);
    assert.deepEqual(await page.evaluate(() => window.__livingCity.getGeometry().connectedRoads), saved);
    assert.equal(await page.evaluate(() => window.__livingCity.getGeometry().buildings.length), 4);
    console.log(id, 'build and reload passed');
    await page.reload();
  }
  await button('自由创造');
  await button('开始建城');
  await page.waitForFunction(() => window.__livingCity.getGeometry().roads.length);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = window.__livingCity;
    a.setSpeed(0);
    a.setLightingMode('day');
    for (const x of [19, 20, 21, 22]) a.placeBuilding('house_detached', x, 29, 0, true);
    a.placeRoadLine(14, 31, 14, 34);
    a.placeRoadLine(14, 34, 18, 34);
    a.placeRoadLine(18, 34, 18, 33);
    a.setCameraPose({ targetX: -104, targetZ: 0, distance: 81, pitch: 1.33, yaw: 0 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry().buildings.length === 4);
  const roads = await page.evaluate(() => window.__livingCity.getGeometry().connectedRoads);
  for (const x of [19, 20, 21, 22]) assert.ok(roads.includes(30 * 64 + x));
  // Starter road, four frontages and the eight new cells of the manually drawn U.
  assert.equal(roads.length, 20 + 4 + 8);
  await shot('row');
  await page.evaluate(() => {
    const a = window.__livingCity;
    for (const x of [15, 16, 17, 18]) a.placeBuilding('house_detached', x, 29, 2, true);
    a.setCameraPose({ targetX: -110, targetZ: -10, distance: 82, pitch: 0.77, yaw: Math.PI });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry().buildings.length === 8);
  const filled = await page.evaluate(() => window.__livingCity.getGeometry());
  assert.equal(filled.roads.length, filled.connectedRoads.length);
  assert.equal(filled.roads.length, roads.length + 4);
  await shot('infill');
  await page.evaluate(() =>
    window.__livingCity.setCameraPose({ targetX: -53, targetZ: -44, distance: 43, pitch: 0.66, yaw: 0 }),
  );
  await shot('water');
  await shot('waterLater');
  console.log(await page.evaluate(() => window.__livingCity.getPerf()?.rendererLabel));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
