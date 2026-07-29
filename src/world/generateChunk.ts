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
import { assertSafeChunkCoord } from './coordinates';
import { hashChunk, hashToUnitFloat } from './hash';

export interface GeneratedChunk {
  readonly chunkX: number;
  readonly chunkZ: number;
  /** Deterministic uint32 content hash — the chunk's debug/identity value. */
  readonly hash: number;
  /** Debug tint in [0,1] RGB, derived purely from the hash. */
  readonly tint: { readonly r: number; readonly g: number; readonly b: number };
}

// Distinct odd salts decorrelate the three tint channels from each other
// and from the content hash itself (golden-ratio / sqrt-2 fractional bits).
const TINT_SALT_R = 0x9e3779b1;
const TINT_SALT_G = 0x7f4a7c15;
const TINT_SALT_B = 0x6a09e667;

/**
 * Extra integer-only avalanche pass (murmur3 fmix-style) deriving an
 * independent uint32 stream from the content hash for one tint channel.
 * Bijective in `hash`, so distinct chunk hashes stay distinct per channel.
 */
function mixTintChannel(hash: number, salt: number): number {
  let h = (hash ^ salt) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Maps a uint32 channel stream into [0.25, 0.75): hashToUnitFloat gives
 * [0, 1), then scale/offset keeps tints in a pleasant mid-range — never
 * pitch black, never blown out — while staying fully deterministic.
 */
function tintChannel(hash: number, salt: number): number {
  return 0.25 + 0.5 * hashToUnitFloat(mixTintChannel(hash, salt));
}

export function generateChunk(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): GeneratedChunk {
  // Seed/version must be exact integers too: hashChunk coerces via ToInt32,
  // so 0 ≡ 2^32 and 1 ≡ 1.5 would silently produce identical worlds.
  assertSafeChunkCoord(worldSeed, 'worldSeed');
  assertSafeChunkCoord(generationVersion, 'generationVersion');
  assertSafeChunkCoord(chunkX, 'chunkX');
  assertSafeChunkCoord(chunkZ, 'chunkZ');
  const hash = hashChunk(worldSeed, generationVersion, chunkX, chunkZ);
  return {
    chunkX,
    chunkZ,
    hash,
    tint: {
      r: tintChannel(hash, TINT_SALT_R),
      g: tintChannel(hash, TINT_SALT_G),
      b: tintChannel(hash, TINT_SALT_B),
    },
  };
}
