import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, type ReactNode, useState } from "react";

import type {
  MatiereFallbackReason,
  MatiereHandle,
  MountMatiereOptions,
} from "@/lib/matiere/matiere.types";
import { cielMatter } from "@/lib/matieres/ciels";
import { deferred, enableMockTimers, mount, settle, tick } from "@/lib/testing/dom";
import { IDLE_FALLBACK_DELAY_MS } from "@/lib/utils/util.when-idle";

// The sky's poster is in the server's HTML. The runtime loads only once the sky is meant to move,
// its element has a size, its page is shown and the page is idle, never while the page hydrates;
// it never loads under reduced motion, and a sky gone before then loads nothing. All of it is
// checked again once the chunk is there, right before the runtime makes its WebGL context.

interface Mounted {
  el: HTMLElement;
  options: MountMatiereOptions;
  handle: { setAnimated: ReturnType<typeof mock.fn>; destroy: ReturnType<typeof mock.fn> };
}

const mounted: Mounted[] = [];
/** What the runtime returns: null where the browser has no hardware WebGL2. */
let supported = true;
const mountMatiere = (
  el: HTMLElement,
  _settings: unknown,
  options: MountMatiereOptions,
): MatiereHandle | null => {
  if (!supported) return null;
  const handle = { setAnimated: mock.fn(), destroy: mock.fn() };
  mounted.push({ el, options, handle });
  return handle;
};

/** The chunk requests the sky made, each answered when the test chooses. */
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
/** Delivers the chunk to every sky that asked for it. */
const loadChunk = async () => {
  for (const load of loads.splice(0)) load.resolve({ mountMatiere });
  await settle();
};

/** The page lays the sky out at the size a test gives. */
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

/** The system's reduced-motion setting, told to the page as a browser does. */
let reducedMotion = false;
const motionListeners = new Set<() => void>();
const matchMedia = (query: string) => ({
  get matches() {
    return query.includes("no-preference") ? !reducedMotion : reducedMotion;
  },
  addEventListener: (_type: string, listener: () => void) => motionListeners.add(listener),
  removeEventListener: (_type: string, listener: () => void) => motionListeners.delete(listener),
});
const setReducedMotion = (reduce: boolean) => {
  act(() => {
    reducedMotion = reduce;
    for (const listener of motionListeners) listener();
  });
};

const setPageHidden = (hidden: boolean) => {
  act(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
    document.dispatchEvent(new window.Event("visibilitychange") as unknown as Event);
  });
};

const SETTINGS = cielMatter("violet");
const VIOLET_POSTER = /\/images\/textures\/ciels\/violet\.webp/;

/** The sky's poster layer, under the runtime's canvas. */
const posterOf = (el: Element) => {
  const poster = el.querySelector(":scope > [data-matiere-poster]");
  assert.ok(poster instanceof window.HTMLElement);
  return poster;
};

let Matiere: typeof import("./matiere").Matiere;

/** Every tree a test renders and has not unmounted, unmounted after it. */
const rendered = new Set<() => void>();
const render = (node: ReactNode) => {
  const view = mount(node);
  const unmount = () => {
    if (!rendered.delete(unmount)) return;
    view.unmount();
  };
  rendered.add(unmount);
  return { container: view.container, unmount };
};

/** A sky whose `animated` the test drives. */
const renderToggledSky = (initiallyAnimated: boolean) => {
  let setAnimated: (animated: boolean) => void = () => {};
  const Sky = () => {
    const [animated, set] = useState(initiallyAnimated);
    setAnimated = set;
    return <Matiere animated={animated} settings={SETTINGS} />;
  };
  const view = render(<Sky />);
  return { ...view, setAnimated: (animated: boolean) => act(() => setAnimated(animated)) };
};

before(async () => {
  ({ Matiere } = await import("./matiere"));
});

beforeEach(() => {
  mounted.length = 0;
  loads.length = 0;
  supported = true;
  reducedMotion = false;
  resizeObservers.clear();
  Object.assign(globalThis, { ResizeObserver: TestResizeObserver });
  mock.method(window, "matchMedia", matchMedia);
  enableMockTimers();
});

afterEach(() => {
  for (const unmount of rendered) unmount();
  mock.timers.reset();
  mock.restoreAll();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

test("the server's poster shows at once, on its own layer over its palette's colour", () => {
  const { container } = render(<Matiere settings={SETTINGS} />);
  const el = container.firstElementChild;
  assert.ok(el instanceof window.HTMLElement);
  assert.notEqual(el.style.backgroundColor, "");
  assert.equal(el.style.backgroundImage, "", "the poster is its layer's, so it alone blurs");
  assert.ok(el.classList.contains("overflow-hidden"), "a blurred poster spills out of its box");
  const poster = posterOf(el);
  assert.match(poster.style.backgroundImage, VIOLET_POSTER);
  assert.ok(poster.classList.contains("matiere-poster"));
  assert.equal(poster.getAttribute("aria-hidden"), "true");
});

test("the runtime mounts once the sky has a size and the page is idle, not while mounting", async () => {
  const { container, unmount } = render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await settle();
  assert.equal(loads.length, 0, "nothing loads while the page hydrates");
  await tick(IDLE_FALLBACK_DELAY_MS);
  assert.equal(loads.length, 1);
  await loadChunk();
  assert.equal(mounted.length, 1);
  assert.equal(mounted[0]?.el, container.firstElementChild);
  assert.equal(mounted[0]?.options.animated, true);
  unmount();
  assert.equal(mounted[0]?.handle.destroy.mock.callCount(), 1);
});

test("a sky gone before the page is idle loads nothing", async () => {
  const { unmount } = render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  unmount();
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
});

test("a sky gone while its chunk loads mounts nothing", async () => {
  const { unmount } = render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  assert.equal(loads.length, 1);
  unmount();
  await loadChunk();
  assert.equal(mounted.length, 0);
});

test("a sky the page hides (0 × 0) loads nothing until it gets a size", async () => {
  render(<Matiere settings={SETTINGS} />);
  layOut(0, 0);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
});

test("under reduced motion, the poster alone shows", async () => {
  reducedMotion = true;
  render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
});

test("a sky not animated yet shows its poster, and holds its frame once it has moved", async () => {
  const sky = renderToggledSky(false);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);

  sky.setAnimated(true);
  // The size the browser reports as soon as the sky starts observing it.
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
  assert.equal(mounted[0]?.options.animated, true);

  sky.setAnimated(false);
  assert.deepEqual(mounted[0]?.handle.setAnimated.mock.calls.at(-1)?.arguments, [false]);
  assert.equal(mounted[0]?.handle.destroy.mock.callCount(), 0, "it holds its frame");
});

for (const { change, undo, name } of [
  {
    name: "the page is hidden",
    change: () => setPageHidden(true),
    undo: () => setPageHidden(false),
  },
  {
    name: "the system asks for reduced motion",
    change: () => setReducedMotion(true),
    undo: () => setReducedMotion(false),
  },
  {
    name: "the element loses its size",
    change: () => layOut(0, 0),
    undo: () => layOut(960, 1000),
  },
]) {
  test(`a sky whose chunk arrives once ${name} waits, then starts`, async () => {
    render(<Matiere settings={SETTINGS} />);
    layOut(960, 1000);
    await tick(IDLE_FALLBACK_DELAY_MS);
    assert.equal(loads.length, 1);
    change();
    await loadChunk();
    assert.equal(mounted.length, 0, "no context while it cannot draw");
    await tick(IDLE_FALLBACK_DELAY_MS * 10);
    assert.equal(loads.length, 0, "it waits without asking again");

    undo();
    await tick(IDLE_FALLBACK_DELAY_MS);
    await loadChunk();
    assert.equal(mounted.length, 1);
  });
}

test("a sky whose chunk arrives once it stopped moving waits, then starts", async () => {
  const sky = renderToggledSky(true);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  assert.equal(loads.length, 1);
  sky.setAnimated(false);
  await loadChunk();
  assert.equal(mounted.length, 0);

  sky.setAnimated(true);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
  assert.equal(mounted[0]?.options.animated, true);
});

test("a sky the runtime gives up on keeps its poster, its handle dropped", async () => {
  const { container, unmount } = render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  const sky = mounted[0];
  assert.ok(sky);
  const reason: MatiereFallbackReason = "slow-frames";
  act(() => sky.options.onFallback(reason));
  assert.ok(container.firstElementChild);
  assert.match(posterOf(container.firstElementChild).style.backgroundImage, VIOLET_POSTER);
  // For good: moving again loads nothing.
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0);
  unmount();
  assert.equal(sky.handle.destroy.mock.callCount(), 0, "a sky gone is not destroyed twice");
});

test("a sky that gave its context to another starts again the next time it moves", async () => {
  const sky = renderToggledSky(true);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  const first = mounted[0];
  assert.ok(first);
  act(() => first.options.onFallback("evicted"));
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  assert.equal(loads.length, 0, "not while it keeps moving: two skies would take turns");

  sky.setAnimated(false);
  sky.setAnimated(true);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 2);
});

test("a browser without hardware WebGL2 keeps the poster", async () => {
  supported = false;
  const { container } = render(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.ok(container.firstElementChild);
  assert.match(posterOf(container.firstElementChild).style.backgroundImage, VIOLET_POSTER);
});
