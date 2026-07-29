import { createApp, type RunningApp } from '../core/engine';
import { setupEnvironment } from '../core/environment';
import { DiagnosticsOverlay } from '../core/diagnostics';
import { installErrorCapture, type EfwTestInterface } from '../core/testInterface';
import { FlatGround } from '../ground/FlatGround';
import { PlayerController } from '../player/PlayerController';
import { FirstPersonCameraRig } from '../player/FirstPersonCameraRig';
import { worldPositionFromWorld } from '../world/coordinates';

/**
 * V0 composition root: one large flat ground + player + first-person camera.
 * Used by the main page (until V1 replaces it) and by /lab/player forever.
 *
 * The player controller only knows the GroundHeightProvider seam, so V1
 * swaps FlatGround for the chunk streamer without touching movement code.
 */
export function startFlatWorldApp(): RunningApp {
  // Capture errors before engine creation so WebGL failures are recorded too.
  const errorCapture = installErrorCapture();
  const app = createApp('app');
  const { engine, scene, canvas } = app;
  const environment = setupEnvironment(scene);

  const ground = new FlatGround(scene, { size: 1024 });
  const player = new PlayerController(ground, { spawn: { x: 0, y: 0, z: 0 } });
  const camera = new FirstPersonCameraRig(scene, canvas, () => player.position);

  let sceneReady = false;

  const hudEl = document.getElementById('hud');
  if (hudEl) {
    hudEl.textContent = 'endless-flat-world · V0 flat ground\nWASD move · Shift run · Space jump · click for mouse look';
  }
  const diagEl = document.getElementById('diag');
  const diag = diagEl ? new DiagnosticsOverlay(diagEl) : null;

  const renderFrame = (): void => {
    const dt = engine.getDeltaTime() / 1000;
    player.moveYaw = camera.yaw;
    player.update(dt);
    camera.update(dt);
    scene.render();
    sceneReady = true;
    diag?.update({
      fps: engine.getFps(),
      position: player.position,
      velocity: player.velocity,
      grounded: player.grounded,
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
    ground.dispose();
    environment.dispose();
    app.dispose();
    errorCapture.dispose();
  };

  if (import.meta.env.DEV) {
    window.__EFW__ = {
      isSceneReady: () => sceneReady,
      isPhysicsReady: () => ground.isReady,
      getPlayerPosition: () => ({ x: player.position.x, y: player.position.y, z: player.position.z }),
      getPlayerWorldPosition: () =>
        worldPositionFromWorld(player.position.x, player.position.y, player.position.z),
      getPlayerVelocity: () => ({ x: player.velocity.x, y: player.velocity.y, z: player.velocity.z }),
      isGrounded: () => player.grounded,
      getFps: () => engine.getFps(),
      getCameraYawPitch: () => ({ yaw: camera.yaw, pitch: camera.pitch }),
      setCameraYawPitch: (yaw, pitch) => camera.setYawPitch(yaw, pitch),
      resetPlayer: () => player.reset(),
      // Teleportation arrives with V1 chunks; V0 has a single finite ground.
      teleport: () => {},
      setMoveSpeedMultiplier: (m) => player.setMoveSpeedMultiplier(m),
      getLoadedChunkCount: () => 0,
      getLoadedChunkIds: () => [],
      getChunkHash: () => null,
      getGroundHeightAt: (x, z) => ground.getHeightAt(x, z),
      // V0 has no canonical terrain field; the flat ground is height 0.
      getTerrainHeightAt: () => 0,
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
