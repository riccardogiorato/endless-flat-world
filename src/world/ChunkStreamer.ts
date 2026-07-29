import type { Scene } from '@babylonjs/core';
import { CHUNK_SIZE } from '../core/constants';
import type { GroundHeightProvider } from '../core/GroundHeightProvider';
import { desiredChunkIds, planChunkUpdates } from './ChunkPlanner';
import { createChunkMesh, type ChunkMeshHandle } from './ChunkMeshFactory';
import { assertSafeChunkCoord, chunkId, parseChunkId } from './coordinates';
import { generateChunk } from './generateChunk';
import { terrainHeight } from './terrainHeight';

export interface ChunkStreamerOptions {
  worldSeed: number;
  generationVersion: number;
  /** Chebyshev radius (in chunks) that must stay loaded. Default 4 → exactly 81 loaded. */
  loadRadius?: number;
  /**
   * Chebyshev radius (in chunks) within which loaded chunks are KEPT.
   * Default 6. Must be >= loadRadius; the gap is the hysteresis band that
   * prevents load/unload thrash at the boundary.
   */
  retentionRadius?: number;
  /** Per-chunk tint from generation. Default false. */
  debugTint?: boolean;
  /** Chunk border edges. Default false. */
  debugBorders?: boolean;
}

const DEFAULT_LOAD_RADIUS = 4;
const DEFAULT_RETENTION_RADIUS = 6;

/** One loaded chunk: identity, generation hash, and its scene resources. */
interface LoadedChunk {
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly hash: number;
  readonly handle: ChunkMeshHandle;
}

/**
 * V1/V2 ground: streams deterministic chunks around a center chunk.
 *
 * Render-origin model: chunk meshes live in origin-relative simulation
 * space. The mesh for chunk (cx, cz) sits at
 * ((cx - centerX) * CHUNK_SIZE + CHUNK_SIZE / 2, 0, same for z) — the
 * CURRENT center chunk is the render origin. Every setCenter repositions
 * all loaded meshes; the shift is an exact multiple of CHUNK_SIZE, so
 * rendered coordinates stay tiny (no float drift) no matter how far the
 * player travels.
 *
 * Streaming is synchronous and event-driven: flat chunks generate
 * instantly, so setCenter diffs, disposes, creates, and repositions in one
 * call. There is no per-frame method and no per-chunk observer.
 */
export class ChunkStreamer implements GroundHeightProvider {
  /** Height queries are pure functions of the seed; always answerable. */
  readonly isReady: boolean = true;
  readonly loadRadius: number;
  readonly retentionRadius: number;
  readonly worldSeed: number;
  readonly generationVersion: number;

  private readonly scene: Scene;
  private readonly debugTint: boolean;
  private readonly debugBorders: boolean;
  private readonly loaded = new Map<string, LoadedChunk>();
  private disposed = false;
  /** Current render-origin chunk; height queries are relative to it. */
  private centerChunkX = 0;
  private centerChunkZ = 0;

  constructor(scene: Scene, options: ChunkStreamerOptions) {
    this.scene = scene;
    this.worldSeed = options.worldSeed;
    this.generationVersion = options.generationVersion;
    this.loadRadius = options.loadRadius ?? DEFAULT_LOAD_RADIUS;
    this.retentionRadius = options.retentionRadius ?? DEFAULT_RETENTION_RADIUS;
    this.debugTint = options.debugTint ?? false;
    this.debugBorders = options.debugBorders ?? false;

    if (!Number.isSafeInteger(this.loadRadius) || this.loadRadius < 0) {
      throw new RangeError(`loadRadius must be a non-negative safe integer, got ${this.loadRadius}`);
    }
    if (!Number.isSafeInteger(this.retentionRadius) || this.retentionRadius < this.loadRadius) {
      throw new RangeError(
        `retentionRadius must be a safe integer >= loadRadius (${this.loadRadius}), got ${this.retentionRadius}`,
      );
    }
  }

  /**
   * Re-centers streaming on a canonical chunk coordinate. Called once at
   * start and after every player chunk crossing / teleport.
   *
   * Flow: plan against the loaded set → dispose toUnload chunks → create
   * toLoad chunks in the plan's sorted (deterministic) order → reposition
   * all loaded meshes relative to the new center.
   *
   * `force: true` bypasses the retention hysteresis and unloads everything
   * outside the desired set. Use it for teleports: hysteresis exists to
   * prevent thrash while WALKING near a boundary; across a discontinuous
   * jump it only pins stale chunks, and the loaded count must return to
   * exactly (2*loadRadius + 1)^2.
   */
  setCenter(chunkX: number, chunkZ: number, options?: { force?: boolean }): void {
    assertSafeChunkCoord(chunkX, 'chunkX');
    assertSafeChunkCoord(chunkZ, 'chunkZ');
    if (this.disposed) {
      throw new Error('ChunkStreamer.setCenter called after dispose()');
    }

    const plan = planChunkUpdates(
      chunkX,
      chunkZ,
      this.loadRadius,
      this.retentionRadius,
      new Set(this.loaded.keys()),
    );

    let toUnload = plan.toUnload;
    if (options?.force) {
      const desired = desiredChunkIds(chunkX, chunkZ, this.loadRadius);
      toUnload = [...this.loaded.keys()].filter((id) => !desired.has(id)).sort();
    }

    // Unload first: frees scene resources before new chunks are created.
    for (const id of toUnload) {
      const entry = this.loaded.get(id);
      if (entry === undefined) continue; // planner/loaded mismatch — never expected
      entry.handle.dispose();
      this.loaded.delete(id);
    }

    // Load in the plan's sorted order so load order is deterministic.
    for (const id of plan.toLoad) {
      const coords = parseChunkId(id);
      const generated = generateChunk(this.worldSeed, this.generationVersion, coords.chunkX, coords.chunkZ);
      const handle = createChunkMesh(this.scene, generated, {
        worldSeed: this.worldSeed,
        generationVersion: this.generationVersion,
        debugTint: this.debugTint,
        debugBorders: this.debugBorders,
      });
      this.loaded.set(id, {
        chunkX: coords.chunkX,
        chunkZ: coords.chunkZ,
        hash: generated.hash,
        handle,
      });
    }

    // Reposition everything relative to the new render origin. All terms
    // are exact integers, so positions are exact — no float drift.
    for (const entry of this.loaded.values()) {
      entry.handle.mesh.position.x = (entry.chunkX - chunkX) * CHUNK_SIZE + CHUNK_SIZE / 2;
      entry.handle.mesh.position.z = (entry.chunkZ - chunkZ) * CHUNK_SIZE + CHUNK_SIZE / 2;
    }
    this.centerChunkX = chunkX;
    this.centerChunkZ = chunkZ;
  }

  getLoadedChunkCount(): number {
    return this.loaded.size;
  }

  /** Loaded chunk ids, sorted for deterministic output. */
  getLoadedChunkIds(): string[] {
    return [...this.loaded.keys()].sort();
  }

  /** The deterministic generation hash of a loaded chunk, or null if not loaded. */
  getChunkHash(chunkX: number, chunkZ: number): number | null {
    const entry = this.loaded.get(chunkId(chunkX, chunkZ));
    return entry === undefined ? null : entry.hash;
  }

  /**
   * Surface height at SIMULATION-space (origin-relative) coordinates.
   * Queries the same pure height field the chunk meshes are built from, so
   * the player stands exactly on the rendered terrain — including across
   * chunk boundaries, loaded or not.
   */
  getHeightAt(x: number, z: number): number {
    return terrainHeight(
      this.worldSeed,
      this.generationVersion,
      this.centerChunkX,
      this.centerChunkZ,
      x,
      z,
    );
  }

  /** Terrain height at a canonical chunk/local coordinate. */
  getCanonicalHeight(
    chunkX: number,
    chunkZ: number,
    localX: number,
    localZ: number,
  ): number {
    return terrainHeight(
      this.worldSeed,
      this.generationVersion,
      chunkX,
      chunkZ,
      localX,
      localZ,
    );
  }

  /** Disposes EVERY loaded chunk (mesh + material + edges resources). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const entry of this.loaded.values()) {
      entry.handle.dispose();
    }
    this.loaded.clear();
  }
}
