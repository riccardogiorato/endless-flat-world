import { expect, test, type Page } from '@playwright/test';
import { CHUNK_SIZE, GENERATION_VERSION } from '../../src/core/constants';
import {
  assertFiniteVec,
  assertWorldPosition,
  getEfw,
  getErrors,
  waitForLoadedChunkCount,
  waitForReady,
} from './helpers';

const LOAD_RADIUS = 4;
const RETENTION_RADIUS = 6;
const LOADED_CHUNK_COUNT = (2 * LOAD_RADIUS + 1) ** 2;
const MAX_STREAMED_CHUNKS = (2 * RETENTION_RADIUS + 1) ** 2;

async function waitForGrounded(page: Page): Promise<void> {
  const efw = getEfw(page);
  await expect
    .poll(() => efw.isGrounded(), {
      timeout: 10_000,
      message: 'player did not settle onto the terrain',
    })
    .toBe(true);
}

async function expectPlayerOnRenderedTerrain(page: Page, label: string): Promise<void> {
  const efw = getEfw(page);
  const position = await efw.getPlayerWorldPosition();
  assertWorldPosition(position, label);
  const terrainY = await efw.getTerrainHeightAt(
    position.chunkX,
    position.chunkZ,
    position.localX,
    position.localZ,
  );
  expect(Number.isFinite(terrainY), `${label}: terrain height must be finite`).toBe(true);
  expect(
    position.localY,
    `${label}: player feet must match the rendered/query terrain`,
  ).toBeCloseTo(terrainY, 5);
}

async function lowerFramebufferDifference(
  page: Page,
  first: Buffer,
  second: Buffer,
): Promise<{ changed: number; sampled: number }> {
  return page.evaluate(
    async ([firstBase64, secondBase64]) => {
      const decode = async (base64: string): Promise<ImageData> => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('2D canvas unavailable for framebuffer comparison');
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [a, b] = await Promise.all([decode(firstBase64), decode(secondBase64)]);
      if (a.width !== b.width || a.height !== b.height) {
        throw new Error('framebuffer sizes differ');
      }
      let changed = 0;
      let sampled = 0;
      // Compare the unobstructed center of the horizon/near-ground band.
      // Terrain elevation changes its silhouette here; the lower framebuffer
      // is intentionally almost uniform ground in both generations.
      for (let y = Math.floor(a.height * 0.05); y < a.height * 0.45; y += 2) {
        for (let x = Math.floor(a.width * 0.12); x < a.width * 0.88; x += 2) {
          const offset = (y * a.width + x) * 4;
          const distance = Math.hypot(
            (a.data[offset] ?? 0) - (b.data[offset] ?? 0),
            (a.data[offset + 1] ?? 0) - (b.data[offset + 1] ?? 0),
            (a.data[offset + 2] ?? 0) - (b.data[offset + 2] ?? 0),
          );
          if (distance > 24) changed++;
          sampled++;
        }
      }
      return { changed, sampled };
    },
    [first.toString('base64'), second.toString('base64')] as const,
  );
}

async function skyFractionInCenterCrop(page: Page): Promise<number> {
  const screenshot = await page.screenshot({ type: 'png' });
  return page.evaluate(async (pngBase64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${pngBase64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas unavailable for seam verification');
    context.drawImage(image, 0, 0);
    let sky = 0;
    let sampled = 0;
    // Environment clear color is (0.53, 0.75, 0.95). A hole at the
    // four-chunk intersection exposes that exact blue behind the terrain.
    const clear = { r: 135, g: 191, b: 242 };
    for (let y = Math.floor(image.height * 0.3); y < image.height * 0.85; y += 3) {
      for (let x = Math.floor(image.width * 0.3); x < image.width * 0.7; x += 3) {
        const pixel = context.getImageData(x, y, 1, 1).data;
        if (
          Math.hypot(
            (pixel[0] ?? 0) - clear.r,
            (pixel[1] ?? 0) - clear.g,
            (pixel[2] ?? 0) - clear.b,
          ) < 18
        ) {
          sky++;
        }
        sampled++;
      }
    }
    return sky / sampled;
  }, screenshot.toString('base64'));
}

test.describe('V2 deterministic terrain height', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await waitForReady(page, 45_000);
    await waitForLoadedChunkCount(getEfw(page), LOADED_CHUNK_COUNT, 30_000);
  });

  test.afterEach(async ({ page }) => {
    const errors = await getErrors(page);
    expect(errors, `runtime errors captured during test:\n${errors.join('\n')}`).toEqual([]);
  });

  test('loads generation 3, settles on non-flat terrain, and renders differently from V1', async ({
    page,
  }) => {
    expect(GENERATION_VERSION).toBe(3);
    const efw = getEfw(page);
    await waitForGrounded(page);
    await expectPlayerOnRenderedTerrain(page, 'generation-3 spawn');

    const samples = await Promise.all([
      efw.getTerrainHeightAt(0, 0, 0, 0),
      efw.getTerrainHeightAt(0, 0, 32, 32),
      efw.getTerrainHeightAt(1, -1, 17, 43),
      efw.getTerrainHeightAt(-2, 2, 51, 9),
    ]);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(1);

    await efw.setCameraYawPitch(0.45, -0.32);
    await page.waitForTimeout(300);
    const v2Frame = await page.screenshot({ type: 'png' });

    await page.goto('/?gen=2');
    await waitForReady(page, 45_000);
    await waitForLoadedChunkCount(getEfw(page), LOADED_CHUNK_COUNT, 30_000);
    await getEfw(page).setCameraYawPitch(0.45, -0.32);
    await page.waitForTimeout(300);
    const v1Frame = await page.screenshot({ type: 'png' });

    const difference = await lowerFramebufferDifference(page, v2Frame, v1Frame);
    expect(
      difference.changed / difference.sampled,
      `generation-3 terrain was not visibly distinct from the flat V1 framebuffer: ${JSON.stringify(difference)}`,
    ).toBeGreaterThan(0.025);
  });

  test('keeps height samples deterministic across unload, return, and reload', async ({ page }) => {
    const efw = getEfw(page);
    const probes = [
      [0, 0, 11.25, 47.5],
      [-3, 4, 63.75, 0.25],
      [5, -8, 7.5, 22.125],
    ] as const;
    const sample = (): Promise<number[]> =>
      Promise.all(
        probes.map(([chunkX, chunkZ, localX, localZ]) =>
          efw.getTerrainHeightAt(chunkX, chunkZ, localX, localZ),
        ),
      );
    const initial = await sample();

    await efw.teleport(40, -40);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await efw.teleport(0, 0);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    expect(await sample()).toEqual(initial);

    await page.reload();
    await waitForReady(page, 45_000);
    expect(await sample()).toEqual(initial);
  });

  test('has exact positive and negative chunk seams in both axes', async ({ page }) => {
    const efw = getEfw(page);
    for (const boundary of [-4, -1, 0, 3]) {
      for (const local of [0, 0.25, 19.5, 32, 63.75, CHUNK_SIZE]) {
        expect(await efw.getTerrainHeightAt(boundary, 2, CHUNK_SIZE, local)).toBe(
          await efw.getTerrainHeightAt(boundary + 1, 2, 0, local),
        );
        expect(await efw.getTerrainHeightAt(2, boundary, local, CHUNK_SIZE)).toBe(
          await efw.getTerrainHeightAt(2, boundary + 1, local, 0),
        );
      }
    }

    await efw.teleport(-1, -1, 63.9, 63.9);
    await efw.setCameraYawPitch((-3 * Math.PI) / 4, -1.15);
    await page.waitForTimeout(300);
    expect(
      await skyFractionInCenterCrop(page),
      'the four-chunk intersection exposed clear-color pixels (visible terrain gap)',
    ).toBeLessThan(0.01);
  });

  test('walks across height-field chunks without falling or losing bounded streaming', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const efw = getEfw(page);
    await waitForGrounded(page);
    await efw.setCameraYawPitch(0, 0);
    await efw.setMoveSpeedMultiplier(18);

    let minChunkZ = 0;
    await page.keyboard.down('KeyW');
    try {
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        await page.waitForTimeout(500);
        const position = await efw.getPlayerWorldPosition();
        const velocity = await efw.getPlayerVelocity();
        assertWorldPosition(position, 'terrain travel');
        assertFiniteVec(velocity, 'terrain travel velocity');
        minChunkZ = Math.min(minChunkZ, position.chunkZ);

        const height = await efw.getTerrainHeightAt(
          position.chunkX,
          position.chunkZ,
          position.localX,
          position.localZ,
        );
        expect(
          position.localY,
          `player fell through terrain at chunk ${position.chunkX},${position.chunkZ}`,
        ).toBeGreaterThanOrEqual(height - 0.001);
        expect(await efw.getChunkHash(position.chunkX, position.chunkZ)).not.toBeNull();

        const count = await efw.getLoadedChunkCount();
        expect(count).toBeGreaterThanOrEqual(LOADED_CHUNK_COUNT);
        expect(count).toBeLessThanOrEqual(MAX_STREAMED_CHUNKS);
        if (position.chunkZ <= -4) break;
      }
    } finally {
      await page.keyboard.up('KeyW');
    }
    expect(minChunkZ, `expected to cross four chunks, reached ${minChunkZ}`).toBeLessThanOrEqual(-4);
    await expect.poll(() => efw.isGrounded(), { timeout: 10_000 }).toBe(true);
    await expectPlayerOnRenderedTerrain(page, 'after terrain travel');
  });

  test('jumps and lands on local terrain after a distant negative teleport', async ({ page }) => {
    const efw = getEfw(page);
    await efw.teleport(-37, 21, 15.5, 48.25);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await waitForGrounded(page);
    await expectPlayerOnRenderedTerrain(page, 'distant negative teleport');

    const takeoffGround = await efw.getTerrainHeightAt(-37, 21, 15.5, 48.25);
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await efw.getPlayerWorldPosition()).localY, {
        timeout: 3_000,
        message: 'jump never rose above the local terrain',
      })
      .toBeGreaterThan(takeoffGround + 0.5);
    await expect.poll(() => efw.isGrounded(), { timeout: 5_000 }).toBe(true);
    await expectPlayerOnRenderedTerrain(page, 'distant landing');
    expect(await efw.getLoadedChunkCount()).toBe(LOADED_CHUNK_COUNT);
  });
});
