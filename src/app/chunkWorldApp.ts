import { createApp } from '../core/engine';
import { setupEnvironment } from '../core/environment';
import { DiagnosticsOverlay } from '../core/diagnostics';
import { installErrorCapture, type EfwTestInterface } from '../core/testInterface';
import { CHUNK_SIZE, DEFAULT_WORLD_SEED, GENERATION_VERSION } from '../core/constants';
import { PlayerController } from '../player/PlayerController';
import { FirstPersonCameraRig } from '../player/FirstPersonCameraRig';
import { ChunkStreamer } from '../world/ChunkStreamer';
import { normalizeWorldPosition } from '../world/coordinates';

export interface ChunkWorldParams {
  seed: number;
  generationVersion: number;
  loadRadius: number;
  retentionRadius: number;
}

/**
 * World configuration via URL: ?seed=123&gen=1&loadRadius=4&retentionRadius=6
 * Non-safe-integer values fall back to defaults — chunk coordinates must
 * always remain exact safe integers.
 */
/** Radii above this would allocate absurd chunk sets (2R+1)^2 — clamp. */
const MAX_RADIUS = 32;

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
  return {
    seed: intParam('seed', DEFAULT_WORLD_SEED),
    generationVersion: intParam('gen', GENERATION_VERSION),
    loadRadius: radiusParam('loadRadius', 4),
    retentionRadius: radiusParam('retentionRadius', 6),
  };
}

export interface ChunkWorldContext {
  streamer: ChunkStreamer;
  params: ChunkWorldParams;
  centerChunk: () => { x: number; z: number };
}

export interface ChunkWorldOptions {
  hudTitle: string;
  /** Page-specific extra diagnostics lines (lab/chunks shows hashes/radii). */
  extraDiagnostics?: (ctx: ChunkWorldContext) => Record<string, string>;
}

/**
 * V1 composition root: endless deterministic flat chunks.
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
export function startChunkWorldApp(options: ChunkWorldOptions): void {
  // Capture errors before engine creation so WebGL failures are recorded too.
  const errorCapture = installErrorCapture();
  const { engine, scene, canvas } = createApp('app');
  setupEnvironment(scene);

  const params = parseWorldParams(window.location.search);
  const streamer = new ChunkStreamer(scene, {
    worldSeed: params.seed,
    generationVersion: params.generationVersion,
    loadRadius: params.loadRadius,
    retentionRadius: params.retentionRadius,
  });
  const player = new PlayerController(streamer, {
    spawn: { x: CHUNK_SIZE / 2, y: 0, z: CHUNK_SIZE / 2 },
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
    centerChunkX = chunkX;
    centerChunkZ = chunkZ;
    player.setPosition(safeLocalX, 0, safeLocalZ);
    // Teleport is a discontinuity: drop the hysteresis band (see setCenter).
    streamer.setCenter(chunkX, chunkZ, { force: true });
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

  engine.runRenderLoop(() => {
    const dt = engine.getDeltaTime() / 1000;
    player.moveYaw = camera.yaw;
    player.update(dt);

    // Rebase the render origin on chunk crossings (usually ±1 chunk; the
    // math handles any delta, so teleports could reuse it too).
    const dx = Math.floor(player.position.x / CHUNK_SIZE);
    const dz = Math.floor(player.position.z / CHUNK_SIZE);
    if (dx !== 0 || dz !== 0) {
      centerChunkX += dx;
      centerChunkZ += dz;
      player.shiftPosition(-dx * CHUNK_SIZE, 0, -dz * CHUNK_SIZE);
      streamer.setCenter(centerChunkX, centerChunkZ);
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
  });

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
      // Reset returns to the true world spawn, not just the local one.
      resetPlayer: () => teleport(0, 0),
      teleport,
      setMoveSpeedMultiplier: (m) => player.setMoveSpeedMultiplier(m),
      getLoadedChunkCount: () => streamer.getLoadedChunkCount(),
      getLoadedChunkIds: () => streamer.getLoadedChunkIds(),
      getChunkHash: (x, z) => streamer.getChunkHash(x, z),
      getSceneMeshCount: () => scene.meshes.length,
      getSceneMaterialCount: () => scene.materials.length,
      getErrors: () => errorCapture.getErrors(),
    } satisfies EfwTestInterface;
  }
}
