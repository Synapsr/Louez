import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";

import { type Browser, type Page, chromium } from "playwright-core";

import {
  DASHBOARD_HEADER,
  PAGE_HEADER_HIDDEN_ATTRIBUTE,
  PAGE_MOTION_FRAME_ATTRIBUTE,
  PAGE_MOTION_STEADY_ATTRIBUTE,
  PAGE_MOTION_SURFACE_ATTRIBUTE,
  followDashboardHeader,
  hidesDashboardHeader,
  pageMotionSurface,
} from "./util.native-page-motion";

// The page motion in a real browser (app/styles/native-app.css): the page
// the router committed moves live, so a tap 220 ms into the motion lands on
// the button it shows, and the header, the sticky action bar, a fixed bar
// and the scroll position stay, while the page's other sticky blocks (a
// calendar's timeline header) move with what they sit on. What moves is
// picked as the hook picks it (pageMotionSurface, run in the page as it is).
// Skipped where no Chrome is installed.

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
 * phone: the sheet (`SidebarInset`, `overflow-clip`), the header, the content
 * that clips its own sides (`overflow-x-clip`) inside its gutter. In it, a
 * block that sticks to the top, a calendar whose timeline header sticks in
 * its own scroller (calendar-view.tsx), and a form's sticky bottom actions
 * (the ActionBar of customer-form.tsx: across the gutter, Cancel at the
 * leading edge, Save at the trailing one), above the tab bar. The utilities
 * the real markup uses are Tailwind's, as it builds them.
 */
const PAGE = `<!doctype html>
<html data-native-app="ios" style="--louez-native-bottom-inset: 64px; --louez-native-top-inset: 54px">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { margin: 0; }
      .sticky { position: sticky; }
      .top-0 { top: 0; }
      .bottom-0 { bottom: 0; }
      .overflow-clip { overflow: clip; }
      .overflow-x-clip { overflow-x: clip; }
      main { position: relative; display: flex; flex-direction: column; }
      header { position: sticky; top: 0; height: 56px; background: white; z-index: 30; }
      [data-dashboard-content] { padding: 0 24px; }
      #sticky { top: 56px; height: 40px; background: #eee; z-index: 10; }
      #calendar { position: relative; height: 300px; overflow: auto; }
      #timeline { position: relative; width: 2000px; height: 600px; }
      #timeline-head { height: 40px; background: #f5f5f5; z-index: 30; }
      #booking { position: absolute; top: 80px; left: 40px; width: 200px; height: 30px; }
      #bottom { display: flex; justify-content: space-between; margin: 0 -24px; height: 48px; background: #ccc; z-index: 10; }
      #bottom button { width: 120px; }
      #fixed { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #ddd; }
      #dest { display: block; width: 100%; height: 120px; margin-top: 1600px; }
      .tall { height: 3000px; }
    </style>
    <style>${CSS}</style>
  </head>
  <body>
    <main class="overflow-clip">
      <header data-dashboard-header>Header</header>
      <div data-dashboard-content class="overflow-x-clip">
        <div id="sticky" class="sticky">Sticky</div>
        <div id="calendar">
          <div id="timeline">
            <div id="timeline-head" class="sticky top-0">Days</div>
            <div id="booking">Booking</div>
          </div>
        </div>
        <button id="dest" type="button">Destination</button>
        <div class="tall"></div>
        <div id="bottom" class="sticky bottom-0" data-slot="action-bar" data-placement="sticky">
          <button id="cancel" type="button">Cancel</button>
          <button id="save" type="button">Save</button>
        </div>
        <div id="fixed"><button id="fixed-action" type="button">Save</button></div>
      </div>
    </main>
  </body>
</html>`;

type Bar = "header" | "sticky" | "timelineHead" | "booking" | "bottom" | "fixed";

interface Probe {
  hit: string | null;
  clicked: boolean;
  offset: number;
  opacity: number;
  scrollY: number;
  /** How far the header, the sticky blocks and bars, and the fixed bar moved, in px, as [x, y]. */
  moved: Record<Bar, [number, number]>;
  fixedHit: string | null;
  /** What takes a tap at the action bar's two ends. */
  edgeHits: [string | null, string | null];
  scrollWidth: number;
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
        timelineHead: place("#timeline-head"),
        booking: place("#booking"),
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
      const tapAt = (selector: string) => {
        const target = document.querySelector(selector)?.getBoundingClientRect();
        if (!target) return null;
        return (
          document.elementFromPoint(target.left + target.width / 2, target.top + target.height / 2)
            ?.id ?? null
        );
      };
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
          timelineHead: moved(before.timelineHead, now.timelineHead),
          booking: moved(before.booking, now.booking),
          bottom: moved(before.bottom, now.bottom),
          fixed: moved(before.fixed, now.fixed),
        },
        fixedHit: fixed
          ? (document.elementFromPoint(fixed.left + fixed.width / 2, fixed.top + fixed.height / 2)
              ?.id ?? null)
          : null,
        edgeHits: [tapAt("#cancel"), tapAt("#save")],
        scrollWidth: document.scrollingElement?.scrollWidth ?? Number.NaN,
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
          [probe.moved.header, probe.moved.bottom, probe.moved.fixed],
          [still, still, still],
          "the header, the action bar and the fixed bar stay, on both axes",
        );
        assert.equal(probe.fixedHit, "fixed-action", "the fixed bar's button takes a tap");
        assert.deepEqual(
          probe.edgeHits,
          ["cancel", "save"],
          "the action bar takes taps end to end",
        );
        assert.equal(probe.scrollWidth, 390, "nothing overflows sideways");
      });
    }

    for (const motion of ["push", "pop"]) {
      test(`${platform} ${motion}: 35 ms in, the action bar shows and takes taps at both ends`, async () => {
        const probe = await tapDuringMotion(page, platform, motion, 35);
        assert.notEqual(Math.round(probe.offset), 0, "the page is far from its place");
        assert.deepEqual(probe.moved.bottom, [0, 0], "the bar holds still");
        assert.deepEqual(probe.edgeHits, ["cancel", "save"]);
        assert.equal(probe.scrollWidth, 390, "nothing overflows sideways");
      });

      test(`${platform} ${motion}: a calendar's sticky header moves with its bookings`, async () => {
        const probe = await tapDuringMotion(page, platform, motion, 35);
        const shift = Math.round(probe.offset);
        assert.notEqual(shift, 0);
        assert.deepEqual(probe.moved.booking, [shift, 0], "the bookings move with the page");
        assert.deepEqual(probe.moved.timelineHead, [shift, 0], "their header with them");
        assert.deepEqual(probe.moved.sticky, [shift, 0], "and the page's own sticky block");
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

  /**
   * The bridge, hydrated: marks the page and follows its header as
   * useNativePageHeader does, with the hook's own functions.
   */
  const HYDRATE = `(() => {
    const DASHBOARD_HEADER = ${JSON.stringify(DASHBOARD_HEADER)};
    const hidesDashboardHeader = ${hidesDashboardHeader.toString()};
    const followDashboardHeader = ${followDashboardHeader.toString()};
    const mark = () => document.documentElement.toggleAttribute(
      "${PAGE_HEADER_HIDDEN_ATTRIBUTE}",
      hidesDashboardHeader(document),
    );
    mark();
    followDashboardHeader(document, mark);
  })()`;

  /** The body's top padding, once the bridge marked the page as useNativePageHeader does (or before it, on the server's first paint). */
  const bodyPadding = async (html: string, { hydrated }: { hydrated: boolean }) => {
    await page.setContent(html);
    await page.evaluate("globalThis.__name = (fn) => fn");
    if (hydrated) await page.evaluate(HYDRATE);
    return page.evaluate(() => getComputedStyle(document.body).paddingTop);
  };
  const withTopInset = (html: string) =>
    html.replace(
      '<html data-native-app="ios">',
      '<html data-native-app="ios" style="--louez-native-top-inset: 54px">',
    );
  const PRIVACY_ALONE = withTopInset(HEADERLESS).replace(
    /<div id="hidden-dashboard"[\s\S]*?<\/main>\s*<\/div>/,
    "",
  );

  test("a page without the header stays below the status bar, the dashboard hidden behind it or not", async () => {
    assert.ok(
      !PRIVACY_ALONE.includes("hidden-dashboard"),
      "the page alone, no dashboard behind it",
    );
    // Loaded on its own: the server's first paint, then once the bridge ran.
    assert.equal(await bodyPadding(PRIVACY_ALONE, { hydrated: false }), "54px");
    assert.equal(await bodyPadding(PRIVACY_ALONE, { hydrated: true }), "54px");
    // Reached from the dashboard, which the router keeps hidden behind it.
    assert.equal(await bodyPadding(withTopInset(HEADERLESS), { hydrated: true }), "54px");
  });

  test("the dashboard: its header takes the status bar, the body none, from the first paint on", async () => {
    assert.equal(await bodyPadding(PAGE, { hydrated: false }), "0px");
    assert.equal(await bodyPadding(PAGE, { hydrated: true }), "0px");
    const header = await page.evaluate(() => {
      const box = document.querySelector("header");
      return box ? getComputedStyle(box).paddingTop : null;
    });
    assert.equal(header, "54px");
  });

  /**
   * Right after sign-in (a cold load of /dashboard): the server streams the
   * dashboard in a boundary React keeps in a `<div hidden>`, and reveals it
   * after the bridge hydrated, with nothing the router commits.
   */
  const STREAMED = `<!doctype html><html data-native-app="ios" style="--louez-native-top-inset: 62px"><head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>*, ::before, ::after { box-sizing: border-box; } body, h1 { margin: 0; }</style>
    <style>${CSS}</style></head><body>
      <template id="B:0"></template>
      <div hidden id="S:0">
        <main><header data-dashboard-header>Accueil</header>
          <div data-dashboard-content><h1 id="title">Bonne soirée</h1></div></main>
      </div>
    </body></html>`;

  test("right after sign-in, a header streamed in after hydration takes the status bar alone", async () => {
    await page.setContent(STREAMED);
    await page.evaluate("globalThis.__name = (fn) => fn");
    const room = () =>
      page.evaluate(() => {
        const header = document.querySelector("header");
        return {
          body: getComputedStyle(document.body).paddingTop,
          headerTop: header?.getClientRects().length ? header.getBoundingClientRect().top : null,
        };
      });
    // The server's first paint: the header has not come yet, the page waits below the status bar.
    assert.deepEqual(await room(), { body: "62px", headerTop: null });
    // The bridge hydrates before React reveals the boundary.
    await page.evaluate(HYDRATE);
    assert.deepEqual(await room(), { body: "62px", headerTop: null });
    // React reveals it ($RC): what the first frame after shows, before it paints.
    const revealed = await page.evaluate(async () => {
      const streamed = document.getElementById("S:0");
      const slot = document.getElementById("B:0");
      if (!streamed || !slot) throw new Error("the streamed boundary");
      while (streamed.firstChild) slot.before(streamed.firstChild);
      streamed.remove();
      slot.remove();
      await new Promise(requestAnimationFrame);
      const header = document.querySelector("header");
      const title = document.getElementById("title");
      if (!header || !title) throw new Error("the dashboard");
      return {
        body: getComputedStyle(document.body).paddingTop,
        headerTop: header.getBoundingClientRect().top,
        headerPadding: getComputedStyle(header).paddingTop,
        titleTop: title.getBoundingClientRect().top,
      };
    });
    assert.deepEqual(revealed, {
      body: "0px",
      headerTop: 0,
      headerPadding: "62px",
      // Under the header, grown by the status bar: 3.5rem + 62px.
      titleTop: 118,
    });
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
