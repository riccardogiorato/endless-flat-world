/**
 * Pure deterministic chunk generator — the world-generation contract.
 *
 * generateChunk(worldSeed, generationVersion, chunkX, chunkZ) must ALWAYS
 * produce identical output for identical inputs:
 * - regardless of call order or previous calls (no hidden state)
 * - regardless of chunk loading order, frame rate, or travel direction
 * - for positive AND negative safe-integer chunk coordinates
 * - with no Math.random, no Date, no floating-point iteration dependence
 *
 * Any change to the output shape or values requires bumping GENERATION_VERSION.
 *
 * V1: the terrain is completely flat, so generation only derives per-chunk
 * debug data (hash + tint). Future versions add terrain data here.
 */
export interface GeneratedChunk {
  readonly chunkX: number;
  readonly chunkZ: number;
  /** Deterministic uint32 content hash — the chunk's debug/identity value. */
  readonly hash: number;
  /** Debug tint in [0,1] RGB, derived purely from the hash. */
  readonly tint: { readonly r: number; readonly g: number; readonly b: number };
}

export function generateChunk(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): GeneratedChunk {
  throw new Error(
    `not implemented: generateChunk(${worldSeed}, ${generationVersion}, ${chunkX}, ${chunkZ})`,
  );
}
