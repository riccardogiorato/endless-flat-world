import { describe, expect, it } from 'vitest';

import {
  DAY_HOURS,
  HOURS_PER_REAL_SECOND,
  SimulationClock,
  normalizeHours,
} from '../../src/sky/SimulationClock';
import {
  MAX_SUN_ELEVATION_DEG,
  classifyPeriod,
  computeSunElevationDeg,
  formatTimeHHMM,
  sampleSkyState,
} from '../../src/sky/skyState';
import { generateStarField, mulberry32 } from '../../src/sky/stars';

describe('normalizeHours', () => {
  it('keeps in-range values unchanged', () => {
    expect(normalizeHours(0)).toBe(0);
    expect(normalizeHours(12)).toBe(12);
    expect(normalizeHours(23.999)).toBeCloseTo(23.999, 10);
  });

  it('wraps values above 24 into [0, 24)', () => {
    expect(normalizeHours(24)).toBe(0);
    expect(normalizeHours(25.5)).toBeCloseTo(1.5, 10);
    expect(normalizeHours(48)).toBe(0);
  });

  it('wraps negative values into [0, 24)', () => {
    expect(normalizeHours(-1)).toBeCloseTo(23, 10);
    expect(normalizeHours(-24)).toBe(0);
    expect(normalizeHours(-25)).toBeCloseTo(23, 10);
  });

  it('rejects non-finite input', () => {
    expect(() => normalizeHours(Number.NaN)).toThrow();
    expect(() => normalizeHours(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('SimulationClock', () => {
  it('starts at the given normalized time', () => {
    expect(new SimulationClock(12).getTimeHours()).toBe(12);
    expect(new SimulationClock(26).getTimeHours()).toBeCloseTo(2, 10);
    expect(new SimulationClock(-2).getTimeHours()).toBeCloseTo(22, 10);
  });

  it('advances deterministically with explicit deltas', () => {
    const clock = new SimulationClock(12);
    clock.advance(60); // 60 real seconds at 1x = 1 game hour
    expect(clock.getTimeHours()).toBeCloseTo(12 + 60 * HOURS_PER_REAL_SECOND, 10);
    clock.advance(60);
    expect(clock.getTimeHours()).toBeCloseTo(14, 10);
  });

  it('is independent of wall-clock time (same deltas, same result)', () => {
    const a = new SimulationClock(0);
    const b = new SimulationClock(0);
    for (const dt of [0.016, 0.5, 2, 0.001]) {
      a.advance(dt);
      b.advance(dt);
    }
    expect(a.getTimeHours()).toBe(b.getTimeHours());
  });

  it('wraps progression across midnight', () => {
    const clock = new SimulationClock(23.5);
    clock.advance(60); // +1 game hour
    expect(clock.getTimeHours()).toBeCloseTo(0.5, 10);
  });

  it('does not advance while paused and resumes cleanly', () => {
    const clock = new SimulationClock(12);
    clock.pause();
    expect(clock.isRunning()).toBe(false);
    clock.advance(600);
    expect(clock.getTimeHours()).toBe(12);
    clock.resume();
    expect(clock.isRunning()).toBe(true);
    clock.advance(60);
    expect(clock.getTimeHours()).toBeCloseTo(13, 10);
  });

  it('applies the speed multiplier to progression', () => {
    const clock = new SimulationClock(12);
    clock.setSpeed(4);
    expect(clock.getSpeed()).toBe(4);
    clock.advance(60); // 60s * 4x = 4 game hours
    expect(clock.getTimeHours()).toBeCloseTo(16, 10);
  });

  it('speed 0 freezes progression', () => {
    const clock = new SimulationClock(12);
    clock.setSpeed(0);
    clock.advance(3600);
    expect(clock.getTimeHours()).toBe(12);
  });

  it('rejects invalid speed and delta values', () => {
    const clock = new SimulationClock(12);
    expect(() => clock.setSpeed(-1)).toThrow();
    expect(() => clock.setSpeed(Number.NaN)).toThrow();
    expect(() => clock.advance(-0.1)).toThrow();
    expect(() => clock.advance(Number.NaN)).toThrow();
  });

  it('supports direct time setting with normalization', () => {
    const clock = new SimulationClock(12);
    clock.setTimeHours(6.25);
    expect(clock.getTimeHours()).toBeCloseTo(6.25, 10);
    clock.setTimeHours(30);
    expect(clock.getTimeHours()).toBeCloseTo(6, 10);
    clock.setTimeHours(-6);
    expect(clock.getTimeHours()).toBeCloseTo(18, 10);
  });
});

describe('classifyPeriod', () => {
  it('classifies representative times', () => {
    expect(classifyPeriod(6)).toBe('dawn');
    expect(classifyPeriod(12)).toBe('day');
    expect(classifyPeriod(18)).toBe('sunset');
    expect(classifyPeriod(0)).toBe('night');
    expect(classifyPeriod(23)).toBe('night');
  });
});

describe('computeSunElevationDeg', () => {
  it('peaks at noon and bottoms out at midnight', () => {
    expect(computeSunElevationDeg(12)).toBeCloseTo(MAX_SUN_ELEVATION_DEG, 6);
    expect(computeSunElevationDeg(0)).toBeCloseTo(-MAX_SUN_ELEVATION_DEG, 6);
  });

  it('crosses the horizon at 06:00 and 18:00', () => {
    expect(computeSunElevationDeg(6)).toBeCloseTo(0, 6);
    expect(computeSunElevationDeg(18)).toBeCloseTo(0, 6);
  });
});

describe('sampleSkyState', () => {
  it('normalizes the sampled time', () => {
    expect(sampleSkyState(26).timeHours).toBeCloseTo(2, 10);
    expect(sampleSkyState(-1).timeHours).toBeCloseTo(23, 10);
  });

  it('is deterministic for identical inputs', () => {
    expect(sampleSkyState(7.5)).toEqual(sampleSkyState(7.5));
  });

  it('dawn (06:00): low sun, warm horizon, no stars', () => {
    const state = sampleSkyState(6);
    expect(state.period).toBe('dawn');
    expect(state.sunElevationDeg).toBeCloseTo(0, 6);
    expect(state.sunIntensity).toBeCloseTo(0, 6);
    expect(state.horizonColor.r).toBeGreaterThan(state.horizonColor.b);
    expect(state.starVisibility).toBe(0);
  });

  it('noon (12:00): high sun, blue sky, full light, no stars', () => {
    const state = sampleSkyState(12);
    expect(state.period).toBe('day');
    expect(state.sunElevationDeg).toBeCloseTo(MAX_SUN_ELEVATION_DEG, 6);
    expect(state.sunIntensity).toBeGreaterThan(1);
    expect(state.ambientIntensity).toBeGreaterThan(0.6);
    expect(state.skyColor.b).toBeGreaterThan(state.skyColor.r);
    expect(state.starVisibility).toBe(0);
  });

  it('sunset (18:00): sun at horizon, warm horizon, no stars yet', () => {
    const state = sampleSkyState(18);
    expect(state.period).toBe('sunset');
    expect(state.sunElevationDeg).toBeCloseTo(0, 6);
    expect(state.horizonColor.r).toBeGreaterThan(state.horizonColor.b);
    expect(state.starVisibility).toBe(0);
  });

  it('night (00:00): sun below horizon, dark sky, full stars', () => {
    const state = sampleSkyState(0);
    expect(state.period).toBe('night');
    expect(state.sunElevationDeg).toBeCloseTo(-MAX_SUN_ELEVATION_DEG, 6);
    expect(state.sunIntensity).toBe(0);
    expect(state.ambientIntensity).toBeCloseTo(0.15, 6);
    expect(state.skyColor.b).toBeLessThan(0.1);
    expect(state.starVisibility).toBe(1);
  });

  it('stars fade in progressively after sunset', () => {
    const atSunset = sampleSkyState(18).starVisibility;
    const early = sampleSkyState(18.5).starVisibility;
    const later = sampleSkyState(19.5).starVisibility;
    const deep = sampleSkyState(22).starVisibility;
    expect(atSunset).toBe(0);
    expect(early).toBeGreaterThan(atSunset);
    expect(later).toBeGreaterThan(early);
    expect(deep).toBe(1);
  });

  it('all color components stay within [0, 1] across the day', () => {
    for (let t = 0; t < DAY_HOURS; t += 0.25) {
      const state = sampleSkyState(t);
      for (const color of [state.skyColor, state.horizonColor, state.fogColor]) {
        for (const component of [color.r, color.g, color.b]) {
          expect(component).toBeGreaterThanOrEqual(0);
          expect(component).toBeLessThanOrEqual(1);
        }
      }
      expect(state.starVisibility).toBeGreaterThanOrEqual(0);
      expect(state.starVisibility).toBeLessThanOrEqual(1);
    }
  });
});

describe('formatTimeHHMM', () => {
  it('formats normalized times as HH:MM', () => {
    expect(formatTimeHHMM(0)).toBe('00:00');
    expect(formatTimeHHMM(6.5)).toBe('06:30');
    expect(formatTimeHHMM(12)).toBe('12:00');
    expect(formatTimeHHMM(23.999)).toBe('23:59');
    expect(formatTimeHHMM(25.5)).toBe('01:30');
  });
});

describe('mulberry32', () => {
  it('is deterministic for a given seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      expect(a()).toBe(b());
    }
  });

  it('produces values in [0, 1)', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 1000; i++) {
      const v = rand();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('differs across seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toBe(b());
  });
});

describe('generateStarField', () => {
  it('is deterministic for the same seed', () => {
    const a = generateStarField(1234, 50, 800);
    const b = generateStarField(1234, 50, 800);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
  });

  it('differs across seeds', () => {
    const a = generateStarField(1, 10, 800);
    const b = generateStarField(2, 10, 800);
    expect(Array.from(a.positions)).not.toEqual(Array.from(b.positions));
  });

  it('places every star on the upper hemisphere of the dome', () => {
    const field = generateStarField(99, 200, 800);
    expect(field.positions.length).toBe(200 * 3);
    for (let i = 0; i < 200; i++) {
      const x = field.positions[i * 3] ?? 0;
      const y = field.positions[i * 3 + 1] ?? 0;
      const z = field.positions[i * 3 + 2] ?? 0;
      expect(y).toBeGreaterThan(0);
      expect(Math.hypot(x, y, z)).toBeCloseTo(800, 3);
    }
  });

  it('rejects invalid arguments', () => {
    expect(() => generateStarField(1, -1)).toThrow();
    expect(() => generateStarField(1, 10, 0)).toThrow();
  });
});
