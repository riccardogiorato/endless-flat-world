/**
 * Stable seeded hashing for deterministic world generation.
 *
 * CONTRACT (implemented in V1 — do not change semantics without bumping
 * GENERATION_VERSION):
 * - Pure: same inputs always produce the same output, in every JS engine.
 * - No Math.random, no Date, no iteration-order dependence.
 * - Works for negative and positive safe-integer chunk coordinates.
 * - Output is an unsigned 32-bit integer.
 *
 * ALGORITHM: integer-only MurmurHash3-style mixing. Each input is coerced
 * to uint32 and folded into a 32-bit state with Math.imul/rotations, then
 * an fmix32 avalanche finalizer cascades every input bit into every output
 * bit. Every mixing step is a bijection mod 2^32 in both the state and the
 * mixed block (all multipliers are odd), so changing ANY single input is
 * guaranteed to change the hash.
 */

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;

/** 32-bit left rotation, integer-only. */
function rotl32(x: number, r: number): number {
  return ((x << r) | (x >>> (32 - r))) | 0;
}

/**
 * Coerces an input to uint32. `| 0` applies ToInt32 — two's-complement
 * truncation mod 2^32 — so NEGATIVE chunk coordinates map to their unsigned
 * wrap-around (e.g. -1 -> 0xFFFFFFFF) and coordinates beyond 32 bits wrap
 * mod 2^32 (e.g. Number.MAX_SAFE_INTEGER -> 0xFFFFFFFF). Deterministic in
 * every JS engine; the hash needs determinism, not injectivity beyond 32 bits.
 */
function toUint32(value: number): number {
  return (value | 0) >>> 0;
}

/** MurmurHash3 body step: mixes one uint32 block k into the hash state h. */
function mixBlock(h: number, k: number): number {
  let kk = Math.imul(k, C1);
  kk = rotl32(kk, 15);
  kk = Math.imul(kk, C2);
  let hh = h ^ kk;
  hh = rotl32(hh, 13);
  hh = (Math.imul(hh, 5) + 0xe6546b64) | 0;
  return hh;
}

/** MurmurHash3 fmix32 avalanche finalizer. */
function fmix32(h: number): number {
  let x = h >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

export function hashChunk(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): number {
  let h = toUint32(worldSeed);
  h = mixBlock(h, toUint32(generationVersion));
  h = mixBlock(h, toUint32(chunkX));
  h = mixBlock(h, toUint32(chunkZ));
  return fmix32(h);
}

/** Maps a uint32 hash to a deterministic float in [0, 1). */
export function hashToUnitFloat(hash: number): number {
  // Divide by 2^32: 0 -> exactly 0, 0xFFFFFFFF -> just under 1. Never reaches 1.
  return (hash >>> 0) / 0x1_0000_0000;
}
