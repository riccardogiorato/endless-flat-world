/**
 * Focused, self-contained Playwright spec for the standalone sky lab.
 *
 * Opens /lab/sky/, waits for the dev-only `window.__EFW_SKY__` hook, sets
 * representative times, verifies finite deterministic state / period /
 * light / star visibility, exercises the lab controls, and captures any
 * console or page errors. Does not use the shared e2e helpers.
 */

import { expect, test, type Page } from '@playwright/test';

interface SkyStateSnapshot {
  timeHours: number;
  period: 'dawn' | 'day' | 'sunset' | 'night';
  sunElevationDeg: number;
  sunAzimuthRad: number;
  sunIntensity: number;
  ambientIntensity: number;
  skyColor: { r: number; g: number; b: number };
  horizonColor: { r: number; g: number; b: number };
  fogColor: { r: number; g: number; b: number };
  starVisibility: number;
}

async function waitForSky(page: Page): Promise<void> {
  await expect
    .poll(
      () => page.evaluate(() => window.__EFW_SKY__?.isReady() ?? false),
      { timeout: 60_000, message: 'window.__EFW_SKY__ did not become ready' },
    )
    .toBe(true);
}

async function setTime(page: Page, hours: number): Promise<SkyStateSnapshot> {
  return page.evaluate((h) => {
    const hook = window.__EFW_SKY__;
    if (!hook) throw new Error('window.__EFW_SKY__ is not available');
    hook.setTimeHours(h);
    return hook.getState();
  }, hours);
}

function expectFiniteState(state: SkyStateSnapshot, label: string): void {
  const numbers: Array<[string, number]> = [
    ['timeHours', state.timeHours],
    ['sunElevationDeg', state.sunElevationDeg],
    ['sunAzimuthRad', state.sunAzimuthRad],
    ['sunIntensity', state.sunIntensity],
    ['ambientIntensity', state.ambientIntensity],
    ['starVisibility', state.starVisibility],
    ['skyColor.r', state.skyColor.r],
    ['skyColor.g', state.skyColor.g],
    ['skyColor.b', state.skyColor.b],
    ['horizonColor.r', state.horizonColor.r],
    ['horizonColor.g', state.horizonColor.g],
    ['horizonColor.b', state.horizonColor.b],
    ['fogColor.r', state.fogColor.r],
    ['fogColor.g', state.fogColor.g],
    ['fogColor.b', state.fogColor.b],
  ];
  for (const [field, value] of numbers) {
    expect(
      Number.isFinite(value),
      `${label}.${field} must be finite, got ${String(value)}`,
    ).toBe(true);
  }
  expect(state.timeHours).toBeGreaterThanOrEqual(0);
  expect(state.timeHours).toBeLessThan(24);
}

async function sampleSkyPixel(page: Page): Promise<[number, number, number, number]> {
  return page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    const canvas = document.querySelector<HTMLCanvasElement>('#app');
    const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
    if (!gl) throw new Error('sky canvas WebGL context is unavailable');
    const pixel = new Uint8Array(4);
    gl.readPixels(
      Math.floor(gl.drawingBufferWidth / 2),
      Math.floor(gl.drawingBufferHeight * 0.8),
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel,
    );
    return [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0, pixel[3] ?? 0];
  });
}

test.describe('lab/sky', () => {
  test('deterministic sky states, controls, and clean console', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/lab/sky/');
    await waitForSky(page);

    // --- Representative fixed times -------------------------------------
    const noon = await setTime(page, 12);
    expectFiniteState(noon, 'noon');
    expect(noon.period).toBe('day');
    expect(noon.sunElevationDeg).toBeGreaterThan(60);
    expect(noon.sunIntensity).toBeGreaterThan(1);
    expect(noon.starVisibility).toBe(0);

    const dawn = await setTime(page, 6);
    expectFiniteState(dawn, 'dawn');
    expect(dawn.period).toBe('dawn');
    expect(Math.abs(dawn.sunElevationDeg)).toBeLessThan(1);

    const sunset = await setTime(page, 18);
    expectFiniteState(sunset, 'sunset');
    expect(sunset.period).toBe('sunset');
    expect(Math.abs(sunset.sunElevationDeg)).toBeLessThan(1);

    const night = await setTime(page, 0);
    expectFiniteState(night, 'night');
    expect(night.period).toBe('night');
    expect(night.sunElevationDeg).toBeLessThan(-60);
    expect(night.sunIntensity).toBe(0);
    expect(night.starVisibility).toBe(1);

    // --- Real framebuffer changes with fixed simulation time ------------
    await setTime(page, 12);
    const noonPixel = await sampleSkyPixel(page);
    await setTime(page, 0);
    const nightPixel = await sampleSkyPixel(page);
    expect(noonPixel[3], 'the Babylon scene must render an opaque frame').toBe(255);
    expect(noonPixel.slice(0, 3), 'the lab must not render a blank white canvas').not.toEqual([
      255, 255, 255,
    ]);
    expect(nightPixel.slice(0, 3)).not.toEqual(noonPixel.slice(0, 3));

    // --- Determinism: same input, same output ---------------------------
    const noonAgain = await setTime(page, 12);
    expect(noonAgain).toEqual(noon);

    // --- Light + star visibility through the hook -----------------------
    const lightProbe = await page.evaluate(() => {
      const hook = window.__EFW_SKY__;
      if (!hook) throw new Error('window.__EFW_SKY__ is not available');
      hook.setTimeHours(12);
      const day = {
        sun: hook.getSunLightIntensity(),
        ambient: hook.getAmbientIntensity(),
        starAlpha: hook.getStarAlpha(),
        starCount: hook.getStarCount(),
      };
      hook.setTimeHours(0);
      const nightState = {
        sun: hook.getSunLightIntensity(),
        ambient: hook.getAmbientIntensity(),
        starAlpha: hook.getStarAlpha(),
        starCount: hook.getStarCount(),
      };
      return { day, night: nightState };
    });
    expect(lightProbe.day.sun).toBeGreaterThan(1);
    expect(lightProbe.day.ambient).toBeGreaterThan(0.6);
    expect(lightProbe.day.starAlpha).toBe(0);
    expect(lightProbe.night.sun).toBe(0);
    expect(lightProbe.night.ambient).toBeCloseTo(0.15, 6);
    expect(lightProbe.night.starAlpha).toBe(1);
    expect(lightProbe.day.starCount).toBeGreaterThan(0);
    expect(lightProbe.day.starCount).toBe(lightProbe.night.starCount);

    // --- Controls: pause/resume button ----------------------------------
    await page.evaluate(() => window.__EFW_SKY__?.setTimeHours(12));
    const pauseButton = page.locator('#sky-pause');
    await expect(pauseButton).toHaveText('Pause');
    await pauseButton.click();
    await expect(pauseButton).toHaveText('Resume');
    const pausedTime = await page.evaluate(() => window.__EFW_SKY__?.getTimeHours());
    await page.waitForTimeout(500);
    const pausedTimeLater = await page.evaluate(() => window.__EFW_SKY__?.getTimeHours());
    expect(pausedTimeLater).toBe(pausedTime);
    await pauseButton.click();
    await expect(pauseButton).toHaveText('Pause');

    // --- Controls: time slider ------------------------------------------
    const slider = page.locator('#sky-time');
    await slider.fill('6');
    const sliderState = await page.evaluate(() => window.__EFW_SKY__?.getState());
    expect(sliderState?.timeHours).toBeCloseTo(6, 1);
    expect(sliderState?.period).toBe('dawn');
    await expect(page.locator('#sky-time-readout')).toHaveText('06:00');

    // --- Controls: speed select ------------------------------------------
    const speedSelect = page.locator('#sky-speed');
    await speedSelect.selectOption('16');
    const speed = await page.evaluate(() => window.__EFW_SKY__?.getSpeed());
    expect(speed).toBe(16);

    // --- Diagnostics readout ---------------------------------------------
    const diag = page.locator('#sky-diag');
    await expect(diag).toContainText('period dawn');
    await expect(diag).toContainText('sun elevation');
    await expect(diag).toContainText('running @ 16x');

    // --- Hook-reported runtime errors ------------------------------------
    const hookErrors = await page.evaluate(() => window.__EFW_SKY__?.getErrors() ?? ['missing']);
    expect(hookErrors).toEqual([]);

    // --- No console or page errors ---------------------------------------
    expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
