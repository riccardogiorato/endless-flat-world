import { describe, expect, it, vi } from 'vitest';
import { hashChunk, hashToUnitFloat } from '../../src/world/hash';

const SEED = 1337;
const VERSION = 2;

function expectUint32(h: number): void {
  expect(Number.isInteger(h)).toBe(true);
  expect(h).toBeGreaterThanOrEqual(0);
  expect(h).toBeLessThanOrEqual(0xffffffff);
  expect(h >>> 0).toBe(h);
}

describe('hashChunk', () => {
  it('produces identical output across 100 repeat calls', () => {
    const first = hashChunk(SEED, VERSION, 5, -3);
    for (let i = 0; i < 100; i++) {
      expect(hashChunk(SEED, VERSION, 5, -3)).toBe(first);
    }
  });

  it('changes when the world seed changes', () => {
    const base = hashChunk(SEED, VERSION, 5, -3);
    expect(hashChunk(SEED + 1, VERSION, 5, -3)).not.toBe(base);
    expect(hashChunk(0, VERSION, 5, -3)).not.toBe(base);
  });

  it('changes when the generation version changes', () => {
    const base = hashChunk(SEED, VERSION, 5, -3);
    expect(hashChunk(SEED, 1, 5, -3)).not.toBe(base);
  });

  it('preserves generation-1 anchor values', () => {
    expect(hashChunk(1337, 1, 0, 0)).toBe(54393782);
    expect(hashChunk(1337, 1, 5, -3)).toBe(2060104782);
    expect(hashChunk(1337, 1, -2, 7)).toBe(4098516346);
    expect(hashChunk(1337, 1, -1, -1)).toBe(1548367356);
  });

  it('rejects unsupported generation versions', () => {
    expect(() => hashChunk(SEED, 0, 0, 0)).toThrow(/unsupported generationVersion/);
    expect(() => hashChunk(SEED, 4, 0, 0)).toThrow(/unsupported generationVersion/);
  });

  it('changes when chunkX changes', () => {
    const base = hashChunk(SEED, VERSION, 5, -3);
    expect(hashChunk(SEED, VERSION, 6, -3)).not.toBe(base);
    expect(hashChunk(SEED, VERSION, -5, -3)).not.toBe(base);
  });

  it('changes when chunkZ changes', () => {
    const base = hashChunk(SEED, VERSION, 5, -3);
    expect(hashChunk(SEED, VERSION, 5, -2)).not.toBe(base);
    expect(hashChunk(SEED, VERSION, 5, 3)).not.toBe(base);
  });

  it('always returns a uint32', () => {
    const cases: ReadonlyArray<readonly [number, number, number, number]> = [
      [SEED, VERSION, 0, 0],
      [SEED, VERSION, 5, -3],
      [0, VERSION, 0, 0],
      [0xffffffff, VERSION, -1, -1],
      [SEED, VERSION, 2 ** 20, -(2 ** 20)],
      [SEED, VERSION, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER],
    ];
    for (const [s, v, x, z] of cases) {
      expectUint32(hashChunk(s, v, x, z));
    }
  });

  it('works for extreme chunk coordinates (±1, ±2^20, ±MAX_SAFE_INTEGER)', () => {
    const extremes = [
      0,
      1,
      -1,
      2 ** 20,
      -(2 ** 20),
      Number.MAX_SAFE_INTEGER,
      -Number.MAX_SAFE_INTEGER,
    ];
    for (const x of extremes) {
      for (const z of extremes) {
        const h = hashChunk(SEED, VERSION, x, z);
        expectUint32(h);
        // Deterministic at the extremes too.
        expect(hashChunk(SEED, VERSION, x, z)).toBe(h);
      }
    }
  });

  it('handles negative coordinates via two’s-complement wrap (-1 differs from +1)', () => {
    expectUint32(hashChunk(SEED, VERSION, -1, 0));
    expect(hashChunk(SEED, VERSION, -1, 0)).not.toBe(hashChunk(SEED, VERSION, 1, 0));
    expect(hashChunk(SEED, VERSION, 0, -1)).not.toBe(hashChunk(SEED, VERSION, 0, 1));
  });

  it('uses the high bits of safe-integer seeds and chunk coordinates', () => {
    const highBitOffset = 2 ** 32;
    const base = hashChunk(SEED, VERSION, 0, 0);

    expect(hashChunk(SEED + highBitOffset, VERSION, 0, 0)).not.toBe(base);
    expect(hashChunk(SEED, VERSION, highBitOffset, 0)).not.toBe(base);
    expect(hashChunk(SEED, VERSION, 0, highBitOffset)).not.toBe(base);
    expect(hashChunk(SEED, VERSION, -highBitOffset, 0)).not.toBe(base);
  });

  it('never calls Math.random or Date.now', () => {
    const randomSpy = vi.spyOn(Math, 'random');
    const dateSpy = vi.spyOn(Date, 'now');
    try {
      for (let i = 0; i < 100; i++) {
        hashChunk(SEED, VERSION, i - 50, 50 - i);
        hashToUnitFloat(i * 2654435761);
      }
      expect(randomSpy).not.toHaveBeenCalled();
      expect(dateSpy).not.toHaveBeenCalled();
    } finally {
      randomSpy.mockRestore();
      dateSpy.mockRestore();
    }
  });

  // Regression anchors: pin the generation-v2 algorithm output. If any of these
  // change, the generation contract changed and GENERATION_VERSION must bump.
  it('matches pinned generation-v2 anchor values', () => {
    expect(hashChunk(1337, 2, 0, 0)).toBe(1046336158);
    expect(hashChunk(1337, 2, 5, -3)).toBe(2132254354);
    expect(hashChunk(1337, 2, -2, 7)).toBe(1657511200);
    expect(hashChunk(1337, 2, -1, -1)).toBe(1917119724);
    expect(hashChunk(0, 2, 0, 0)).toBe(2321833531);
  });

  it('pins the generation-v3 chunk identity', () => {
    expect(hashChunk(1337, 3, 0, 0)).toBe(3779988347);
    expect(hashChunk(1337, 3, 5, -3)).toBe(2503452036);
  });
});

describe('hashToUnitFloat', () => {
  it('maps hash 0 to exactly 0', () => {
    expect(hashToUnitFloat(0)).toBe(0);
  });

  it('maps hash 0xFFFFFFFF into [0, 1), just under 1', () => {
    const f = hashToUnitFloat(0xffffffff);
    expect(f).toBeGreaterThanOrEqual(0);
    expect(f).toBeLessThan(1);
    expect(f).toBe(0.9999999997671694);
  });

  it('stays in [0, 1) across a large sample of chunk hashes', () => {
    for (let i = 0; i < 1000; i++) {
      const f = hashToUnitFloat(hashChunk(SEED, VERSION, i, -i));
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
  });

  it('is deterministic', () => {
    const h = hashChunk(SEED, VERSION, 7, 7);
    for (let i = 0; i < 100; i++) {
      expect(hashToUnitFloat(h)).toBe(hashToUnitFloat(h));
    }
  });
});
