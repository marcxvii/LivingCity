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

  await page.evaluate(() => {
    const api = window.__livingCity;
    api.setSpeed(0);
    api.setLightingMode('day');
    api.placeRoadLine(19,31,34,31,'pedestrian');
    api.placeBuilding('house_custom',25,32,2,true,180);
    api.placeBuilding('house_townhouse',21,32,2,true);
    api.placeBuilding('shop_cafe',25,30,0,true);
    api.placeBuilding('shop_cafe',32,30,0,true);
    api.placeBuilding('work_workshop',28,32,2,true);
    api.advanceHours(33);
  });
  const hud = () => page.evaluate(() => window.__livingCity.getHud());
  await page.waitForFunction(() => window.__livingCity.getHud().day >= 2);
  // Wait for a real customer to finish walking to a chair.
  for (let i=0;i<48 && !await page.evaluate(()=>window.__livingCity.getSeatedCustomerCount());i++) {
    await page.evaluate(()=>window.__livingCity.advanceHours(0.25));
    await page.waitForTimeout(100);
  }
  assert.ok(await page.evaluate(()=>window.__livingCity.getSeatedCustomerCount()));
  const {home,shop} = await page.evaluate(() => {
    const [home,,shop] = window.__livingCity.getGeometry().buildings;
    return {home,shop};
  });
  const stats = async () => console.log((await hud()).businessSummaries.map(
    b=>[b.label,b.businessStatus,b.gx,b.todayCustomers,b.customerHistory,b.businessFund]));
  await stats();
  await page.evaluate(id => window.__livingCity.selectBuilding(id),home.id);
  await page.getByRole('button',{name:/从街边走进这个家/}).click({timeout:5000});
  await page.waitForFunction(()=>window.__livingCity.getViewMode()==='first_person_city');
  await page.waitForTimeout(600);
  const walk = () => page.evaluate(()=>window.__livingCity.getWalkState());
  console.log('from home', (await walk()).pos, (await walk()).yaw);
  await page.screenshot({path:'tests/screenshots/cafe_home.png'});
  await page.keyboard.down('d');
  await page.waitForFunction(()=>window.__livingCity.getWalkState().pos.x < -47.88);
  await page.keyboard.up('d');
  await page.keyboard.down('q');
  await page.waitForFunction(()=>window.__livingCity.getWalkState().yaw > -0.045);
  await page.keyboard.up('q');
  await page.screenshot({path:'tests/screenshots/cafe_street.png'});
  await page.keyboard.down('w');
  await page.waitForFunction(()=>window.__livingCity.getWalkState().pos.z < -11.8,null,{timeout:5000});
  await page.keyboard.up('w');
  console.log('at counter',await walk());
  await page.screenshot({path:'tests/screenshots/cafe_counter.png'});
  const cash = (await hud()).playerCash;
  await page.keyboard.press('e');
  await page.getByText(/从个人账户付/).waitFor({timeout:2500});
  await page.keyboard.press('x');
  await page.waitForTimeout(150);
  assert.equal((await hud()).playerCash,cash);
  await page.keyboard.press('e');
  await page.getByText(/从个人账户付/).waitFor();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.__livingCity.getWalkState().prompt?.action==='起身',null,{timeout:3000});
  await page.screenshot({path:'tests/screenshots/cafe_seat.png'});
  assert.equal((await hud()).playerCash,cash-28);
  assert.ok((await hud()).conservationDiff<=0.02);
  await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__livingCity.getWalkState().prompt?.action?.includes('咖啡'));
  await page.keyboard.press('e');
  await page.getByText(/从个人账户付/).waitFor();
  await page.evaluate(()=>window.__livingCity.saveSlot('cafe'));
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('button:has-text("开始建城")');
  await page.evaluate(()=>window.__livingCity.loadSlot('cafe'));
  await page.waitForFunction(()=>window.__livingCity.getHud().day>=2);
  await page.evaluate(id=>window.__livingCity.selectBuilding(id),shop.id);
  await page.waitForFunction(()=>window.__livingCity.getHud().selectedBuilding?.receipts?.length);
  assert.equal((await hud()).selectedBuilding.receipts.filter(r=>r.buyer==='玩家').length,1);
  assert.equal((await hud()).playerCash,cash-28);
  await page.getByText(/查收据/).click();
  await page.getByText(/玩家付了/).waitFor();
  await page.evaluate(()=>{
    const api=window.__livingCity;
    api.demolish(25,31);
    api.demolish(26,31);
    api.placeRoadLine(23,31,23,28);
    api.placeRoadLine(23,28,28,28);
    api.placeRoadLine(28,28,28,31);
    api.advanceHours(96);
  });
  await page.waitForFunction(()=>window.__livingCity.getHud().day>=6);
  await stats();
  const [cut,open] = (await hud()).businessSummaries;
  assert.equal(cut.businessStatus,'no_road');
  assert.ok(cut.customerHistory.slice(-3).every(n=>n===0));
  assert.ok(open.customerHistory.slice(-3).some(n=>n>0));
  await page.evaluate(()=>{
    const api=window.__livingCity;
    api.placeRoadLine(24,31,27,31,'pedestrian');
    api.advanceHours(72);
  });
  await page.waitForFunction(()=>window.__livingCity.getHud().day>=9);
  await stats();
  assert.ok((await hud()).businessSummaries[0].customerHistory.slice(-2).some(n=>n>0));
  assert.ok((await hud()).conservationDiff<=0.02);
  await page.getByText(/去咖啡馆门口/).click({timeout:3000});
  await page.waitForFunction(()=>window.__livingCity.getViewMode()==='first_person_city');
  console.log(await page.evaluate(()=>window.__livingCity.getPerf()));
  assert.deepEqual([...pageErrors,...consoleErrors,...failedRequests],[]);
} finally {
  await browser.close();
  await server.close();
}
