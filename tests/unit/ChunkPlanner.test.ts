import { describe, expect, it } from 'vitest';
import { desiredChunkIds, planChunkUpdates } from '../../src/world/ChunkPlanner';
import { chunkId } from '../../src/world/coordinates';

/** The 3x3 square around (0,0) for loadRadius 1, in sorted (lexicographic) order. */
const SQUARE_R1_AT_ORIGIN = [
  '-1,-1',
  '-1,0',
  '-1,1',
  '0,-1',
  '0,0',
  '0,1',
  '1,-1',
  '1,0',
  '1,1',
];

describe('desiredChunkIds', () => {
  it('contains exactly (2R + 1)^2 chunks for several radii and centers', () => {
    const cases: ReadonlyArray<readonly [number, number, number]> = [
      [0, 0, 0],
      [0, 0, 1],
      [0, 0, 2],
      [0, 0, 4],
      [-7, 3, 0],
      [-7, 3, 1],
      [-7, 3, 3],
    ];
    for (const [cx, cz, r] of cases) {
      expect(desiredChunkIds(cx, cz, r).size).toBe((2 * r + 1) ** 2);
    }
  });

  it('always contains the center chunk', () => {
    for (const [cx, cz] of [[0, 0], [-7, 3], [12, -45]] as const) {
      for (const r of [0, 1, 2]) {
        expect(desiredChunkIds(cx, cz, r).has(chunkId(cx, cz))).toBe(true);
      }
    }
  });

  it('rejects centers whose loading neighborhood would exceed safe integers', () => {
    expect(() => desiredChunkIds(Number.MAX_SAFE_INTEGER, 0, 1)).toThrow(RangeError);
    expect(() => desiredChunkIds(-Number.MAX_SAFE_INTEGER, 0, 1)).toThrow(RangeError);
    expect(() => desiredChunkIds(0, Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
    expect(() => desiredChunkIds(0, -Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
  });

  it('covers exactly the Chebyshev square for radius 1 at the origin', () => {
    expect([...desiredChunkIds(0, 0, 1)].sort()).toEqual(SQUARE_R1_AT_ORIGIN);
  });

  it('is a pure function of its inputs', () => {
    expect([...desiredChunkIds(-7, 3, 2)]).toEqual([...desiredChunkIds(-7, 3, 2)]);
  });
});

describe('planChunkUpdates', () => {
  it('loads exactly the desired set when nothing is loaded', () => {
    const plan = planChunkUpdates(0, 0, 1, 2, new Set());
    expect(plan.toLoad).toEqual(SQUARE_R1_AT_ORIGIN);
    expect(plan.toUnload).toEqual([]);
  });

  it('loads exactly the missing subset', () => {
    const loaded = new Set(SQUARE_R1_AT_ORIGIN);
    loaded.delete('0,0');
    loaded.delete('-1,1');
    const plan = planChunkUpdates(0, 0, 1, 2, loaded);
    expect(plan.toLoad).toEqual(['-1,1', '0,0']);
    expect(plan.toUnload).toEqual([]);
  });

  it('loads nothing when everything desired is already loaded', () => {
    const plan = planChunkUpdates(0, 0, 1, 2, new Set(SQUARE_R1_AT_ORIGIN));
    expect(plan.toLoad).toEqual([]);
    expect(plan.toUnload).toEqual([]);
  });

  it('unloads only chunks beyond the retention radius', () => {
    const loaded = new Set([
      ...SQUARE_R1_AT_ORIGIN,
      '2,0', // distance 2 == retentionRadius -> kept
      '2,2', // distance 2 -> kept
      '-2,1', // distance 2 -> kept
      '3,0', // distance 3 > retention -> unload
      '0,-3', // distance 3 > retention -> unload
      '5,5', // distance 5 > retention -> unload
    ]);
    const plan = planChunkUpdates(0, 0, 1, 2, loaded);
    expect(plan.toLoad).toEqual([]);
    expect(plan.toUnload).toEqual(['0,-3', '3,0', '5,5']);
  });

  it('keeps the hysteresis band (distance loadRadius+1 .. retentionRadius)', () => {
    const loaded = new Set([
      ...SQUARE_R1_AT_ORIGIN,
      '2,0', // distance 2: inside band
      '3,0', // distance 3: inside band (== retentionRadius)
      '3,3', // distance 3: inside band
      '4,0', // distance 4: beyond retention
    ]);
    const plan = planChunkUpdates(0, 0, 1, 3, loaded);
    expect(plan.toUnload).toEqual(['4,0']);
    expect(plan.toUnload).not.toContain('2,0');
    expect(plan.toUnload).not.toContain('3,0');
    expect(plan.toUnload).not.toContain('3,3');
  });

  it('never unloads desired chunks even with a tight retention radius', () => {
    const plan = planChunkUpdates(0, 0, 1, 1, new Set(SQUARE_R1_AT_ORIGIN));
    expect(plan.toUnload).toEqual([]);
  });

  it('produces sorted output regardless of loaded-set insertion order', () => {
    const scrambled = new Set(['5,5', '0,-3', '3,0', ...[...SQUARE_R1_AT_ORIGIN].reverse()]);
    const plan = planChunkUpdates(0, 0, 1, 2, scrambled);
    expect(plan.toUnload).toEqual(['0,-3', '3,0', '5,5']);
    expect(plan.toUnload).toEqual([...plan.toUnload].sort());
    expect(plan.toLoad).toEqual([...plan.toLoad].sort());
  });

  it('center move by 1 loads one new column and unloads the old one (retention == load)', () => {
    const loaded = new Set(SQUARE_R1_AT_ORIGIN);
    const plan = planChunkUpdates(1, 0, 1, 1, loaded);
    // New column at x = 2 (3 chunks = 2R + 1).
    expect(plan.toLoad).toEqual(['2,-1', '2,0', '2,1']);
    // Old column at x = -1 is now at distance 2 > retention 1.
    expect(plan.toUnload).toEqual(['-1,-1', '-1,0', '-1,1']);
  });

  it('center move by 1 with hysteresis keeps the old column (retention > load)', () => {
    const loaded = new Set(SQUARE_R1_AT_ORIGIN);
    const plan = planChunkUpdates(1, 0, 1, 2, loaded);
    expect(plan.toLoad).toEqual(['2,-1', '2,0', '2,1']);
    // Old column at distance 2 is inside the retention band: no thrash.
    expect(plan.toUnload).toEqual([]);
  });

  it('is pure: repeated calls are identical and the loaded set is not mutated', () => {
    const loaded = new Set(['0,0', '9,9']);
    const first = planChunkUpdates(0, 0, 1, 2, loaded);
    const second = planChunkUpdates(0, 0, 1, 2, loaded);
    expect(second).toEqual(first);
    expect([...loaded].sort()).toEqual(['0,0', '9,9']);
  });
});
