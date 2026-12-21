import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";

import { type Browser, type Page, chromium } from "playwright-core";

import {
  PAGE_MOTION_FRAME_ATTRIBUTE,
  PAGE_MOTION_STEADY_ATTRIBUTE,
  PAGE_MOTION_SURFACE_ATTRIBUTE,
  pageMotionSurface,
} from "./util.native-page-motion";

// The page motion in a real browser (app/styles/native-app.css): the page
// the router committed moves live, so a tap 220 ms into the motion lands on
// the button it shows, and the header, the sticky bars, a fixed bar and the
// scroll position stay. What moves is picked as the hook picks it
// (pageMotionSurface, run in the page as it is). Skipped where no Chrome is
// installed.

const CSS = readFileSync(new URL("../../app/styles/native-app.css", import.meta.url), "utf8");

const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  chromium.executablePath(),
].find((path): path is string => Boolean(path && existsSync(path)));

/**
 * Marks what moves as use-native-page-motion.ts does when the router
 * commits, with the hook's own picker.
 */
const MARK_SURFACE = `(() => {
  const pick = ${pageMotionSurface.toString()};
  const { frames, surfaces } = pick(document);
  for (const frame of frames) frame.setAttribute("${PAGE_MOTION_FRAME_ATTRIBUTE}", "");
  for (const surface of surfaces) surface.setAttribute("${PAGE_MOTION_SURFACE_ATTRIBUTE}", "");
  if (typeof CSS.registerProperty === "function") {
    document.documentElement.setAttribute("${PAGE_MOTION_STEADY_ATTRIBUTE}", "");
  }
})()`;

/** Starts `motion`, paused `at` ms in. */
const startMotion = (motion: string, at: number) => {
  document.documentElement.setAttribute("data-native-page-motion", motion);
  const animations = document.getAnimations();
  for (const animation of animations) {
    animation.currentTime = at;
    animation.pause();
  }
  return animations.length;
};

/**
 * The dashboard's frame as dashboard-content-frame.tsx lays it out on a
 * phone, with a form's sticky bottom actions above the tab bar.
 */
const PAGE = `<!doctype html>
<html data-native-app="ios" style="--louez-native-bottom-inset: 64px">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; }
      main { position: relative; overflow: clip; display: flex; flex-direction: column; }
      header { position: sticky; top: 0; height: 56px; background: white; z-index: 30; }
      #sticky { top: 56px; height: 40px; background: #eee; }
      #bottom { height: 48px; background: #ccc; }
      #fixed { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #ddd; }
      #dest { display: block; width: 100%; height: 120px; margin-top: 1600px; }
      .tall { height: 3000px; }
    </style>
    <style>${CSS}</style>
  </head>
  <body>
    <main>
      <header data-dashboard-header>Header</header>
      <div data-dashboard-content>
        <div id="sticky" class="sticky">Sticky</div>
        <button id="dest" type="button">Destination</button>
        <div class="tall"></div>
        <div id="bottom" class="sticky bottom-0">Actions</div>
        <div id="fixed"><button id="fixed-action" type="button">Save</button></div>
      </div>
    </main>
  </body>
</html>`;

interface Probe {
  hit: string | null;
  clicked: boolean;
  offset: number;
  opacity: number;
  scrollY: number;
  /** How far the header, the sticky bars and the fixed bar moved, in px, as [x, y]. */
  moved: Record<"header" | "sticky" | "bottom" | "fixed", [number, number]>;
  fixedHit: string | null;
  animating: boolean;
}

/** Starts `motion` on `platform`, pauses it `at` ms in, taps the destination. */
async function tapDuringMotion(
  page: Page,
  platform: string,
  motion: string,
  at = 220,
): Promise<Probe> {
  await page.setContent(PAGE);
  // tsx names the functions it compiles with a helper of its own: the page needs it too.
  await page.evaluate("globalThis.__name = (fn) => fn");
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.evaluate(MARK_SURFACE);
  await page.evaluate(`globalThis.startMotion = ${startMotion.toString()}`);
  return page.evaluate(
    ([platform, motion, at]) => {
      const root = document.documentElement;
      const dest = document.getElementById("dest");
      const surface = document.querySelector("[data-dashboard-content]");
      if (!dest || !surface) throw new Error("the page's button and content");
      const place = (selector: string): [number, number] => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box ? [box.left, box.top] : [Number.NaN, Number.NaN];
      };
      const bars = () => ({
        header: place("header"),
        sticky: place("#sticky"),
        bottom: place("#bottom"),
        fixed: place("#fixed"),
      });
      const moved = (from: [number, number], to: [number, number]): [number, number] => [
        Math.round(to[0] - from[0]) || 0,
        Math.round(to[1] - from[1]) || 0,
      ];
      const before = bars();
      let clicked = false;
      dest.addEventListener("click", () => {
        clicked = true;
      });
      root.setAttribute("data-native-app", platform);
      const animations = (
        globalThis as unknown as { startMotion: (motion: string, at: number) => number }
      ).startMotion(motion, at);
      const box = dest.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const hit = document.elementFromPoint(x, y);
      // A tap there: what the browser dispatches it to.
      hit?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
      const fixed = document.getElementById("fixed-action")?.getBoundingClientRect();
      const now = bars();
      return {
        hit: hit?.id ?? hit?.tagName ?? null,
        clicked,
        offset: surface.getBoundingClientRect().left,
        opacity: Number(getComputedStyle(surface).opacity),
        scrollY: window.scrollY,
        // In whole pixels: the offset and its counter round apart by a hair.
        moved: {
          header: moved(before.header, now.header),
          sticky: moved(before.sticky, now.sticky),
          bottom: moved(before.bottom, now.bottom),
          fixed: moved(before.fixed, now.fixed),
        },
        fixedHit: fixed
          ? (document.elementFromPoint(fixed.left + fixed.width / 2, fixed.top + fixed.height / 2)
              ?.id ?? null)
          : null,
        animating: animations > 0,
      };
    },
    [platform, motion, at] as const,
  );
}

describe("the page motion in Chrome", { skip: chrome ? false : "no Chrome installed" }, () => {
  let browser: Browser | null = null;
  let page: Page;

  before(async () => {
    browser = await chromium.launch({ executablePath: chrome, headless: true });
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  });

  after(async () => {
    await browser?.close();
  });

  for (const platform of ["ios", "android"]) {
    for (const motion of ["push", "pop", "return"]) {
      test(`${platform} ${motion}: a tap 220 ms in lands on the button it shows`, async () => {
        const probe = await tapDuringMotion(page, platform, motion);
        assert.equal(probe.animating, true, "an animation plays");
        assert.equal(probe.hit, "dest");
        assert.equal(probe.clicked, true);
        assert.ok(probe.offset !== 0 || probe.opacity < 1, "the page is mid-motion");
        assert.equal(probe.scrollY, 1500, "nothing scrolls");
        const still: [number, number] = [0, 0];
        assert.deepEqual(
          probe.moved,
          { header: still, sticky: still, bottom: still, fixed: still },
          "the bars stay, on both axes",
        );
        assert.equal(probe.fixedHit, "fixed-action", "the fixed bar's button takes a tap");
      });
    }
  }

  test("Reduce Motion: the page fades in place, and a tap 100 ms in lands", async () => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    try {
      // Its fade lasts 150 ms.
      const probe = await tapDuringMotion(page, "ios", "push", 100);
      assert.equal(probe.hit, "dest");
      assert.equal(probe.clicked, true);
      assert.equal(probe.offset, 0, "no travel");
      assert.ok(probe.opacity < 1, "a fade");
    } finally {
      await page.emulateMedia({ reducedMotion: "no-preference" });
    }
  });

  /**
   * A page without the header (/privacy) reached from the dashboard: the
   * router keeps the dashboard mounted, hidden in an Activity boundary
   * (`display: none`), and a toast floats over the page in its portal.
   */
  const HEADERLESS = `<!doctype html><html data-native-app="ios"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>body { margin: 0; } .row { display: flex; justify-content: flex-end; }</style>
    <style>${CSS}</style></head><body>
      <div id="hidden-dashboard" style="display: none !important">
        <main><header data-dashboard-header>Header</header>
          <div id="hidden-content" data-dashboard-content><button>Hidden</button></div></main>
      </div>
      <div id="privacy">
        <h1>Privacy</h1>
        <div class="row"><button id="edge" type="button">Accept</button></div>
        <button id="dest" type="button">Back</button>
      </div>
      <div id="toasts" data-base-ui-portal><div style="position: fixed; top: 0">Saved</div></div>
    </body></html>`;

  test("a page without the header, the dashboard hidden behind it, is the one that moves", async () => {
    await page.setContent(HEADERLESS);
    await page.evaluate("globalThis.__name = (fn) => fn");
    await page.evaluate(MARK_SURFACE);
    const probe = await page.evaluate(
      `(() => {
        const marked = (id) => document.getElementById(id).hasAttribute("${PAGE_MOTION_SURFACE_ATTRIBUTE}");
        return {
          privacy: marked("privacy"),
          hiddenDashboard: marked("hidden-dashboard") || marked("hidden-content"),
          toasts: marked("toasts"),
        };
      })()`,
    );
    assert.deepEqual(probe, { privacy: true, hiddenDashboard: false, toasts: false });
  });

  test("a page without the header enters whole: no sideways overflow, even to a control focused at the edge", async () => {
    await page.setContent(HEADERLESS);
    await page.evaluate("globalThis.__name = (fn) => fn");
    await page.evaluate(MARK_SURFACE);
    await page.evaluate(`globalThis.startMotion = ${startMotion.toString()}`);
    const probe = await page.evaluate(() => {
      const motion = globalThis as unknown as {
        startMotion: (motion: string, at: number) => number;
      };
      // An iOS push 35 ms in: the page is still far past the trailing edge.
      motion.startMotion("push", 35);
      const privacy = document.getElementById("privacy");
      const edge = document.getElementById("edge");
      const dest = document.getElementById("dest");
      if (!privacy || !edge || !dest) throw new Error("the page's blocks");
      const box = dest.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + 2, box.top + 2);
      edge.focus();
      return {
        offset: privacy.getBoundingClientRect().left,
        edgeRight: edge.getBoundingClientRect().right,
        hit: hit?.id ?? null,
        focused: document.activeElement?.id ?? null,
        scrollWidth: document.scrollingElement?.scrollWidth ?? Number.NaN,
        scrollX: window.scrollX,
        toast: document.querySelector("#toasts > div")?.getBoundingClientRect().left ?? Number.NaN,
      };
    });
    assert.ok(probe.offset > 0, "the page enters from the trailing edge");
    assert.ok(probe.edgeRight > 390, "the edge control is past the screen's edge");
    assert.equal(probe.hit, "dest");
    assert.equal(probe.focused, "edge");
    assert.equal(probe.scrollWidth, 390, "nothing overflows sideways");
    assert.equal(probe.scrollX, 0, "focusing the edge control scrolls nothing");
    assert.equal(probe.toast, 0, "the toast stays");
  });

  test("no motion outside the app", async () => {
    await page.setContent(PAGE.replace(' data-native-app="ios"', ""));
    await page.evaluate("globalThis.__name = (fn) => fn");
    await page.evaluate(MARK_SURFACE);
    const animations = await page.evaluate(() => {
      document.documentElement.setAttribute("data-native-page-motion", "push");
      return document.getAnimations().length;
    });
    assert.equal(animations, 0);
  });
});
