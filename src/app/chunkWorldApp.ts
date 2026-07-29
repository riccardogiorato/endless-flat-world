import { createApp, type RunningApp } from '../core/engine';
import { setupEnvironment } from '../core/environment';
import { DiagnosticsOverlay } from '../core/diagnostics';
import { installErrorCapture, type EfwTestInterface } from '../core/testInterface';
import { CHUNK_SIZE } from '../core/constants';
import { PlayerController } from '../player/PlayerController';
import { FirstPersonCameraRig } from '../player/FirstPersonCameraRig';
import { ChunkStreamer } from '../world/ChunkStreamer';
import { addChunkOffset, normalizeWorldPosition } from '../world/coordinates';
import { parseWorldParams, type ChunkWorldParams } from '../world/worldParams';

export interface ChunkWorldContext {
  streamer: ChunkStreamer;
  params: ChunkWorldParams;
  centerChunk: () => { x: number; z: number };
}

export interface ChunkWorldOptions {
  hudTitle: string;
  /** Enable deterministic tint and visible borders for the chunk lab. */
  debugChunks?: boolean;
  /** Page-specific extra diagnostics lines (lab/chunks shows hashes/radii). */
  extraDiagnostics?: (ctx: ChunkWorldContext) => Record<string, string>;
}

/**
 * V1/V2 composition root: endless deterministic streamed chunks. Generation
 * 1/2 stay flat; generation 3 uses the deterministic terrain height field.
 *
 * RENDER-ORIGIN MODEL — the key to coordinate precision:
 * the canonical player position is (centerChunk, localPosition). The player
 * controller simulates in LOCAL space of the center chunk, so its
 * coordinates never exceed [0, 64). When the player crosses a boundary,
 * the origin rebases: centerChunk += delta, the player's local position
 * wraps by exactly delta * 64, and the streamer re-anchors every mesh to
 * the new origin. All shifts are exact multiples of 64 (a power of two),
 * so there is no float drift no matter how far the player travels, and
 * chunkX/chunkZ stay exact safe integers.
 */
export function startChunkWorldApp(options: ChunkWorldOptions): RunningApp {
  // Capture errors before engine creation so WebGL failures are recorded too.
  const errorCapture = installErrorCapture();
  const app = createApp('app');
  const { engine, scene, canvas } = app;
  const environment = setupEnvironment(scene);

  const params = parseWorldParams(window.location.search);
  const streamer = new ChunkStreamer(scene, {
    worldSeed: params.seed,
    generationVersion: params.generationVersion,
    loadRadius: params.loadRadius,
    retentionRadius: params.retentionRadius,
    debugTint: options.debugChunks ?? false,
    debugBorders: options.debugChunks ?? false,
  });
  const worldHeightAt = (
    chunkX: number,
    chunkZ: number,
    localX: number,
    localZ: number,
  ): number => streamer.getCanonicalHeight(chunkX, chunkZ, localX, localZ);
  const player = new PlayerController(streamer, {
    spawn: {
      x: CHUNK_SIZE / 2,
      y: worldHeightAt(0, 0, CHUNK_SIZE / 2, CHUNK_SIZE / 2),
      z: CHUNK_SIZE / 2,
    },
  });
  const camera = new FirstPersonCameraRig(scene, canvas, () => player.position);

  let centerChunkX = 0;
  let centerChunkZ = 0;
  streamer.setCenter(0, 0);

  const teleport = (
    chunkX: number,
    chunkZ: number,
    localX: number = CHUNK_SIZE / 2,
    localZ: number = CHUNK_SIZE / 2,
  ): void => {
    if (!Number.isSafeInteger(chunkX) || !Number.isSafeInteger(chunkZ)) return;
    // Non-finite locals would poison the player position (and the next
    // rebase); fall back to the chunk center instead of corrupting state.
    const safeLocalX = Number.isFinite(localX) ? localX : CHUNK_SIZE / 2;
    const safeLocalZ = Number.isFinite(localZ) ? localZ : CHUNK_SIZE / 2;
    // Validate and stream first. If the requested center cannot support its
    // configured neighborhood, setCenter throws before canonical player state
    // is mutated, leaving the current world intact.
    streamer.setCenter(chunkX, chunkZ, { force: true });
    centerChunkX = chunkX;
    centerChunkZ = chunkZ;
    player.setPosition(
      safeLocalX,
      worldHeightAt(chunkX, chunkZ, safeLocalX, safeLocalZ),
      safeLocalZ,
    );
  };

  const ctx: ChunkWorldContext = {
    streamer,
    params,
    centerChunk: () => ({ x: centerChunkX, z: centerChunkZ }),
  };

  let sceneReady = false;

  const hudEl = document.getElementById('hud');
  if (hudEl) {
    hudEl.textContent = `${options.hudTitle} · seed ${params.seed} · gen ${params.generationVersion}\nWASD move · Shift run · Space jump · click for mouse look`;
  }
  const diagEl = document.getElementById('diag');
  const diag = diagEl ? new DiagnosticsOverlay(diagEl) : null;

  const renderFrame = (): void => {
    const dt = engine.getDeltaTime() / 1000;
    player.moveYaw = camera.yaw;
    player.update(dt);

    // Rebase the render origin on chunk crossings (usually ±1 chunk; the
    // math handles any delta, so teleports could reuse it too).
    const dx = Math.floor(player.position.x / CHUNK_SIZE);
    const dz = Math.floor(player.position.z / CHUNK_SIZE);
    if (dx !== 0 || dz !== 0) {
      try {
        const nextCenterX = addChunkOffset(centerChunkX, dx, 'player center chunkX');
        const nextCenterZ = addChunkOffset(centerChunkZ, dz, 'player center chunkZ');

        // Streaming validates the complete neighborhood before any canonical
        // position is mutated. A failed edge crossing leaves the old center
        // and loaded world intact.
        streamer.setCenter(nextCenterX, nextCenterZ);
        centerChunkX = nextCenterX;
        centerChunkZ = nextCenterZ;
        player.shiftPosition(-dx * CHUNK_SIZE, 0, -dz * CHUNK_SIZE);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;

        // The requested neighborhood lies outside the exact safe-integer
        // address space. Stop at the current chunk edge and cancel horizontal
        // velocity instead of leaving an invalid local/canonical position.
        const maxLocal = CHUNK_SIZE - 1e-6;
        const clampedX = dx < 0 ? 0 : dx > 0 ? maxLocal : player.position.x;
        const clampedZ = dz < 0 ? 0 : dz > 0 ? maxLocal : player.position.z;
        player.constrainHorizontalPosition(clampedX, clampedZ);
      }
    }

    camera.update(dt);
    scene.render();
    sceneReady = true;

    diag?.update({
      fps: engine.getFps(),
      position: player.position,
      velocity: player.velocity,
      grounded: player.grounded,
      extra: {
        chunk: `${centerChunkX},${centerChunkZ}`,
        loaded: String(streamer.getLoadedChunkCount()),
        ...options.extraDiagnostics?.(ctx),
      },
    });
  };
  engine.runRenderLoop(renderFrame);

  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('pagehide', dispose);
    engine.stopRenderLoop(renderFrame);
    diag?.dispose();
    camera.dispose();
    player.dispose();
    streamer.dispose();
    environment.dispose();
    app.dispose();
    errorCapture.dispose();
  };

  if (import.meta.env.DEV) {
    window.__EFW__ = {
      isSceneReady: () => sceneReady,
      isPhysicsReady: () => streamer.isReady,
      getPlayerPosition: () => ({ x: player.position.x, y: player.position.y, z: player.position.z }),
      getPlayerWorldPosition: () =>
        normalizeWorldPosition({
          chunkX: centerChunkX,
          chunkZ: centerChunkZ,
          localX: player.position.x,
          localY: player.position.y,
          localZ: player.position.z,
        }),
      getPlayerVelocity: () => ({ x: player.velocity.x, y: player.velocity.y, z: player.velocity.z }),
      isGrounded: () => player.grounded,
      getFps: () => engine.getFps(),
      getCameraYawPitch: () => ({ yaw: camera.yaw, pitch: camera.pitch }),
      setCameraYawPitch: (yaw, pitch) => camera.setYawPitch(yaw, pitch),
      // Reset returns to the true world spawn, not just the local one.
      resetPlayer: () => teleport(0, 0),
      teleport,
      setMoveSpeedMultiplier: (m) => player.setMoveSpeedMultiplier(m),
      getLoadedChunkCount: () => streamer.getLoadedChunkCount(),
      getLoadedChunkIds: () => streamer.getLoadedChunkIds(),
      getChunkHash: (x, z) => streamer.getChunkHash(x, z),
      getGroundHeightAt: (x, z) => streamer.getHeightAt(x, z),
      getTerrainHeightAt: worldHeightAt,
      getSceneMeshCount: () => scene.meshes.length,
      getSceneMaterialCount: () => scene.materials.length,
      isDisposed: () => disposed,
      disposeApp: dispose,
      getErrors: () => errorCapture.getErrors(),
    } satisfies EfwTestInterface;
  }

  window.addEventListener('pagehide', dispose, { once: true });
  return { dispose };
}
