import type { Vec3, WorldPosition } from './types';

/**
 * Development-only browser test interface exposed as `window.__EFW__`.
 * End-to-end tests drive and inspect the app exclusively through this
 * interface instead of relying on screenshots.
 *
 * On pages without chunks (lab/player), chunk methods return empty values.
 */
export interface EfwTestInterface {
  /** Babylon scene created and render loop running. */
  isSceneReady(): boolean;
  /** Ground/collision system ready to answer height queries. */
  isPhysicsReady(): boolean;

  /** Player feet position in simulation (origin-relative) space. */
  getPlayerPosition(): Vec3;
  /** Canonical world position (safe-integer chunk coords + local offset). */
  getPlayerWorldPosition(): WorldPosition;
  getPlayerVelocity(): Vec3;
  isGrounded(): boolean;
  getFps(): number;
  /** Camera look angles (radians): yaw 0 = -Z, positive pitch = up. */
  getCameraYawPitch(): { yaw: number; pitch: number };

  /** Restore the player to spawn. */
  resetPlayer(): void;
  /** Teleport to an arbitrary chunk coordinate (V1). */
  teleport(chunkX: number, chunkZ: number, localX?: number, localZ?: number): void;
  /** Dev/test-only hook to compress long travel in e2e tests. */
  setMoveSpeedMultiplier(multiplier: number): void;

  /** V1 chunk introspection. */
  getLoadedChunkCount(): number;
  getLoadedChunkIds(): string[];
  getChunkHash(chunkX: number, chunkZ: number): number | null;

  /** Resource-leak probes: must stay bounded while chunks stream. */
  getSceneMeshCount(): number;
  getSceneMaterialCount(): number;

  /** All runtime errors captured since page load (console.error, window error, unhandledrejection). */
  getErrors(): readonly string[];
}

declare global {
  interface Window {
    __EFW__?: EfwTestInterface;
  }
}

/** Captures runtime errors into a bounded buffer. Install once per page. */
export function installErrorCapture(): { getErrors: () => readonly string[] } {
  const errors: string[] = [];
  const push = (msg: string): void => {
    if (errors.length < 200) errors.push(msg);
  };

  window.addEventListener('error', (event) => {
    push(`error: ${event.message}`);
  });
  window.addEventListener('unhandledrejection', (event) => {
    push(`unhandledrejection: ${String(event.reason)}`);
  });

  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]): void => {
    push(`console.error: ${args.map(String).join(' ')}`);
    originalConsoleError(...args);
  };

  return { getErrors: () => errors };
}
