import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";

import { type Browser, type Page, chromium } from "playwright-core";

// The page motion in a real browser (app/styles/native-app.css): the page
// the router committed moves live, so a tap 220 ms into the motion lands on
// the button it shows, and the header, a sticky bar, a fixed bar and the
// scroll position stay. Skipped where no Chrome is installed.

const CSS = readFileSync(new URL("../../app/styles/native-app.css", import.meta.url), "utf8");

const chrome = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  chromium.executablePath(),
].find((path): path is string => Boolean(path && existsSync(path)));

/** The dashboard's frame as dashboard-content-frame.tsx lays it out on a phone. */
const PAGE = `<!doctype html>
<html data-native-app="ios">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; }
      main { position: relative; overflow: clip; display: flex; flex-direction: column; }
      header { position: sticky; top: 0; height: 56px; background: white; z-index: 30; }
      #sticky { position: sticky; top: 56px; height: 40px; background: #eee; }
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
        <div id="sticky">Sticky</div>
        <button id="dest" type="button">Destination</button>
        <div class="tall"></div>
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
  /** How far the header, the sticky bar and the fixed bar moved, in px. */
  moved: { header: number; sticky: number; fixed: number };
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
  return page.evaluate(
    ([platform, motion, at]) => {
      const root = document.documentElement;
      const dest = document.getElementById("dest");
      const surface = document.querySelector("[data-dashboard-content]");
      if (!dest || !surface) throw new Error("the page's button and content");
      const top = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect().top ?? Number.NaN;
      const bars = () => ({ header: top("header"), sticky: top("#sticky"), fixed: top("#fixed") });
      const before = bars();
      let clicked = false;
      dest.addEventListener("click", () => {
        clicked = true;
      });
      root.setAttribute("data-native-app", platform);
      root.setAttribute("data-native-page-motion", motion);
      const animations = document.getAnimations();
      for (const animation of animations) {
        animation.currentTime = at;
        animation.pause();
      }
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
        moved: {
          header: now.header - before.header,
          sticky: now.sticky - before.sticky,
          fixed: now.fixed - before.fixed,
        },
        fixedHit: fixed
          ? (document.elementFromPoint(fixed.left + fixed.width / 2, fixed.top + fixed.height / 2)
              ?.id ?? null)
          : null,
        animating: animations.length > 0,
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
        assert.deepEqual(probe.moved, { header: 0, sticky: 0, fixed: 0 }, "the bars stay");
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

  test("a page without the header enters whole, with no sideways scroll", async () => {
    await page.setContent(
      `<!doctype html><html data-native-app="ios"><head><style>body { margin: 0; }</style>
      <style>${CSS}</style></head><body><button id="dest" type="button">Sign in</button></body></html>`,
    );
    const probe = await page.evaluate(() => {
      document.documentElement.setAttribute("data-native-page-motion", "push");
      for (const animation of document.getAnimations()) {
        animation.currentTime = 220;
        animation.pause();
      }
      const box = document.getElementById("dest")?.getBoundingClientRect();
      const hit = box ? document.elementFromPoint(box.left + 2, box.top + 2) : null;
      return {
        offset: document.body.getBoundingClientRect().left,
        hit: hit?.id ?? null,
        // The viewport takes the root's clip: what enters past the edge never scrolls.
        sideways: getComputedStyle(document.documentElement).overflowX,
      };
    });
    assert.ok(probe.offset > 0, "the page enters from the trailing edge");
    assert.equal(probe.hit, "dest");
    assert.equal(probe.sideways, "clip");
  });

  test("no motion outside the app", async () => {
    await page.setContent(PAGE.replace(' data-native-app="ios"', ""));
    const animations = await page.evaluate(() => {
      document.documentElement.setAttribute("data-native-page-motion", "push");
      return document.getAnimations().length;
    });
    assert.equal(animations, 0);
  });
});
