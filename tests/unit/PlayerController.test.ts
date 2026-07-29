import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroundHeightProvider } from '../../src/core/GroundHeightProvider';
import { PlayerController } from '../../src/player/PlayerController';

class FakeWindow {
  private readonly listeners = new Map<string, Set<(event: KeyboardEvent) => void>>();

  addEventListener(type: string, listener: (event: KeyboardEvent) => void): void {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: (event: KeyboardEvent) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  key(type: 'keydown' | 'keyup', code: string): void {
    const event = {
      code,
      repeat: false,
      preventDefault(): void {},
    } as KeyboardEvent;
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

const FLAT_GROUND: GroundHeightProvider = {
  isReady: true,
  getHeightAt: () => 0,
};

describe('PlayerController frame-rate independence', () => {
  let fakeWindow: FakeWindow;

  beforeEach(() => {
    fakeWindow = new FakeWindow();
    vi.stubGlobal('window', fakeWindow);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function simulateOneSecond(dt: number, steps: number): number {
    const player = new PlayerController(FLAT_GROUND);
    fakeWindow.key('keydown', 'KeyW');
    for (let step = 0; step < steps; step++) player.update(dt);
    fakeWindow.key('keyup', 'KeyW');
    const distance = -player.position.z;
    player.dispose();
    return distance;
  }

  it('consumes the same elapsed second at 60 FPS and 10 FPS', () => {
    const at60Fps = simulateOneSecond(1 / 60, 60);
    const at10Fps = simulateOneSecond(1 / 10, 10);

    expect(at10Fps).toBeCloseTo(at60Fps, 10);
  });

  it('does not discard elapsed time from a one-second frame', () => {
    const at60Fps = simulateOneSecond(1 / 60, 60);
    const inOneFrame = simulateOneSecond(1, 1);

    expect(inOneFrame).toBeCloseTo(at60Fps, 10);
  });

  it('bounds one update while retaining suspended-tab catch-up time', () => {
    const expectedAfterOneSecond = simulateOneSecond(1 / 120, 120);
    const expectedAfterTwoSeconds = simulateOneSecond(1 / 120, 240);

    const player = new PlayerController(FLAT_GROUND);
    fakeWindow.key('keydown', 'KeyW');
    player.update(2);
    expect(-player.position.z).toBeCloseTo(expectedAfterOneSecond, 10);

    // The second elapsed second was queued, not discarded. A later update
    // consumes it within the same bounded 120-substep budget.
    player.update(Number.MIN_VALUE);
    expect(-player.position.z).toBeCloseTo(expectedAfterTwoSeconds, 10);
    fakeWindow.key('keyup', 'KeyW');
    player.dispose();
  });
});
