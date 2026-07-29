/**
 * The seam between the player controller and the ground/world implementation.
 *
 * V0 provides a single flat ground mesh; V1/V2 provide the chunk streamer.
 * The player controller only ever talks to this interface, so terrain shape
 * can change without touching movement code.
 *
 * Coordinates are in SIMULATION SPACE (origin-relative render space):
 * the app layer keeps the player near the render origin and rebases as
 * chunks are crossed, so providers only ever see small coordinates.
 */
export interface GroundHeightProvider {
  /** Surface height (Y) at the given simulation-space X/Z. */
  getHeightAt(x: number, z: number): number;
  /** True once the ground system can answer queries. */
  readonly isReady: boolean;
}
