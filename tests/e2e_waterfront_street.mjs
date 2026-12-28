import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = await createServer({ server: { port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({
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

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cellKey = (gx, gz) => gz * 64 + gx;

async function holdKey(page, key, ms) {
  await page.keyboard.down(key);
  await wait(ms);
  await page.keyboard.up(key);
  await wait(250);
}

async function sampleRaf(page, frames = 40) {
  return page.evaluate(
    (count) =>
      new Promise((resolve) => {
        const intervals = [];
        let last = performance.now();
        let n = 0;
        const tick = (t) => {
          intervals.push(t - last);
          last = t;
          n++;
          if (n >= count) {
            const sorted = [...intervals].sort((a, b) => a - b);
            const median = sorted[Math.floor(sorted.length * 0.5)];
            const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
            resolve({
              frames: count,
              medianMs: Math.round(median * 100) / 100,
              p99Ms: Math.round(p99 * 100) / 100,
              maxMs: Math.round(sorted[sorted.length - 1] * 100) / 100,
            });
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
    frames,
  );
}

try {
  await mkdir('tests/screenshots', { recursive: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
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

  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("开始建城")');
  await page.click('button:has-text("自由创造")');
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity?.getHud()?.gameMode === 'creative');
  await wait(700);

  // Build the 02-17 waterfront street from ONE shared house blueprint with three distinct appearances.
  const setup = await page.evaluate(async () => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    const { createDefaultCustomHouseDesign } = await import('/src/house/housePresets.ts');

    // --- Roads: commercial promenade + shared residential branch + connector ---
    api.placeRoadLine(19, 31, 44, 31, 'auto');
    api.placeRoadLine(29, 29, 39, 29, 'avenue');
    api.placeRoadCells([{ x: 32, z: 30 }], 'avenue');
    const pedCells = [];
    for (let x = 34; x <= 41; x++) pedCells.push({ x, z: 31 });
    api.setRoadStyleCells(pedCells, 'pedestrian');
    api.toggleRoadLock(32, 30); // locked shared connector segment

    // --- Landscape: paved plaza, garden beds, courtyard hedge, waterfront decks ---
    for (const gx of [34, 35, 36, 37, 38]) api.placeBuilding('plaza_paver', gx, 32, 0, false);
    api.placeBuilding('plaza_paver', 29, 30, 0, false);
    api.placeBuilding('plaza_paver', 30, 30, 0, false);
    api.placeBuilding('garden_bed', 33, 32, 0, false);
    api.placeBuilding('garden_bed', 39, 32, 0, false);
    api.placeBuilding('garden_bed', 28, 30, 0, false);
    api.placeBuilding('courtyard_hedge', 28, 29, 0, false);
    api.placeBuilding('waterfront_deck', 45, 31, 0, false);
    api.placeBuilding('waterfront_deck', 45, 30, 0, false);
    api.placeBuilding('waterfront_deck', 44, 33, 0, false);
    api.placeBuilding('waterfront_deck', 44, 34, 0, false);

    // --- Shared blueprint base + first house (gable / awning / cream / terracotta / meadow) ---
    const base = createDefaultCustomHouseDesign();
    const designA = {
      ...structuredClone(base),
      roofStyle: 'gable',
      porchStyle: 'awning',
      exteriorWallMat: 'stucco_cream',
      roofMat: 'terracotta',
      yardStyle: 'meadow',
    };
    api.placeBuilding('house_custom', 29, 27, 0, true, 0, {
      customDesign: designA,
      sourceBlueprintName: '02-17 滨水街样板',
    });
    await new Promise((r) => setTimeout(r, 350));
    const initial = api.getGeometry();
    const houseA = initial.buildings.find((b) => b.defId === 'house_custom' && b.gx === 29 && b.gz === 27);
    const bp = await api.saveBlueprintFromBuilding(houseA.id, '02-17 滨水街样板');
    const baseFromBp = structuredClone(bp.design);

    // House B (hip / gabled / sage / slate_blue / hedge_garden)
    const designB = {
      ...structuredClone(baseFromBp),
      roofStyle: 'hip',
      porchStyle: 'gabled',
      exteriorWallMat: 'stucco_sage',
      roofMat: 'slate_blue',
      yardStyle: 'hedge_garden',
    };
    api.placeBuilding('house_custom', 31, 27, 0, true, 0, {
      customDesign: designB,
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    });

    // House C (mansard / stoop / brick_warm / cedar_brown / courtyard_stone)
    const designC = {
      ...structuredClone(baseFromBp),
      roofStyle: 'mansard',
      porchStyle: 'stoop',
      exteriorWallMat: 'brick_warm',
      roofMat: 'cedar_brown',
      yardStyle: 'courtyard_stone',
    };
    api.placeBuilding('house_custom', 33, 27, 0, true, 0, {
      customDesign: designC,
      sourceBlueprintId: bp.id,
      sourceBlueprintName: bp.name,
    });

    // --- Street-facing shops: cafe / bookstore / restaurant ---
    api.placeBuilding('shop_cafe', 35, 30, 0, false);
    api.placeBuilding('shop_bookstore', 37, 30, 0, false);
    api.placeBuilding('shop_restaurant', 38, 30, 0, false);

    api.advanceHours(24 * 2);
    await new Promise((r) => setTimeout(r, 500));

    const geo = api.getGeometry();
    return {
      blueprintId: bp.id,
      blueprintName: bp.name,
      geo: {
        roads: geo.roads,
        connectedRoads: geo.connectedRoads,
        lockedRoads: geo.lockedRoads,
        roadSources: geo.roadSources,
        roadStyles: geo.roadStyles,
        buildings: geo.buildings.map((b) => ({
          id: b.id,
          defId: b.defId,
          gx: b.gx,
          gz: b.gz,
          roadConnected: b.roadConnected,
          customDesign: b.customDesign
            ? {
                roofStyle: b.customDesign.roofStyle,
                porchStyle: b.customDesign.porchStyle,
                yardStyle: b.customDesign.yardStyle,
                exteriorWallMat: b.customDesign.exteriorWallMat,
                roofMat: b.customDesign.roofMat,
              }
            : undefined,
        })),
      },
    };
  });

  await page.waitForFunction(() => (window.__livingCity?.getGeometry()?.buildings?.length ?? 0) >= 21, null, {
    timeout: 10000,
  });
  await wait(600);

  const initialGeo = await page.evaluate(() => window.__livingCity.getGeometry());
  const initialHouses = initialGeo.buildings.filter((b) => b.defId === 'house_custom');
  assert.equal(initialHouses.length, 3, `Expected 3 custom houses, got ${initialHouses.length}`);
  const expectDesigns = {
    29: { roofStyle: 'gable', porchStyle: 'awning', yardStyle: 'meadow', exteriorWallMat: 'stucco_cream', roofMat: 'terracotta' },
    31: { roofStyle: 'hip', porchStyle: 'gabled', yardStyle: 'hedge_garden', exteriorWallMat: 'stucco_sage', roofMat: 'slate_blue' },
    33: { roofStyle: 'mansard', porchStyle: 'stoop', yardStyle: 'courtyard_stone', exteriorWallMat: 'brick_warm', roofMat: 'cedar_brown' },
  };
  for (const h of initialHouses) {
    const exp = expectDesigns[h.gx];
    assert.ok(exp, `Unexpected house gx=${h.gx}`);
    for (const [k, v] of Object.entries(exp)) {
      assert.equal(h.customDesign?.[k], v, `House at gx=${h.gx} ${k} mismatch`);
    }
    assert.equal(h.roadConnected, true, `House at gx=${h.gx} must be connected by auto road`);
  }
  const shops0 = initialGeo.buildings.filter((b) => ['shop_cafe', 'shop_bookstore', 'shop_restaurant'].includes(b.defId));
  assert.equal(shops0.length, 3, 'Expected cafe, bookstore and restaurant');
  for (const s of shops0) assert.equal(s.roadConnected, true, `${s.defId} must be road connected`);

  // Auto road connectivity: every placed road cell is connected to the outside network
  assert.equal(initialGeo.connectedRoads.length, initialGeo.roads.length, 'Every road cell must stay connected');
  // Shared lock preserved
  const lockKey = cellKey(32, 30);
  assert.ok(initialGeo.lockedRoads.includes(lockKey), 'Locked connector road must be stored');
  assert.ok(initialGeo.roads.includes(lockKey), 'Locked connector road must exist');
  // Natural pedestrian <-> boardwalk junction (no black asphalt patch!)
  const junctionStyles = await page.evaluate(async () => {
    const api = window.__livingCity;
    const g = api.getGeometry();
    const { resolveEffectiveRoadStyle } = await import('/src/world/roadStyles.ts');
    const { cellKey: keyOf } = await import('/src/world/roadNetwork.ts');
    const roadSet = new Set(g.roads);
    const resolve = (gx, gz) =>
      resolveEffectiveRoadStyle(keyOf(gx, gz), roadSet, g.roadSources, g.roadStyles, g.buildings);
    return { c36: resolve(36, 31), c42: resolve(42, 31), c43: resolve(43, 31), c44: resolve(44, 31) };
  });
  assert.equal(junctionStyles.c36, 'pedestrian');
  assert.equal(junctionStyles.c44, 'boardwalk');
  for (const st of [junctionStyles.c42, junctionStyles.c43]) {
    assert.notEqual(st, 'modern', 'Blank connector cell must not degrade to modern asphalt');
    assert.ok(['pedestrian', 'boardwalk', 'cobble', 'park_path'].includes(st), `Unexpected junction style ${st}`);
  }
  const hedgeBefore = initialGeo.buildings.find((b) => b.defId === 'courtyard_hedge');
  const gardenBefore = initialGeo.buildings.find((b) => b.defId === 'garden_bed' && b.gx === 28 && b.gz === 30);
  assert.ok(hedgeBefore && hedgeBefore.gx === 28 && hedgeBefore.gz === 29, 'Courtyard hedge must be in place');
  assert.ok(gardenBefore, 'Garden bed must be in place');
  const hud0 = await page.evaluate(() => window.__livingCity.getHud());
  assert.equal(hud0.conservationDiff, 0, 'Ledger conservation must stay $0.00');

  // Dismiss active build tool & grid overlay so hero screenshots match normal browsing view
  await page.evaluate(async () => {
    const { useGameStore } = await import('/src/game/useGameStore.ts');
    useGameStore.getState().setTool({ kind: 'select' });
  });
  await page.keyboard.press('Escape');
  await wait(250);

  // ---------------- Screenshots ----------------
  // wf_01 aerial overview
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: 44, targetZ: -14, distance: 152, yaw: 0.58, pitch: 0.72 });
  });
  await wait(700);
  await page.screenshot({ path: 'tests/screenshots/wf_01_aerial.png' });

  // wf_02 street-level view of the three houses + connected promenade
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: -2, targetZ: -24, distance: 44, yaw: 1.08, pitch: 0.25 });
  });
  await wait(700);
  await page.screenshot({ path: 'tests/screenshots/wf_02_street.png' });

  // Stable RAF frame-time sampling at the street camera pose
  const rafStats = await sampleRaf(page, 40);
  const perfSnapshot = await page.evaluate(() => window.__livingCity.getPerf());
  assert.ok(perfSnapshot.rendererLabel?.includes('WebGPU'), `Expected WebGPU renderer, got ${perfSnapshot.rendererLabel}`);
  assert.ok(!/swiftshader/i.test(perfSnapshot.rendererLabel || ''), `SwiftShader is forbidden: ${perfSnapshot.rendererLabel}`);

  // wf_03 waterfront close-up: deck piles, railings, lamps, planters/benches and far bank
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: 102, targetZ: 0, distance: 38, yaw: -0.92, pitch: 0.3 });
  });
  await wait(700);
  await page.screenshot({ path: 'tests/screenshots/wf_03_waterfront.png' });

  // ---------------- First-person walking checks ----------------
  await page.evaluate(async () => {
    const api = window.__livingCity;
    await api.enterFirstPersonCity();
  });
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'first_person_city', null, { timeout: 15000 });
  await wait(500);

  // Walk from road onto plaza_paver (35,32): cell center world (28, 4), top surface = 0.14m
  await page.evaluate(() => {
    window.__livingCity.setFirstPersonPose(28, -2, Math.PI, 0, 0);
  });
  await wait(400);
  const plazaStart = await page.evaluate(() => window.__livingCity.getWalkState());
  await holdKey(page, 'KeyW', 1450);
  const plazaEnd = await page.evaluate(() => window.__livingCity.getWalkState());
  const plazaEye = plazaEnd.pos.y;
  assert.ok(plazaEnd.pos.z > 0.8, `Expected to step onto plaza cell, z=${plazaEnd.pos.z.toFixed(2)}`);
  assert.ok(
    Math.abs(plazaEye - (0.14 + 1.62)) < 0.08,
    `Player eye should rest on 0.14m pavers (expected ~1.76, got ${plazaEye.toFixed(3)}; start ${plazaStart.pos.y.toFixed(3)})`,
  );

  // Walk from boardwalk road (44,31) onto waterfront_deck (45,31): top surface = 0.22m
  await page.evaluate(() => {
    window.__livingCity.setFirstPersonPose(99.5, -5.5, -Math.PI / 2, 0, 0);
  });
  await wait(400);
  const deckStart = await page.evaluate(() => window.__livingCity.getWalkState());
  await holdKey(page, 'KeyW', 1450);
  const deckEnd = await page.evaluate(() => window.__livingCity.getWalkState());
  const deckEye = deckEnd.pos.y;
  assert.ok(deckEnd.pos.x > 104.6, `Expected to walk onto deck, x=${deckEnd.pos.x.toFixed(2)}`);
  assert.ok(
    Math.abs(deckEye - (0.22 + 1.62)) < 0.08,
    `Player eye should rest on 0.22m timber deck (expected ~1.84, got ${deckEye.toFixed(3)}; start ${deckStart.pos.y.toFixed(3)})`,
  );

  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(400);

  // ---------------- wf_04 interior window view ----------------
  const houseCId = initialHouses.find((h) => h.gx === 33).id;
  await page.evaluate(async (id) => {
    await window.__livingCity.enterFirstPersonAtHouse(id, 'inside');
  }, houseCId);
  await page.waitForFunction((id) => {
    const s = window.__livingCity.getWalkState();
    return s?.viewMode === 'first_person_city' && s?.insideHouseId === id;
  }, houseCId, { timeout: 15000 });
  await wait(500);
  const windowPose = await page.evaluate(async (id) => {
    const api = window.__livingCity;
    const { getHouseDoorInfo, houseLocalToWorld } = await import('/src/features/firstPerson/houseWalkGeometry.ts');
    const b = api.getGeometry().buildings.find((x) => x.id === id);
    const door = getHouseDoorInfo(b);
    // Stand centered inside the living area looking cleanly out the south window toward the street & shops
    const stand = houseLocalToWorld(2.25, 1.35, door.centerX, door.centerZ, door.yawRad);
    const look = houseLocalToWorld(2.6, 18.0, door.centerX, door.centerZ, door.yawRad);
    const yaw = Math.atan2(-(look.x - stand.x), -(look.z - stand.z));
    api.setFirstPersonPose(stand.x, stand.z, yaw, -0.05, 0.18);
    await new Promise((r) => setTimeout(r, 550));
    return api.getWalkState();
  }, houseCId);
  assert.ok(windowPose.insideHouseId === houseCId, 'Player should be standing inside the street house');
  assert.ok(windowPose.totalInteriorLights >= 3, 'Interior lights must mount when inside home');
  await page.screenshot({ path: 'tests/screenshots/wf_04_window_view.png' });

  await page.evaluate(() => window.__livingCity.returnToCityMode());
  await page.waitForFunction(() => window.__livingCity.getViewMode() === 'city', null, { timeout: 10000 });
  await wait(400);

  // ---------------- Move middle house: preview + auto road rewire ----------------
  const middleId = initialHouses.find((h) => h.gx === 31).id;
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: 4, targetZ: -36, distance: 86, yaw: 0.5, pitch: 0.72 });
  });
  await wait(550);

  const moveStart = await page.evaluate(async (id) => {
    const api = window.__livingCity;
    api.startMoveBuilding(id);
    const { useGameStore } = await import('/src/game/useGameStore.ts');
    return { toolKind: useGameStore.getState().tool.kind, roads: api.getGeometry().roads.length };
  }, middleId);
  assert.equal(moveStart.toolKind, 'move', 'startMoveBuilding must enter move tool');

  // Hover target cell (31,24) with the pointer to render the live preview (ghost + auto road overlay)
  await wait(350);
  const targetScreen = await page.evaluate(async () => {
    const { gameController } = await import('/src/game/GameController.ts');
    const cam = gameController.renderer.camera;
    const e = cam.matrixWorldInverse.elements;
    const p = cam.projectionMatrix.elements;
    const x = 0, y = 0.2, z = -56;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const vw = e[3] * x + e[7] * y + e[11] * z + e[15];
    const cx = p[0] * vx + p[4] * vy + p[8] * vz + p[12] * vw;
    const cy = p[1] * vx + p[5] * vy + p[9] * vz + p[13] * vw;
    const cw = p[3] * vx + p[7] * vy + p[11] * vz + p[15] * vw;
    const ndcx = cx / cw;
    const ndcy = cy / cw;
    return { x: (ndcx * 0.5 + 0.5) * window.innerWidth, y: (-ndcy * 0.5 + 0.5) * window.innerHeight };
  });
  await page.mouse.move(targetScreen.x, targetScreen.y);
  await page.mouse.move(targetScreen.x + 2, targetScreen.y + 1);
  await wait(450);
  const previewInfo = await page.evaluate(async () => {
    const { gameController } = await import('/src/game/GameController.ts');
    const g = window.__livingCity.getGeometry();
    return {
      previewChildren: gameController.renderer.previewGroup.children.length,
      middleStillAtOld: g.buildings.find((b) => b.gx === 31 && b.gz === 27)?.defId === 'house_custom',
      roadCount: g.roads.length,
    };
  });
  assert.ok(previewInfo.previewChildren > 0, 'Move preview must render ghost/auto-road overlay');
  assert.ok(previewInfo.middleStillAtOld, 'Preview must not mutate building position before confirmation');
  assert.equal(previewInfo.roadCount, moveStart.roads, 'Preview must not mutate roads before confirmation');

  // Execute the move (autoRoad=true): free automatic road rewire
  await page.evaluate((id) => {
    window.__livingCity.moveBuilding(id, 31, 24, 0, true, 0);
  }, middleId);
  await page.waitForFunction(
    (id) => {
      const b = window.__livingCity.getGeometry().buildings.find((x) => x.id === id);
      return b && b.gx === 31 && b.gz === 24;
    },
    middleId,
    { timeout: 10000 },
  );
  await wait(700);

  const afterMove = await page.evaluate((ids) => {
    const api = window.__livingCity;
    const g = api.getGeometry();
    const mid = g.buildings.find((b) => b.id === ids.middleId);
    const left = g.buildings.find((b) => b.id === ids.leftId);
    const right = g.buildings.find((b) => b.id === ids.rightId);
    const hedge = g.buildings.find((b) => b.defId === 'courtyard_hedge');
    const garden = g.buildings.find((b) => b.defId === 'garden_bed' && b.gx === 28 && b.gz === 30);
    const lockedKey = 30 * 64 + 32;
    const sharedLaneCells = [];
    for (let x = 29; x <= 39; x++) sharedLaneCells.push(x + 29 * 64);
    return {
      middle: { gx: mid.gx, gz: mid.gz, roadConnected: mid.roadConnected, accessCell: mid.accessCell },
      left: { gx: left.gx, gz: left.gz, roadConnected: left.roadConnected },
      right: { gx: right.gx, gz: right.gz, roadConnected: right.roadConnected },
      roadCount: g.roads.length,
      connectedCount: g.connectedRoads.length,
      autoRoadCount: Object.values(g.roadSources).filter((s) => s === 'auto').length,
      lockKept: g.lockedRoads.includes(lockedKey) && g.roads.includes(lockedKey),
      laneKept: sharedLaneCells.every((k) => g.roads.includes(k)),
      hedgePos: hedge ? { gx: hedge.gx, gz: hedge.gz } : null,
      gardenKept: Boolean(garden),
      conservationDiff: api.getHud().conservationDiff,
    };
  }, { middleId, leftId: initialHouses.find((h) => h.gx === 29).id, rightId: initialHouses.find((h) => h.gx === 33).id });

  assert.equal(afterMove.middle.roadConnected, true, 'Moved middle house must auto-connect to the road network');
  assert.equal(afterMove.left.roadConnected, true, 'Left neighbour must remain connected');
  assert.equal(afterMove.right.roadConnected, true, 'Right neighbour must remain connected');
  assert.ok(afterMove.roadCount > moveStart.roads, `Auto road should rewire for the moved house (${moveStart.roads} -> ${afterMove.roadCount})`);
  assert.equal(afterMove.connectedCount, afterMove.roadCount, 'All roads remain connected after the move');
  assert.equal(afterMove.lockKept, true, 'Locked road segment must survive the move');
  assert.equal(afterMove.laneKept, true, 'Shared residential branch must remain intact');
  assert.deepEqual(afterMove.hedgePos, { gx: 28, gz: 29 }, 'Manual courtyard hedge must remain in place');
  assert.equal(afterMove.gardenKept, true, 'Manual garden bed must remain in place');
  assert.equal(afterMove.conservationDiff, 0, 'Ledger conservation must remain $0.00 after move');

  // wf_05 aerial after move
  await page.evaluate(() => {
    window.__livingCity.setCameraPose({ targetX: 6, targetZ: -36, distance: 108, yaw: 0.52, pitch: 0.68 });
  });
  await wait(700);
  await page.screenshot({ path: 'tests/screenshots/wf_05_moved_middle.png' });

  // ---------------- Save / reload persistence ----------------
  await page.evaluate(() => window.__livingCity.saveSlot('slot_wf_02_17'));
  await wait(900);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_wf_02_17'));
  await page.waitForFunction(() => (window.__livingCity?.getGeometry()?.buildings?.filter((b) => b.defId === 'house_custom')?.length ?? 0) === 3, null, { timeout: 10000 });
  await wait(700);

  const persisted = await page.evaluate(() => {
    const g = window.__livingCity.getGeometry();
    return {
      houses: g.buildings
        .filter((b) => b.defId === 'house_custom')
        .map((b) => ({
          id: b.id,
          gx: b.gx,
          gz: b.gz,
          porchStyle: b.customDesign?.porchStyle,
          yardStyle: b.customDesign?.yardStyle,
          roofStyle: b.customDesign?.roofStyle,
        })),
      conservationDiff: window.__livingCity.getHud().conservationDiff,
      lockedKept: g.lockedRoads.includes(30 * 64 + 32),
    };
  });
  const byId = new Map(persisted.houses.map((h) => [h.id, h]));
  assert.equal(byId.get(initialHouses.find((h) => h.gx === 29).id)?.porchStyle, 'awning');
  assert.equal(byId.get(initialHouses.find((h) => h.gx === 29).id)?.yardStyle, 'meadow');
  assert.equal(byId.get(middleId)?.porchStyle, 'gabled');
  assert.equal(byId.get(middleId)?.yardStyle, 'hedge_garden');
  assert.equal(byId.get(middleId)?.gx, 31);
  assert.equal(byId.get(middleId)?.gz, 24);
  assert.equal(byId.get(houseCId)?.porchStyle, 'stoop');
  assert.equal(byId.get(houseCId)?.yardStyle, 'courtyard_stone');
  assert.equal(persisted.conservationDiff, 0, 'Conservation survives save/load');
  assert.equal(persisted.lockedKept, true, 'Locked road survives save/load');

  console.log('E2E_WATERFRONT_STREET_OK', {
    buildings: initialGeo.buildings.length,
    blueprint: { id: setup.blueprintId, name: setup.blueprintName },
    junctionStyles,
    walk: {
      plazaEyeY: Math.round(plazaEye * 1000) / 1000,
      deckEyeY: Math.round(deckEye * 1000) / 1000,
      plazaFromY: Math.round(plazaStart.pos.y * 1000) / 1000,
      deckFromY: Math.round(deckStart.pos.y * 1000) / 1000,
    },
    windowView: { insideHouseId: windowPose.insideHouseId, interiorLights: windowPose.totalInteriorLights },
    move: afterMove,
    raf: rafStats,
    rendererLabel: perfSnapshot.rendererLabel,
    perfFps: perfSnapshot.fps,
    persisted,
  });

  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);
} finally {
  await browser.close();
  await server.close();
}
