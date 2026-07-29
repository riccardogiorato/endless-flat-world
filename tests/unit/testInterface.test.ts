import { afterEach, describe, expect, it, vi } from 'vitest';
import { installErrorCapture } from '../../src/core/testInterface';

describe('installErrorCapture lifecycle', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes listeners and restores console.error idempotently', () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    vi.stubGlobal('window', { addEventListener, removeEventListener });
    const originalConsoleError = console.error;
    const capture = installErrorCapture();

    expect(console.error).not.toBe(originalConsoleError);
    expect(addEventListener).toHaveBeenCalledTimes(2);

    capture.dispose();
    capture.dispose();

    expect(console.error).toBe(originalConsoleError);
    expect(removeEventListener).toHaveBeenCalledTimes(2);
  });
});
