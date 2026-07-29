// Quick smoke probe: loads /lab/player, waits for readiness, exercises the
// test interface, and prints a JSON summary. Not part of the test suite.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    console.log(`[console.${msg.type()}]`, msg.text());
  }
});
page.on('pageerror', (err) => console.log('[pageerror]', err.message));

await page.goto('http://localhost:5173/lab/player', { waitUntil: 'load' });

const ready = await page
  .waitForFunction(() => window.__EFW__?.isSceneReady() && window.__EFW__?.isPhysicsReady(), null, {
    timeout: 30_000,
  })
  .then(() => true)
  .catch(() => false);

const summary = { ready };
if (ready) {
  summary.initial = await page.evaluate(() => ({
    pos: window.__EFW__.getPlayerPosition(),
    grounded: window.__EFW__.isGrounded(),
    fps: window.__EFW__.getFps(),
    meshes: window.__EFW__.getSceneMeshCount(),
  }));

  // Walk forward for 3 seconds.
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(3000);
  await page.keyboard.up('KeyW');
  summary.afterWalk = await page.evaluate(() => ({
    pos: window.__EFW__.getPlayerPosition(),
    vel: window.__EFW__.getPlayerVelocity(),
    grounded: window.__EFW__.isGrounded(),
  }));

  // Jump.
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  summary.midJump = await page.evaluate(() => window.__EFW__.getPlayerPosition().y);
  await page.waitForTimeout(2000);
  summary.afterJump = await page.evaluate(() => ({
    y: window.__EFW__.getPlayerPosition().y,
    grounded: window.__EFW__.isGrounded(),
  }));

  summary.errors = await page.evaluate(() => window.__EFW__.getErrors());
}
console.log(JSON.stringify(summary, null, 2));
await browser.close();
process.exit(ready && summary.errors?.length === 0 ? 0 : 1);
