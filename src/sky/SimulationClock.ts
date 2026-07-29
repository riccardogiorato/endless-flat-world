/**
 * Pure deterministic simulation clock for the sky lab.
 *
 * The clock is fully decoupled from wall-clock time: it only advances when
 * `advance(deltaSeconds)` is called with an explicit real-time delta. Time
 * is normalized to the [0, 24) hour range. Pause/resume, a speed
 * multiplier, and direct time setting are supported.
 */

/** Hours in one full day cycle. */
export const DAY_HOURS = 24;

/**
 * Game hours advanced per real second at speed 1x.
 * 1/60 means one real second advances the sky by one game minute, so a full
 * day cycle takes 24 real minutes at 1x speed.
 */
export const HOURS_PER_REAL_SECOND = 1 / 60;

/** Wrap an hour value into the normalized [0, 24) range. */
export function normalizeHours(hours: number): number {
  if (!Number.isFinite(hours)) {
    throw new Error(`normalizeHours: hours must be finite, got ${String(hours)}`);
  }
  const wrapped = ((hours % DAY_HOURS) + DAY_HOURS) % DAY_HOURS;
  // Avoid negative zero leaking into diagnostics/formatting.
  return wrapped === 0 ? 0 : wrapped;
}

export class SimulationClock {
  private timeHours: number;
  private speed = 1;
  private running = true;

  constructor(initialHours = 12) {
    this.timeHours = normalizeHours(initialHours);
  }

  /** Current normalized time of day in [0, 24) hours. */
  getTimeHours(): number {
    return this.timeHours;
  }

  /**
   * Advance the clock by an explicit real-time delta in seconds.
   * No-op while paused. Deterministic: identical call sequences produce
   * identical times regardless of when they are executed.
   */
  advance(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new Error(
        `SimulationClock.advance: deltaSeconds must be a finite non-negative number, got ${String(deltaSeconds)}`,
      );
    }
    if (!this.running) return;
    this.timeHours = normalizeHours(
      this.timeHours + deltaSeconds * this.speed * HOURS_PER_REAL_SECOND,
    );
  }

  pause(): void {
    this.running = false;
  }

  resume(): void {
    this.running = true;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** Speed multiplier. Must be finite and >= 0 (0 freezes progression). */
  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed < 0) {
      throw new Error(
        `SimulationClock.setSpeed: speed must be a finite non-negative number, got ${String(speed)}`,
      );
    }
    this.speed = speed;
  }

  getSpeed(): number {
    return this.speed;
  }

  /** Jump directly to a time of day; the value is normalized to [0, 24). */
  setTimeHours(hours: number): void {
    this.timeHours = normalizeHours(hours);
  }
}
