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

try {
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

  await page.goto(server.resolvedUrls.local[0]);
  await page.getByText('自由创造', { exact: true }).first().click();
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.speed === 1);
  await page.evaluate(async () => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    const { createDefaultCustomHouseDesign } = await import('/src/house/housePresets.ts');
    const d = createDefaultCustomHouseDesign();
    d.interiorWalls = [];
    d.furniture = [
      { id: 'arm', defId: 'chair', x: 2.35, z: 1.9, rotDeg: 0 },
      { id: 'light', defId: 'floor_lamp', x: -3.4, z: 2.6, rotDeg: 0 },
      { id: 'couch', defId: 'sofa', x: -2, z: -1.8, rotDeg: 0 },
      { id: 'bed', defId: 'bed_single', x: 3, z: -1.8, rotDeg: 0 },
    ];
    api.placeBuilding('house_custom', 21, 29, 0, true, 0, { customDesign: d });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1);
  const enter = () => page.evaluate(() => window.__livingCity.enterFirstPersonAtHouse(1, 'inside'));
  const state = () => page.evaluate(() => window.__livingCity.getWalkState());
  async function pose(x, z, yaw, action) {
    await page.evaluate(
      async ([x, z, yaw]) => {
        const api = window.__livingCity;
        const { getHouseDoorInfo } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
        const d = getHouseDoorInfo(api.getGeometry().buildings[0]);
        api.setFirstPersonPose(x + d.centerX, z + d.centerZ, yaw, 0);
      },
      [x, z, yaw],
    );
    await page.waitForTimeout(350);
    console.log(action, (await state()).prompt);
    await page.getByRole('button', { name: action + ' (E)' }).waitFor({ timeout: 4000 });
  }
  const act = async (name) => {
    await page.keyboard.press('e');
    await page.getByRole('button', { name: name + ' (E)' }).waitFor({ timeout: 5000 });
  };
  await enter();
  await pose(1.55, 2.95, Math.PI, '开窗');
  await act('关窗');
  assert.ok((await state()).prompt.hearsOutside);
  await mkdir('tests/screenshots', { recursive: true });
  await page.screenshot({ path: 'tests/screenshots/home_open.png' });
  await act('开窗');
  await act('关窗');
  await pose(-2.55, 2.55, Math.PI / 2, '关灯');
  await act('开灯');
  await page.evaluate(() => window.__livingCity.setLightingMode('night'));
  assert.equal((await state()).totalInteriorLights, 0);
  await act('关灯');
  assert.equal((await state()).totalInteriorLights, 3);
  await act('开灯');
  await page.evaluate(() => window.__livingCity.setLightingMode('day'));
  await pose(1.4, 1.9, -Math.PI / 2, '坐到扶手椅上');
  const standing = await state();
  await page.getByRole('button', { name: '坐到扶手椅上 (E)' }).click();
  await page.waitForFunction(() => window.__livingCity.getWalkState().home?.player?.kind === 'chair');
  await page.keyboard.down('w');
  await page.waitForTimeout(450);
  await page.keyboard.up('w');
  const seated = await state();
  assert.ok(seated.eyeY < standing.eyeY - 0.4);
  assert.ok(Math.abs(standing.pos.z - seated.pos.z) < 0.05);
  await page.screenshot({ path: 'tests/screenshots/home_seated.png' });
  await act('坐到扶手椅上');
  await pose(-2, -0.8, 0, '坐到沙发上');
  await act('起身');
  await page.evaluate(() => window.__livingCity.saveSlot('home-actions'));
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  assert.equal((await state()).home, null);
  await page.reload();
  await page.waitForFunction(() => !!window.__livingCity?.getHud());
  await page.evaluate(() => window.__livingCity.loadSlot('home-actions'));
  await page.waitForFunction(() => window.__livingCity.getGeometry()?.buildings?.length === 1);
  await enter();
  await page.waitForFunction(() => !!window.__livingCity.getWalkState().home);
  const restored = await state();
  assert.equal(restored.home.player, undefined);
  assert.equal(restored.home.openWindows.length, 1);
  assert.equal(restored.home.lightsOn, false);
  await page.evaluate(() => {
    const api = window.__livingCity;
    api.advanceHours(1.2);
    api.setSpeed(1);
  });
  await page.waitForFunction(() => window.__livingCity.getWalkState().home?.people.some((p) => p.walking), null, {
    timeout: 8000,
  });
  await page.waitForFunction(() => window.__livingCity.getWalkState().home?.people.some((p) => p.seated), null, {
    timeout: 14000,
  });
  const occupied = await state();
  console.log('occupied', occupied.home);
  assert.equal(occupied.indoorResidentCount, occupied.home.people.length);
  await page.screenshot({ path: 'tests/screenshots/home_resident.png' });
  await page.evaluate(() => window.__livingCity.setSpeed(20));
  await page.waitForTimeout(1100);
  await page.evaluate(() => window.__livingCity.setSpeed(0));
  const fast = await state();
  assert.equal(new Set(fast.home.people.map((p) => p.id)).size, fast.home.people.length);
  assert.equal(fast.totalInteriorLights, 0);
  await page.evaluate(async () => {
    const api = window.__livingCity;
    api.returnToCityMode();
    const { createDefaultCustomHouseDesign, makeHouseItemId } = await import('/src/house/housePresets.ts');
    const { createDefaultUpperFloorBundle } = await import('/src/house/houseLevels.ts');
    const d = createDefaultCustomHouseDesign();
    Object.assign(d, createDefaultUpperFloorBundle(d, makeHouseItemId));
    const w = d.upperFloor.windows[0];
    d.upperFloor.furniture = [{ id: 'up', defId: 'chair', x: w.localX, z: w.localZ + 2, rotDeg: 180 }];
    api.placeBuilding('house_custom', 26, 29, 0, true, 0, { customDesign: d });
  });
  await page.waitForFunction(() => window.__livingCity.getGeometry().buildings.length === 2, null, {
    timeout: 5000,
  });
  await page.evaluate(async () => {
    const api = window.__livingCity;
    const { getHouseDoorInfo } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
    const b = api.getGeometry().buildings[1],
      d = b.customDesign,
      door = getHouseDoorInfo(b);
    await api.enterFirstPersonAtHouse(b.id, 'inside');
    const w = d.upperFloor.windows[0];
    api.setFirstPersonPose(door.centerX + w.localX, door.centerZ + w.localZ + 0.78, 0, 0, d.wallHeightM + 0.4);
  });
  await page.getByRole('button', { name: '开窗 (E)' }).waitFor({ timeout: 5000 });
  await act('关窗');
  assert.match((await state()).home.openWindows[0], /^2:/);
  await page.keyboard.down('s');
  await page.waitForTimeout(330);
  await page.keyboard.up('s');
  console.log('upper', await state());
  await act('起身');
  assert.equal((await state()).home.player.level, 2);
  await page.waitForTimeout(300);
  assert.ok((await state()).eyeY > 4);
  await page.screenshot({ path: 'tests/screenshots/home_upstairs.png' });
  await act('坐到扶手椅上');
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(consoleErrors, []);
  console.log('home actions passed', restored.home, await page.evaluate(() => window.__livingCity.getPerf()));
} finally {
  await browser.close();
  await server.close();
}
