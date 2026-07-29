import type { Vec3, WorldPosition } from './types';

/**
 * Development-only browser test interface exposed as `window.__EFW__`.
 * End-to-end tests drive and inspect state through this interface. Focused
 * framebuffer probes complement it for facts only visible in rendered pixels.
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
  setCameraYawPitch(yaw: number, pitch: number): void;

  /** Restore the player to spawn. */
  resetPlayer(): void;
  /** Teleport to an arbitrary chunk coordinate (V1/V2). */
  teleport(chunkX: number, chunkZ: number, localX?: number, localZ?: number): void;
  /** Dev/test-only hook to compress long travel in e2e tests. */
  setMoveSpeedMultiplier(multiplier: number): void;

  /** V1/V2 chunk introspection. */
  getLoadedChunkCount(): number;
  getLoadedChunkIds(): string[];
  getChunkHash(chunkX: number, chunkZ: number): number | null;

  /** Ground height at SIMULATION-space coordinates (what the player feels). */
  getGroundHeightAt(x: number, z: number): number;
  /** V2 terrain probe at an exact canonical chunk/local coordinate. */
  getTerrainHeightAt(
    chunkX: number,
    chunkZ: number,
    localX: number,
    localZ: number,
  ): number;

  /** Resource-leak probes: must stay bounded while chunks stream. */
  getSceneMeshCount(): number;
  getSceneMaterialCount(): number;

  /** App-wide lifecycle probe used to verify complete teardown and clean reload. */
  isDisposed(): boolean;
  disposeApp(): void;

  /** All runtime errors captured since page load (console.error, window error, unhandledrejection). */
  getErrors(): readonly string[];
}

declare global {
  interface Window {
    __EFW__?: EfwTestInterface;
  }
}

export interface ErrorCapture {
  getErrors(): readonly string[];
  dispose(): void;
}

/** Captures runtime errors into a bounded buffer and restores every patched global on disposal. */
export function installErrorCapture(): ErrorCapture {
  const errors: string[] = [];
  const push = (msg: string): void => {
    if (errors.length < 200) errors.push(msg);
  };

  const onError = (event: ErrorEvent): void => {
    push(`error: ${event.message}`);
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
    push(`unhandledrejection: ${String(event.reason)}`);
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  const originalConsoleError = console.error;
  const capturedConsoleError = (...args: unknown[]): void => {
    push(`console.error: ${args.map(String).join(' ')}`);
    originalConsoleError.apply(console, args);
  };
  console.error = capturedConsoleError;

  let disposed = false;
  return {
    getErrors: () => errors,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      // Do not overwrite a newer capture layer installed after this one.
      if (console.error === capturedConsoleError) console.error = originalConsoleError;
    },
  };
}
