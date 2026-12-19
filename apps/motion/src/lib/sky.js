// Live Ciels, drawn by the app's own Matière runtime at an exact time t, so a frame of film
// shows exactly what the app would show t seconds into the sky's loop.
import "./srgb-shim.js";
import { mountMatiere } from "../../generated/vendor/matiere-lite.min.js";
import { cielMatter } from "../../generated/vendor/ciels.js";

/** The app's loop: 36 s, starting at phase 0.12 (the shipped still is that very frame). */
export const SKY_LOOP = 36;
export const SKY_START = 0.12;

const clock = () => window.__HF_VIRTUAL_TIME__;
const realTimeout = (fn, ms) => (clock()?.originalSetTimeout ?? setTimeout)(fn, ms);
const pause = (ms) => new Promise((resolve) => realTimeout(resolve, ms));

/**
 * Runs the runtime's queued animation frame now. During a render HyperFrames queues
 * requestAnimationFrame callbacks until a seek flushes them; seeking to the current time flushes
 * the queue without moving the clock. In a normal page the real rAF does the work.
 */
const flushFrame = () => {
  const virtual = clock();
  if (virtual?.seekToTime) {
    virtual.seekToTime(virtual.getTime());
    return Promise.resolve();
  }
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
};

/**
 * The runtime skips a draw that comes less than 1000/fps ms after the previous one, by the frame
 * timestamps. A render does not visit times in order (HyperFrames probes later frames while it
 * prepares, and each worker starts mid-film), so a later probe would block every earlier frame.
 * The runtime reads `fps` only for that test: a tiny negative value turns it off.
 */
const NO_THROTTLE = -1e-6;

/**
 * The runtime stops drawing a sky its IntersectionObserver reports off screen. During a capture
 * HyperFrames hides and shows clips itself, and the observer's late reports would freeze the sky,
 * so the runtime gets an observer that never reports: the film decides when a sky is seen.
 */
const withoutVisibilityGate = (mount) => {
  const Real = window.IntersectionObserver;
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
  try {
    return mount();
  } finally {
    window.IntersectionObserver = Real;
  }
};

/** The CSS class the app gives a Ciel (`terreCuite` → `sky-ciel-terre-cuite`). */
export const skyClass = (name) =>
  `sky-ciel-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/**
 * Draws Ciel `name` as the background of `host` and registers it as a HyperFrames frame source
 * on `clip` (the timed element that holds it), so each rendered frame shows the sky at the
 * film's time. Options: `loop` (s), `speed` (1 = the app's pace), `offset` (s into the loop at
 * the clip's start), `workMax` (working resolution of the runtime), `still` (no motion).
 */
export function mountSky(host, name, options = {}) {
  const { loop = SKY_LOOP, speed = 1, offset = 0, workMax = 1600, still = false, clip } = options;
  const settings = { ...cielMatter(name), grain: 0, loop };
  const phaseAt = (t) => {
    const seconds = offset + (still ? 0 : t * speed);
    return (((SKY_START + seconds / loop) % 1) + 1) % 1;
  };
  const handle = withoutVisibilityGate(() =>
    mountMatiere(
      host,
      { ...settings, phase: phaseAt(0) },
      {
        animated: false,
        fps: NO_THROTTLE,
        maxDpr: 1,
        workMax,
      },
    ),
  );

  // The app's `.sky` paints the still under a veil; a live sky keeps only the veil and the grain.
  host.closest(".sky")?.setAttribute("data-sky-live", "");

  const canvasShown = () => host.querySelector("canvas")?.style.opacity === "1";
  const ready = (async () => {
    for (let i = 0; i < 800 && !canvasShown(); i++) {
      await flushFrame();
      await pause(5);
    }
  })();

  let last = null;
  const render = async (t) => {
    const phase = phaseAt(t);
    if (phase === last) return;
    last = phase;
    handle.update({ ...settings, phase });
    await flushFrame();
  };

  const element = clip ?? host.closest("[data-start]") ?? host;
  window.__hyperframes?.registerFrameSource?.({ element, ready, render });
  if (!window.__hyperframes?.registerFrameSource) {
    // Plain browser (no HyperFrames): follow the wall clock, like the app.
    handle.setAnimated(true);
  }
  return { handle, render, ready };
}
