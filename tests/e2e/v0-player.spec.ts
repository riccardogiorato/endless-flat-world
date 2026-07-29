import { expect, test } from '@playwright/test';
import { assertFiniteVec, getEfw, getErrors, waitForReady } from './helpers';

/**
 * V0 acceptance tests for /lab/player: a player capsule on a flat
 * 1024x1024 ground plane (top surface y = 0), spawn at (0, 0, 0).
 * Walk 4 u/s, run 8 u/s, Space to jump.
 *
 * All driving/inspection goes through the dev-only `window.__EFW__`
 * interface — no screenshots, no pixel comparison.
 */

const GROUND_Y = 0;
const GROUND_EPSILON = 0.1;

test.describe('V0 /lab/player', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/lab/player');
    // Acceptance item 1: poll until scene + physics ready (30s for SwiftShader).
    await waitForReady(page, 30_000);
  });

  // Acceptance item 9: at the end of EVERY test the captured runtime
  // errors (console.error, window error, unhandledrejection) must be empty.
  test.afterEach(async ({ page }) => {
    const errors = await getErrors(page);
    expect(errors, `runtime errors captured during test:\n${errors.join('\n')}`).toEqual([]);
  });

  test('loads: scene and physics become ready', async ({ page }) => {
    // beforeEach already navigated and polled to readiness; assert end state.
    const efw = getEfw(page);
    expect(await efw.isSceneReady()).toBe(true);
    expect(await efw.isPhysicsReady()).toBe(true);
  });

  test('settles under gravity onto the ground plane', async ({ page }) => {
    const efw = getEfw(page);
    await expect
      .poll(
        async () => {
          const grounded = await efw.isGrounded();
          const pos = await efw.getPlayerPosition();
          assertFiniteVec(pos, 'position');
          return grounded && Math.abs(pos.y - GROUND_Y) <= GROUND_EPSILON;
        },
        { timeout: 5_000, message: 'player did not settle on the ground within 5s' },
      )
      .toBe(true);
  });

  test('moves forward while KeyW is held', async ({ page }) => {
    const efw = getEfw(page);
    const start = await efw.getPlayerPosition();
    assertFiniteVec(start, 'start position');

    await page.keyboard.down('KeyW');
    await page.waitForTimeout(3_000);
    await page.keyboard.up('KeyW');

    const end = await efw.getPlayerPosition();
    assertFiniteVec(end, 'end position');

    // Walk is 4 u/s, so 3s should cover ~12 units; require > 5 for headroom.
    const horizontal = Math.hypot(end.x - start.x, end.z - start.z);
    expect(
      horizontal,
      `expected > 5 units of horizontal displacement after 3s of KeyW, got ${horizontal}`,
    ).toBeGreaterThan(5);
  });

  test('strafes screen-right with KeyD (not mirrored)', async ({ page }) => {
    const efw = getEfw(page);
    const start = await efw.getPlayerPosition();
    assertFiniteVec(start, 'start position');

    await page.keyboard.down('KeyD');
    await page.waitForTimeout(1_500);
    await page.keyboard.up('KeyD');

    const end = await efw.getPlayerPosition();
    assertFiniteVec(end, 'end position');

    // Default camera yaw = 0 looks toward -Z, so screen-right is -X
    // (right = cross(up, forward)). A mirrored strafe moves +X instead.
    expect(
      end.x - start.x,
      `KeyD must move toward screen-right (-X at default yaw), got dx=${end.x - start.x}`,
    ).toBeLessThan(-1);
    // Forward/back axis must stay near zero while pure strafing.
    expect(Math.abs(end.z - start.z)).toBeLessThan(1);
  });

  test('mouse look follows the mouse (not inverted)', async ({ page }) => {
    const efw = getEfw(page);

    // Simulate pointer lock so the rig processes synthetic mousemove events.
    await page.evaluate(() => {
      const canvas = document.getElementById('app');
      Object.defineProperty(document, 'pointerLockElement', {
        get: () => canvas,
        configurable: true,
      });
    });

    const before = await efw.getCameraYawPitch();

    // Mouse RIGHT (movementX > 0) must turn the view right: yaw increases
    // (view direction is (-sin yaw, -cos yaw); screen-right at yaw 0 is -X).
    await page.evaluate(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 200 }));
    });
    const afterRight = await efw.getCameraYawPitch();
    expect(
      afterRight.yaw,
      `mouse right must increase yaw (turn view right); before=${before.yaw}, after=${afterRight.yaw}`,
    ).toBeGreaterThan(before.yaw);

    // Mouse UP (movementY < 0) must look up: pitch increases.
    await page.evaluate(() => {
      document.dispatchEvent(new MouseEvent('mousemove', { movementY: -200 }));
    });
    const afterUp = await efw.getCameraYawPitch();
    expect(
      afterUp.pitch,
      `mouse up must increase pitch (look up); before=${afterRight.pitch}, after=${afterUp.pitch}`,
    ).toBeGreaterThan(afterRight.pitch);
  });

  test('never falls through the ground while idling', async ({ page }) => {
    const efw = getEfw(page);
    // Idle 5s, sampling every 250ms; y must never drop below the surface.
    for (let sample = 0; sample < 20; sample++) {
      const pos = await efw.getPlayerPosition();
      assertFiniteVec(pos, `position[sample ${sample}]`);
      expect(
        pos.y,
        `y must never fall below -0.1 (sample ${sample}), got ${pos.y}`,
      ).toBeGreaterThanOrEqual(-GROUND_EPSILON);
      await page.waitForTimeout(250);
    }
  });

  test('jumps with Space and lands back on the ground', async ({ page }) => {
    const efw = getEfw(page);
    await expect
      .poll(() => efw.isGrounded(), { timeout: 5_000, message: 'player not grounded before jump' })
      .toBe(true);

    // The jump arc is ~0.67s of SIM time; under SwiftShader warm-up the
    // first poll sample can land after the whole arc finished. Re-press
    // Space whenever the player is grounded until a jump is observed.
    await expect
      .poll(
        async () => {
          const pos = await efw.getPlayerPosition();
          assertFiniteVec(pos, 'jump position');
          if (pos.y < 0.05 && (await efw.isGrounded())) {
            await page.keyboard.press('Space');
          }
          return pos.y;
        },
        {
          timeout: 15_000,
          intervals: [100, 250, 500],
          message: 'player never rose above y = 0.9 after repeated Space',
        },
      )
      .toBeGreaterThan(0.9);

    // After that, the player must be grounded at y ~ 0 again (same
    // SwiftShader slowdown margin as above).
    await expect
      .poll(
        async () => {
          const grounded = await efw.isGrounded();
          const pos = await efw.getPlayerPosition();
          assertFiniteVec(pos, 'landing position');
          return grounded && Math.abs(pos.y - GROUND_Y) <= GROUND_EPSILON;
        },
        { timeout: 8_000, message: 'player did not land back on the ground' },
      )
      .toBe(true);
  });

  test('stays finite and error-free during 30s of continuous movement', async ({ page }) => {
    const efw = getEfw(page);
    const start = await efw.getPlayerPosition();
    assertFiniteVec(start, 'start position');

    // 3x speed keeps the displacement signal comfortably above tolerance
    // under software-rendered browser timing.
    // Worst case 30s sim * 12 u/s = 360 units still fits the 1024 ground.
    await efw.setMoveSpeedMultiplier(3);

    await page.keyboard.down('KeyW');
    try {
      for (let elapsedMs = 2_000; elapsedMs <= 30_000; elapsedMs += 2_000) {
        await page.waitForTimeout(2_000);
        const pos = await efw.getPlayerPosition();
        const vel = await efw.getPlayerVelocity();
        assertFiniteVec(pos, `position@${elapsedMs}ms`);
        assertFiniteVec(vel, `velocity@${elapsedMs}ms`);
        const errors = await getErrors(page);
        expect(errors, `runtime errors after ${elapsedMs}ms of movement`).toEqual([]);
      }
    } finally {
      await page.keyboard.up('KeyW');
    }

    const end = await efw.getPlayerPosition();
    assertFiniteVec(end, 'end position');

    // 30s at 12 u/s (3x walk) is ~360 units of sim distance; even a 5x
    // sim slowdown clears 50. The 1024-wide ground leaves ample room.
    const horizontal = Math.hypot(end.x - start.x, end.z - start.z);
    expect(
      horizontal,
      `expected > 50 units of horizontal displacement after 30s of KeyW, got ${horizontal}`,
    ).toBeGreaterThan(50);
  });

  test('resetPlayer restores spawn position and zero velocity', async ({ page }) => {
    const efw = getEfw(page);

    // Move somewhere away from spawn first.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1_000);
    await page.keyboard.up('KeyW');

    await efw.resetPlayer();

    await expect
      .poll(
        async () => {
          const pos = await efw.getPlayerPosition();
          const vel = await efw.getPlayerVelocity();
          assertFiniteVec(pos, 'reset position');
          assertFiniteVec(vel, 'reset velocity');
          const distanceFromSpawn = Math.hypot(pos.x, pos.y, pos.z);
          const speed = Math.hypot(vel.x, vel.y, vel.z);
          return distanceFromSpawn <= 0.5 && speed < 0.1;
        },
        { timeout: 10_000, message: 'player did not return to rest at spawn after resetPlayer()' },
      )
      .toBe(true);
  });

  test('reports finite position and velocity (no NaN/Infinity)', async ({ page }) => {
    const efw = getEfw(page);
    assertFiniteVec(await efw.getPlayerPosition(), 'position');
    assertFiniteVec(await efw.getPlayerVelocity(), 'velocity');
  });

  test('captures no runtime errors during basic play', async ({ page }) => {
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(1_000);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('Space');
    await page.waitForTimeout(1_500);

    const errors = await getErrors(page);
    expect(errors, `runtime errors captured during basic play:\n${errors.join('\n')}`).toEqual([]);
  });

  test('disposes every owned resource and reloads cleanly', async ({ page }) => {
    const efw = getEfw(page);
    expect(await efw.getSceneMeshCount()).toBeGreaterThan(0);
    expect(await efw.getSceneMaterialCount()).toBeGreaterThan(0);

    await efw.disposeApp();

    expect(await efw.isDisposed()).toBe(true);
    expect(await efw.getSceneMeshCount()).toBe(0);
    expect(await efw.getSceneMaterialCount()).toBe(0);

    await page.reload();
    await waitForReady(page, 30_000);
    expect(await efw.isDisposed()).toBe(false);
    expect(await efw.getSceneMeshCount()).toBeGreaterThan(0);
  });
});
