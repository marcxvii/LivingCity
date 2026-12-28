import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({
    channel: 'chrome', headless: true,
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
  });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const button = name => page.getByRole('button', { name, exact: true }).click();
  const shot = async name => {
    await page.waitForTimeout(850);
    await page.screenshot({ path: 'tests/screenshots/landscape_' + name + '.jpg', quality: 93 });
  };
  const walk = () => page.evaluate(() => window.__livingCity.getWalkState());
  await page.goto(server.resolvedUrls.local[0]);
  await button('花湖草甸');
  await shot('lake');
  const choices = page.getByRole('group', { name: '选择地貌' });
  assert.equal(await choices.getByRole('button').count(), 8);
  assert.equal(await choices.getByText('群峰山潭').count(), 0);
  await button('自由创造');
  await button('开始建城');
  await page.waitForFunction(() => window.__livingCity.getGeometry().landscape === 'lake');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const a = window.__livingCity;
    a.setLightingMode('day');
    a.setSpeed(0);
    a.placeBuilding('house_custom', 17, 28, 0, true);
    a.placeBuilding('shop_cafe', 15, 32, 0, true);
    a.placeRoadLine(18, 31, 18, 34);
    a.placeRoadLine(18, 34, 25, 34);
    a.placeBuilding('house_detached', 25, 28, 0, true);
    a.setCameraPose({ targetX: -87, targetZ: 0, distance: 112, pitch: 0.86, yaw: -1.57 });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry().buildings.length === 3);
  const roads = await page.evaluate(() => window.__livingCity.getGeometry().connectedRoads);
  for (let x = 20; x <= 25; x++) assert.ok(roads.includes(31 * 64 + x));
  await shot('avenue');
  for (const [name, file] of [['薄雾', 'mist'], ['阵雨', 'rain'], ['晴天', 'clear']]) {
    await page.getByTitle('设置与鸣谢').click();
    await button(name);
    await page.keyboard.press('Escape');
    await shot(file);
  }
  for (const index of [0, 1, 0]) {
    await page.evaluate(n => {
      const a = window.__livingCity;
      a.selectBuilding(a.getGeometry().buildings[n].id);
    }, index);
    await page.getByText(index ? '去咖啡馆门口' : '从街边走进这个家').click();
    await page.waitForFunction(() => window.__livingCity.getWalkState().staticColliderCount > 0);
    await page.waitForTimeout(400);
    const before = await walk();
    assert.equal(before.viewMode, 'first_person_city');
    await page.mouse.move(600, 450);
    await page.mouse.move(750, 450, { steps: 6 });
    assert.ok(Math.abs((await walk()).yaw - before.yaw) > 0.3);
    await page.keyboard.down('Space');
    await page.waitForFunction(y => window.__livingCity.getWalkState().eyeY > y + 0.35, before.eyeY);
    await page.keyboard.up('Space');
    await page.mouse.click(750, 450);
    await page.waitForFunction(() => !!document.pointerLockElement);
    await page.keyboard.press('Alt');
    await page.waitForFunction(() => !document.pointerLockElement);
    if (index) await page.keyboard.press('Escape');
    else await button('回到俯视建设');
    const after = await walk();
    assert.equal(after.viewMode, 'city');
    assert.ok(after.eyeY > 20);
    assert.equal(await page.evaluate(() => window.__livingCity.getHud().speed), 0);
  }
  await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
  await page.getByText('已保存存档').waitFor();
  await page.reload();
  await page.getByText('开始建城').waitFor();
  await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
  await page.waitForFunction(() => window.__livingCity.getGeometry().landscape === 'lake');
  assert.deepEqual(await page.evaluate(() => window.__livingCity.getGeometry().connectedRoads), roads);
  assert.deepEqual(errors, []);
  console.log('PASS: landscapes, weather, avenue, walk, jump, pointer lock, exit, reload',
    await page.evaluate(() => window.__livingCity.getPerf()?.rendererLabel));
} finally {
  await browser?.close();
  await server.close();
}
