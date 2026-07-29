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
 * ALGORITHM: integer-only MurmurHash3-style mixing. Every safe integer is
 * split into low/high magnitude words plus a sign bit before being folded
 * into a 32-bit state. The 32-bit output can naturally collide, but no input
 * bits are discarded and there is no artificial 2^32-coordinate repetition.
 *
 * Generation 1 retains the original uint32-coercing algorithm so existing
 * shared world identities stay reproducible. Generation 2 uses every bit.
 * Generation 3 reuses the generation-2 algorithm: the V2 terrain change
 * lives in the height field, not in the chunk hash.
 */
import { SUPPORTED_GENERATION_VERSIONS } from '../core/constants';

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;

/** 32-bit left rotation, integer-only. */
function rotl32(x: number, r: number): number {
  return ((x << r) | (x >>> (32 - r))) | 0;
}

const WORD_SIZE = 0x1_0000_0000;
const HASH_INITIAL_STATE = 0x9747b28c;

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

/**
 * Mixes every bit of one signed safe integer. Magnitude uses at most 53 bits,
 * so its high word fits in 21 bits and leaves the top bit free for the sign.
 */
function mixSafeInteger(h: number, value: number, name: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
  const magnitude = Math.abs(value);
  const low = (magnitude | 0) >>> 0;
  const highMagnitude = Math.floor(magnitude / WORD_SIZE);
  const highAndSign = (highMagnitude | (value < 0 ? 0x8000_0000 : 0)) >>> 0;
  return mixBlock(mixBlock(h, low), highAndSign);
}

/** Original generation-1 algorithm, retained strictly for compatibility. */
function hashChunkV1(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): number {
  let h = (worldSeed | 0) >>> 0;
  h = mixBlock(h, (generationVersion | 0) >>> 0);
  h = mixBlock(h, (chunkX | 0) >>> 0);
  h = mixBlock(h, (chunkZ | 0) >>> 0);
  return fmix32(h);
}

/** Generation-2/3 algorithm: includes all 53 exact bits of every safe integer. */
function hashChunkV2(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
): number {
  let h = HASH_INITIAL_STATE;
  h = mixSafeInteger(h, worldSeed, 'worldSeed');
  h = mixSafeInteger(h, generationVersion, 'generationVersion');
  h = mixSafeInteger(h, chunkX, 'chunkX');
  h = mixSafeInteger(h, chunkZ, 'chunkZ');
  return fmix32(h);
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
  for (const [value, name] of [
    [worldSeed, 'worldSeed'],
    [generationVersion, 'generationVersion'],
    [chunkX, 'chunkX'],
    [chunkZ, 'chunkZ'],
  ] as const) {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError(`${name} must be a safe integer, got ${value}`);
    }
  }

  if (generationVersion === 1) {
    return hashChunkV1(worldSeed, generationVersion, chunkX, chunkZ);
  }
  if (generationVersion === 2 || generationVersion === 3) {
    return hashChunkV2(worldSeed, generationVersion, chunkX, chunkZ);
  }
  throw new RangeError(
    `unsupported generationVersion ${generationVersion}; supported versions: ${SUPPORTED_GENERATION_VERSIONS.join(', ')}`,
  );
}

/** Maps a uint32 hash to a deterministic float in [0, 1). */
export function hashToUnitFloat(hash: number): number {
  // Divide by 2^32: 0 -> exactly 0, 0xFFFFFFFF -> just under 1. Never reaches 1.
  return (hash >>> 0) / 0x1_0000_0000;
}
