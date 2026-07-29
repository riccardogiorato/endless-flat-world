import { addChunkOffset, assertSafeChunkCoord, chunkId, parseChunkId } from './coordinates';

/**
 * Pure chunk-streaming planner — no Babylon imports, fully unit-testable.
 *
 * Radius model: Chebyshev (square) distance in chunk space.
 * - loadRadius: chunks within it MUST be loaded. Count is exactly
 *   (2*loadRadius + 1)^2 — this is the configured bound.
 * - retentionRadius (> loadRadius): chunks within it are KEPT (hysteresis,
 *   prevents load/unload thrash at the boundary); beyond it they unload.
 */

export interface ChunkPlan {
  /** Chunk ids that must be created, sorted for deterministic load order. */
  readonly toLoad: readonly string[];
  /** Chunk ids currently loaded that must be disposed, sorted. */
  readonly toUnload: readonly string[];
}

/** All chunk ids within Chebyshev loadRadius of the center chunk. */
export function desiredChunkIds(centerX: number, centerZ: number, loadRadius: number): Set<string> {
  assertSafeChunkCoord(centerX, 'centerX');
  assertSafeChunkCoord(centerZ, 'centerZ');
  if (!Number.isSafeInteger(loadRadius) || loadRadius < 0) {
    throw new RangeError(`loadRadius must be a non-negative safe integer, got ${loadRadius}`);
  }
  const ids = new Set<string>();
  for (let dx = -loadRadius; dx <= loadRadius; dx++) {
    for (let dz = -loadRadius; dz <= loadRadius; dz++) {
      const chunkX = addChunkOffset(centerX, dx, 'desired chunkX');
      const chunkZ = addChunkOffset(centerZ, dz, 'desired chunkZ');
      ids.add(chunkId(chunkX, chunkZ));
    }
  }
  return ids;
}

/**
 * Diffs the desired set against the loaded set.
 * Pure: output depends only on inputs, never on call history.
 */
export function planChunkUpdates(
  centerX: number,
  centerZ: number,
  loadRadius: number,
  retentionRadius: number,
  loaded: ReadonlySet<string>,
): ChunkPlan {
  if (!Number.isSafeInteger(retentionRadius) || retentionRadius < loadRadius) {
    throw new RangeError(
      `retentionRadius must be a safe integer >= loadRadius (${loadRadius}), got ${retentionRadius}`,
    );
  }
  const desired = desiredChunkIds(centerX, centerZ, loadRadius);

  const toLoad: string[] = [];
  for (const id of desired) {
    if (!loaded.has(id)) toLoad.push(id);
  }

  const toUnload: string[] = [];
  for (const id of loaded) {
    if (desired.has(id)) continue;
    // Strict parse: a malformed loaded id throws here instead of silently
    // lingering forever (NaN distance would never exceed retentionRadius).
    const { chunkX, chunkZ } = parseChunkId(id);
    const distance = Math.max(Math.abs(chunkX - centerX), Math.abs(chunkZ - centerZ));
    if (distance > retentionRadius) toUnload.push(id);
  }

  // Sorted output keeps load/unload order deterministic across clients.
  toLoad.sort();
  toUnload.sort();
  return { toLoad, toUnload };
}
