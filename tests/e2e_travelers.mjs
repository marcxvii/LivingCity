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
    api.setLightingMode('day');
    api.placeRoadLine(18,31,34,31);
    api.placeBuilding('lodging_hostel',19,32,0,true);
    api.placeBuilding('house_townhouse',22,32,0,true);
    api.placeBuilding('shop_cafe',25,32,0,true);
    api.placeBuilding('house_detached',28,32,0,true);
    api.placeBuilding('lodging_hotel',30,32,0,true);
    api.focusOnWorld(-58, 8, 136);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 5);
  await select(4);
  await page.getByRole('button',{name:'短租民宿',exact:true}).click();
  await page.waitForFunction(() => window.__livingCity.getHud().selectedBuilding?.property?.mode === 'short_stay');
  await select(1);
  await page.evaluate(() => window.__livingCity.advanceHours(32));
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 2);
  const before = await hud();
  const guest = before.travelers.find(t => t.lodgingId === 1 && t.visited.includes('shop_cafe'));
  console.log(await page.evaluate(() => window.__livingCity.getPerf()),before.travelers.map(t=>[t.name,t.stage,t.budget,t.visited]));
  assert.ok(guest);
  assert.equal(guest.initialBudget - guest.budget,44);
  assert.equal(before.conservationDiff,0);
  await page.getByRole('region',{name:'短住旅人'}).getByText(guest.name).first().waitFor();
  await page.getByRole('button',{name:'暂停接单',exact:true}).click();
  await page.getByRole('button',{name:'恢复接单',exact:true}).click();
  await page.getByRole('button',{name:'暂停接单',exact:true}).waitFor();
  const bpCard = page.locator('button:has-text("个人蓝图库")');
  if ((await bpCard.count()) === 0) await page.locator('button[title="住宅 (2)"]').click();
  await bpCard.first().waitFor({state:'attached'});
  await page.waitForTimeout(900);
  await page.screenshot({path:'tests/screenshots/travelers.png'});
  await select(3);
  assert.ok((await hud()).selectedBuilding.receipts.some(r => r.buyer === guest.name && r.price === 28));
  await page.evaluate(() => window.__livingCity.saveSlot('slot_1'));
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(() => window.__livingCity.loadSlot('slot_1'));
  await page.waitForFunction(() => window.__livingCity?.getHud()?.buildingCount === 5);
  const after = await hud();
  assert.deepEqual(after.travelers,before.travelers);
  assert.equal(after.conservationDiff,0);
  await page.evaluate(() => {
    window.__livingCity.setSpeed(0);
    window.__livingCity.placeBuilding('house_detached',33,32,0,true);
  });
  await page.waitForFunction(() => window.__livingCity.getHud().buildingCount === 6);
  await select(1);
  const applicant = (await hud()).travelers.find(t => t.application);
  assert.ok(applicant);
  const dialog = page.getByRole('dialog',{name:'旅人与长居审批'});
  await page.locator('button[title="外来旅人与长居审批"]').click();
  await dialog.waitFor();
  assert.ok((await dialog.getByRole('button',{name:'同意',exact:true}).count()) > 0);
  assert.ok((await dialog.getByRole('button',{name:'婉拒',exact:true}).count()) > 0);
  assert.ok((await dialog.getByRole('button',{name:'定位住处'}).count()) > 0);
  const dbox = await dialog.boundingBox();
  assert.ok(dbox && dbox.x >= 0 && dbox.y >= 0 && dbox.x + dbox.width <= 1440 && dbox.y + dbox.height <= 900);
  await page.waitForTimeout(500);
  await page.screenshot({path:'tests/screenshots/settlement.png'});
  await dialog.getByRole('button',{name:'同意',exact:true}).first().click();
  await page.waitForFunction(n => window.__livingCity.getHud().population === n,after.population + 1);
  const settled = await hud();
  assert.ok(!settled.travelers.some(t => t.id === applicant.id));
  assert.equal(settled.conservationDiff,0);
  await dialog.getByRole('button',{name:'关闭旅人审批'}).click();
  await dialog.waitFor({state:'hidden'});
  await select(1);
  const panel = page.getByRole('region',{name:'短住旅人'});
  await panel.getByRole('button',{name:'婉拒',exact:true}).first().click();
  await page.waitForFunction(n => window.__livingCity.getHud().travelers.filter(t => t.application).length === n,
    settled.travelers.filter(t => t.application).length - 1);
  assert.equal((await hud()).population,settled.population);
  console.log('Manual approval and refusal OK', applicant.name, applicant.housing, settled.population);
  assert.deepEqual([...consoleErrors,...pageErrors,...failedRequests],[]);
  console.log('Traveler stays, receipt, save/load and conservation OK');
} finally {
  await browser.close();
  await server.close();
}
