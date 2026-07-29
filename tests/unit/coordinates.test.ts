import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../../src/core/constants';
import type { WorldPosition } from '../../src/core/types';
import {
  assertSafeChunkCoord,
  chunkId,
  chunkLocalToWorld,
  normalizeWorldPosition,
  parseChunkId,
  worldPositionFromWorld,
  worldToChunkLocal,
} from '../../src/world/coordinates';

function pos(partial: Partial<WorldPosition>): WorldPosition {
  return { chunkX: 0, chunkZ: 0, localX: 0, localY: 0, localZ: 0, ...partial };
}

describe('worldToChunkLocal / chunkLocalToWorld', () => {
  it('round-trips exactly for a grid of values including negatives', () => {
    const grid = [
      -640, -192.5, -64.5, -64, -63.999999, -1, -0.5, 0, 0.5, 31.25, 63.999999, 64, 64.000001,
      127.5, 640,
    ];
    for (const world of grid) {
      const { chunk, local } = worldToChunkLocal(world);
      expect(Number.isSafeInteger(chunk)).toBe(true);
      expect(local).toBeGreaterThanOrEqual(0);
      expect(local).toBeLessThan(CHUNK_SIZE);
      expect(chunkLocalToWorld(chunk, local)).toBe(world);
    }
  });

  it('splits boundary values correctly and keeps local in [0, CHUNK_SIZE)', () => {
    expect(worldToChunkLocal(0)).toEqual({ chunk: 0, local: 0 });
    expect(worldToChunkLocal(63.999999)).toEqual({ chunk: 0, local: 63.999999 });
    expect(worldToChunkLocal(64)).toEqual({ chunk: 1, local: 0 });
    expect(worldToChunkLocal(-0.000001)).toEqual({ chunk: -1, local: 63.999999 });
    expect(worldToChunkLocal(-64)).toEqual({ chunk: -1, local: 0 });
    expect(worldToChunkLocal(-128)).toEqual({ chunk: -2, local: 0 });
  });

  it('re-wraps the -1e-18 float round-off case (historical local === 64 bug)', () => {
    // 64 - 1e-18 rounds to exactly 64.0 in float64; without the re-wrap
    // guard this produced local === CHUNK_SIZE, breaking the invariant.
    const result = worldToChunkLocal(-1e-18);
    expect(result.local).toBeGreaterThanOrEqual(0);
    expect(result.local).toBeLessThan(CHUNK_SIZE);
    expect(result).toEqual({ chunk: 0, local: 0 });
  });

  it('recombines the -0.000001 boundary within float round-off', () => {
    const { chunk, local } = worldToChunkLocal(-0.000001);
    expect(chunk).toBe(-1);
    expect(local).toBe(63.999999);
    // Exact recombination is impossible here (64 - 1e-6 is not
    // representable); the error stays far below any meaningful scale.
    expect(Math.abs(chunkLocalToWorld(chunk, local) - -0.000001)).toBeLessThan(1e-12);
  });
});

describe('normalizeWorldPosition', () => {
  it('carries local 64 into chunk + 1, local 0', () => {
    expect(normalizeWorldPosition(pos({ chunkX: 3, chunkZ: -2, localX: 64, localY: 5, localZ: 32 })))
      .toEqual({ chunkX: 4, chunkZ: -2, localX: 0, localY: 5, localZ: 32 });
  });

  it('carries local -1 into chunk - 1, local 63', () => {
    expect(normalizeWorldPosition(pos({ chunkX: 3, localX: -1 })))
      .toEqual({ chunkX: 2, chunkZ: 0, localX: 63, localY: 0, localZ: 0 });
  });

  it('carries negative localZ into chunkZ - 1, localZ 63', () => {
    expect(normalizeWorldPosition(pos({ chunkZ: 0, localZ: -1 })))
      .toEqual({ chunkX: 0, chunkZ: -1, localX: 0, localY: 0, localZ: 63 });
  });

  it('carries multi-chunk overflow', () => {
    expect(normalizeWorldPosition(pos({ chunkX: 0, localX: 130 })))
      .toEqual({ chunkX: 2, chunkZ: 0, localX: 2, localY: 0, localZ: 0 });
  });

  it('leaves an already-normalized position unchanged', () => {
    const p = pos({ chunkX: -4, chunkZ: 9, localX: 12.5, localY: 3, localZ: 63.999999 });
    expect(normalizeWorldPosition(p)).toEqual(p);
  });

  it('preserves local precision at extreme safe-integer chunk coordinates', () => {
    const p = pos({
      chunkX: Number.MAX_SAFE_INTEGER,
      chunkZ: -Number.MAX_SAFE_INTEGER,
      localX: 12.5,
      localY: 3,
      localZ: 63.5,
    });
    expect(normalizeWorldPosition(p)).toEqual(p);
  });

  it('preserves localY through carries', () => {
    const result = normalizeWorldPosition(pos({ localX: 64, localY: -2.5, localZ: -1 }));
    expect(result.localY).toBe(-2.5);
  });
});

describe('worldPositionFromWorld', () => {
  it('builds a normalized position from continuous world coordinates', () => {
    expect(worldPositionFromWorld(64, 1, -1))
      .toEqual({ chunkX: 1, chunkZ: -1, localX: 0, localY: 1, localZ: 63 });
    expect(worldPositionFromWorld(0, 0, 0))
      .toEqual({ chunkX: 0, chunkZ: 0, localX: 0, localY: 0, localZ: 0 });
  });
});

describe('chunkId / parseChunkId', () => {
  it('round-trips including negatives and extremes', () => {
    const coords: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [1, 2],
      [-3, 17],
      [-1, -1],
      [2 ** 20, -(2 ** 20)],
      [Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER],
    ];
    for (const [x, z] of coords) {
      expect(parseChunkId(chunkId(x, z))).toEqual({ chunkX: x, chunkZ: z });
    }
  });

  it('formats as "x,z"', () => {
    expect(chunkId(-3, 17)).toBe('-3,17');
    expect(chunkId(0, 0)).toBe('0,0');
  });

  it('throws on malformed input', () => {
    expect(() => parseChunkId('garbage')).toThrow();
    expect(() => parseChunkId('1')).toThrow();
    expect(() => parseChunkId('')).toThrow();
    expect(() => parseChunkId('1.5,2')).toThrow();
    expect(() => parseChunkId('1,2.5')).toThrow();
    expect(() => parseChunkId('NaN,0')).toThrow();
  });
});

describe('assertSafeChunkCoord', () => {
  it('throws RangeError on non-safe-integers', () => {
    expect(() => assertSafeChunkCoord(1.5, 'chunkX')).toThrow(RangeError);
    expect(() => assertSafeChunkCoord(2 ** 53, 'chunkX')).toThrow(RangeError);
    expect(() => assertSafeChunkCoord(-(2 ** 53), 'chunkX')).toThrow(RangeError);
    expect(() => assertSafeChunkCoord(Number.NaN, 'chunkX')).toThrow(RangeError);
    expect(() => assertSafeChunkCoord(Number.POSITIVE_INFINITY, 'chunkX')).toThrow(RangeError);
  });

  it('accepts safe integers including extremes', () => {
    expect(() => assertSafeChunkCoord(0, 'chunkX')).not.toThrow();
    expect(() => assertSafeChunkCoord(-1, 'chunkX')).not.toThrow();
    expect(() => assertSafeChunkCoord(Number.MAX_SAFE_INTEGER, 'chunkX')).not.toThrow();
    expect(() => assertSafeChunkCoord(-Number.MAX_SAFE_INTEGER, 'chunkX')).not.toThrow();
  });
});
