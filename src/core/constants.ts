/**
 * World-wide constants. CHUNK_SIZE is part of the generation contract:
 * it must never change without bumping GENERATION_VERSION.
 */
export const CHUNK_SIZE = 64;

/** Default world seed (safe integer). Configurable via ?seed= URL param. */
export const DEFAULT_WORLD_SEED = 1337;

/**
 * Explicit generation version. Any change to chunk generation output
 * must bump this so different clients can agree on the world contract.
 */
export const GENERATION_VERSION = 1;
