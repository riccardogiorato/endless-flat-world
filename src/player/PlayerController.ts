import { Vector3 } from '@babylonjs/core';
import type { GroundHeightProvider } from '../core/GroundHeightProvider';
import type { Vec3 } from '../core/types';

export interface PlayerTuning {
  /** Horizontal speed (units/s) when walking. */
  walkSpeed: number;
  /** Horizontal speed (units/s) when running. */
  runSpeed: number;
  /** Exponential damping rate (1/s) toward the target velocity. */
  acceleration: number;
  /** Downward acceleration (units/s²). */
  gravity: number;
  /** Initial upward velocity (units/s) of a jump. */
  jumpSpeed: number;
  /** Distance above the ground that still counts as contact. */
  groundSnapEpsilon: number;
  /** Fixed simulation step; render frames may consume several of these. */
  fixedStepSeconds: number;
  /** Catch-up work cap per render update; excess elapsed time remains queued. */
  maxSubstepsPerUpdate: number;
}

const DEFAULT_TUNING: PlayerTuning = {
  walkSpeed: 4,
  runSpeed: 8,
  acceleration: 12,
  gravity: 24,
  jumpSpeed: 8,
  groundSnapEpsilon: 0.05,
  fixedStepSeconds: 1 / 120,
  maxSubstepsPerUpdate: 120,
};

const FORWARD_KEYS = new Set(['KeyW', 'ArrowUp']);
const BACK_KEYS = new Set(['KeyS', 'ArrowDown']);
const LEFT_KEYS = new Set(['KeyA', 'ArrowLeft']);
const RIGHT_KEYS = new Set(['KeyD', 'ArrowRight']);
const RUN_KEYS = new Set(['ShiftLeft', 'ShiftRight']);
const JUMP_KEY = 'Space';

/** How long a jump press stays buffered waiting for ground contact. */
const JUMP_BUFFER_SECONDS = 0.15;

function isGameKey(code: string): boolean {
  return (
    FORWARD_KEYS.has(code) ||
    BACK_KEYS.has(code) ||
    LEFT_KEYS.has(code) ||
    RIGHT_KEYS.has(code) ||
    RUN_KEYS.has(code) ||
    code === JUMP_KEY
  );
}

/**
 * Kinematic first-person movement controller.
 *
 * Deliberately NOT a physics-engine body: ground collision reduces to a
 * height query through the GroundHeightProvider
 * seam. This keeps the controller deterministic, allocation-free per
 * frame, and independent of the ground implementation (V0 flat mesh,
 * V1 flat chunks, V2 height-field chunks — this class never changes).
 *
 * All integration uses the per-frame dt only; nothing depends on frame rate.
 */
export class PlayerController {
  private readonly ground: GroundHeightProvider;
  private readonly tuning: PlayerTuning;
  private readonly spawn: Vec3;

  private readonly _position: Vector3;
  private readonly _velocity: Vector3 = Vector3.Zero();
  private _grounded = false;
  private _moveYaw = 0;
  private speedMultiplier = 1;
  private accumulatedSeconds = 0;

  private readonly pressed = new Set<string>();
  /** Remaining seconds during which a buffered jump press still fires. */
  private jumpBufferSeconds = 0;

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (isGameKey(event.code)) {
      // Keep Space/arrows from scrolling the page during play.
      event.preventDefault();
    }
    if (event.code === JUMP_KEY && !event.repeat) {
      // Jump input buffering: the press survives a few frames instead of
      // being consumed by the first update — a press that lands one frame
      // before regaining ground contact still jumps (standard game feel,
      // and removes any press/frame alignment race).
      this.jumpBufferSeconds = JUMP_BUFFER_SECONDS;
    }
    this.pressed.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code);
  };

  private readonly onWindowBlur = (): void => {
    // Releasing every key when focus leaves prevents "stuck running".
    this.pressed.clear();
    this.jumpBufferSeconds = 0;
  };

  constructor(
    ground: GroundHeightProvider,
    options?: { spawn?: Vec3; tuning?: Partial<PlayerTuning> },
  ) {
    this.ground = ground;
    this.tuning = { ...DEFAULT_TUNING, ...options?.tuning };
    this.spawn = options?.spawn ?? { x: 0, y: 0, z: 0 };
    this._position = new Vector3(this.spawn.x, this.spawn.y, this.spawn.z);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  get position(): Vector3 {
    return this._position;
  }

  get velocity(): Vector3 {
    return this._velocity;
  }

  get grounded(): boolean {
    return this._grounded;
  }

  /**
   * Camera yaw in radians. Movement input is interpreted relative to it:
   * with yaw = 0 the camera looks toward -Z, so "forward" is -Z.
   */
  get moveYaw(): number {
    return this._moveYaw;
  }

  set moveYaw(value: number) {
    this._moveYaw = value;
  }

  /** Advances the simulation. Safe to call with any dt; bad values are ignored. */
  update(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || !this.ground.isReady) {
      return;
    }
    // Do not clamp dt here: clamping silently makes the simulation run slower
    // than real elapsed time at low FPS. Fixed substeps preserve stability
    // while consuming the complete finite delta.
    this.accumulatedSeconds += dtSeconds;
    const fixedStep = this.tuning.fixedStepSeconds;

    // Consume the same elapsed time independently of render FPS. Limit work
    // per call so resuming a long-suspended tab cannot freeze one render
    // frame; any excess remains in the accumulator for later updates.
    let substeps = 0;
    while (
      this.accumulatedSeconds + Number.EPSILON >= fixedStep &&
      substeps < this.tuning.maxSubstepsPerUpdate
    ) {
      this.simulateStep(fixedStep);
      this.accumulatedSeconds = Math.max(0, this.accumulatedSeconds - fixedStep);
      substeps++;
    }
  }

  private simulateStep(dt: number): void {
    const t = this.tuning;

    // --- Horizontal input, rotated into camera space ---------------------
    const inputX =
      (this.anyPressed(RIGHT_KEYS) ? 1 : 0) - (this.anyPressed(LEFT_KEYS) ? 1 : 0);
    const inputZ =
      (this.anyPressed(FORWARD_KEYS) ? 1 : 0) - (this.anyPressed(BACK_KEYS) ? 1 : 0);

    let targetVx = 0;
    let targetVz = 0;
    if (inputX !== 0 || inputZ !== 0) {
      // Camera forward on the ground plane is (-sin yaw, -cos yaw).
      // Screen-right is cross(up, forward) = (-cos yaw, +sin yaw) — verified
      // against Matrix.LookAtLH; getting this perpendicular wrong mirrors strafe.
      const sin = Math.sin(this._moveYaw);
      const cos = Math.cos(this._moveYaw);
      const invLength = 1 / Math.hypot(inputX, inputZ);
      const speed =
        (this.anyPressed(RUN_KEYS) ? t.runSpeed : t.walkSpeed) * this.speedMultiplier;
      targetVx = (-sin * inputZ - cos * inputX) * invLength * speed;
      targetVz = (-cos * inputZ + sin * inputX) * invLength * speed;
    }

    // Frame-rate-independent approach to the target velocity:
    // the fraction closed per second is constant regardless of dt.
    const blend = 1 - Math.exp(-t.acceleration * dt);
    this._velocity.x += (targetVx - this._velocity.x) * blend;
    this._velocity.z += (targetVz - this._velocity.z) * blend;

    // --- Vertical: gravity + buffered jump --------------------------------
    this.jumpBufferSeconds = Math.max(0, this.jumpBufferSeconds - dt);
    if (this.jumpBufferSeconds > 0 && this._grounded) {
      this._velocity.y = t.jumpSpeed;
      this._grounded = false;
      this.jumpBufferSeconds = 0;
    }
    this._velocity.y -= t.gravity * dt;

    // --- Integrate ---------------------------------------------------------
    this._position.x += this._velocity.x * dt;
    this._position.y += this._velocity.y * dt;
    this._position.z += this._velocity.z * dt;

    // --- Ground contact ----------------------------------------------------
    const groundY = this.ground.getHeightAt(this._position.x, this._position.z);
    if (
      Number.isFinite(groundY) &&
      this._position.y <= groundY + t.groundSnapEpsilon &&
      this._velocity.y <= 0
    ) {
      this._position.y = groundY;
      this._velocity.y = 0;
      this._grounded = true;
    } else {
      this._grounded = false;
    }

    // First-person: no body mesh to present; the camera rig reads `position`.
  }

  /** Restores spawn position and zeroes velocity. */
  reset(): void {
    this.setPosition(this.spawn.x, this.spawn.y, this.spawn.z);
  }

  /** Moves the player immediately and zeroes velocity. */
  setPosition(x: number, y: number, z: number): void {
    this._position.set(x, y, z);
    this._velocity.set(0, 0, 0);
    this._grounded = false;
    this.accumulatedSeconds = 0;
    this.jumpBufferSeconds = 0;
  }

  /** Dev/test hook: scales walk/run speed (default 1). */
  setMoveSpeedMultiplier(multiplier: number): void {
    this.speedMultiplier = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  }

  /**
   * Shifts the position WITHOUT touching velocity or grounded state.
   * Used by the app layer for render-origin rebasing: when the player
   * crosses a chunk boundary, the origin jumps by one chunk and the
   * player's local coordinates wrap by the same exact amount.
   */
  shiftPosition(dx: number, dy: number, dz: number): void {
    this._position.x += dx;
    this._position.y += dy;
    this._position.z += dz;
  }

  /**
   * Stops horizontal movement at a world-address boundary without disturbing
   * vertical motion, jumping, or grounded state.
   */
  constrainHorizontalPosition(x: number, z: number): void {
    this._position.x = x;
    this._position.z = z;
    this._velocity.x = 0;
    this._velocity.z = 0;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private anyPressed(keys: Set<string>): boolean {
    for (const key of keys) {
      if (this.pressed.has(key)) return true;
    }
    return false;
  }
}
