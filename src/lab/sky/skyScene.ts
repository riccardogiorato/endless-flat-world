/**
 * Babylon.js scene for the standalone sky lab.
 *
 * Renders a deterministic day/night cycle driven entirely by the pure
 * sky-state sampler: a moving DirectionalLight sun, a HemisphericLight
 * ambient, synchronized clear color / fog / light colors, a ground plane
 * with a horizon reference ring, a visible emissive sun disc, and a
 * seeded PointsCloudSystem star field that fades in at night.
 */

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PointsCloudSystem } from '@babylonjs/core/Particles/pointsCloudSystem';
import type { CloudPoint } from '@babylonjs/core/Particles/cloudPoint';

import type { SkyState } from '../../sky/skyState';
import { generateStarField } from '../../sky/stars';

/** Deterministic seed for the star field. */
export const SKY_LAB_STAR_SEED = 0xef00 ^ 0x5eed;
export const SKY_LAB_STAR_COUNT = 600;
export const SKY_LAB_STAR_RADIUS = 800;

const GROUND_SIZE = 400;
const HORIZON_RING_RADIUS = 350;
const SUN_DISC_DISTANCE = 700;

export class SkyLabScene {
  readonly engine: Engine;
  readonly scene: Scene;

  private readonly sunLight: DirectionalLight;
  private readonly ambientLight: HemisphericLight;
  private readonly sunDisc: Mesh;
  private readonly sunDiscMaterial: StandardMaterial;
  private readonly groundMaterial: StandardMaterial;
  private readonly starPoints: PointsCloudSystem;
  private starMesh: Mesh | null = null;
  private starVisibility = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, { preserveDrawingBuffer: true });
    this.scene = new Scene(this.engine);

    const camera = new ArcRotateCamera(
      'skyCamera',
      -Math.PI / 2,
      2.05,
      60,
      new Vector3(0, 30, 0),
      this.scene,
    );
    // A wide, slightly upward view keeps the ground reference and the full
    // sunrise-to-sunset arc in the initial frame. The camera remains orbitable.
    camera.fov = 1.7;
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 10;
    camera.upperRadiusLimit = 300;
    camera.maxZ = 2000;

    this.sunLight = new DirectionalLight('sunLight', new Vector3(0, -1, 0), this.scene);
    this.sunLight.diffuse = new Color3(1, 0.96, 0.88);
    this.sunLight.specular = new Color3(1, 0.96, 0.88);

    this.ambientLight = new HemisphericLight('ambientLight', new Vector3(0, 1, 0), this.scene);
    this.ambientLight.diffuse = new Color3(1, 1, 1);
    this.ambientLight.specular = new Color3(0, 0, 0);

    // Ground plane: a flat reference surface so the horizon is legible.
    const ground = MeshBuilder.CreateGround(
      'ground',
      { width: GROUND_SIZE, height: GROUND_SIZE },
      this.scene,
    );
    this.groundMaterial = new StandardMaterial('groundMaterial', this.scene);
    this.groundMaterial.specularColor = new Color3(0, 0, 0);
    ground.material = this.groundMaterial;

    // Horizon reference ring: a thin torus at eye level marking the horizon.
    const ring = MeshBuilder.CreateTorus(
      'horizonRing',
      { diameter: HORIZON_RING_RADIUS * 2, thickness: 0.6, tessellation: 96 },
      this.scene,
    );
    const ringMaterial = new StandardMaterial('horizonRingMaterial', this.scene);
    ringMaterial.emissiveColor = new Color3(0.25, 0.25, 0.28);
    ringMaterial.disableLighting = true;
    ring.material = ringMaterial;

    // Visible sun disc: an emissive sphere positioned along the sun direction.
    this.sunDisc = MeshBuilder.CreateSphere('sunDisc', { diameter: 40, segments: 16 }, this.scene);
    this.sunDiscMaterial = new StandardMaterial('sunDiscMaterial', this.scene);
    this.sunDiscMaterial.emissiveColor = new Color3(1, 0.9, 0.6);
    this.sunDiscMaterial.disableLighting = true;
    this.sunDisc.material = this.sunDiscMaterial;

    // Deterministic seeded star field.
    const field = generateStarField(SKY_LAB_STAR_SEED, SKY_LAB_STAR_COUNT, SKY_LAB_STAR_RADIUS);
    this.starPoints = new PointsCloudSystem('stars', 2, this.scene);
    this.starPoints.addPoints(field.count, (particle: CloudPoint, i: number) => {
      particle.position = new Vector3(
        field.positions[i * 3] ?? 0,
        field.positions[i * 3 + 1] ?? 0,
        field.positions[i * 3 + 2] ?? 0,
      );
      particle.color = new Color4(1, 1, 1, 1);
    });
    void this.starPoints.buildMeshAsync().then((mesh) => {
      if (this.disposed) {
        mesh.dispose();
        return;
      }
      this.starMesh = mesh;
      this.applyStarVisibility();
    });

    // Fog: linear, synchronized with the horizon color in applyState.
    this.scene.fogMode = Scene.FOGMODE_LINEAR;
    this.scene.fogStart = 120;
    this.scene.fogEnd = 900;
  }

  /** Sun direction unit vector (pointing from origin toward the sun). */
  static sunDirection(state: SkyState): Vector3 {
    const elevationRad = (state.sunElevationDeg * Math.PI) / 180;
    const azimuth = state.sunAzimuthRad;
    const cosEl = Math.cos(elevationRad);
    return new Vector3(
      cosEl * Math.cos(azimuth),
      Math.sin(elevationRad),
      cosEl * Math.sin(azimuth),
    );
  }

  /** Apply a sampled sky state to every visual element, deterministically. */
  applyState(state: SkyState): void {
    const { skyColor, horizonColor, fogColor } = state;

    // Clear color blends horizon -> zenith feel by mixing toward the sky color.
    this.scene.clearColor = new Color4(skyColor.r, skyColor.g, skyColor.b, 1);
    this.scene.fogColor = new Color3(fogColor.r, fogColor.g, fogColor.b);

    // Sun light points from the sun toward the origin.
    const sunDir = SkyLabScene.sunDirection(state);
    this.sunLight.direction = sunDir.scale(-1);
    this.sunLight.position = sunDir.scale(200);
    this.sunLight.intensity = state.sunIntensity;

    this.ambientLight.intensity = state.ambientIntensity;
    this.ambientLight.groundColor = new Color3(
      horizonColor.r * 0.5,
      horizonColor.g * 0.5,
      horizonColor.b * 0.5,
    );

    // Sun disc follows the sun direction; hidden below the horizon.
    this.sunDisc.position = sunDir.scale(SUN_DISC_DISTANCE);
    this.sunDisc.setEnabled(state.sunElevationDeg > -3);
    const discWarmth = Math.max(0, 1 - Math.max(0, state.sunElevationDeg) / 30);
    this.sunDiscMaterial.emissiveColor = new Color3(
      1,
      0.9 - 0.45 * discWarmth,
      0.6 - 0.4 * discWarmth,
    );

    // Ground tint follows the ambient so night reads dark.
    const groundShade = 0.12 + 0.5 * Math.min(1, state.ambientIntensity);
    this.groundMaterial.diffuseColor = new Color3(
      groundShade * 0.6,
      groundShade * 0.75,
      groundShade * 0.55,
    );

    this.starVisibility = state.starVisibility;
    this.applyStarVisibility();
  }

  private applyStarVisibility(): void {
    if (!this.starMesh) return;
    this.starMesh.visibility = this.starVisibility;
    this.starMesh.setEnabled(this.starVisibility > 0);
  }

  /** Number of star points currently in the cloud (for diagnostics/tests). */
  getStarCount(): number {
    return this.starPoints.particles.length;
  }

  /** Alpha of the first star point (star visibility proxy for tests). */
  getStarAlpha(): number {
    return this.starVisibility;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.dispose();
    this.engine.dispose();
  }
}
