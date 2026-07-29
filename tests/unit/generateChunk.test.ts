import { describe, expect, it } from 'vitest';
import type { GeneratedChunk } from '../../src/world/generateChunk';
import { generateChunk } from '../../src/world/generateChunk';
import { hashChunk } from '../../src/world/hash';

const SEED = 1337;
const VERSION = 2;

/** Deterministic sample chunks used across the determinism tests. */
const A = [0, 0] as const;
const B = [5, -3] as const;
const C = [-2, 7] as const;
const SAMPLES: ReadonlyArray<readonly [number, number]> = [A, B, C];

function generateAll(
  coords: ReadonlyArray<readonly [number, number]>,
): Map<string, GeneratedChunk> {
  const out = new Map<string, GeneratedChunk>();
  for (const [x, z] of coords) {
    out.set(`${x},${z}`, generateChunk(SEED, VERSION, x, z));
  }
  return out;
}

describe('generateChunk', () => {
  it('produces deep-equal output across repeated calls', () => {
    const first = generateChunk(SEED, VERSION, 5, -3);
    for (let i = 0; i < 100; i++) {
      expect(generateChunk(SEED, VERSION, 5, -3)).toEqual(first);
    }
  });

  it('returns a fresh object each call (no shared hidden state)', () => {
    const a = generateChunk(SEED, VERSION, 5, -3);
    const b = generateChunk(SEED, VERSION, 5, -3);
    expect(a).not.toBe(b);
    expect(a.tint).not.toBe(b.tint);
  });

  it('is order-independent: A, B, C generated in different orders are identical', () => {
    const forward = generateAll(SAMPLES);
    const reversed = generateAll([C, B, A]);
    const rotated = generateAll([B, C, A]);
    for (const [x, z] of SAMPLES) {
      const id = `${x},${z}`;
      expect(reversed.get(id)).toEqual(forward.get(id));
      expect(rotated.get(id)).toEqual(forward.get(id));
    }
  });

  it('changes hash when the generation version changes', () => {
    const v1 = generateChunk(SEED, 1, 5, -3);
    const v2 = generateChunk(SEED, 2, 5, -3);
    expect(v2.hash).not.toBe(v1.hash);
  });

  it('preserves the pinned generation-1 world identity', () => {
    expect(generateChunk(1337, 1, 0, 0)).toEqual({
      chunkX: 0,
      chunkZ: 0,
      hash: 54393782,
      tint: {
        r: 0.580932519515045,
        g: 0.3589219865389168,
        b: 0.38330511178355664,
      },
    });
  });

  it('rejects unsupported generation versions', () => {
    expect(() => generateChunk(SEED, 0, 0, 0)).toThrow(/unsupported generationVersion/);
    expect(() => generateChunk(SEED, 4, 0, 0)).toThrow(/unsupported generationVersion/);
  });

  it('changes hash when the world seed changes', () => {
    const a = generateChunk(SEED, VERSION, 5, -3);
    const b = generateChunk(SEED + 1, VERSION, 5, -3);
    expect(b.hash).not.toBe(a.hash);
  });

  it('echoes the requested chunk coordinates', () => {
    const chunk = generateChunk(SEED, VERSION, -2, 7);
    expect(chunk.chunkX).toBe(-2);
    expect(chunk.chunkZ).toBe(7);
  });

  it('sets hash exactly to hashChunk(seed, version, x, z)', () => {
    for (const [x, z] of SAMPLES) {
      expect(generateChunk(SEED, VERSION, x, z).hash).toBe(hashChunk(SEED, VERSION, x, z));
    }
  });

  it('keeps every tint channel within [0, 1] across a grid of chunks', () => {
    for (let x = -10; x <= 10; x++) {
      for (let z = -10; z <= 10; z++) {
        const { tint } = generateChunk(SEED, VERSION, x, z);
        for (const channel of [tint.r, tint.g, tint.b]) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('keeps tints in the documented pleasant mid-range [0.25, 0.75]', () => {
    for (let x = -10; x <= 10; x++) {
      for (let z = -10; z <= 10; z++) {
        const { tint } = generateChunk(SEED, VERSION, x, z);
        for (const channel of [tint.r, tint.g, tint.b]) {
          expect(channel).toBeGreaterThanOrEqual(0.25);
          expect(channel).toBeLessThanOrEqual(0.75);
        }
      }
    }
  });

  it('gives adjacent chunks visibly distinct tints', () => {
    const a = generateChunk(SEED, VERSION, 0, 0);
    const b = generateChunk(SEED, VERSION, 1, 0);
    const c = generateChunk(SEED, VERSION, 0, 1);
    expect(b.tint).not.toEqual(a.tint);
    expect(c.tint).not.toEqual(a.tint);
  });

  it('throws on non-safe-integer chunk coordinates', () => {
    expect(() => generateChunk(SEED, VERSION, 1.5, 0)).toThrow(RangeError);
    expect(() => generateChunk(SEED, VERSION, 0, 1.5)).toThrow(RangeError);
    expect(() => generateChunk(SEED, VERSION, 2 ** 53, 0)).toThrow(RangeError);
    expect(() => generateChunk(SEED, VERSION, 0, Number.NaN)).toThrow(RangeError);
  });

  // Regression anchor: pins the full generation-v2 output contract. Any change here
  // means the generation contract changed and GENERATION_VERSION must bump.
  it('matches the pinned generation-v2 output for chunk (0, 0)', () => {
    expect(generateChunk(1337, 2, 0, 0)).toEqual({
      chunkX: 0,
      chunkZ: 0,
      hash: 1046336158,
      tint: {
        r: 0.34469572140369564,
        g: 0.39739872491918504,
        b: 0.44129407790023834,
      },
    });
  });

  it('matches the pinned generation-v3 output for chunk (0, 0)', () => {
    expect(generateChunk(1337, 3, 0, 0)).toEqual({
      chunkX: 0,
      chunkZ: 0,
      hash: 3779988347,
      tint: {
        r: 0.3305152569664642,
        g: 0.6488273814320564,
        b: 0.28880123933777213,
      },
    });
  });
});
