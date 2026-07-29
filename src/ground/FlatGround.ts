import { Color3, MeshBuilder } from '@babylonjs/core';
import type { GroundMesh, Scene } from '@babylonjs/core';
import { GridMaterial } from '@babylonjs/materials';
import type { GroundHeightProvider } from '../core/GroundHeightProvider';

export interface FlatGroundOptions {
  /** Width/depth of the square ground mesh in world units. Defaults to 1024. */
  size?: number;
}

const DEFAULT_SIZE = 1024;

/**
 * V0 ground: a single flat mesh at y = 0.
 *
 * `getHeightAt` deliberately ignores x/z and always returns 0: V1's chunk
 * world stays flat too, so this trivial implementation is the permanent
 * height semantic and the GroundHeightProvider seam survives the V0 -> V1
 * swap without the player controller ever noticing.
 */
export class FlatGround implements GroundHeightProvider {
  readonly mesh: GroundMesh;
  readonly isReady: boolean = true;

  private readonly material: GridMaterial;

  constructor(scene: Scene, options?: FlatGroundOptions) {
    const size = options?.size ?? DEFAULT_SIZE;

    this.mesh = MeshBuilder.CreateGround(
      'flat-ground',
      { width: size, height: size, subdivisions: 2 },
      scene,
    );
    this.mesh.position.y = 0;

    // Muted green-grey with a 1-unit world-space grid (major line every
    // 8 units). The grid gives first-person motion a sense of speed and
    // scale; GridMaterial keeps lines crisp at grazing angles.
    this.material = new GridMaterial('flat-ground-material', scene);
    this.material.mainColor = new Color3(0.42, 0.5, 0.38);
    this.material.lineColor = new Color3(0.24, 0.31, 0.21);
    this.material.gridRatio = 1;
    this.material.majorUnitFrequency = 8;
    this.material.minorUnitVisibility = 0.5;
    this.mesh.material = this.material;
  }

  getHeightAt(_x: number, _z: number): number {
    return 0;
  }

  dispose(): void {
    // mesh.dispose() does not dispose the material, so release both.
    this.mesh.dispose();
    this.material.dispose();
  }
}
