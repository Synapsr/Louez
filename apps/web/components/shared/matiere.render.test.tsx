import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { act, useState } from "react";

import type { MatiereFallbackReason, MountMatiereOptions } from "@/lib/matiere/matiere.types";
import { cielMatter } from "@/lib/matieres/ciels";
import { enableMockTimers, mount, settle, tick } from "@/lib/testing/dom";
import { IDLE_FALLBACK_DELAY_MS } from "@/lib/utils/util.when-idle";

// The sky's poster is in the server's HTML. The runtime loads only once the sky is meant to move,
// its element has a size and the page is idle, never while the page hydrates; it never loads
// under reduced motion, and a sky gone before then loads nothing.

interface Mounted {
  el: HTMLElement;
  options: MountMatiereOptions;
  handle: { setAnimated: ReturnType<typeof mock.fn>; destroy: ReturnType<typeof mock.fn> };
}

const mounted: Mounted[] = [];
/** What the runtime returns: null where the browser has no hardware WebGL2. */
let supported = true;

mock.module("@/lib/matiere/mount-matiere", {
  namedExports: {
    mountMatiere: (el: HTMLElement, _settings: unknown, options: MountMatiereOptions) => {
      if (!supported) return null;
      const handle = { setAnimated: mock.fn(), destroy: mock.fn() };
      mounted.push({ el, options, handle });
      return handle;
    },
  },
});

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

/** Lets the runtime's chunk, already in the module cache, load. */
const loadChunk = async () => {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setImmediate(resolve));
    });
  }
  await settle();
};

const device = (window as unknown as { happyDOM: { settings: { device: Record<string, string> } } })
  .happyDOM.settings.device;

const SETTINGS = cielMatter("violet");
let Matiere: typeof import("./matiere").Matiere;

before(async () => {
  ({ Matiere } = await import("./matiere"));
  // The chunk the component loads, in the cache before the clock is mocked.
  await import("@/lib/matiere/mount-matiere");
});

beforeEach(() => {
  mounted.length = 0;
  supported = true;
  resizeObservers.clear();
  Object.assign(globalThis, { ResizeObserver: TestResizeObserver });
  enableMockTimers();
});

afterEach(() => {
  mock.timers.reset();
  device.prefersReducedMotion = "no-preference";
});

test("the server's poster shows at once, over its palette's colour", () => {
  const { container, unmount } = mount(<Matiere settings={SETTINGS} />);
  const el = container.firstElementChild;
  assert.ok(el instanceof window.HTMLElement);
  assert.match(el.style.backgroundImage, /data:image\/webp/);
  assert.notEqual(el.style.backgroundColor, "");
  unmount();
});

test("the runtime mounts once the sky has a size and the page is idle, not while mounting", async () => {
  const { container, unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await loadChunk();
  assert.equal(mounted.length, 0, "nothing runs while the page hydrates");
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
  assert.equal(mounted[0]?.el, container.firstElementChild);
  assert.equal(mounted[0]?.options.animated, true);
  unmount();
  assert.equal(mounted[0]?.handle.destroy.mock.callCount(), 1);
});

test("a sky gone before the page is idle loads nothing", async () => {
  const { unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  unmount();
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  await loadChunk();
  assert.equal(mounted.length, 0);
});

test("a sky the page hides (0 × 0) loads nothing until it gets a size", async () => {
  const { unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(0, 0);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  await loadChunk();
  assert.equal(mounted.length, 0);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
  unmount();
});

test("under reduced motion, the poster alone shows", async () => {
  device.prefersReducedMotion = "reduce";
  const { unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  await loadChunk();
  assert.equal(mounted.length, 0);
  unmount();
});

test("a sky not animated yet shows its poster, and holds its frame once it has moved", async () => {
  let setAnimated: (animated: boolean) => void = () => {};
  const Sky = () => {
    const [animated, set] = useState(false);
    setAnimated = set;
    return <Matiere animated={animated} settings={SETTINGS} />;
  };
  const { unmount } = mount(<Sky />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS * 10);
  await loadChunk();
  assert.equal(mounted.length, 0);

  act(() => setAnimated(true));
  // The size the browser reports as soon as the sky starts observing it.
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  assert.equal(mounted.length, 1);
  assert.equal(mounted[0]?.options.animated, true);

  act(() => setAnimated(false));
  assert.deepEqual(mounted[0]?.handle.setAnimated.mock.calls.at(-1)?.arguments, [false]);
  assert.equal(mounted[0]?.handle.destroy.mock.callCount(), 0, "it holds its frame");
  unmount();
});

test("a sky the runtime gives up on keeps its poster, its handle dropped", async () => {
  const { container, unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  const sky = mounted[0];
  assert.ok(sky);
  const reason: MatiereFallbackReason = "slow-frames";
  act(() => sky.options.onFallback(reason));
  assert.match(container.innerHTML, /data:image\/webp/);
  unmount();
  assert.equal(sky.handle.destroy.mock.callCount(), 0, "a sky gone is not destroyed twice");
});

test("a browser without hardware WebGL2 keeps the poster", async () => {
  supported = false;
  const { container, unmount } = mount(<Matiere settings={SETTINGS} />);
  layOut(960, 1000);
  await tick(IDLE_FALLBACK_DELAY_MS);
  await loadChunk();
  const el = container.firstElementChild;
  assert.ok(el instanceof window.HTMLElement);
  assert.match(el.style.backgroundImage, /data:image\/webp/);
  unmount();
});
