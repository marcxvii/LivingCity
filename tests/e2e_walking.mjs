import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const server = await createServer({ server: { port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', console.error);
  await page.goto(server.resolvedUrls.local[0]);
  await page.click('button:has-text("开始建城")');
  await page.waitForFunction(() => window.__livingCity.getHud()?.speed === 1);
  await page.evaluate(async () => {
    const api = window.__livingCity;
    const { gameController } = await import('/src/game/GameController.ts');
    window.people = gameController.renderer.residentGroup;
    api.setSpeed(0);
    api.placeRoadLine(19, 31, 32, 31);
    api.placeBuilding('house_detached', 20, 30, 0);
    api.placeBuilding('work_workshop', 27, 32, 0);
    api.advanceHours(2.5);
  });
  await page.waitForFunction(() => [...window.people.walkers.values()].some(w => w.activity === 1), null, { timeout: 5000 });
  const motion = await page.evaluate(async () => {
    const api = window.__livingCity;
    const person = [...window.people.walkers.values()].find(w => w.activity === 1);
    api.selectResident(person.id);
    api.focusOnWorld(person.curX, person.curZ, 17);
    api.setSpeed(1);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await wait(800);
    const start = performance.now();
    let t = start, x = person.curX, z = person.curZ, distance = 0, maxStep = 0, frames = 0;
    while (t - start < 4000) {
      await new Promise(requestAnimationFrame);
      const d = Math.hypot(person.curX - x, person.curZ - z);
      maxStep = Math.max(maxStep, d);
      distance += d;
      frames++;
      t = performance.now();
      x = person.curX;
      z = person.curZ;
    }
    api.setSpeed(0);
    await wait(200);
    x = person.curX;
    z = person.curZ;
    await wait(500);
    return { frames, maxStep, speed: distance * 1000 / (t - start), drift: Math.hypot(person.curX - x, person.curZ - z), perf: api.getPerf() };
  });
  console.log(motion);
  assert.ok(motion.speed > 1.1 && motion.speed < 1.6 && motion.maxStep < 0.35);
  assert.equal(motion.drift, 0);
  await mkdir('tests/screenshots', { recursive: true });
  await page.screenshot({ path: 'tests/screenshots/walking.png' });
  await page.click('button[title^="20×"]');
  await page.waitForFunction(() => window.__livingCity.getHud().speed === 20);
} finally {
  await browser.close();
  await server.close();
}
