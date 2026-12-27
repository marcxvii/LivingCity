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
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => Boolean(window.__livingCity?.getHud()));

  // Build sunlit street with two identical twin houses sharing one blueprint + workshop + mixed shophouse
  await page.evaluate(() => {
    const lc = window.__livingCity;
    lc.setSpeed(0);
    lc.setLightingMode('day');
    lc.placeRoadLine(8, 31, 20, 31, 'cobble');
    const baseDesign = {
      version: 1,
      widthM: 8.5,
      depthM: 7.5,
      wallHeightM: 3.0,
      roofStyle: 'gable',
      exteriorWallMat: 'stucco_cream',
      roofMat: 'terracotta',
      interiorWallMat: 'plaster_warm',
      floorMat: 'oak_wood',
      frontDoor: { id: 'front', wall: 'south', offsetM: 0, widthM: 1.0, heightM: 2.1, sillM: 0, kind: 'door' },
      windows: [
        { id: 'w1', wall: 'north', offsetM: -1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
        { id: 'w2', wall: 'north', offsetM: 1.8, widthM: 1.4, heightM: 1.2, sillM: 0.9, kind: 'window' },
        { id: 'w3', wall: 'south', offsetM: 2.2, widthM: 1.2, heightM: 1.2, sillM: 0.9, kind: 'window' },
      ],
      interiorWalls: [],
      furniture: [
        { id: 'f_bed', defId: 'bed_double', x: -2.4, z: -1.8, rotDeg: 0 },
        { id: 'f_sofa', defId: 'sofa', x: 1.6, z: 0.2, rotDeg: 0 },
      ],
      stylePreset: 'nordic',
    };
    lc.placeBuilding('house_custom', 8, 29, 0, true, 0, {
      customDesign: structuredClone(baseDesign),
      sourceBlueprintId: 'bp_e2e_twin',
      sourceBlueprintName: '晴岚阳光双卧',
    });
    lc.placeBuilding('house_custom', 12, 29, 0, true, 0, {
      customDesign: structuredClone(baseDesign),
      sourceBlueprintId: 'bp_e2e_twin',
      sourceBlueprintName: '晴岚阳光双卧',
    });
    lc.placeBuilding('work_workshop', 16, 29, 0, true, 0);
    lc.placeBuilding('mixed_shophouse', 10, 32, 0, true, 0);
    lc.placeBuilding('plaza_paver', 12, 32, 0, false);
    lc.placeBuilding('garden_bed', 14, 32, 0, false);
  });

  await page.waitForFunction(() => (window.__livingCity.getGeometry()?.buildings.length ?? 0) >= 6, { timeout: 10000 });
  const ids = await page.evaluate(() => {
    const bs = window.__livingCity.getGeometry().buildings;
    const h1 = bs.find((b) => b.defId === 'house_custom' && b.gx === 8);
    const h2 = bs.find((b) => b.defId === 'house_custom' && b.gx === 12);
    return { id1: h1.id, id2: h2.id };
  });

  // Lock decor on house 2 & mark house 1 as preserved old heritage building
  await page.evaluate(({ id1, id2 }) => {
    const lc = window.__livingCity;
    lc.setBuildingDecorLock(id2, true);
    lc.setBuildingPreserved(id1, true);
  }, ids);
  await page.waitForFunction(
    ({ id1, id2 }) => {
      const bs = window.__livingCity.getGeometry().buildings;
      const b1 = bs.find((b) => b.id === id1);
      const b2 = bs.find((b) => b.id === id2);
      return Boolean(b1?.isPreserved) && Boolean(b2?.decorLocked);
    },
    ids,
    { timeout: 8000 },
  );

  // Advance 16 game days so real families settle in, work, save money, self-decorate & build history
  await page.evaluate(() => window.__livingCity.advanceHours(24 * 16));
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 16, { timeout: 15000 });
  await page.waitForTimeout(600);

  // Pin first family & resident
  const pinInfo = await page.evaluate(() => {
    const hud = window.__livingCity.getHud();
    const fam = hud.familySummaries[0];
    if (fam) {
      window.__livingCity.togglePinFamily(fam.familyId);
      if (fam.members[0]) window.__livingCity.togglePinResident(fam.members[0].id);
    }
    return {
      day: hud.day,
      pop: hud.population,
      conservationDiff: hud.conservationDiff,
      twinPairs: hud.blueprintTwinPairs.length,
      chronicleCount: hud.cityChronicle.length,
      families: hud.familySummaries.length,
      pinnedFamilyId: fam?.familyId ?? null,
      h1: hud.twinHouseSummaries.find((h) => h.sourceBlueprintId === 'bp_e2e_twin' && h.isPreserved),
      h2: hud.twinHouseSummaries.find((h) => h.sourceBlueprintId === 'bp_e2e_twin' && h.decorLocked),
    };
  });

  console.log('[e2e_family_memory] summary:', JSON.stringify(pinInfo, null, 2));
  assert.ok(pinInfo.pop >= 4, `Expected real residents >= 4, got ${pinInfo.pop}`);
  assert.equal(pinInfo.conservationDiff, 0, `Expected exact conservation diff 0, got ${pinInfo.conservationDiff}`);
  assert.equal(pinInfo.twinPairs, 1, 'Expected 1 blueprint twin pair');
  assert.ok(pinInfo.chronicleCount >= 1, 'Expected real city chronicle entries');
  assert.equal(pinInfo.h1?.isPreserved, true, 'House 1 should be preserved');
  assert.equal(pinInfo.h2?.decorLocked, true, 'House 2 should remain decorLocked');
  assert.equal(pinInfo.h2?.residentAddedFurniture.length, 0, 'Locked House 2 must not be modified by residents');

  // Verify inspector panel for preserved House 1
  await page.evaluate(({ id1 }) => {
    window.__livingCity.selectBuilding(id1);
  }, ids);
  await page.waitForSelector('text=家庭愿望与老宅记忆');
  await page.waitForTimeout(550);
  await page.screenshot({ path: 'tests/screenshots/mem_01_inspector.png' });

  // Open Memory Album via TopHud button (J)
  await page.evaluate(() => window.__livingCity.selectBuilding(null));
  await page.click('button[title="家庭选择与城市记忆 (J)"]');
  await page.waitForSelector('h2:has-text("家庭选择与城市记忆")');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'tests/screenshots/mem_02_families.png' });

  // Switch to Twin House comparison tab
  await page.click('button:has-text("同图双宅回访")');
  await page.waitForSelector('text=发现同图双宅');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'tests/screenshots/mem_03_twins.png' });

  // Switch to City Chronicle tab
  await page.click('button:has-text("城市编年史")');
  await page.waitForTimeout(350);
  await page.screenshot({ path: 'tests/screenshots/mem_04_chronicle.png' });

  // Close modal, save slot, reload page, load slot, verify pins & preservation survived
  await page.click('div.fixed h2:has-text("家庭选择与城市记忆") >> .. >> .. >> .. >> button');
  await page.evaluate(() => window.__livingCity.saveSlot('slot_mem_e2e'));
  await page.waitForTimeout(350);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_mem_e2e'));
  await page.waitForFunction(() => window.__livingCity?.getHud()?.day >= 16, { timeout: 15000 });

  const afterReload = await page.evaluate(() => {
    const hud = window.__livingCity.getHud();
    return {
      day: hud.day,
      pinnedFamilies: hud.pinnedFamilyIds,
      pinnedResidents: hud.pinnedResidentIds,
      preservedCount: hud.twinHouseSummaries.filter((h) => h.isPreserved).length,
      lockedCount: hud.twinHouseSummaries.filter((h) => h.decorLocked).length,
      h1AddedCount: hud.twinHouseSummaries.find((h) => h.isPreserved)?.residentAddedFurniture.length ?? 0,
      conservationDiff: hud.conservationDiff,
    };
  });
  console.log('[e2e_family_memory] after reload:', JSON.stringify(afterReload));
  assert.ok(afterReload.pinnedFamilies.length >= 1, 'Pinned family should survive reload');
  assert.equal(afterReload.preservedCount, 1, 'Preserved building should survive reload');
  assert.equal(afterReload.lockedCount, 1, 'Decor lock should survive reload');
  assert.equal(afterReload.conservationDiff, 0, 'Conservation must stay exact after reload');

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

  console.log('[e2e_family_memory] PASS!');
} finally {
  await browser.close();
  await server.close();
}
