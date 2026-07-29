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

/** Stable string identity of a chunk, e.g. "-3,17". */
export function chunkId(chunkX: number, chunkZ: number): string {
  return `${chunkX},${chunkZ}`;
}

/** Parses a chunkId back into coordinates. Inverse of chunkId. Throws on malformed input. */
export function parseChunkId(id: string): { chunkX: number; chunkZ: number } {
  const [x, z] = id.split(',').map(Number);
  if (x === undefined || z === undefined || !Number.isSafeInteger(x) || !Number.isSafeInteger(z)) {
    throw new Error(`malformed chunk id: ${JSON.stringify(id)}`);
  }
  return { chunkX: x, chunkZ: z };
}

/**
 * Normalizes a WorldPosition so localX/localZ lie in [0, CHUNK_SIZE),
 * carrying overflow into chunkX/chunkZ. Handles negative locals and
 * locals >= CHUNK_SIZE. Result chunk coords remain safe integers for
 * any reachable input.
 */
export function normalizeWorldPosition(p: WorldPosition): WorldPosition {
  const x = worldToChunkLocal(p.chunkX * CHUNK_SIZE + p.localX);
  const z = worldToChunkLocal(p.chunkZ * CHUNK_SIZE + p.localZ);
  return {
    chunkX: x.chunk,
    chunkZ: z.chunk,
    localX: x.local,
    localY: p.localY,
    localZ: z.local,
  };
}

/** Builds a normalized WorldPosition from continuous world coordinates. */
export function worldPositionFromWorld(worldX: number, worldY: number, worldZ: number): WorldPosition {
  return normalizeWorldPosition({ chunkX: 0, chunkZ: 0, localX: worldX, localY: worldY, localZ: worldZ });
}
