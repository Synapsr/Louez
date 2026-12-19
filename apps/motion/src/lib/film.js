// A film: the stage (the composition's root element), its one paused GSAP timeline registered
// with HyperFrames, its language, and a few conveniences shared by every scene.
import { registerEases } from "./ease.js";
import { h } from "./dom.js";
import { currentLang, pick } from "./i18n.js";

/** Loads the faces the films use before anything is measured. */
async function loadFonts() {
  await Promise.all([
    document.fonts.load('420 16px "Inter Variable"'),
    document.fonts.load('500 16px "Inter Variable"'),
    document.fonts.load('600 16px "Inter Variable"'),
    document.fonts.load('400 16px "JetBrains Mono Variable"'),
    document.fonts.load('600 16px "JetBrains Mono Variable"'),
  ]);
  await document.fonts.ready;
}

export function createFilm(root, { lang = currentLang(), night = false } = {}) {
  registerEases();
  const id = root.dataset.compositionId;
  const width = Number(root.dataset.width);
  const height = Number(root.dataset.height);
  const duration = Number(root.dataset.duration);
  root.classList.add("stage", "theme-lagon");
  if (night) root.classList.add("dark", "night");
  root.style.width = `${width}px`;
  root.style.height = `${height}px`;
  root.lang = lang;
  document.documentElement.lang = lang;

  const tl = window.gsap.timeline({ paused: true });
  window.__timelines = window.__timelines || {};
  window.__timelines[id] = tl;

  const skies = [];
  return {
    id,
    root,
    tl,
    lang,
    width,
    height,
    duration,
    vertical: height > width,
    /** The string of this film's language, typeset (French spaces). */
    t: (copy) => pick(copy, lang),
    /** A full-stage layer. */
    layer(className = "", ...children) {
      const el = h("div.layer", { class: className }, ...children);
      root.append(el);
      return el;
    },
    /** An empty timed element: the host a frame source (a sky) is timed by, start → end in s. */
    timing(start, end) {
      const el = h("div.timing", {
        "data-start": String(start),
        "data-duration": String(end - start),
        "data-track-index": String(10 + skies.length),
        style: { position: "absolute", width: "0", height: "0" },
      });
      skies.push(el);
      root.append(el);
      return el;
    },
    /** A timed wrapper for a sky, so its frame source only draws while it can be seen. */
    skyClip(start, end, ...children) {
      const el = h(
        "div.layer.sky-clip",
        {
          "data-start": String(start),
          "data-duration": String(end - start),
          "data-track-index": String(10 + skies.length),
        },
        ...children,
      );
      skies.push(el);
      root.append(el);
      return el;
    },
    /**
     * Runs `build` once the films' fonts are loaded (scenes measure text), and holds the
     * render until then: a frame source on a full-length clip whose `ready` is the build.
     */
    whenReady(build) {
      const clip = h("div.layer", {
        "data-start": "0",
        "data-duration": String(duration),
        "data-track-index": "99",
        style: { pointerEvents: "none" },
      });
      root.append(clip);
      const ready = loadFonts().then(() => build());
      window.__hyperframes?.registerFrameSource?.({ element: clip, ready, render: () => {} });
      if (!window.__hyperframes?.registerFrameSource) ready.then(() => tl.play?.());
      return ready;
    },
    /** Closes the timeline at the film's length (the last frames hold still). */
    finish() {
      tl.set({}, {}, duration);
      return tl;
    },
  };
}
