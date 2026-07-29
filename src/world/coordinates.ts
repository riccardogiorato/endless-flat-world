import { CHUNK_SIZE } from '../core/constants';
import type { WorldPosition } from '../core/types';

/**
 * Coordinate conversion between continuous world units and the canonical
 * (chunk, local) model. All functions are pure and total over finite numbers.
 *
 * Invariants:
 * - chunk coordinates are always exact safe integers
 * - local coordinates are always in [0, CHUNK_SIZE)
 * - worldX === chunkX * CHUNK_SIZE + localX (exactly, for in-range values)
 */

export interface ChunkLocal {
  chunk: number;
  local: number;
}

/** Splits one world-space axis into (chunk, local) with local in [0, CHUNK_SIZE). */
export function worldToChunkLocal(world: number): ChunkLocal {
  let chunk = Math.floor(world / CHUNK_SIZE);
  let local = world - chunk * CHUNK_SIZE;
  // Float round-off can produce local === CHUNK_SIZE for tiny negative
  // inputs (e.g. -1e-18 → chunk -1, local 64.0). Re-wrap to keep the
  // [0, CHUNK_SIZE) invariant absolute.
  if (local >= CHUNK_SIZE) {
    local = 0;
    chunk += 1;
  }
  return { chunk, local };
}

/** Recombines (chunk, local) into world units along one axis. */
export function chunkLocalToWorld(chunk: number, local: number): number {
  return chunk * CHUNK_SIZE + local;
}

/** Throws unless the value is an exact safe-integer chunk coordinate. */
export function assertSafeChunkCoord(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, got ${value}`);
  }
}

/** Adds an integer chunk offset without silently leaving the exact-integer range. */
export function addChunkOffset(base: number, offset: number, name = 'chunk coordinate'): number {
  assertSafeChunkCoord(base, `${name} base`);
  assertSafeChunkCoord(offset, `${name} offset`);
  const result = base + offset;
  assertSafeChunkCoord(result, name);
  return result;
}

/** Stable string identity of a chunk, e.g. "-3,17". */
export function chunkId(chunkX: number, chunkZ: number): string {
  return `${chunkX},${chunkZ}`;
}

/** Parses a chunkId back into coordinates. Inverse of chunkId. Throws on malformed input. */
export function parseChunkId(id: string): { chunkX: number; chunkZ: number } {
  const parts = id.split(',');
  const [x, z] = parts.map(Number);
  if (
    parts.length !== 2 ||
    !parts.every((p) => /^-?\d+$/.test(p)) ||
    !Number.isSafeInteger(x) ||
    !Number.isSafeInteger(z)
  ) {
    throw new Error(`malformed chunk id: ${JSON.stringify(id)}`);
  }
  return { chunkX: x as number, chunkZ: z as number };
}

/**
 * Normalizes a WorldPosition so localX/localZ lie in [0, CHUNK_SIZE),
 * carrying overflow into chunkX/chunkZ. Handles negative locals and
 * locals >= CHUNK_SIZE.
 *
 * Reachable domain: |chunk * CHUNK_SIZE + local| must stay well below
 * 2^53 world units. Beyond that, float64 can't represent local offsets
 * and the carried chunk could exceed the safe-integer range — so the
 * result is asserted and the function throws rather than corrupting
 * the canonical position silently.
 */
export function normalizeWorldPosition(p: WorldPosition): WorldPosition {
  assertSafeChunkCoord(p.chunkX, 'chunkX');
  assertSafeChunkCoord(p.chunkZ, 'chunkZ');
  // Normalize only the LOCAL component, then carry its small integer delta
  // into the chunk address. Recombining chunk * CHUNK_SIZE first would erase
  // local precision near the safe-integer limits.
  const x = worldToChunkLocal(p.localX);
  const z = worldToChunkLocal(p.localZ);
  const chunkX = addChunkOffset(p.chunkX, x.chunk, 'normalized chunkX');
  const chunkZ = addChunkOffset(p.chunkZ, z.chunk, 'normalized chunkZ');
  return {
    chunkX,
    chunkZ,
    localX: x.local,
    localY: p.localY,
    localZ: z.local,
  };
}

/** Builds a normalized WorldPosition from continuous world coordinates. */
export function worldPositionFromWorld(worldX: number, worldY: number, worldZ: number): WorldPosition {
  return normalizeWorldPosition({ chunkX: 0, chunkZ: 0, localX: worldX, localY: worldY, localZ: worldZ });
}
