import { Engine, Scene } from '@babylonjs/core';

export interface AppContext {
  engine: Engine;
  scene: Scene;
  canvas: HTMLCanvasElement;
  /** Removes the resize listener and disposes scene + engine. */
  dispose(): void;
}

/** The owning handle returned by every running world composition root. */
export interface RunningApp {
  dispose(): void;
}

/**
 * Creates the Babylon engine + scene for a fullscreen canvas.
 * Shared by every page (main game and lab pages).
 */
export function createApp(canvasId: string): AppContext {
  const canvas = document.getElementById(canvasId);
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error(`Canvas #${canvasId} not found`);
  }

  const engine = new Engine(canvas, true, {
    adaptToDeviceRatio: true,
    antialias: true,
  });
  const scene = new Scene(engine);

  const onResize = (): void => {
    engine.resize();
  };
  window.addEventListener('resize', onResize);

  return {
    engine,
    scene,
    canvas,
    dispose(): void {
      window.removeEventListener('resize', onResize);
      scene.dispose();
      engine.dispose();
    },
  };
}
