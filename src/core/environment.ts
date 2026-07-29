import { Color3, Color4, DirectionalLight, HemisphericLight, Scene, Vector3 } from '@babylonjs/core';

export interface EnvironmentHandle {
  dispose(): void;
}

/**
 * EXP2 fog factor is exp(-(density * distance)^2). With density 0.0015 the
 * far edge of the default 1024-unit ground (512 units from center) keeps
 * ~55% visibility (exp(-0.77^2) ~= 0.55) and the far corners (~724 units)
 * ~31% — enough haze for depth cueing without swallowing the ground.
 */
const FOG_DENSITY = 0.0015;

/** Sky blue shared by the clear color and the fog so the ground fades into sky. */
const SKY_COLOR = new Color3(0.53, 0.75, 0.95);

/**
 * Basic lighting + sky for the flat world: a hemispheric fill with pleasant
 * sky/ground tints, one directional "sun" angled down, a sky-blue clear
 * color, and gentle EXP2 fog for depth cueing.
 */
export function setupEnvironment(scene: Scene): EnvironmentHandle {
  scene.clearColor = new Color4(SKY_COLOR.r, SKY_COLOR.g, SKY_COLOR.b, 1);

  const hemispheric = new HemisphericLight('env-hemispheric', new Vector3(0, 1, 0), scene);
  hemispheric.diffuse = new Color3(0.72, 0.8, 0.92); // cool sky fill from above
  hemispheric.groundColor = new Color3(0.38, 0.4, 0.32); // warm green-grey bounce from below
  hemispheric.intensity = 0.75;

  const sun = new DirectionalLight('env-sun', new Vector3(-0.45, -1, -0.3), scene);
  sun.diffuse = new Color3(1, 0.96, 0.88); // slightly warm sunlight
  sun.intensity = 0.85;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = FOG_DENSITY;
  scene.fogColor = SKY_COLOR;

  return {
    dispose(): void {
      hemispheric.dispose();
      sun.dispose();
      // Disabling fog makes the leftover fogDensity/fogColor inert; the
      // clearColor is harmless scene styling, so neither is restored.
      scene.fogMode = Scene.FOGMODE_NONE;
    },
  };
}
