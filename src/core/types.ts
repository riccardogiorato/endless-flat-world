/**
 * Canonical world position.
 *
 * chunkX/chunkZ are EXACT safe integers (Number.isSafeInteger).
 * localX/localZ are offsets inside the chunk in [0, CHUNK_SIZE).
 * localY is the absolute height (the world is flat at y = 0 for V0/V1,
 * but Y stays explicit so the model survives future terrain).
 *
 * Canonical world X = chunkX * CHUNK_SIZE + localX (same for Z).
 */
export interface WorldPosition {
  chunkX: number;
  chunkZ: number;
  localX: number;
  localY: number;
  localZ: number;
}

/** Plain 3-component vector for test-interface and glue boundaries. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
