/**
 * Stable seeded hashing for deterministic world generation.
 *
 * CONTRACT (implemented in V1 — do not change semantics without bumping
 * GENERATION_VERSION):
 * - Pure: same inputs always produce the same output, in every JS engine.
 * - No Math.random, no Date, no iteration-order dependence.
 * - Works for negative and positive safe-integer chunk coordinates.
 * - Output is an unsigned 32-bit integer.
 */
export function hashChunk(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): number {
  throw new Error(
    `not implemented: hashChunk(${worldSeed}, ${generationVersion}, ${chunkX}, ${chunkZ})`,
  );
}

/** Maps a uint32 hash to a deterministic float in [0, 1). */
export function hashToUnitFloat(hash: number): number {
  throw new Error(`not implemented: hashToUnitFloat(${hash})`);
}
