import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, type ReactNode } from "react";
import { renderToString } from "react-dom/server";

import type {
  MatiereHandle,
  MatiereSettings,
  MountMatiereOptions,
} from "@/lib/matiere/matiere.types";
import { deferred, enableMockTimers, mount, settle, tick } from "@/lib/testing/dom";
import { IDLE_FALLBACK_DELAY_MS } from "@/lib/utils/util.when-idle";

// A Ciel is its still (`sky sky-ciel-*`, the sharp WebP under the grain) on the server, under
// reduced motion and wherever the runtime gives up. Animated, it draws the sky live over that
// still once it is in view, without the runtime's own grain; a sky out of view (display: none,
// as the sign-in's panel on a phone) takes no live slot and loads nothing.

interface Mounted {
  el: HTMLElement;
  settings: MatiereSettings;
  options: MountMatiereOptions;
  handle: { setAnimated: ReturnType<typeof mock.fn>; destroy: ReturnType<typeof mock.fn> };
}

const mounted: Mounted[] = [];
/** What the runtime returns: null where the browser has no hardware WebGL2. */
let supported = true;
const mountMatiere = (
  el: HTMLElement,
  settings: MatiereSettings,
  options: MountMatiereOptions,
): MatiereHandle | null => {
  if (!supported) return null;
  const handle = { setAnimated: mock.fn(), destroy: mock.fn() };
  mounted.push({ el, settings, options, handle });
  return handle;
};

const loads: ReturnType<typeof deferred<{ mountMatiere: typeof mountMatiere }>>[] = [];
mock.module("@/lib/matiere/load-matiere", {
  namedExports: {
    loadMatiere: () => {
      const load = deferred<{ mountMatiere: typeof mountMatiere }>();
      loads.push(load);
      return load.promise;
    },
  },
});
/** Delivers the chunk to every sky that asked for it, once the page is idle. */
const loadChunk = async () => {
  await tick(IDLE_FALLBACK_DELAY_MS);
  for (const load of loads.splice(0)) load.resolve({ mountMatiere });
  await settle();
};

/** The page lays every sky out at the size a test gives. */
const resizeObservers = new Set<{ callback: ResizeObserverCallback }>();
class TestResizeObserver {
  callback: ResizeObserverCallback;
  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }
  observe() {
    resizeObservers.add(this);
  }
  unobserve() {}
  disconnect() {
    resizeObservers.delete(this);
  }
}
const layOut = (width: number, height: number) => {
  act(() => {
    for (const observer of resizeObservers) {
      observer.callback(
        [{ contentRect: { width, height } } as unknown as ResizeObserverEntry],
        observer as unknown as ResizeObserver,
      );
    }
  });
};

/** Whether each sky is on screen, told as the browser does once it observes it. */
const intersectionObservers = new Set<{ callback: IntersectionObserverCallback; el?: Element }>();
class TestIntersectionObserver {
  callback: IntersectionObserverCallback;
  el?: Element;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(el: Element) {
    this.el = el;
    intersectionObservers.add(this);
  }
  disconnect() {
    intersectionObservers.delete(this);
  }
}
const setInView = (el: Element, isIntersecting: boolean) => {
  act(() => {
    for (const observer of intersectionObservers) {
      if (observer.el !== el) continue;
      observer.callback(
        [{ isIntersecting, target: el } as unknown as IntersectionObserverEntry],
        observer as unknown as IntersectionObserver,
      );
    }
  });
};

let reducedMotion = false;
const matchMedia = (query: string) => ({
  matches: query.includes("no-preference") ? !reducedMotion : reducedMotion,
  addEventListener: () => {},
  removeEventListener: () => {},
});

let Ciel: typeof import("./ciel").Ciel;

const rendered = new Set<() => void>();
const render = (node: ReactNode) => {
  const view = mount(node);
  const unmount = () => {
    if (!rendered.delete(unmount)) return;
    view.unmount();
  };
  rendered.add(unmount);
  const sky = view.container.firstElementChild;
  assert.ok(sky instanceof window.HTMLElement);
  return { sky, unmount };
};

/** The live sky's runtime element, under the sky's children. */
const runtimeOf = (sky: HTMLElement) => {
  const el = sky.firstElementChild;
  assert.ok(el instanceof window.HTMLElement);
  return el;
};

/** The live sky's poster, under the runtime's canvas. */
const posterOf = (sky: HTMLElement) => {
  const poster = runtimeOf(sky).querySelector(":scope > [data-matiere-poster]");
  assert.ok(poster instanceof window.HTMLElement);
  return poster;
};

const VIOLET_STILL = /\/images\/textures\/ciels\/violet\.webp/;

before(async () => {
  ({ Ciel } = await import("./ciel"));
});

beforeEach(() => {
  mounted.length = 0;
  loads.length = 0;
  supported = true;
  reducedMotion = false;
  resizeObservers.clear();
  intersectionObservers.clear();
  Object.assign(globalThis, {
    ResizeObserver: TestResizeObserver,
    IntersectionObserver: TestIntersectionObserver,
  });
  mock.method(window, "matchMedia", matchMedia);
  enableMockTimers();
});

afterEach(() => {
  for (const unmount of rendered) unmount();
  mock.timers.reset();
  mock.restoreAll();
});

test("a still sky is pure CSS: its class, its colour while the still loads, no runtime", async () => {
  const { sky } = render(
    <Ciel name="terreCuite">
      <p>Mots</p>
    </Ciel>,
  );
  assert.ok(sky.classList.contains("sky"));
  assert.ok(sky.classList.contains("sky-ciel-terre-cuite"));
  assert.equal(sky.hasAttribute("data-sky-live"), false);
  assert.notEqual(sky.style.backgroundColor, "");
  assert.equal(sky.firstElementChild?.tagName, "P");
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
});

test("the server sends an animated sky as its still alone", () => {
  const html = renderToString(<Ciel animated name="violet" />);
  assert.match(html, /class="sky [^"]*sky-ciel-violet/);
  assert.doesNotMatch(html, /data-sky-live/);
  assert.doesNotMatch(html, VIOLET_STILL, "the still is the class's, not the runtime's poster");
});

test("an animated sky in view draws live over its sharp still, without a grain of its own", async () => {
  const { sky, unmount } = render(<Ciel animated loop={58} name="violet" />);
  assert.ok(sky.hasAttribute("data-sky-live"));
  const runtime = runtimeOf(sky);
  assert.match(posterOf(sky).style.backgroundImage, VIOLET_STILL);
  setInView(sky, true);
  layOut(960, 640);
  await loadChunk();
  assert.equal(mounted.length, 1);
  const live = mounted[0];
  assert.ok(live);
  assert.equal(live.el, runtime);
  assert.equal(live.options.animated, true);
  assert.equal(live.settings.grain, 0);
  assert.equal(live.settings.loop, 58);
  assert.match(live.settings.poster, VIOLET_STILL);
  unmount();
  assert.equal(live.handle.destroy.mock.callCount(), 1);
});

test("an animated sky out of view takes no live slot and loads nothing", async () => {
  const shown = render(<Ciel animated name="lagon" />);
  setInView(shown.sky, true);
  layOut(960, 640);
  await loadChunk();
  assert.equal(mounted.length, 1);

  // A panel hidden below lg: no box, never on screen.
  const hidden = render(<Ciel animated className="hidden lg:flex" name="violet" />);
  setInView(hidden.sky, false);
  layOut(0, 0);
  await loadChunk();
  assert.equal(mounted.length, 1, "no runtime for the hidden sky");
  assert.equal(
    mounted[0]?.handle.setAnimated.mock.calls.some((call) => call.arguments[0] === false),
    false,
    "the sky in view keeps moving",
  );
  assert.match(posterOf(hidden.sky).style.backgroundImage, VIOLET_STILL);
});

test("under reduced motion, an animated sky is its still alone", async () => {
  reducedMotion = true;
  const { sky } = render(<Ciel animated name="violet" />);
  assert.equal(sky.hasAttribute("data-sky-live"), false);
  assert.equal(sky.childElementCount, 0);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
});

test("a sky in a browser without hardware WebGL2 keeps its sharp still", async () => {
  supported = false;
  const { sky } = render(<Ciel animated name="violet" />);
  setInView(sky, true);
  layOut(960, 640);
  await loadChunk();
  assert.equal(mounted.length, 0);
  assert.match(posterOf(sky).style.backgroundImage, VIOLET_STILL);
});

test("a sky the runtime gives up on keeps its sharp still", async () => {
  const { sky } = render(<Ciel animated name="violet" />);
  setInView(sky, true);
  layOut(960, 640);
  await loadChunk();
  act(() => mounted[0]?.options.onFallback("slow-frames"));
  assert.match(posterOf(sky).style.backgroundImage, VIOLET_STILL);
  assert.ok(sky.classList.contains("sky-ciel-violet"), "under the still's veil and grain");
});
