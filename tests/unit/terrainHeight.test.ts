import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/constants';
import {
  terrainHeight,
  terrainNormal,
  TERRAIN_HEIGHT_RANGE,
} from '../../src/world/terrainHeight';

const SEED = 1337;
const VERSION = 3;
type TerrainProbe = readonly [number, number, number, number];

function heightAt(point: TerrainProbe, version = VERSION): number {
  return terrainHeight(SEED, version, point[0], point[1], point[2], point[3]);
}

describe('generation 3 terrain height', () => {
  it('is deterministic and independent of evaluation order', () => {
    const points = [
      [0, 0, 0, 0],
      [2, -3, 17.25, 49.5],
      [-8, 4, 63.75, 0.125],
      [-1, -1, 32, 32],
    ] as const;
    const forward = points.map((point) => heightAt(point));
    const reverse = [...points]
      .reverse()
      .map((point) => heightAt(point))
      .reverse();
    expect(reverse).toEqual(forward);
    expect(points.map((point) => heightAt(point))).toEqual(forward);
  });

  it('pins representative generation-v3 height values', () => {
    expect(terrainHeight(SEED, VERSION, 0, 0, 0, 0)).toBe(6.486596378032118);
    expect(terrainHeight(SEED, VERSION, 0, 0, 32, 32)).toBe(4.3800763157189655);
    expect(terrainHeight(SEED, VERSION, 5, -3, 17.25, 49.5)).toBe(
      4.0641499297922765,
    );
  });

  it('preserves generation 1 and 2 as exactly flat worlds', () => {
    for (const version of [1, 2]) {
      for (const point of [
        [0, 0, 0, 0],
        [-15, 27, 63.999, 0.001],
        [Number.MAX_SAFE_INTEGER - 8, 0, 20, 40],
      ] as const) {
        expect(heightAt(point, version)).toBe(0);
      }
    }
  });

  it('is visibly non-flat and bounded for generation 3', () => {
    const samples: number[] = [];
    for (let chunkX = -3; chunkX <= 3; chunkX++) {
      for (let chunkZ = -3; chunkZ <= 3; chunkZ++) {
        samples.push(terrainHeight(SEED, VERSION, chunkX, chunkZ, 17, 41));
      }
    }
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(4);
    for (const height of samples) {
      expect(Number.isFinite(height)).toBe(true);
      expect(Math.abs(height)).toBeLessThanOrEqual(TERRAIN_HEIGHT_RANGE);
    }
  });

  it('joins exactly across positive and negative X/Z chunk boundaries', () => {
    for (const boundary of [-4, -1, 0, 3]) {
      for (const local of [0, 0.25, 17.5, 32, 63.75, CHUNK_SIZE]) {
        expect(
          terrainHeight(SEED, VERSION, boundary, 2, CHUNK_SIZE, local),
        ).toBe(terrainHeight(SEED, VERSION, boundary + 1, 2, 0, local));
        expect(
          terrainHeight(SEED, VERSION, 2, boundary, local, CHUNK_SIZE),
        ).toBe(terrainHeight(SEED, VERSION, 2, boundary + 1, local, 0));
      }
    }
  });

  it('normalizes out-of-range locals without changing the sampled place', () => {
    expect(terrainHeight(SEED, VERSION, 7, -2, 64.25, -0.5)).toBe(
      terrainHeight(SEED, VERSION, 8, -3, 0.25, 63.5),
    );
  });

  it('keeps normals finite, normalized, and identical across seams', () => {
    for (const local of [0, 10, 32, 54, 64]) {
      const left = terrainNormal(SEED, VERSION, -1, 2, CHUNK_SIZE, local);
      const right = terrainNormal(SEED, VERSION, 0, 2, 0, local);
      expect(right).toEqual(left);
      expect(Math.hypot(left.x, left.y, left.z)).toBeCloseTo(1, 12);
      expect(left.y).toBeGreaterThan(0);
    }
  });

  it('remains finite at large exact chunk addresses without absolute coordinates', () => {
    const high = terrainHeight(
      SEED,
      VERSION,
      Number.MAX_SAFE_INTEGER - 16,
      Number.MIN_SAFE_INTEGER + 16,
      31.25,
      47.75,
    );
    expect(Number.isFinite(high)).toBe(true);
    expect(Math.abs(high)).toBeLessThanOrEqual(TERRAIN_HEIGHT_RANGE);
  });

  it('rejects invalid inputs and unsupported generations', () => {
    expect(() => terrainHeight(SEED, 4, 0, 0, 0, 0)).toThrow(/unsupported/);
    expect(() => terrainHeight(SEED, VERSION, 0.5, 0, 0, 0)).toThrow(RangeError);
    expect(() => terrainHeight(SEED, VERSION, 0, 0, Number.NaN, 0)).toThrow(RangeError);
  });
});
