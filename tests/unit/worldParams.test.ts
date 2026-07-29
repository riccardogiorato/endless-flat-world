import { describe, expect, it } from 'vitest';
import { parseWorldParams } from '../../src/world/worldParams';

describe('parseWorldParams', () => {
  it('keeps retentionRadius coherent with a larger loadRadius', () => {
    expect(parseWorldParams('?loadRadius=7&retentionRadius=6')).toMatchObject({
      loadRadius: 7,
      retentionRadius: 7,
    });
  });

  it('keeps valid explicit radii unchanged', () => {
    expect(parseWorldParams('?loadRadius=3&retentionRadius=5')).toMatchObject({
      loadRadius: 3,
      retentionRadius: 5,
    });
  });

  it('retains supported old generation URLs and rejects unknown generations', () => {
    expect(parseWorldParams('?gen=1').generationVersion).toBe(1);
    expect(parseWorldParams('?gen=2').generationVersion).toBe(2);
    expect(parseWorldParams('?gen=999').generationVersion).toBe(3);
  });
});
