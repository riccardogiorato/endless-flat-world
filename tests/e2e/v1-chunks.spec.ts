import { expect, test } from '@playwright/test';
import { DEFAULT_WORLD_SEED, GENERATION_VERSION } from '../../src/core/constants';
import {
  assertUint32,
  assertWorldPosition,
  getEfw,
  getErrors,
  waitForChunkHash,
  waitForLoadedChunkCount,
  waitForReady,
} from './helpers';
import type { EfwApi } from './helpers';

/**
 * V1 acceptance tests: endless deterministic flat chunk streaming.
 * Pages `/` and `/lab/chunks` run the chunk app; all driving/inspection goes
 * through the dev-only `window.__EFW__` interface — no screenshots, no pixel
 * comparison.
 *
 * Contract: CHUNK_SIZE 64, loadRadius 4 (exactly 81 loaded chunks in a 9x9
 * Chebyshev square around the player), retentionRadius 6, seed via ?seed=
 * (default 1337), generation version 1. Default camera yaw 0 faces -Z, so
 * holding KeyW walks toward decreasing z / decreasing chunkZ.
 */

/** Contract default load radius (not exported from src/core/constants). */
const LOAD_RADIUS = 4;
/** Exactly (2r+1)^2 chunks stay loaded: 9x9 = 81. */
const LOADED_CHUNK_COUNT = (2 * LOAD_RADIUS + 1) ** 2;
/** Contract default retention radius (hysteresis band while walking). */
const RETENTION_RADIUS = 6;
/**
 * Hard upper bound while WALKING: the desired 81 plus the hysteresis band
 * kept within retentionRadius. Teleports force-clear back to exactly 81.
 */
const MAX_STREAMED_CHUNKS = (2 * RETENTION_RADIUS + 1) ** 2;
/** Lower bound while streaming: the desired set is always loaded. */
const MIN_STREAMED_CHUNKS = LOADED_CHUNK_COUNT;
/** Chunks probed for hash determinism (all within loadRadius 4 of origin). */
const HASH_PROBE_CHUNKS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [0, 1],
  [-1, -1],
  [2, -3],
];

/** Teleport to each probe chunk (guaranteeing it is loaded) and record its hash. */
async function collectProbeHashes(efw: EfwApi): Promise<Record<string, number>> {
  const hashes: Record<string, number> = {};
  for (const [chunkX, chunkZ] of HASH_PROBE_CHUNKS) {
    await efw.teleport(chunkX, chunkZ);
    hashes[`${chunkX},${chunkZ}`] = await waitForChunkHash(efw, chunkX, chunkZ);
  }
  return hashes;
}

test.describe('V1 endless chunk streaming', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Poll until scene + physics ready (30s for SwiftShader).
    await waitForReady(page, 30_000);
  });

  // Item 11: at the end of EVERY test the captured runtime errors
  // (console.error, window error, unhandledrejection) must be empty.
  test.afterEach(async ({ page }) => {
    const errors = await getErrors(page);
    expect(errors, `runtime errors captured during test:\n${errors.join('\n')}`).toEqual([]);
  });

  // Item 1.
  test('loads with 81 initial chunks including the origin chunk', async ({ page }) => {
    const efw = getEfw(page);
    expect(await efw.isSceneReady()).toBe(true);
    expect(await efw.isPhysicsReady()).toBe(true);

    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);

    const ids = await efw.getLoadedChunkIds();
    expect(ids.length).toBe(LOADED_CHUNK_COUNT);
    expect(ids).toContain('0,0');

    const hash = await waitForChunkHash(efw, 0, 0);
    assertUint32(hash, 'chunk hash (0,0)');
  });

  // Item 2 (with the item-3 upper bound asserted on every sample as well).
  test('crosses ten chunk boundaries without holes while streaming', async ({ page }) => {
    // SwiftShader slows sim time (dt is clamped), so the 10-chunk walk may
    // need the full 60s movement window plus polling overhead.
    test.setTimeout(120_000);
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await efw.setMoveSpeedMultiplier(20);

    let minChunkZ = 0;
    await page.keyboard.down('KeyW');
    try {
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        await page.waitForTimeout(500);
        const pos = await efw.getPlayerWorldPosition();
        const at = `sample @ chunk (${pos.chunkX},${pos.chunkZ})`;
        assertWorldPosition(pos, at);
        expect(
          pos.localY,
          `player y must stay >= -0.1 while streaming (${at}), got ${pos.localY}`,
        ).toBeGreaterThanOrEqual(-0.1);
        minChunkZ = Math.min(minChunkZ, pos.chunkZ);

        // No hole under the player: the chunk being stood on is always loaded.
        const hash = await efw.getChunkHash(pos.chunkX, pos.chunkZ);
        expect(hash, `hole under player at chunk ${pos.chunkX},${pos.chunkZ}`).not.toBeNull();

        const count = await efw.getLoadedChunkCount();
        expect(
          count,
          `loaded chunk count must stay >= ${MIN_STREAMED_CHUNKS} while streaming (${at}), got ${count}`,
        ).toBeGreaterThanOrEqual(MIN_STREAMED_CHUNKS);
        expect(
          count,
          `loaded chunk count must never exceed the retention bound ${MAX_STREAMED_CHUNKS} (retentionRadius ${RETENTION_RADIUS} = 13x13 Chebyshev square) (${at}), got ${count}`,
        ).toBeLessThanOrEqual(MAX_STREAMED_CHUNKS);

        if (pos.chunkZ <= -10) break;
      }
    } finally {
      await page.keyboard.up('KeyW');
    }

    expect(
      minChunkZ,
      `player must cross ten chunk boundaries (reach chunkZ <= -10) within 60s of boosted KeyW; min chunkZ reached: ${minChunkZ}`,
    ).toBeLessThanOrEqual(-10);
  });

  // Item 3: the retention upper bound as a dedicated, named assertion.
  test('keeps the loaded chunk count within the retention bound during travel', async ({ page }) => {
    test.setTimeout(90_000);
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await efw.setMoveSpeedMultiplier(20);

    await page.keyboard.down('KeyW');
    try {
      for (let sample = 0; sample < 20; sample++) {
        await page.waitForTimeout(500);
        const count = await efw.getLoadedChunkCount();
        expect(
          count,
          `BOUND: loaded chunk count must never exceed ${MAX_STREAMED_CHUNKS} ` +
            `(retentionRadius ${RETENTION_RADIUS} -> (2*${RETENTION_RADIUS}+1)^2 = ${MAX_STREAMED_CHUNKS} chunks ` +
            `in the Chebyshev square); got ${count} at sample ${sample}`,
        ).toBeLessThanOrEqual(MAX_STREAMED_CHUNKS);
        expect(
          count,
          `loaded chunk count must stay >= ${MIN_STREAMED_CHUNKS} (the desired set is always loaded); got ${count} at sample ${sample}`,
        ).toBeGreaterThanOrEqual(MIN_STREAMED_CHUNKS);
      }
    } finally {
      await page.keyboard.up('KeyW');
    }
  });

  // Item 2 strengthened: the origin rebase is exercised by WALKING in all
  // four cardinal directions, not just -Z (teleports only cover it
  // discontinuously). At yaw 0: KeyW → -Z, KeyS → +Z, KeyD → -X (screen
  // right), KeyA → +X.
  test('rebases correctly when walking in all four cardinal directions', async ({ page }) => {
    test.setTimeout(120_000);
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    // 30x = 120 u/s: even a 5x SwiftShader sim slowdown crosses a boundary
    // within the leg window (0.6s sim * 120 = 72 > 64 units).
    await efw.setMoveSpeedMultiplier(30);

    const legs = [
      { key: 'KeyW', axis: 'z', dir: -1 },
      { key: 'KeyS', axis: 'z', dir: +1 },
      { key: 'KeyD', axis: 'x', dir: -1 },
      { key: 'KeyA', axis: 'x', dir: +1 },
    ] as const;

    for (const leg of legs) {
      await efw.teleport(0, 0);
      const before = await efw.getPlayerWorldPosition();
      await page.keyboard.down(leg.key);
      try {
        await page.waitForTimeout(3_000);
      } finally {
        await page.keyboard.up(leg.key);
      }
      const after = await efw.getPlayerWorldPosition();
      assertWorldPosition(after, `after ${leg.key} walk`);
      const delta = leg.axis === 'x' ? after.chunkX - before.chunkX : after.chunkZ - before.chunkZ;
      expect(
        Math.sign(delta),
        `walking ${leg.key} must move chunk ${leg.axis} in direction ${leg.dir}; got delta ${delta}`,
      ).toBe(leg.dir);
      // No hole under the player at the end of the leg.
      expect(await efw.getChunkHash(after.chunkX, after.chunkZ)).not.toBeNull();
    }
  });

  // Item 4.
  test('unloads every distant chunk after a far teleport', async ({ page }) => {
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    const initialIds = await efw.getLoadedChunkIds();
    expect(initialIds.length).toBe(LOADED_CHUNK_COUNT);

    await efw.teleport(40, 40);

    // (40,40) is far beyond retentionRadius 6 from the origin area, so every
    // initially-loaded chunk must be disposed. Disposal settles over frames.
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await expect
      .poll(
        async () => {
          const ids = await efw.getLoadedChunkIds();
          return initialIds.filter((id) => ids.includes(id)).length;
        },
        {
          timeout: 15_000,
          message: 'chunks from the origin area were still loaded after teleporting to (40,40)',
        },
      )
      .toBe(0);

    const ids = await efw.getLoadedChunkIds();
    expect(ids.length).toBe(LOADED_CHUNK_COUNT);
    expect(ids).toContain('40,40');
    // Pin the exact 9x9 square: corners (36,36) and (44,44) must be loaded,
    // which an off-center square containing (40,40) would fail.
    expect(ids).toContain('36,36');
    expect(ids).toContain('44,44');
    expect(ids).not.toContain('35,35');
    expect(ids).not.toContain('45,45');
  });

  // Item 5.
  test('recreates the identical hash when returning to a previously unloaded chunk', async ({
    page,
  }) => {
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    const original = await waitForChunkHash(efw, 0, 0);

    await efw.teleport(40, 40);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await efw.teleport(0, 0);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);

    const recreated = await waitForChunkHash(efw, 0, 0);
    expect(
      recreated,
      `chunk (0,0) hash changed after unload+regenerate: was ${original}, now ${recreated}`,
    ).toBe(original);
  });

  // Item 6.
  test('reproduces identical chunk hashes after a full page reload', async ({ page }) => {
    const efw = getEfw(page);
    const beforeReload = await collectProbeHashes(efw);

    await page.reload();
    await waitForReady(page, 30_000);

    const afterReload = await collectProbeHashes(efw);
    expect(
      afterReload,
      `chunk hashes differ across reload (seed ${DEFAULT_WORLD_SEED}, generation ${GENERATION_VERSION})`,
    ).toEqual(beforeReload);
  });

  // Item 7.
  test('produces identical hashes regardless of streaming order', async ({ page }) => {
    const efw = getEfw(page);
    const firstPass = await collectProbeHashes(efw);

    // Force a completely different load/unload order, then re-probe.
    for (const [chunkX, chunkZ] of [
      [10, 10],
      [-10, -10],
      [0, 0],
    ] as const) {
      await efw.teleport(chunkX, chunkZ);
      await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    }

    const secondPass = await collectProbeHashes(efw);
    expect(
      secondPass,
      'chunk hashes depend on streaming order (must be a pure function of seed + coordinates + generation)',
    ).toEqual(firstPass);
  });

  // Item 8.
  test('handles negative chunk coordinates', async ({ page }) => {
    const efw = getEfw(page);
    await efw.teleport(-5, -7);

    await expect
      .poll(
        async () => {
          const pos = await efw.getPlayerWorldPosition();
          assertWorldPosition(pos, 'world position after teleport(-5,-7)');
          return `${pos.chunkX},${pos.chunkZ}`;
        },
        { timeout: 5_000, message: 'player world position did not land in chunk (-5,-7)' },
      )
      .toBe('-5,-7');

    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    const ids = await efw.getLoadedChunkIds();
    expect(ids).toContain('-5,-7');
    expect(ids).toContain('-6,-7');
    expect(ids).toContain('-5,-8');
  });

  // Item 9.
  test('keeps mesh and material counts bounded across teleport round-trips', async ({ page }) => {
    test.setTimeout(120_000);
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    const baselineMeshes = await efw.getSceneMeshCount();
    const baselineMaterials = await efw.getSceneMaterialCount();

    // Player-independent slack: chunk resources must be fully recycled, so
    // only a small constant above baseline is tolerated while disposal settles.
    const DISPOSAL_SLACK = 4;

    for (let trip = 1; trip <= 6; trip++) {
      for (const [chunkX, chunkZ] of [
        [40, 40],
        [0, 0],
      ] as const) {
        await efw.teleport(chunkX, chunkZ);
        await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
        await expect
          .poll(
            async () => {
              const meshes = await efw.getSceneMeshCount();
              const materials = await efw.getSceneMaterialCount();
              return (
                meshes <= baselineMeshes + DISPOSAL_SLACK &&
                materials <= baselineMaterials + DISPOSAL_SLACK
              );
            },
            {
              timeout: 15_000,
              message:
                `mesh/material counts exceeded baseline + ${DISPOSAL_SLACK} ` +
                `(meshes ${baselineMeshes}, materials ${baselineMaterials}) ` +
                `after round-trip ${trip} to (${chunkX},${chunkZ})`,
            },
          )
          .toBe(true);
      }
    }

    // After the final return to origin the scene must be exactly at baseline:
    // no leaked meshes or materials from the 12 streamed chunk sets.
    await expect
      .poll(
        async () => {
          const meshes = await efw.getSceneMeshCount();
          const materials = await efw.getSceneMaterialCount();
          return meshes === baselineMeshes && materials === baselineMaterials;
        },
        {
          timeout: 15_000,
          message: `scene resources did not return to baseline (meshes ${baselineMeshes}, materials ${baselineMaterials})`,
        },
      )
      .toBe(true);
  });

  // Item 10.
  test('lab page /lab/chunks debug view shows seed, generation, count, and radius', async ({
    page,
  }) => {
    await page.goto('/lab/chunks');
    await waitForReady(page, 30_000);
    const efw = getEfw(page);

    const diag = page.locator('#diag');
    await expect(diag, '#diag never rendered diagnostics text').not.toBeEmpty({
      timeout: 10_000,
    });
    const diagText = (await diag.textContent()) ?? '';

    expect(diagText, '#diag must show the world seed').toContain(String(DEFAULT_WORLD_SEED));
    expect(
      diagText,
      '#diag must show the generation version',
    ).toMatch(new RegExp(`gen(eration)?\\D{0,24}${GENERATION_VERSION}`, 'i'));
    expect(diagText, '#diag must show the loaded chunk count').toContain(
      String(LOADED_CHUNK_COUNT),
    );
    expect(diagText, '#diag must show the load radius').toMatch(
      new RegExp(`radius\\D{0,24}${LOAD_RADIUS}`, 'i'),
    );

    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
  });

  // Item 11 (explicit smoke; the afterEach enforces it for every test).
  test('captures no runtime errors during chunk streaming', async ({ page }) => {
    const efw = getEfw(page);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);

    await efw.teleport(20, -20);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);
    await efw.teleport(0, 0);
    await waitForLoadedChunkCount(efw, LOADED_CHUNK_COUNT);

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1_000);
    await page.keyboard.up('KeyW');

    const errors = await getErrors(page);
    expect(errors, `runtime errors captured during streaming:\n${errors.join('\n')}`).toEqual([]);
  });
});
