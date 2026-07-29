// Captures a first-person screenshot of /lab/player after walking forward.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173/lab/player', { waitUntil: 'load' });
await page.waitForFunction(() => window.__EFW__?.isSceneReady(), null, { timeout: 30_000 });
// Let shaders warm up, then walk forward a little for a nicer vantage.
await page.waitForTimeout(4000);
await page.keyboard.down('KeyW');
await page.waitForTimeout(2500);
await page.keyboard.up('KeyW');
await page.waitForTimeout(500);
await page.screenshot({ path: process.argv[2] ?? 'fpv.png' });
await browser.close();
