import { expect, type Page } from '@playwright/test';
import { CHUNK_SIZE } from '../../src/core/constants';
import type { EfwTestInterface } from '../../src/core/testInterface';
import type { Vec3, WorldPosition } from '../../src/core/types';

/**
 * Typed Playwright wrappers around the dev-only `window.__EFW__` test
 * interface (see src/core/testInterface.ts). The interface module augments
 * `Window` globally, so `window.__EFW__` is typed inside `page.evaluate`.
 *
 * Every wrapper fails loudly when `__EFW__` is missing (non-dev build or
 * glue not installed yet) instead of fabricating values — except
 * `waitForReady`, which tolerates a missing interface while polling.
 */

/** Promise-returning mirror of {@link EfwTestInterface} bound to a page. */
export interface EfwApi {
  isSceneReady(): Promise<boolean>;
  isPhysicsReady(): Promise<boolean>;
  getPlayerPosition(): Promise<Vec3>;
  getPlayerWorldPosition(): Promise<WorldPosition>;
  getPlayerVelocity(): Promise<Vec3>;
  isGrounded(): Promise<boolean>;
  getFps(): Promise<number>;
  getCameraYawPitch(): Promise<{ yaw: number; pitch: number }>;
  setCameraYawPitch(yaw: number, pitch: number): Promise<void>;
  resetPlayer(): Promise<void>;
  teleport(chunkX: number, chunkZ: number, localX?: number, localZ?: number): Promise<void>;
  setMoveSpeedMultiplier(multiplier: number): Promise<void>;
  getLoadedChunkCount(): Promise<number>;
  getLoadedChunkIds(): Promise<string[]>;
  getChunkHash(chunkX: number, chunkZ: number): Promise<number | null>;
  getGroundHeightAt(x: number, z: number): Promise<number>;
  getTerrainHeightAt(
    chunkX: number,
    chunkZ: number,
    localX: number,
    localZ: number,
  ): Promise<number>;
  getSceneMeshCount(): Promise<number>;
  getSceneMaterialCount(): Promise<number>;
  isDisposed(): Promise<boolean>;
  disposeApp(): Promise<void>;
  getErrors(): Promise<readonly string[]>;
}

/** Bind every `window.__EFW__` method to typed `page.evaluate` calls. */
export function getEfw(page: Page): EfwApi {
  return {
    isSceneReady: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.isSceneReady();
      }),

    isPhysicsReady: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.isPhysicsReady();
      }),

    getPlayerPosition: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getPlayerPosition();
      }),

    getPlayerWorldPosition: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getPlayerWorldPosition();
      }),

    getPlayerVelocity: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getPlayerVelocity();
      }),

    isGrounded: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.isGrounded();
      }),

    getFps: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getFps();
      }),

    getCameraYawPitch: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getCameraYawPitch();
      }),

    setCameraYawPitch: (yaw, pitch) =>
      page.evaluate(
        ([nextYaw, nextPitch]) => {
          const efw = window.__EFW__;
          if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
          efw.setCameraYawPitch(nextYaw, nextPitch);
        },
        [yaw, pitch] as const,
      ),

    resetPlayer: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        efw.resetPlayer();
      }),

    teleport: (chunkX, chunkZ, localX, localZ) =>
      page.evaluate(
        ([cx, cz, lx, lz]) => {
          const efw = window.__EFW__;
          if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
          efw.teleport(cx, cz, lx, lz);
        },
        [chunkX, chunkZ, localX, localZ] as const,
      ),

    setMoveSpeedMultiplier: (multiplier) =>
      page.evaluate((m) => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        efw.setMoveSpeedMultiplier(m);
      }, multiplier),

    getLoadedChunkCount: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getLoadedChunkCount();
      }),

    getLoadedChunkIds: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getLoadedChunkIds();
      }),

    getChunkHash: (chunkX, chunkZ) =>
      page.evaluate(
        ([cx, cz]) => {
          const efw = window.__EFW__;
          if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
          return efw.getChunkHash(cx, cz);
        },
        [chunkX, chunkZ] as const,
      ),

    getGroundHeightAt: (x, z) =>
      page.evaluate(
        ([localX, localZ]) => {
          const efw = window.__EFW__;
          if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
          return efw.getGroundHeightAt(localX, localZ);
        },
        [x, z] as const,
      ),

    getTerrainHeightAt: (chunkX, chunkZ, localX, localZ) =>
      page.evaluate(
        ([cx, cz, lx, lz]) => {
          const efw = window.__EFW__;
          if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
          return efw.getTerrainHeightAt(cx, cz, lx, lz);
        },
        [chunkX, chunkZ, localX, localZ] as const,
      ),

    getSceneMeshCount: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getSceneMeshCount();
      }),

    getSceneMaterialCount: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getSceneMaterialCount();
      }),

    isDisposed: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.isDisposed();
      }),

    disposeApp: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        efw.disposeApp();
      }),

    getErrors: () =>
      page.evaluate(() => {
        const efw = window.__EFW__;
        if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
        return efw.getErrors();
      }),
  };
}

/**
 * Poll until the scene and physics are both ready. SwiftShader software
 * rendering is slow, so the default budget is 30s. Tolerates `__EFW__`
 * being absent while the page glue is still booting.
 */
export async function waitForReady(page: Page, timeoutMs = 30_000): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (window.__EFW__?.isSceneReady() ?? false) &&
            (window.__EFW__?.isPhysicsReady() ?? false),
        ),
      { timeout: timeoutMs, message: 'scene and physics did not become ready in time' },
    )
    .toBe(true);
}

/** Assert every component of a Vec3 is a finite number (no NaN/Infinity). */
export function assertFiniteVec(v: Vec3, label = 'vector'): void {
  for (const axis of ['x', 'y', 'z'] as const) {
    expect(
      Number.isFinite(v[axis]),
      `${label}.${axis} must be a finite number, got ${String(v[axis])}`,
    ).toBe(true);
  }
}

/** Runtime errors captured by the page since load (console.error, window error, unhandledrejection). */
export async function getErrors(page: Page): Promise<readonly string[]> {
  return page.evaluate(() => {
    const efw = window.__EFW__;
    if (!efw) throw new Error('window.__EFW__ is not available (dev-only test interface)');
    return efw.getErrors();
  });
}

/**
 * Assert a WorldPosition obeys the canonical invariants (V1):
 * chunkX/chunkZ exact safe integers, localX/localZ in [0, CHUNK_SIZE),
 * and every field finite.
 */
export function assertWorldPosition(p: WorldPosition, label = 'world position'): void {
  for (const field of ['localX', 'localY', 'localZ'] as const) {
    expect(
      Number.isFinite(p[field]),
      `${label}.${field} must be a finite number, got ${String(p[field])}`,
    ).toBe(true);
  }
  expect(
    Number.isSafeInteger(p.chunkX),
    `${label}.chunkX must be a safe integer, got ${String(p.chunkX)}`,
  ).toBe(true);
  expect(
    Number.isSafeInteger(p.chunkZ),
    `${label}.chunkZ must be a safe integer, got ${String(p.chunkZ)}`,
  ).toBe(true);
  expect(
    p.localX >= 0 && p.localX < CHUNK_SIZE,
    `${label}.localX must be in [0, ${CHUNK_SIZE}), got ${p.localX}`,
  ).toBe(true);
  expect(
    p.localZ >= 0 && p.localZ < CHUNK_SIZE,
    `${label}.localZ must be in [0, ${CHUNK_SIZE}), got ${p.localZ}`,
  ).toBe(true);
}

/** Assert a chunk hash is a finite uint32 (integer in [0, 2^32 - 1]). */
export function assertUint32(value: number, label = 'chunk hash'): void {
  expect(
    Number.isInteger(value),
    `${label} must be an integer, got ${String(value)}`,
  ).toBe(true);
  expect(
    value >= 0 && value <= 0xff_ff_ff_ff,
    `${label} must be a uint32 in [0, 4294967295], got ${String(value)}`,
  ).toBe(true);
}

/**
 * Poll until the loaded chunk count equals `expected`. Chunk streaming and
 * disposal settle over several frames, so callers must poll rather than
 * assert immediately after a teleport.
 */
export async function waitForLoadedChunkCount(
  efw: EfwApi,
  expected: number,
  timeoutMs = 15_000,
): Promise<void> {
  await expect
    .poll(() => efw.getLoadedChunkCount(), {
      timeout: timeoutMs,
      message: `loaded chunk count did not become ${expected}`,
    })
    .toBe(expected);
}

/** Poll until a chunk reports a hash (i.e. is loaded) and return that hash. */
export async function waitForChunkHash(
  efw: EfwApi,
  chunkX: number,
  chunkZ: number,
  timeoutMs = 15_000,
): Promise<number> {
  let hash: number | null = null;
  await expect
    .poll(
      async () => {
        hash = await efw.getChunkHash(chunkX, chunkZ);
        return hash;
      },
      {
        timeout: timeoutMs,
        message: `chunk ${chunkX},${chunkZ} never reported a hash (not loaded?)`,
      },
    )
    .not.toBeNull();
  if (hash === null) {
    throw new Error(`chunk ${chunkX},${chunkZ} hash still null after successful poll`);
  }
  return hash;
}
