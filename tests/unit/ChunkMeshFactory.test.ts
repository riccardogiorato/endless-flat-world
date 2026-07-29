import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/constants';
import {
  buildTerrainVertexData,
  TERRAIN_SUBDIVISIONS,
} from '../../src/world/ChunkMeshFactory';
import { generateChunk } from '../../src/world/generateChunk';
import { terrainHeight, TERRAIN_VERTEX_SPACING } from '../../src/world/terrainHeight';

const SEED = 1337;
const VERSION = 3;
const VERTICES_PER_SIDE = TERRAIN_SUBDIVISIONS + 1;

function vertex(
  values: Float32Array,
  x: number,
  z: number,
): readonly [number, number, number] {
  const offset = (z * VERTICES_PER_SIDE + x) * 3;
  return [
    values[offset] as number,
    values[offset + 1] as number,
    values[offset + 2] as number,
  ];
}

describe('terrain chunk mesh data', () => {
  it('uses centered two-unit geometry with the expected bounded topology', () => {
    const data = buildTerrainVertexData(generateChunk(SEED, VERSION, 0, 0), SEED, VERSION);
    const positions = data.positions as Float32Array;
    expect(TERRAIN_SUBDIVISIONS).toBe(32);
    expect(positions.length).toBe(VERTICES_PER_SIDE ** 2 * 3);
    expect(data.indices?.length).toBe(TERRAIN_SUBDIVISIONS ** 2 * 6);
    expect(vertex(positions, 0, 0)[0]).toBe(-CHUNK_SIZE / 2);
    expect(vertex(positions, TERRAIN_SUBDIVISIONS, TERRAIN_SUBDIVISIONS)[0]).toBe(
      CHUNK_SIZE / 2,
    );
    expect(data.indices?.slice(0, 6)).toEqual([0, 1, VERTICES_PER_SIDE, 1, VERTICES_PER_SIDE + 1, VERTICES_PER_SIDE]);
  });

  it('matches height and normal vertices exactly across X and Z seams', () => {
    const center = buildTerrainVertexData(
      generateChunk(SEED, VERSION, -1, -1),
      SEED,
      VERSION,
    );
    const east = buildTerrainVertexData(
      generateChunk(SEED, VERSION, 0, -1),
      SEED,
      VERSION,
    );
    const south = buildTerrainVertexData(
      generateChunk(SEED, VERSION, -1, 0),
      SEED,
      VERSION,
    );
    const centerPositions = center.positions as Float32Array;
    const eastPositions = east.positions as Float32Array;
    const southPositions = south.positions as Float32Array;
    const centerNormals = center.normals as Float32Array;
    const eastNormals = east.normals as Float32Array;
    const southNormals = south.normals as Float32Array;

    for (let i = 0; i <= TERRAIN_SUBDIVISIONS; i++) {
      expect(vertex(centerPositions, TERRAIN_SUBDIVISIONS, i)[1]).toBe(
        vertex(eastPositions, 0, i)[1],
      );
      expect(vertex(centerNormals, TERRAIN_SUBDIVISIONS, i)).toEqual(
        vertex(eastNormals, 0, i),
      );
      expect(vertex(centerPositions, i, TERRAIN_SUBDIVISIONS)[1]).toBe(
        vertex(southPositions, i, 0)[1],
      );
      expect(vertex(centerNormals, i, TERRAIN_SUBDIVISIONS)).toEqual(
        vertex(southNormals, i, 0),
      );
    }
  });

  it('makes the canonical height query match the rendered triangles between vertices', () => {
    const chunkX = -2;
    const chunkZ = 3;
    const data = buildTerrainVertexData(
      generateChunk(SEED, VERSION, chunkX, chunkZ),
      SEED,
      VERSION,
    );
    const positions = data.positions as Float32Array;

    for (const [localX, localZ] of [
      [0.25, 0.5],
      [17.25, 49.5],
      [31, 31],
      [63.75, 22.125],
    ] as const) {
      const cellX = Math.floor(localX / TERRAIN_VERTEX_SPACING);
      const cellZ = Math.floor(localZ / TERRAIN_VERTEX_SPACING);
      const tx = (localX - cellX * TERRAIN_VERTEX_SPACING) / TERRAIN_VERTEX_SPACING;
      const tz = (localZ - cellZ * TERRAIN_VERTEX_SPACING) / TERRAIN_VERTEX_SPACING;
      const a = vertex(positions, cellX, cellZ)[1];
      const b = vertex(positions, cellX + 1, cellZ)[1];
      const c = vertex(positions, cellX, cellZ + 1)[1];
      const d = vertex(positions, cellX + 1, cellZ + 1)[1];
      const rendered =
        tx + tz <= 1
          ? a + (b - a) * tx + (c - a) * tz
          : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
      // Vertex buffers use Float32; collision/query remains within the exact
      // precision the GPU receives rather than drifting to another surface.
      expect(terrainHeight(SEED, VERSION, chunkX, chunkZ, localX, localZ)).toBeCloseTo(
        rendered,
        5,
      );
    }
  });

  it('keeps legacy generation meshes exactly flat', () => {
    for (const version of [1, 2]) {
      const data = buildTerrainVertexData(generateChunk(SEED, version, 3, -4), SEED, version);
      const positions = data.positions as Float32Array;
      for (let index = 1; index < positions.length; index += 3) {
        expect(positions[index]).toBe(0);
      }
    }
  });
});
