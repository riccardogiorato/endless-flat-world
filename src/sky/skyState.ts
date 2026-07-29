/**
 * Pure deterministic sky-state sampling.
 *
 * Given a normalized time of day in [0, 24) hours, produce the full sky
 * state: period classification, sun elevation/intensity, sky/horizon/fog
 * colors, ambient intensity, and star visibility. No Babylon imports, no
 * wall-clock access — identical inputs always produce identical outputs.
 */

import { DAY_HOURS, normalizeHours } from './SimulationClock';

export type SkyPeriod = 'dawn' | 'day' | 'sunset' | 'night';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface SkyState {
  /** Normalized time of day in [0, 24) hours. */
  timeHours: number;
  period: SkyPeriod;
  /** Sun elevation in degrees: +75 at noon, 0 at 06:00/18:00, -75 at midnight. */
  sunElevationDeg: number;
  /** Sun azimuth in radians, rotating once per day. */
  sunAzimuthRad: number;
  /** Directional sun light intensity (0 at night). */
  sunIntensity: number;
  /** Hemispheric ambient light intensity (never fully 0). */
  ambientIntensity: number;
  /** Zenith sky color, linear 0-1 components. */
  skyColor: RgbColor;
  /** Horizon color, linear 0-1 components (also used for fog). */
  horizonColor: RgbColor;
  /** Fog color, linear 0-1 components. */
  fogColor: RgbColor;
  /** Star visibility factor in [0, 1]: 0 in daylight, 1 in deep night. */
  starVisibility: number;
}

/** Maximum sun elevation in degrees (reached at noon). */
export const MAX_SUN_ELEVATION_DEG = 75;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(v: number): number {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(a: RgbColor, b: RgbColor, t: number): RgbColor {
  return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) };
}

interface ColorStop {
  timeHours: number;
  sky: RgbColor;
  horizon: RgbColor;
}

const NIGHT_SKY: RgbColor = { r: 0.015, g: 0.02, b: 0.05 };
const NIGHT_HORIZON: RgbColor = { r: 0.04, g: 0.05, b: 0.1 };
const DAWN_SKY: RgbColor = { r: 0.4, g: 0.32, b: 0.45 };
const DAWN_HORIZON: RgbColor = { r: 0.98, g: 0.6, b: 0.35 };
const DAY_SKY: RgbColor = { r: 0.35, g: 0.6, b: 0.95 };
const DAY_HORIZON: RgbColor = { r: 0.7, g: 0.82, b: 0.95 };
const SUNSET_SKY: RgbColor = { r: 0.38, g: 0.28, b: 0.45 };
const SUNSET_HORIZON: RgbColor = { r: 0.95, g: 0.45, b: 0.25 };

/**
 * Ordered color keyframes over the day. The last stop mirrors the first at
 * t=24 so interpolation wraps seamlessly across midnight.
 */
const COLOR_STOPS: readonly ColorStop[] = [
  { timeHours: 0, sky: NIGHT_SKY, horizon: NIGHT_HORIZON },
  { timeHours: 5, sky: NIGHT_SKY, horizon: NIGHT_HORIZON },
  { timeHours: 6.5, sky: DAWN_SKY, horizon: DAWN_HORIZON },
  { timeHours: 8, sky: DAY_SKY, horizon: DAY_HORIZON },
  { timeHours: 16, sky: DAY_SKY, horizon: DAY_HORIZON },
  { timeHours: 18, sky: SUNSET_SKY, horizon: SUNSET_HORIZON },
  { timeHours: 20, sky: NIGHT_SKY, horizon: NIGHT_HORIZON },
  { timeHours: DAY_HOURS, sky: NIGHT_SKY, horizon: NIGHT_HORIZON },
];

function sampleColors(timeHours: number): { sky: RgbColor; horizon: RgbColor } {
  const t = normalizeHours(timeHours);
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    const a = COLOR_STOPS[i];
    const b = COLOR_STOPS[i + 1];
    if (a && b && t >= a.timeHours && t <= b.timeHours) {
      const span = b.timeHours - a.timeHours;
      const f = span === 0 ? 0 : (t - a.timeHours) / span;
      return { sky: lerpColor(a.sky, b.sky, f), horizon: lerpColor(a.horizon, b.horizon, f) };
    }
  }
  // Unreachable given the stops cover [0, 24], but stay total for safety.
  return { sky: NIGHT_SKY, horizon: NIGHT_HORIZON };
}

/** Classify the time of day into a coarse period. */
export function classifyPeriod(timeHours: number): SkyPeriod {
  const t = normalizeHours(timeHours);
  if (t >= 5 && t < 7) return 'dawn';
  if (t >= 7 && t < 17) return 'day';
  if (t >= 17 && t < 19) return 'sunset';
  return 'night';
}

/** Sun elevation in degrees: sinusoid peaking at noon, zero at 06:00/18:00. */
export function computeSunElevationDeg(timeHours: number): number {
  const t = normalizeHours(timeHours);
  return MAX_SUN_ELEVATION_DEG * Math.sin(((t - 6) / 12) * Math.PI);
}

/** Sample the complete deterministic sky state for a time of day. */
export function sampleSkyState(timeHours: number): SkyState {
  const t = normalizeHours(timeHours);
  const elevationDeg = computeSunElevationDeg(t);
  const elevationRad = (elevationDeg * Math.PI) / 180;
  const dayFactor = clamp01(Math.sin(elevationRad)); // 0 at/below horizon, 1 at noon
  const { sky, horizon } = sampleColors(t);

  return {
    timeHours: t,
    period: classifyPeriod(t),
    sunElevationDeg: elevationDeg,
    sunAzimuthRad: ((t - 6) / DAY_HOURS) * 2 * Math.PI,
    sunIntensity: 1.1 * dayFactor,
    ambientIntensity: 0.15 + 0.5 * dayFactor,
    skyColor: sky,
    horizonColor: horizon,
    fogColor: horizon,
    // Stars fade in once the sun drops a couple degrees below the horizon
    // and reach full visibility in deep night.
    starVisibility: smoothstep01((-elevationDeg - 2) / 12),
  };
}

/** Format a normalized time of day as HH:MM (24h). */
export function formatTimeHHMM(timeHours: number): string {
  const t = normalizeHours(timeHours);
  const totalMinutes = Math.floor(t * 60);
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
