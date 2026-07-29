/**
 * Standalone sky lab entrypoint.
 *
 * Boots a deterministic day/night cycle demo: a pure SimulationClock drives
 * the pure sky-state sampler, which drives a real Babylon scene. Lab-local
 * controls (time slider, pause/resume, speed) and a diagnostics readout are
 * built here. A dev-only `window.__EFW_SKY__` hook exposes the state for
 * browser verification.
 */

import './style.css';
import { SimulationClock, normalizeHours } from '../../sky/SimulationClock';
import { formatTimeHHMM, sampleSkyState, type SkyState } from '../../sky/skyState';
import { SkyLabScene } from './skyScene';

/** Dev-only browser hook for verification (Playwright + manual poking). */
export interface EfwSkyHook {
  isReady(): boolean;
  isDisposed(): boolean;
  getTimeHours(): number;
  setTimeHours(hours: number): void;
  pause(): void;
  resume(): void;
  isRunning(): boolean;
  setSpeed(speed: number): void;
  getSpeed(): number;
  getState(): SkyState;
  getSunLightIntensity(): number;
  getAmbientIntensity(): number;
  getStarCount(): number;
  getStarAlpha(): number;
  getErrors(): readonly string[];
  dispose(): void;
}

declare global {
  interface Window {
    __EFW_SKY__?: EfwSkyHook;
  }
}

interface LabElements {
  canvas: HTMLCanvasElement;
  timeSlider: HTMLInputElement;
  timeReadout: HTMLElement;
  pauseButton: HTMLButtonElement;
  speedSelect: HTMLSelectElement;
  diag: HTMLElement;
}

function buildDom(root: HTMLElement): LabElements {
  root.innerHTML = '';

  const canvas = document.createElement('canvas');
  canvas.id = 'app';
  root.appendChild(canvas);

  const panel = document.createElement('section');
  panel.id = 'sky-controls';
  panel.setAttribute('aria-label', 'Sky simulation controls');
  root.appendChild(panel);

  const title = document.createElement('h1');
  title.className = 'sky-controls__title';
  title.textContent = 'sky lab';
  panel.appendChild(title);

  const timeRow = document.createElement('label');
  timeRow.className = 'sky-controls__time';
  const timeLabel = document.createElement('span');
  timeLabel.textContent = 'time';
  const timeSlider = document.createElement('input');
  timeSlider.id = 'sky-time';
  timeSlider.type = 'range';
  timeSlider.min = '0';
  timeSlider.max = '24';
  timeSlider.step = '0.05';
  timeSlider.value = '12';
  const timeReadout = document.createElement('output');
  timeReadout.id = 'sky-time-readout';
  timeReadout.htmlFor = 'sky-time';
  timeRow.append(timeLabel, timeSlider, timeReadout);
  panel.appendChild(timeRow);

  const buttonRow = document.createElement('div');
  buttonRow.className = 'sky-controls__actions';
  const pauseButton = document.createElement('button');
  pauseButton.id = 'sky-pause';
  pauseButton.type = 'button';
  pauseButton.textContent = 'Pause';
  const speedLabel = document.createElement('label');
  speedLabel.htmlFor = 'sky-speed';
  speedLabel.textContent = 'speed';
  const speedSelect = document.createElement('select');
  speedSelect.id = 'sky-speed';
  for (const value of ['0.25', '1', '4', '16', '60']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = `${value}x`;
    if (value === '1') option.selected = true;
    speedSelect.appendChild(option);
  }
  buttonRow.append(pauseButton, speedLabel, speedSelect);
  panel.appendChild(buttonRow);

  const diag = document.createElement('div');
  diag.id = 'sky-diag';
  panel.appendChild(diag);

  return { canvas, timeSlider, timeReadout, pauseButton, speedSelect, diag };
}

function main(): void {
  const root = document.body;
  const els = buildDom(root);

  const errors: string[] = [];
  const onError = (event: ErrorEvent): void => {
    errors.push(event.message);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    errors.push(event.reason instanceof Error ? event.reason.message : String(event.reason));
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  const clock = new SimulationClock(12);
  const sky = new SkyLabScene(els.canvas);

  let ready = false;
  let disposed = false;
  let syncingSlider = false;

  const applyCurrentState = (): SkyState => {
    const state = sampleSkyState(clock.getTimeHours());
    sky.applyState(state);
    return state;
  };

  // Controls ------------------------------------------------------------
  els.timeSlider.addEventListener('input', () => {
    if (syncingSlider) return;
    clock.setTimeHours(Number.parseFloat(els.timeSlider.value));
  });
  els.pauseButton.addEventListener('click', () => {
    if (clock.isRunning()) {
      clock.pause();
    } else {
      clock.resume();
    }
  });
  els.speedSelect.addEventListener('change', () => {
    clock.setSpeed(Number.parseFloat(els.speedSelect.value));
  });

  // Render loop -----------------------------------------------------------
  sky.engine.runRenderLoop(() => {
    const deltaSeconds = sky.engine.getDeltaTime() / 1000;
    clock.advance(deltaSeconds);
    const state = applyCurrentState();

    syncingSlider = true;
    els.timeSlider.value = String(state.timeHours);
    syncingSlider = false;
    els.timeReadout.textContent = formatTimeHHMM(state.timeHours);
    els.pauseButton.textContent = clock.isRunning() ? 'Pause' : 'Resume';
    els.diag.textContent =
      `time ${formatTimeHHMM(state.timeHours)}  period ${state.period}\n` +
      `sun elevation ${state.sunElevationDeg.toFixed(1)}°  ` +
      `${clock.isRunning() ? 'running' : 'paused'} @ ${clock.getSpeed()}x`;

    sky.scene.render();
    ready = true;
  });

  const onResize = (): void => {
    sky.engine.resize();
  };
  window.addEventListener('resize', onResize);

  // Dev-only verification hook ---------------------------------------------
  if (import.meta.env.DEV) {
    window.__EFW_SKY__ = {
      isReady: () => ready,
      isDisposed: () => disposed,
      getTimeHours: () => clock.getTimeHours(),
      setTimeHours: (hours: number) => {
        clock.setTimeHours(normalizeHours(hours));
        applyCurrentState();
      },
      pause: () => clock.pause(),
      resume: () => clock.resume(),
      isRunning: () => clock.isRunning(),
      setSpeed: (speed: number) => clock.setSpeed(speed),
      getSpeed: () => clock.getSpeed(),
      getState: () => sampleSkyState(clock.getTimeHours()),
      getSunLightIntensity: () => sampleSkyState(clock.getTimeHours()).sunIntensity,
      getAmbientIntensity: () => sampleSkyState(clock.getTimeHours()).ambientIntensity,
      getStarCount: () => sky.getStarCount(),
      getStarAlpha: () => sky.getStarAlpha(),
      getErrors: () => errors,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        sky.engine.stopRenderLoop();
        window.removeEventListener('resize', onResize);
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        sky.dispose();
        delete window.__EFW_SKY__;
      },
    };
  }

  // Clean HMR disposal ------------------------------------------------------
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.__EFW_SKY__?.dispose();
    });
  }
}

main();
