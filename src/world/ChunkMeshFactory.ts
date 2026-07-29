import { Color3, Color4, Mesh, StandardMaterial, VertexData } from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';
import { CHUNK_SIZE } from '../core/constants';
import type { GeneratedChunk } from './generateChunk';
import { terrainHeight, terrainNormal, TERRAIN_VERTEX_SPACING } from './terrainHeight';

/** Debug rendering toggles applied to every chunk mesh. */
export interface ChunkMeshOptions {
  worldSeed: number;
  generationVersion: number;
  /** Tint each chunk with its deterministic per-generation color. */
  debugTint: boolean;
  /** Render dark edges along chunk borders. */
  debugBorders: boolean;
}

/** A created chunk mesh plus the closure that releases ALL of its resources. */
export interface ChunkMeshHandle {
  readonly mesh: Mesh;
  /**
   * Disposes the mesh, its per-chunk material, and any edges-rendering
   * resources. Idempotent. After dispose, the chunk owns nothing in the scene.
   */
  dispose(): void;
}

/** Neutral green-grey diffuse used when debug tinting is off (matches V0 ground). */
const NEUTRAL_DIFFUSE = { r: 0.42, g: 0.5, b: 0.38 } as const;

/** Dark border color for chunk edge rendering. */
const EDGES_COLOR = { r: 0.1, g: 0.12, b: 0.1, a: 1 } as const;

/**
 * Grid resolution of the terrain surface: 32x32 quads (2 world units per
 * quad) — fine enough for the 64-unit hill features. Border vertices sit
 * exactly on chunk edges, so adjacent chunks share sampled heights.
 */
export const TERRAIN_SUBDIVISIONS = CHUNK_SIZE / TERRAIN_VERTEX_SPACING;

/**
 * Builds one centered terrain grid. Border vertices and normals query the
 * same canonical coordinates as the adjacent chunk, so no skirts are needed.
 */
export function buildTerrainVertexData(
  generated: GeneratedChunk,
  worldSeed: number,
  generationVersion: number,
): VertexData {
  const n = TERRAIN_SUBDIVISIONS;
  const vertsPerSide = n + 1;
  const surfaceCount = vertsPerSide * vertsPerSide;
  const positions = new Float32Array(surfaceCount * 3);
  const normals = new Float32Array(surfaceCount * 3);
  const indices: number[] = [];

  const step = CHUNK_SIZE / n;

  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const index = j * vertsPerSide + i;
      const localX = i * step;
      const localZ = j * step;
      const normal = terrainNormal(
        worldSeed,
        generationVersion,
        generated.chunkX,
        generated.chunkZ,
        localX,
        localZ,
      );
      positions[index * 3] = localX - CHUNK_SIZE / 2;
      positions[index * 3 + 1] = terrainHeight(
        worldSeed,
        generationVersion,
        generated.chunkX,
        generated.chunkZ,
        localX,
        localZ,
      );
      positions[index * 3 + 2] = localZ - CHUNK_SIZE / 2;
      normals[index * 3] = normal.x;
      normals[index * 3 + 1] = normal.y;
      normals[index * 3 + 2] = normal.z;
    }
  }

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * vertsPerSide + i;
      const b = a + 1;
      const c = a + vertsPerSide;
      const d = c + 1;
      // Babylon's default front-face winding for this X/Z grid is clockwise
      // when viewed from above. Keep the visible side facing +Y.
      indices.push(a, b, c, b, d, c);
    }
  }

  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.indices = indices;
  return data;
}

/**
 * Builds the Babylon representation of one generated chunk: a CHUNK_SIZE x
 * CHUNK_SIZE terrain surface (flat plane for generations 1/2, subdivided
 * height field for generation 3) with a per-chunk matte StandardMaterial.
 *
 * The mesh is created at the render origin; ChunkStreamer owns positioning
 * in origin-relative simulation space and repositions on every re-center.
 *
 * Every chunk gets its OWN material (never shared) so per-chunk disposal
 * releases everything the chunk created — scene.meshes and scene.materials
 * stay bounded as chunks stream in and out.
 */
export function createChunkMesh(
  scene: Scene,
  generated: GeneratedChunk,
  opts: ChunkMeshOptions,
): ChunkMeshHandle {
  const name = `chunk_${generated.chunkX}_${generated.chunkZ}`;

  const mesh = new Mesh(name, scene);
  buildTerrainVertexData(generated, opts.worldSeed, opts.generationVersion).applyToMesh(mesh);

  const material = new StandardMaterial(name, scene);
  // Matte: kill the specular highlight entirely.
  material.specularColor = new Color3(0, 0, 0);
  material.diffuseColor = opts.debugTint
    ? new Color3(generated.tint.r, generated.tint.g, generated.tint.b)
    : new Color3(NEUTRAL_DIFFUSE.r, NEUTRAL_DIFFUSE.g, NEUTRAL_DIFFUSE.b);
  mesh.material = material;

  if (opts.debugBorders) {
    // The default epsilon skips edges between coplanar faces, so only the
    // chunk border renders — exactly the debug view we want.
    mesh.enableEdgesRendering();
    mesh.edgesWidth = 2;
    mesh.edgesColor = new Color4(EDGES_COLOR.r, EDGES_COLOR.g, EDGES_COLOR.b, EDGES_COLOR.a);
  }

  let disposed = false;
  return {
    mesh,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      // mesh.dispose() does NOT dispose the material, so release both.
      // disableEdgesRendering() disposes the EdgesRenderer explicitly (it
      // would also self-dispose via the mesh's onDisposeObservable, but
      // explicit release keeps the teardown order-independent); it is a
      // safe no-op when edges were never enabled.
      mesh.disableEdgesRendering();
      mesh.dispose();
      material.dispose();
    },
  };
}
