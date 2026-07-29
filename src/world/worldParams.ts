import {
  DEFAULT_WORLD_SEED,
  GENERATION_VERSION,
  SUPPORTED_GENERATION_VERSIONS,
} from '../core/constants';

export interface ChunkWorldParams {
  seed: number;
  generationVersion: number;
  loadRadius: number;
  retentionRadius: number;
}

/** Radii above this would allocate absurd chunk sets: (2R + 1)^2. */
const MAX_RADIUS = 32;

/**
 * World configuration via URL: ?seed=123&gen=3&loadRadius=4&retentionRadius=6
 * Invalid integer values fall back to defaults, and retention is normalized
 * to contain the complete load radius.
 */
export function parseWorldParams(search: string): ChunkWorldParams {
  const params = new URLSearchParams(search);
  const intParam = (name: string, fallback: number): number => {
    const raw = params.get(name);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? value : fallback;
  };
  const radiusParam = (name: string, fallback: number): number => {
    const value = intParam(name, fallback);
    return value >= 0 && value <= MAX_RADIUS ? value : fallback;
  };
  const loadRadius = radiusParam('loadRadius', 4);
  const requestedRetentionRadius = radiusParam('retentionRadius', 6);
  const requestedGenerationVersion = intParam('gen', GENERATION_VERSION);
  return {
    seed: intParam('seed', DEFAULT_WORLD_SEED),
    generationVersion: SUPPORTED_GENERATION_VERSIONS.includes(
      requestedGenerationVersion as (typeof SUPPORTED_GENERATION_VERSIONS)[number],
    )
      ? requestedGenerationVersion
      : GENERATION_VERSION,
    loadRadius,
    retentionRadius: Math.max(loadRadius, requestedRetentionRadius),
  };
}
