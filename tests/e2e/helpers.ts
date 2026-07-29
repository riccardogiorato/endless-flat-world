import { expect, type Page } from '@playwright/test';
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
  resetPlayer(): Promise<void>;
  teleport(chunkX: number, chunkZ: number, localX?: number, localZ?: number): Promise<void>;
  setMoveSpeedMultiplier(multiplier: number): Promise<void>;
  getLoadedChunkCount(): Promise<number>;
  getLoadedChunkIds(): Promise<string[]>;
  getChunkHash(chunkX: number, chunkZ: number): Promise<number | null>;
  getSceneMeshCount(): Promise<number>;
  getSceneMaterialCount(): Promise<number>;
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
