import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { cielMatter } from "@/lib/matieres/ciels";

import type { MatiereFallbackReason, MatiereHandle } from "./matiere.types";
import { mountMatiere } from "./mount-matiere";
import { MAX_LIVE_SKIES } from "./util.matiere-slots";

// A sky draws straight into its own WebGL2 canvas, refused on a software renderer and on one that
// cannot compile in the background. It fades its canvas in once its first frame came within
// budget, then hides the poster under it (`data-matiere-ready`, until the canvas goes), and gives way to its poster, canvas removed, context freed and frames stopped, when its start or
// its frames hold the page too long, its programs fail, a frame cannot be drawn, its context is
// lost, or the page's skies hold as many contexts as they may. It moves only while animated, on
// screen and in a shown page.

const SETTINGS = cielMatter("violet");

interface FakeGlOptions {
  /** What RENDERER answers: Chrome and Safari mask it. */
  renderer?: string;
  /** What WEBGL_debug_renderer_info names. */
  unmaskedRenderer?: string;
  /** Whether the browser compiles in the background (KHR_parallel_shader_compile). */
  parallel?: boolean;
  /** Whether the background compile is done. */
  compiled?: boolean;
  linked?: boolean;
  /** Whether the GPU can draw into the sky's images. */
  framebufferComplete?: boolean;
}

/** A WebGL2 context that records what the sky asks of it. */
const createFakeGl = ({
  renderer = "WebKit WebGL",
  unmaskedRenderer = "ANGLE (Apple, ANGLE Metal Renderer: Apple M2)",
  parallel = true,
  compiled = true,
  linked = true,
  framebufferComplete = true,
}: FakeGlOptions = {}) => {
  const state = {
    compiled,
    shaderCalls: 0,
    framesOnCanvas: 0,
    released: 0,
    onCanvas: true,
  };
  const countShaderCall = () => {
    state.shaderCalls += 1;
    return {};
  };
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    getParameter: (name) =>
      name === "RENDERER" ? renderer : name === "UNMASKED_RENDERER_WEBGL" ? unmaskedRenderer : null,
    getExtension: (name) =>
      ({
        KHR_parallel_shader_compile: parallel
          ? { COMPLETION_STATUS_KHR: "COMPLETION_STATUS_KHR" }
          : null,
        WEBGL_debug_renderer_info: { UNMASKED_RENDERER_WEBGL: "UNMASKED_RENDERER_WEBGL" },
        WEBGL_lose_context: {
          loseContext: () => {
            state.released += 1;
          },
        },
        EXT_color_buffer_float: {},
      })[String(name)] ?? null,
    getProgramParameter: (_, name) =>
      name === "COMPLETION_STATUS_KHR" ? state.compiled : name === "LINK_STATUS" ? linked : null,
    createShader: countShaderCall,
    shaderSource: countShaderCall,
    compileShader: countShaderCall,
    linkProgram: countShaderCall,
    createProgram: () => ({}),
    createTexture: () => ({}),
    createFramebuffer: () => ({}),
    checkFramebufferStatus: () =>
      framebufferComplete ? "FRAMEBUFFER_COMPLETE" : "FRAMEBUFFER_INCOMPLETE_ATTACHMENT",
    getUniformLocation: () => ({}),
    isContextLost: () => false,
    bindFramebuffer: (_, framebuffer) => {
      state.onCanvas = framebuffer === null;
    },
    drawArrays: () => {
      if (state.onCanvas) state.framesOnCanvas += 1;
    },
  };
  const gl = new Proxy(methods, {
    // Constants answer their own name; any other call does nothing.
    get: (target, key) => {
      if (typeof key !== "string") return undefined;
      if (key in target) return target[key];
      return /^[A-Z0-9_]+$/.test(key) ? key : () => undefined;
    },
  });
  return { gl, state };
};

type FakeGl = ReturnType<typeof createFakeGl>;

/** What the next contexts are made with; null where the browser has no WebGL2. */
let contextOptions: FakeGlOptions | null = {};
/** Every context made, in order. */
const contexts: FakeGl[] = [];
const contextRequests: unknown[][] = [];
const lastContext = () => {
  const context = contexts.at(-1);
  assert.ok(context, "a context was made");
  return context;
};
/** Milliseconds the context's creation holds the page. */
let contextCost = 0;
let clock = 0;

/** The browser's next frames, run by hand at the times a test gives. */
const frameCallbacks = new Map<number, FrameRequestCallback>();
let nextFrameId = 1;
const runFrame = (time: number) => {
  const callbacks = [...frameCallbacks.values()];
  frameCallbacks.clear();
  for (const callback of callbacks) callback(time);
};

const fallbacks: MatiereFallbackReason[] = [];
/** Every sky a test mounted, destroyed after it. */
const handles: MatiereHandle[] = [];
const host = () => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  return el;
};
const mountSky = (el: HTMLElement, animated = true) => {
  const handle = mountMatiere(el, SETTINGS, {
    animated,
    onFallback: (reason) => fallbacks.push(reason),
  });
  if (handle) handles.push(handle);
  return handle;
};
const canvasOf = (el: HTMLElement) => el.querySelector("canvas");

/** The `visibilitychange` listeners the skies added and have not removed. */
const visibilityListeners = () => {
  const count = (method: unknown) =>
    (method as ReturnType<typeof mock.fn>).mock.calls.filter(
      ({ arguments: [type] }) => type === "visibilitychange",
    ).length;
  return count(document.addEventListener) - count(document.removeEventListener);
};

beforeEach(() => {
  contextOptions = {};
  contexts.length = 0;
  contextRequests.length = 0;
  contextCost = 0;
  clock = 0;
  fallbacks.length = 0;
  frameCallbacks.clear();
  mock.method(performance, "now", () => clock);
  mock.method(document, "addEventListener");
  mock.method(document, "removeEventListener");
  Object.defineProperty(window.HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    value: (...args: unknown[]) => {
      contextRequests.push(args);
      clock += contextCost;
      if (!contextOptions) return null;
      const context = createFakeGl(contextOptions);
      contexts.push(context);
      return context.gl;
    },
  });
  Object.assign(globalThis, {
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      const id = nextFrameId++;
      frameCallbacks.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id: number) => frameCallbacks.delete(id),
  });
});

afterEach(() => {
  for (const handle of handles.splice(0)) handle.destroy();
  assert.equal(visibilityListeners(), 0, "every sky removed its listener");
  assert.equal(frameCallbacks.size, 0, "every sky stopped its frames");
  mock.restoreAll();
  mock.timers.reset();
  document.body.replaceChildren();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

test("it asks for a hardware WebGL2 context, and adds nothing to a browser without one", () => {
  contextOptions = null;
  const el = host();
  assert.equal(mountSky(el), null);
  assert.equal(contextRequests[0]?.[0], "webgl2");
  assert.deepEqual(contextRequests[0]?.[1], {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  assert.equal(el.children.length, 0);
  assert.equal(frameCallbacks.size, 0);
});

test("a software renderer handed out anyway is refused, and its context freed", () => {
  for (const options of [
    { unmaskedRenderer: "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))" },
    { renderer: "llvmpipe, or similar" },
    { unmaskedRenderer: "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)" },
  ]) {
    contextOptions = options;
    const el = host();
    assert.equal(mountSky(el), null, JSON.stringify(options));
    assert.equal(canvasOf(el), null);
    assert.equal(lastContext().state.released, 1);
    assert.equal(lastContext().state.shaderCalls, 0);
  }
});

test("a browser that cannot compile in the background keeps the poster, no shader compiled", () => {
  contextOptions = { parallel: false };
  const el = host();
  assert.equal(mountSky(el), null);
  assert.equal(canvasOf(el), null);
  assert.equal(lastContext().state.shaderCalls, 0, "no shader is even created");
  assert.equal(lastContext().state.released, 1);
  assert.equal(frameCallbacks.size, 0);
});

test("the canvas shows once its first frame is drawn, the poster holding the place meanwhile", () => {
  contextOptions = { compiled: false };
  const el = host();
  assert.ok(mountSky(el));
  const canvas = canvasOf(el);
  assert.equal(canvas?.style.opacity, "0");
  assert.equal(canvas?.getAttribute("aria-hidden"), "true");
  // Nothing is drawn, and nothing waits, while the browser compiles in the background.
  runFrame(0);
  runFrame(16);
  assert.equal(lastContext().state.framesOnCanvas, 0);
  lastContext().state.compiled = true;
  runFrame(32);
  assert.equal(lastContext().state.framesOnCanvas, 1);
  assert.equal(canvas?.style.opacity, "0");
  runFrame(48);
  assert.equal(canvas?.style.opacity, "1");
  assert.deepEqual(fallbacks, []);
});

test("the poster goes once the canvas has faded in, never blurred, and shows again as it goes", () => {
  const el = host();
  assert.ok(mountSky(el));
  const canvas = canvasOf(el);
  assert.equal(canvas?.style.transition, "opacity 180ms ease-out");
  runFrame(0);
  runFrame(16);
  assert.equal(canvas?.style.opacity, "1");
  assert.equal(el.dataset.matiereReady, undefined, "the poster holds while the canvas fades in");
  canvas?.dispatchEvent(new window.Event("transitionend") as unknown as Event);
  assert.equal(el.dataset.matiereReady, "");
  assert.equal(canvas?.style.filter, "", "the blur is the poster's alone");

  canvas?.dispatchEvent(new window.Event("webglcontextlost") as unknown as Event);
  assert.deepEqual(fallbacks, ["context-lost"]);
  assert.equal(el.dataset.matiereReady, undefined, "the poster is back as the canvas goes");
});

test("a fade that never tells its end hides the poster all the same, until destroy", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const el = host();
  const handle = mountSky(el);
  runFrame(0);
  runFrame(16);
  mock.timers.tick(219);
  assert.equal(el.dataset.matiereReady, undefined);
  mock.timers.tick(1);
  assert.equal(el.dataset.matiereReady, "");
  handle?.destroy();
  assert.equal(el.dataset.matiereReady, undefined);
});

test("a sky gone mid-fade leaves its poster shown", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const el = host();
  const handle = mountSky(el);
  runFrame(0);
  runFrame(16);
  const canvas = canvasOf(el);
  handle?.destroy();
  mock.timers.tick(1000);
  canvas?.dispatchEvent(new window.Event("transitionend") as unknown as Event);
  assert.equal(el.dataset.matiereReady, undefined);
});

test("a start that holds the page past 250 ms gives way to the poster for good", () => {
  contextCost = 150;
  const quick = host();
  assert.ok(mountSky(quick));
  runFrame(0);
  // Setup and first frame: 150 + 60 ms.
  runFrame(60);
  assert.equal(canvasOf(quick)?.style.opacity, "1");
  assert.deepEqual(fallbacks, []);
  handles.pop()?.destroy();

  contextCost = 200;
  const slow = host();
  assert.ok(mountSky(slow));
  runFrame(1000);
  assert.equal(lastContext().state.framesOnCanvas, 1);
  // Setup and first frame: 200 + 60 ms.
  runFrame(1060);
  assert.deepEqual(fallbacks, ["slow-start"]);
  assert.equal(canvasOf(slow), null);
  assert.equal(lastContext().state.released, 1);
  assert.equal(frameCallbacks.size, 0);
});

test("too many late frames give way to the poster for good; a few are tolerated", () => {
  const el = host();
  assert.ok(mountSky(el));
  runFrame(0);
  runFrame(16);
  assert.equal(canvasOf(el)?.style.opacity, "1");
  // Each frame below is drawn, then followed by one 80 ms late.
  let time = 16;
  const lateFrame = () => {
    time += 80;
    runFrame(time);
  };
  lateFrame();
  lateFrame();
  lateFrame();
  assert.equal(canvasOf(el)?.style.opacity, "1", "two late frames are tolerated");
  assert.deepEqual(fallbacks, []);
  lateFrame();
  assert.deepEqual(fallbacks, ["slow-frames"]);
  assert.equal(canvasOf(el), null);
  assert.equal(lastContext().state.released, 1);
  assert.equal(frameCallbacks.size, 0);
  const drawn = lastContext().state.framesOnCanvas;
  runFrame(time + 1000);
  assert.equal(lastContext().state.framesOnCanvas, drawn);
});

test("a late frame now and then does not stop the sky", () => {
  const el = host();
  assert.ok(mountSky(el));
  let time = 0;
  for (let frame = 0; frame < 60; frame += 1) {
    // One frame in ten comes 200 ms late, as a long task of the page would make it.
    time += frame % 10 === 5 ? 200 : 34;
    runFrame(time);
  }
  assert.deepEqual(fallbacks, []);
  assert.equal(canvasOf(el)?.style.opacity, "1");
});

test("a lost context or programs that fail give way to the poster", () => {
  const lost = host();
  assert.ok(mountSky(lost));
  canvasOf(lost)?.dispatchEvent(new window.Event("webglcontextlost") as unknown as Event);
  assert.deepEqual(fallbacks, ["context-lost"]);
  assert.equal(canvasOf(lost), null);

  fallbacks.length = 0;
  contextOptions = { linked: false };
  const broken = host();
  assert.ok(mountSky(broken));
  runFrame(0);
  assert.deepEqual(fallbacks, ["shader"]);
  assert.equal(canvasOf(broken), null);
  assert.equal(lastContext().state.framesOnCanvas, 0);
});

test("a GPU that cannot draw into the sky's images keeps the poster, never a black canvas", () => {
  contextOptions = { framebufferComplete: false };
  const el = host();
  assert.ok(mountSky(el));
  const canvas = canvasOf(el);
  runFrame(0);
  assert.deepEqual(fallbacks, ["draw"]);
  assert.equal(canvas?.isConnected, false);
  assert.equal(canvas?.style.opacity, "0", "it never showed");
  assert.equal(lastContext().state.framesOnCanvas, 0);
  assert.equal(lastContext().state.released, 1);
  assert.equal(frameCallbacks.size, 0);
});

/** Mounts skies one after another, a frame drawn after each, never past the cap. */
const createSkyRow = () => {
  const held = () => contexts.filter(({ state }) => state.released === 0).length;
  const skies: { el: HTMLElement; handle: MatiereHandle | null }[] = [];
  let time = 0;
  const nextFrame = () => {
    time += 34;
    runFrame(time);
  };
  const mountNext = (animated = true) => {
    const el = host();
    skies.push({ el, handle: mountSky(el, animated) });
    nextFrame();
    assert.ok(held() <= MAX_LIVE_SKIES, `${held()} contexts held`);
  };
  return { skies, held, mountNext, nextFrame };
};

test(`the page's skies hold ${MAX_LIVE_SKIES} contexts at most, an idle one freed first`, () => {
  const row = createSkyRow();
  for (let sky = 0; sky < MAX_LIVE_SKIES; sky += 1) row.mountNext();
  assert.equal(row.held(), MAX_LIVE_SKIES);
  assert.deepEqual(fallbacks, []);

  // The second sky stops: the next one takes its context, not the first's.
  row.skies[1]?.handle?.setAnimated(false);
  row.mountNext();
  assert.deepEqual(fallbacks, ["evicted"]);
  assert.equal(contexts[1]?.state.released, 1);
  assert.equal(row.skies[1] && canvasOf(row.skies[1].el), null);
  assert.equal(row.held(), MAX_LIVE_SKIES);
  row.nextFrame();
  for (const [index, { el }] of row.skies.entries()) {
    if (index !== 1) assert.equal(canvasOf(el)?.style.opacity, "1", `sky ${index} draws`);
  }
});

test("all of them moving, the sky that drew longest ago gives its context to the next", () => {
  const row = createSkyRow();
  // The first sky holds its frame while the others start, then moves again: it drew last.
  row.mountNext(false);
  for (let sky = 1; sky < MAX_LIVE_SKIES; sky += 1) row.mountNext();
  row.skies[0]?.handle?.setAnimated(true);
  row.nextFrame();

  row.mountNext();
  assert.deepEqual(fallbacks, ["evicted"]);
  assert.equal(contexts[1]?.state.released, 1, "the second sky drew longest ago");
  assert.equal(contexts[0]?.state.released, 0);
  assert.equal(row.held(), MAX_LIVE_SKIES);
});

test("a sky destroyed frees its place for the next one", () => {
  for (let sky = 0; sky < MAX_LIVE_SKIES; sky += 1) mountSky(host());
  handles.at(-1)?.destroy();
  mountSky(host());
  assert.deepEqual(fallbacks, []);
});

test("a hidden page draws nothing, and the sky moves again once it shows", () => {
  const el = host();
  assert.ok(mountSky(el));
  runFrame(0);
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  document.dispatchEvent(new window.Event("visibilitychange") as unknown as Event);
  assert.equal(frameCallbacks.size, 0);
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
  document.dispatchEvent(new window.Event("visibilitychange") as unknown as Event);
  const drawn = lastContext().state.framesOnCanvas;
  // Hours later, the pause is neither a late frame nor a jump of the sky.
  runFrame(3_600_000);
  assert.equal(lastContext().state.framesOnCanvas, drawn + 1);
  assert.deepEqual(fallbacks, []);
});

test("a sky that is not animated draws its frame once, then holds it", () => {
  const el = host();
  const handle = mountSky(el, false);
  runFrame(0);
  runFrame(16);
  assert.equal(lastContext().state.framesOnCanvas, 1);
  assert.equal(frameCallbacks.size, 0);
  handle?.setAnimated(true);
  runFrame(100);
  assert.equal(lastContext().state.framesOnCanvas, 2);
  assert.equal(frameCallbacks.size, 1);
});

test("destroy removes the canvas, stops its frames and frees its context", () => {
  const el = host();
  const handle = mountSky(el);
  handle?.destroy();
  assert.equal(canvasOf(el), null);
  assert.equal(frameCallbacks.size, 0);
  assert.equal(lastContext().state.released, 1);
  assert.equal(visibilityListeners(), 0);
  assert.deepEqual(fallbacks, []);
});
