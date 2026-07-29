import type { Vec3 } from './types';

export interface DiagnosticsSnapshot {
  fps: number;
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  /** Page-specific extra lines (chunk info in V1). */
  extra?: Record<string, string>;
}

/** Minimum time between DOM writes (~4 Hz). */
const MIN_WRITE_INTERVAL_MS = 250;

function formatVec3(label: string, v: Vec3): string {
  return `${label} x ${v.x.toFixed(2)}  y ${v.y.toFixed(2)}  z ${v.z.toFixed(2)}`;
}

/**
 * Renders the diagnostics snapshot into the #diag element as monospace
 * text lines (the element is styled `white-space: pre` in CSS).
 *
 * `update` is called every frame but throttles actual DOM writes to ~4 Hz;
 * `dispose` makes the overlay inert so it never touches the DOM again.
 */
export class DiagnosticsOverlay {
  private readonly element: HTMLElement | null;
  private lastWriteTime = Number.NEGATIVE_INFINITY; // first update writes immediately
  private disposed = false;

  constructor(element: HTMLElement) {
    // The contract guarantees a valid element, but never throw if it isn't.
    this.element = element ?? null;
  }

  update(snapshot: DiagnosticsSnapshot): void {
    if (this.disposed) return;
    const element = this.element;
    if (!element) return;

    const now = performance.now();
    if (now - this.lastWriteTime < MIN_WRITE_INTERVAL_MS) return;
    this.lastWriteTime = now;

    const lines: string[] = [
      `FPS ${snapshot.fps.toFixed(1)}`,
      formatVec3('pos', snapshot.position),
      formatVec3('vel', snapshot.velocity),
      `grounded ${snapshot.grounded}`,
    ];
    if (snapshot.extra) {
      for (const [key, value] of Object.entries(snapshot.extra)) {
        lines.push(`${key} ${value}`);
      }
    }

    element.textContent = lines.join('\n');
  }

  dispose(): void {
    // Stop touching the DOM; intentionally does not clear the element.
    this.disposed = true;
  }
}
