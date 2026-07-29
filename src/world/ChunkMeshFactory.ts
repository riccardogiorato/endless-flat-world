import { Color3, Color4, MeshBuilder, StandardMaterial } from '@babylonjs/core';
import type { Mesh, Scene } from '@babylonjs/core';
import { CHUNK_SIZE } from '../core/constants';
import type { GeneratedChunk } from './generateChunk';

/** Debug rendering toggles applied to every chunk mesh. */
export interface ChunkMeshOptions {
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
 * Builds the Babylon representation of one generated chunk: a CHUNK_SIZE x
 * CHUNK_SIZE ground plane (subdivisions 1) at y = 0 with a per-chunk matte
 * StandardMaterial.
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

  const mesh: Mesh = MeshBuilder.CreateGround(
    name,
    { width: CHUNK_SIZE, height: CHUNK_SIZE, subdivisions: 1 },
    scene,
  );
  mesh.position.y = 0;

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
