/**
 * Deterministic seeded star field generation.
 *
 * Pure module (no Babylon imports): produces star positions on the upper
 * hemisphere of a dome so the Babylon layer can feed them into a
 * PointsCloudSystem. Same seed + count + radius always yields identical
 * positions.
 */

/** mulberry32: tiny deterministic PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StarField {
  /** Number of stars. */
  count: number;
  /** Dome radius the stars are placed on. */
  radius: number;
  /** Flat xyz positions, length count * 3. y is always >= 0 (upper dome). */
  positions: Float32Array;
}

/**
 * Generate `count` star positions on the upper hemisphere of a dome with
 * the given radius. Distribution is deterministic for a given seed.
 */
export function generateStarField(seed: number, count = 400, radius = 800): StarField {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(
      `generateStarField: count must be a non-negative integer, got ${String(count)}`,
    );
  }
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error(
      `generateStarField: radius must be a positive finite number, got ${String(radius)}`,
    );
  }
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const azimuth = rand() * 2 * Math.PI;
    // Keep stars above the horizon: y in [0.05, 1] of the dome radius.
    const yNorm = 0.05 + rand() * 0.95;
    const xzNorm = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
    positions[i * 3] = radius * xzNorm * Math.cos(azimuth);
    positions[i * 3 + 1] = radius * yNorm;
    positions[i * 3 + 2] = radius * xzNorm * Math.sin(azimuth);
  }
  return { count, radius, positions };
}
