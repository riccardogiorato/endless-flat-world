import { CHUNK_SIZE, SUPPORTED_GENERATION_VERSIONS } from '../core/constants';
import { normalizeWorldPosition } from './coordinates';
import { hashChunk, hashToUnitFloat } from './hash';

const BROAD_FEATURE_CHUNKS = 4;
const BROAD_AMPLITUDE = 9;
const HILL_FEATURE_CHUNKS = 1;
const HILL_AMPLITUDE = 3;

/** The rendered terrain grid uses one vertex every two world units. */
export const TERRAIN_VERTEX_SPACING = 2;
export const TERRAIN_HEIGHT_RANGE = BROAD_AMPLITUDE + HILL_AMPLITUDE;

interface TerrainPoint {
  chunkX: number;
  chunkZ: number;
  localX: number;
  localZ: number;
}

function normalizePoint(point: TerrainPoint): TerrainPoint {
  const normalized = normalizeWorldPosition({
    ...point,
    localY: 0,
  });
  return {
    chunkX: normalized.chunkX,
    chunkZ: normalized.chunkZ,
    localX: normalized.localX,
    localZ: normalized.localZ,
  };
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixStream(hash: number, salt: number): number {
  let value = (hash ^ salt) >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x85ebca6b);
  value ^= value >>> 13;
  value = Math.imul(value, 0xc2b2ae35);
  value ^= value >>> 16;
  return value >>> 0;
}

/**
 * Smooth value noise addressed entirely as safe-integer chunks plus a small
 * local offset. No enormous absolute world coordinate is ever constructed.
 */
function valueNoise(
  worldSeed: number,
  generationVersion: number,
  salt: number,
  point: TerrainPoint,
  featureChunks: number,
): number {
  const cellX = Math.floor(point.chunkX / featureChunks);
  const cellZ = Math.floor(point.chunkZ / featureChunks);
  const chunkRemainderX = point.chunkX - cellX * featureChunks;
  const chunkRemainderZ = point.chunkZ - cellZ * featureChunks;
  const featureSize = featureChunks * CHUNK_SIZE;
  const tx = fade((chunkRemainderX * CHUNK_SIZE + point.localX) / featureSize);
  const tz = fade((chunkRemainderZ * CHUNK_SIZE + point.localZ) / featureSize);

  const corner = (x: number, z: number): number =>
    2 * hashToUnitFloat(mixStream(hashChunk(worldSeed, generationVersion, x, z), salt)) - 1;
  const v00 = corner(cellX, cellZ);
  const v10 = corner(cellX + 1, cellZ);
  const v01 = corner(cellX, cellZ + 1);
  const v11 = corner(cellX + 1, cellZ + 1);
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), tz);
}

/** Height of one terrain-grid vertex before triangle interpolation. */
function controlHeight(
  worldSeed: number,
  generationVersion: number,
  point: TerrainPoint,
): number {
  return (
    valueNoise(
      worldSeed,
      generationVersion,
      0x2545f491,
      point,
      BROAD_FEATURE_CHUNKS,
    ) *
      BROAD_AMPLITUDE +
    valueNoise(
      worldSeed,
      generationVersion,
      0x1b873593,
      point,
      HILL_FEATURE_CHUNKS,
    ) *
      HILL_AMPLITUDE
  );
}

function validateGeneration(worldSeed: number, generationVersion: number): void {
  if (!Number.isSafeInteger(worldSeed)) {
    throw new RangeError(`worldSeed must be a safe integer, got ${worldSeed}`);
  }
  if (!SUPPORTED_GENERATION_VERSIONS.includes(
    generationVersion as (typeof SUPPORTED_GENERATION_VERSIONS)[number],
  )) {
    throw new RangeError(
      `unsupported generationVersion ${generationVersion}; supported versions: ${SUPPORTED_GENERATION_VERSIONS.join(', ')}`,
    );
  }
}

/**
 * Deterministic terrain surface at a canonical chunk/local coordinate.
 *
 * Generation 1 and 2 remain exactly flat. Generation 3 interpolates the same
 * two triangles used by each rendered terrain quad, so player collision and
 * visible geometry share one exact source of truth.
 */
export function terrainHeight(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
  localX: number,
  localZ: number,
): number {
  validateGeneration(worldSeed, generationVersion);
  if (generationVersion === 1 || generationVersion === 2) return 0;

  const point = normalizePoint({ chunkX, chunkZ, localX, localZ });
  const cellX = Math.floor(point.localX / TERRAIN_VERTEX_SPACING);
  const cellZ = Math.floor(point.localZ / TERRAIN_VERTEX_SPACING);
  const originX = cellX * TERRAIN_VERTEX_SPACING;
  const originZ = cellZ * TERRAIN_VERTEX_SPACING;
  const tx = (point.localX - originX) / TERRAIN_VERTEX_SPACING;
  const tz = (point.localZ - originZ) / TERRAIN_VERTEX_SPACING;

  const sample = (dx: number, dz: number): number =>
    controlHeight(
      worldSeed,
      generationVersion,
      normalizePoint({
        chunkX: point.chunkX,
        chunkZ: point.chunkZ,
        localX: originX + dx * TERRAIN_VERTEX_SPACING,
        localZ: originZ + dz * TERRAIN_VERTEX_SPACING,
      }),
    );
  const a = sample(0, 0);
  // Every rendered mesh vertex lands exactly on a control point. Avoid
  // sampling the three unused corners in that overwhelmingly common path.
  if (tx === 0 && tz === 0) return a;
  const b = sample(1, 0);
  const c = sample(0, 1);
  const d = sample(1, 1);

  return tx + tz <= 1
    ? a + (b - a) * tx + (c - a) * tz
    : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}

/** Smooth up-facing normal used at terrain vertices on both sides of seams. */
export function terrainNormal(
  worldSeed: number,
  generationVersion: number,
  chunkX: number,
  chunkZ: number,
  localX: number,
  localZ: number,
): { x: number; y: number; z: number } {
  validateGeneration(worldSeed, generationVersion);
  if (generationVersion === 1 || generationVersion === 2) {
    return { x: 0, y: 1, z: 0 };
  }
  const epsilon = 0.5;
  const point = normalizePoint({ chunkX, chunkZ, localX, localZ });
  const sample = (dx: number, dz: number): number =>
    controlHeight(
      worldSeed,
      generationVersion,
      normalizePoint({
        ...point,
        localX: point.localX + dx,
        localZ: point.localZ + dz,
      }),
    );
  const dhdx = (sample(epsilon, 0) - sample(-epsilon, 0)) / (2 * epsilon);
  const dhdz = (sample(0, epsilon) - sample(0, -epsilon)) / (2 * epsilon);
  const inverseLength = 1 / Math.hypot(dhdx, 1, dhdz);
  return {
    x: -dhdx * inverseLength,
    y: inverseLength,
    z: -dhdz * inverseLength,
  };
}
