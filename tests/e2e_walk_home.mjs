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
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.speed === 1);

  // Build a custom house with a rotated facing, French cottage style, and a nearby coffee shop & park
  const setup = await page.evaluate(async () => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    api.placeRoadLine(19, 31, 34, 31);
    const { createDefaultCustomHouseDesign, applyStylePreset } = await import('/src/house/housePresets.ts');
    const design = applyStylePreset(createDefaultCustomHouseDesign(), 'french_cottage');
    // Put a bright distinct sofa color override so we can clearly recognize our edited living room inside!
    const sofa = design.furniture.find((f) => f.defId === 'sofa');
    if (sofa) sofa.colorOverride = '#d96b52';
    design.roofStyle = 'hip';
    api.placeBuilding('house_custom', 21, 29, 0, true, 0, {
      customDesign: design,
      sourceBlueprintName: '晴岚河畔小屋',
    });
    api.placeBuilding('shop_cafe', 25, 32, 0, true);
    api.placeBuilding('house_detached', 25, 29, 0, true);
    api.placeBuilding('house_detached', 21, 27, 0, true);
    api.advanceHours(1.2);
    await new Promise((r) => setTimeout(r, 350));
    const hud = api.getHud();
    const geo = api.getGeometry();
    const house = geo.buildings.find((b) => b.defId === 'house_custom');
    return { houseId: house.id, pop: hud.population, occupants: house.residentIds.length };
  });
  console.log('Setup:', setup);
  assert.ok(setup.houseId, 'Custom house must exist');

  // Verify InspectorDrawer shows the "从街边走进这个家" button and click it!
  await page.evaluate((id) => window.__livingCity.selectBuilding(id), setup.houseId);
  await page.waitForSelector('button:has-text("从街边走进这个家")');
  await page.click('button:has-text("从街边走进这个家")');
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city');
  await page.waitForTimeout(550);

  // Move slightly closer to the porch first so the street shot shows the welcoming open doorway & neighbor context!
  await page.waitForTimeout(550);

  // Screenshot 1: Standing on the street facing our custom home
  const streetState = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Street state:', streetState);
  assert.equal(streetState.insideHouseId, null, 'Should start outside on the street');
  await mkdir('tests/screenshots', { recursive: true });
  await page.screenshot({ path: 'tests/screenshots/walk_home_street.png' });

  // Physically walk forward (W key) straight up the porch and THROUGH the front doorway!
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    (hid) => window.__livingCity.getWalkState().insideHouseId === hid,
    setup.houseId,
    { timeout: 8000 },
  );
  await page.waitForTimeout(280);
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(550);

  const insideState = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('Walked inside state:', insideState);
  assert.equal(insideState.insideHouseId, setup.houseId, 'Must have physically walked inside');
  assert.ok(insideState.activeDoorOpen > 0.7, 'Door should be swung open');
  assert.equal(insideState.totalInteriorLights, 3, 'Lazy interior warm lights must mount when inside');
  assert.ok(insideState.pos.y > 1.68, 'Player should stand on raised interior floor slab');

  // Verify interior HUD prompt shows "走出...到街道 (E)"
  await page.waitForSelector('button:has-text("走出")');

  // Aim toward the custom coral sofa & north window overlooking the city neighborhood
  const windowShotPose = await page.evaluate(async (hid) => {
    const api = window.__livingCity;
    const { getHouseDoorInfo, houseLocalToWorld } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
    const b = api.getGeometry().buildings.find((x) => x.id === hid);
    const door = getHouseDoorInfo(b);
    // Stand in the living room beside the coral sofa looking out the west/north windows toward the street & neighbor!
    const stand = houseLocalToWorld(-1.1, 1.35, door.centerX, door.centerZ, door.yawRad);
    const look = houseLocalToWorld(-2.4, -3.5, door.centerX, door.centerZ, door.yawRad);
    const yaw = Math.atan2(-(look.x - stand.x), -(look.z - stand.z));
    api.setFirstPersonPose(stand.x, stand.z, yaw, -0.04);
    await new Promise((r) => setTimeout(r, 450));
    return api.getWalkState();
  }, setup.houseId);
  console.log('Interior window view state:', windowShotPose);
  await page.screenshot({ path: 'tests/screenshots/walk_home_interior_window.png' });

  // Collision check: walk hard toward the west exterior wall — must NOT escape outside!
  await page.evaluate(async (hid) => {
    const api = window.__livingCity;
    const { getHouseDoorInfo, houseLocalToWorld } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
    const b = api.getGeometry().buildings.find((x) => x.id === hid);
    const door = getHouseDoorInfo(b);
    const p = houseLocalToWorld(-2.6, 0.2, door.centerX, door.centerZ, door.yawRad);
    api.setFirstPersonPose(p.x, p.z, Math.PI * 0.5, 0); // facing straight -X (west wall)
  }, setup.houseId);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyW');
  const wallBlocked = await page.evaluate(() => window.__livingCity.getWalkState());
  console.log('After pushing west wall:', wallBlocked.insideHouseId, wallBlocked.pos);
  assert.equal(wallBlocked.insideHouseId, setup.houseId, 'Solid exterior wall must prevent clipping outside');

  // Repeated enter/exit via E key x3 and check lights dispose cleanly on exit to city!
  for (let i = 0; i < 3; i++) {
    await page.evaluate((hid) => window.__livingCity.toggleWalkHouse(), setup.houseId);
    await page.waitForTimeout(160);
    const outSt = await page.evaluate(() => window.__livingCity.getWalkState());
    assert.equal(outSt.insideHouseId, null, `Cycle ${i}: should exit to porch`);
    await page.evaluate(() => window.__livingCity.toggleWalkHouse());
    await page.waitForTimeout(160);
    const inSt = await page.evaluate(() => window.__livingCity.getWalkState());
    assert.equal(inSt.insideHouseId, setup.houseId, `Cycle ${i}: should re-enter home`);
  }

  // Exit to city view -> verify interior lights disposed (0 leak!)
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await page.waitForTimeout(250);
  const cityState = await page.evaluate(() => window.__livingCity.getWalkState());
  assert.equal(cityState.totalInteriorLights, 0, 'Interior lights must be disposed on returning to city view');

  // Move the house to a new rotated plot & verify walk-in still matches!
  await page.evaluate((hid) => {
    const api = window.__livingCity;
    api.moveBuilding(hid, 28, 28, 0, true, 25);
  }, setup.houseId);
  await page.waitForTimeout(400);
  await page.evaluate((hid) => window.__livingCity.saveSlot('slot_walk_test'), setup.houseId);
  await page.waitForTimeout(450);

  // Reload page completely & load the saved slot!
  await page.reload();
  await page.waitForFunction(() => Boolean(window.__livingCity));
  await page.evaluate(() => window.__livingCity.loadSlot('slot_walk_test'));
  await page.waitForFunction(() => {
    const geo = window.__livingCity.getGeometry();
    return geo?.buildings?.some((b) => b.defId === 'house_custom' && Math.round(b.yawDeg ?? 0) === 25);
  });
  await page.waitForTimeout(450);

  // Re-enter the moved & reloaded home directly inside and verify living room + window view!
  const reloadedState = await page.evaluate(async () => {
    const api = window.__livingCity;
    const house = api.getGeometry().buildings.find((b) => b.defId === 'house_custom');
    await api.enterFirstPersonAtHouse(house.id, 'inside');
    await new Promise((r) => setTimeout(r, 450));
    const { getHouseDoorInfo, houseLocalToWorld } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
    const door = getHouseDoorInfo(house);
    const stand = houseLocalToWorld(-0.9, 1.5, door.centerX, door.centerZ, door.yawRad);
    const look = houseLocalToWorld(-2.4, -3.5, door.centerX, door.centerZ, door.yawRad);
    const yaw = Math.atan2(-(look.x - stand.x), -(look.z - stand.z));
    api.setFirstPersonPose(stand.x, stand.z, yaw, -0.04);
    await new Promise((r) => setTimeout(r, 600));
    return { houseId: house.id, yawDeg: house.yawDeg, walk: api.getWalkState(), perf: api.getPerf() };
  });
  console.log('Reloaded moved house state:', reloadedState);
  assert.equal(reloadedState.walk.insideHouseId, reloadedState.houseId);
  assert.equal(reloadedState.walk.totalInteriorLights, 3);
  await page.screenshot({ path: 'tests/screenshots/walk_home_reloaded.png' });

  // Cleanly return to city mode & double-check zero leaked lights
  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await page.waitForTimeout(200);
  const finalState = await page.evaluate(() => window.__livingCity.getWalkState());
  assert.equal(finalState.totalInteriorLights, 0, 'Final interior lights count must be 0');
  assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Unexpected console errors: ${consoleErrors.join('; ')}`);

  console.log('e2e_walk_home PASSED!', reloadedState.perf);
} finally {
  await browser.close();
  await server.close();
}
