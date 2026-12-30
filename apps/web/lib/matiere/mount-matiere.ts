import type {
  MatiereFallbackReason,
  MatiereHandle,
  MatiereSettings,
  MountMatiereOptions,
} from "./matiere.types";
import { createSkyRenderer } from "./sky-renderer";
import { createSkySlots, type SkySlot } from "./util.matiere-slots";
import { createFrameWatchdog } from "./util.matiere-watchdog";

/** A sky drifts through a loop of a minute or so: 30 frames a second are plenty. */
const MATIERE_FPS = 30;
/** Drawn at one pixel per CSS pixel at most: a blurred sky has nothing a denser canvas would show. */
const MAX_PIXEL_RATIO = 1;
/** A frame may come this much early, against the browser's own frame clock. */
const FRAME_SLACK_MS = 2;
/** The longest step a frame moves the sky, in seconds: a long pause does not jump it ahead. */
const MAX_STEP_SECONDS = 0.1;
/** The grain's seeds, cycled frame by frame. */
const GRAIN_SEEDS = 97;
/** The canvas fades in over the poster this long. */
const FADE_IN_MS = 180;
/** The poster goes this long after the fade starts, should the fade never tell its end. */
const POSTER_HOLD_MS = 220;

/** The contexts every sky of the page holds. */
const skySlots = createSkySlots();

const canvasSize = (el: HTMLElement) => {
  const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  return {
    width: Math.max(2, Math.round(el.clientWidth * ratio)),
    height: Math.max(2, Math.round(el.clientHeight * ratio)),
  };
};

const createCanvas = (el: HTMLElement) => {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    zIndex: "-1",
    pointerEvents: "none",
    display: "block",
    // Shown once its first frame is drawn within budget: the poster holds the place meanwhile.
    opacity: "0",
    transition: `opacity ${FADE_IN_MS}ms ease-out`,
  });
  const { width, height } = canvasSize(el);
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

/**
 * Draws a sky as the background of `el` (which has `position` and `isolation` set): a WebGL2
 * canvas prepended under its children. The sky moves while `animated`, the page is shown and
 * `el` is on screen, and holds its frame otherwise. Once the canvas has faded in, `el` takes
 * `data-matiere-ready`, which hides its poster; it loses it as the canvas goes.
 *
 * Returns null, adding nothing, where the browser has no hardware WebGL2 that compiles in the
 * background. Once mounted, the sky gives way to the poster, removing its canvas, freeing its
 * context and calling `onFallback`, when its programs fail, a frame cannot be drawn, its context
 * is lost, its start holds the page past its budget, too many of its frames come late
 * (util.matiere-watchdog), or another sky needs its context (util.matiere-slots).
 */
export const mountMatiere = (
  el: HTMLElement,
  settings: MatiereSettings,
  { animated: startAnimated, onFallback }: MountMatiereOptions,
): MatiereHandle | null => {
  // Before this sky's context is made, so the page never holds more than the skies may.
  skySlots.makeRoom();
  const setupStart = performance.now();
  const canvas = createCanvas(el);
  const renderer = createSkyRenderer(canvas, settings);
  if (!renderer) return null;
  el.prepend(canvas);
  const setupMs = performance.now() - setupStart;

  const watchdog = createFrameWatchdog();
  let animated = startAnimated;
  let onScreen = true;
  let stopped = false;
  let raf = 0;
  let phase = settings.phase;
  let frames = 0;
  let lastTick = 0;
  let lastDraw = Number.NEGATIVE_INFINITY;
  /** The browser frame a frame was drawn in, until the next one tells how long it held the page. */
  let drawnAt: number | null = null;
  let shown = false;
  let posterTimer: ReturnType<typeof setTimeout> | undefined;
  let resized = false;
  let dirty = true;

  const wantsFrames = () =>
    !stopped && onScreen && !document.hidden && (animated || dirty || drawnAt !== null);

  const schedule = () => {
    if (!raf && wantsFrames()) raf = requestAnimationFrame(tick);
  };

  /** Forgets the time since the last frame: the browser did not draw the page meanwhile. */
  const pause = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    lastTick = 0;
    drawnAt = null;
  };

  /** The canvas has faded in: the poster under it goes, and its blur with it. */
  const hidePoster = () => {
    clearTimeout(posterTimer);
    canvas.removeEventListener("transitionend", hidePoster);
    el.dataset.matiereReady = "";
  };

  const destroy = () => {
    if (stopped) return;
    stopped = true;
    pause();
    sized.disconnect();
    seen.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("webglcontextlost", onContextLost);
    clearTimeout(posterTimer);
    canvas.removeEventListener("transitionend", hidePoster);
    skySlots.release(slot);
    renderer.release();
    // The poster shows again as the canvas goes: never a frame of the bare colour.
    delete el.dataset.matiereReady;
    canvas.remove();
  };

  const fallBack = (reason: MatiereFallbackReason) => {
    if (stopped) return;
    destroy();
    onFallback(reason);
  };

  /** Whether the frame drawn at `drawnAt` kept within budget, ending at `now`. */
  const judgeLastFrame = (now: number) => {
    if (drawnAt === null) return true;
    const frameMs = now - drawnAt;
    drawnAt = null;
    if (shown) return watchdog.frame(frameMs);
    if (!watchdog.start(setupMs + frameMs)) return false;
    shown = true;
    canvas.style.opacity = "1";
    // Without a transition (or its end) to tell, the timer does.
    canvas.addEventListener("transitionend", hidePoster);
    posterTimer = setTimeout(hidePoster, POSTER_HOLD_MS);
    return true;
  };

  const tick = (now: number) => {
    raf = 0;
    if (stopped) return;
    if (!judgeLastFrame(now)) {
      fallBack(shown ? "slow-frames" : "slow-start");
      return;
    }
    if (!wantsFrames()) {
      lastTick = 0;
      return;
    }
    const status = renderer.status();
    if (status === "failed") {
      fallBack("shader");
      return;
    }
    if (status === "ready") {
      if (animated) {
        const step = lastTick ? Math.min(MAX_STEP_SECONDS, (now - lastTick) / 1000) : 0;
        phase = (phase + step / settings.loop) % 1;
        dirty = true;
      }
      lastTick = now;
      // A canvas takes its new size right before it is drawn: resized earlier, it would show
      // black until then.
      const due = resized || now - lastDraw >= 1000 / MATIERE_FPS - FRAME_SLACK_MS;
      if (dirty && due) {
        if (resized) {
          Object.assign(canvas, canvasSize(el));
          resized = false;
        }
        frames += 1;
        const grainSeed = animated && settings.grainAnimated ? frames % GRAIN_SEEDS : 1;
        // Failed, the canvas goes before the browser shows it: never a black frame on the poster.
        if (!renderer.draw({ phase, grainSeed })) {
          fallBack("draw");
          return;
        }
        skySlots.hold(slot);
        dirty = false;
        lastDraw = now;
        drawnAt = now;
      }
    }
    schedule();
  };

  const sized = new ResizeObserver(() => {
    // Hidden (display: none), the sky keeps its canvas as it is for when it shows again.
    if (el.clientWidth === 0 || el.clientHeight === 0) return;
    const { width, height } = canvasSize(el);
    if (width === canvas.width && height === canvas.height) return;
    resized = true;
    dirty = true;
    schedule();
  });
  sized.observe(el);

  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    if (!onScreen) {
      pause();
      return;
    }
    dirty = true;
    schedule();
  });
  seen.observe(el);

  const onVisibility = () => {
    if (document.hidden) {
      pause();
      return;
    }
    dirty = true;
    schedule();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const onContextLost = () => fallBack("context-lost");
  canvas.addEventListener("webglcontextlost", onContextLost);

  const slot: SkySlot = {
    isActive: () => animated && onScreen && !document.hidden,
    evict: () => fallBack("evicted"),
  };
  skySlots.hold(slot);

  schedule();

  return {
    setAnimated: (next) => {
      animated = next;
      schedule();
    },
    destroy,
  };
};
