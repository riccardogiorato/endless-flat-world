import { TargetCamera, Vector3 } from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';

const MOUSE_SENSITIVITY = 0.0025;
const MAX_PITCH = 1.5; // ~86° up/down
const EYE_HEIGHT = 1.6;

/**
 * First-person camera: sits at eye height above the player's feet and looks
 * around via pointer-lock mouse movement.
 *
 * Convention: with yaw = 0 and pitch = 0 the view direction is -Z — matching
 * PlayerController's movement space, so "forward" input walks exactly where
 * the camera points. PlayerController.moveYaw consumes `yaw`.
 *
 * Works without pointer lock (tests never move the mouse): the camera keeps
 * its default yaw/pitch until the user clicks the canvas.
 */
export class FirstPersonCameraRig {
  private readonly camera: TargetCamera;
  private readonly canvas: HTMLCanvasElement;
  private readonly getFeetPosition: () => Vector3;

  private _yaw = 0;
  private _pitch = 0;

  private readonly eye = Vector3.Zero();
  private readonly lookTarget = Vector3.Zero();

  private readonly onCanvasClick = (): void => {
    if (document.pointerLockElement !== this.canvas) {
      // The returned promise rejects (SecurityError) if the user re-clicks
      // soon after Esc-ing out of a previous lock — a normal gesture race,
      // not an error. Swallow it; the next click simply retries.
      void this.canvas.requestPointerLock().catch(() => {});
    }
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== this.canvas) return;
    // View direction is (-sin yaw, sin pitch, -cos yaw) and screen-right at
    // yaw 0 is -X, so yaw must INCREASE when the mouse moves right.
    // (With the negated sin/cos convention, `-=` here inverts the look.)
    this._yaw += event.movementX * MOUSE_SENSITIVITY;
    // Mouse up (movementY < 0) raises pitch → look up. Standard, not inverted.
    this._pitch = clamp(
      this._pitch - event.movementY * MOUSE_SENSITIVITY,
      -MAX_PITCH,
      MAX_PITCH,
    );
  };

  constructor(scene: Scene, canvas: HTMLCanvasElement, getFeetPosition: () => Vector3) {
    this.canvas = canvas;
    this.getFeetPosition = getFeetPosition;
    this.camera = new TargetCamera('firstPersonCamera', Vector3.Zero(), scene);
    // Explicit rather than relying on Scene's fallback camera pick.
    scene.activeCamera = this.camera;

    canvas.addEventListener('click', this.onCanvasClick);
    document.addEventListener('mousemove', this.onMouseMove);
  }

  /** View yaw in radians (0 = looking toward -Z). */
  get yaw(): number {
    return this._yaw;
  }

  /** View pitch in radians (positive = looking up). */
  get pitch(): number {
    return this._pitch;
  }

  /** Development/test hook for reproducible render probes. */
  setYawPitch(yaw: number, pitch: number): void {
    if (Number.isFinite(yaw)) this._yaw = yaw;
    if (Number.isFinite(pitch)) {
      this._pitch = clamp(pitch, -MAX_PITCH, MAX_PITCH);
    }
  }

  /** Re-anchors the camera to the eye position. Runs every frame; no dt needed. */
  update(_dtSeconds: number): void {
    const feet = this.getFeetPosition();
    // Scratch vectors: the render loop must not allocate per frame.
    this.eye.set(feet.x, feet.y + EYE_HEIGHT, feet.z);
    this.camera.position.copyFrom(this.eye);

    const cosPitch = Math.cos(this._pitch);
    this.lookTarget.set(
      this.eye.x - Math.sin(this._yaw) * cosPitch,
      this.eye.y + Math.sin(this._pitch),
      this.eye.z - Math.cos(this._yaw) * cosPitch,
    );
    this.camera.setTarget(this.lookTarget);
  }

  dispose(): void {
    this.canvas.removeEventListener('click', this.onCanvasClick);
    document.removeEventListener('mousemove', this.onMouseMove);
    if (document.pointerLockElement === this.canvas) {
      document.exitPointerLock();
    }
    this.camera.dispose();
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
