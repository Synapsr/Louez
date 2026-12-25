/**
 * Captures the dashboard's screens as the app shows them, for each locale's
 * demo store (seed.mjs) and each phone (config.mjs › DEVICES), into
 * CAPTURES_DIR/<platform>/<locale>/<NN>-<screen>.png.
 *
 * Each page is the real dashboard, served by the local dev server whose clock
 * reads 9:41 on the store's day (clock-preload.mjs), in a mobile browser that
 * behaves as the app's WebView: the app's User-Agent, the app's own injected
 * bridge script (src/bridge/injected.ts), answers to its requests and its
 * insets. The native chrome (chrome/chrome.mjs) is drawn over the page.
 *
 * Run from apps/web (the app's TypeScript sources load through tsx):
 *
 *   cd apps/web && pnpm exec tsx ../mobile/store/capture.mjs \
 *     [--locale=fr,de] [--platform=ios,android] [--screen=01-home,03-request] [--no-dark] [--missing]
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { chromeLang, loadAppModules, renderChrome } from "./chrome/chrome.mjs";
import {
  APP_VERSION,
  CACHE_DIR,
  CAPTURES_DIR,
  CHROME_PATH,
  DATABASE_URL,
  DB_PACKAGE_DIR,
  DEVICES,
  LOCALES,
  MOBILE_DIR,
  WEB_ORIGIN,
  requireFromWeb,
  storefrontOrigin,
} from "./config.mjs";
import { fail, log, parseListArgs, pickFrom, setServerClock, sleep, waitForHttp } from "./lib.mjs";

const { chromium } = requireFromWeb("playwright-core");

const MANIFEST_FILE = join(CACHE_DIR, "manifest.json");

const mysql = createRequire(join(DB_PACKAGE_DIR, "package.json"))("mysql2/promise");
const { connectionUrl } = await import(join(DB_PACKAGE_DIR, "src", "connection-url.mjs"));

/**
 * Forgets the sign-in attempts the auth rate limit counted (5 a minute). The
 * server's clock moves back and forth between the stores' days: a last
 * attempt dated in July blocks a June store's sign-in until July comes. The
 * captures' own database, so its counters can go.
 */
async function clearSignInLimit() {
  const connection = await mysql.createConnection(connectionUrl(DATABASE_URL));
  try {
    await connection.query("DELETE FROM auth_rate_limits WHERE `key` LIKE ?", ["%|/sign-in/email"]);
  } finally {
    await connection.end();
  }
}

/** The store's address as the app shows it to the world, never the local one. */
const publicStoreHost = (slug) => `${slug}.louez.io`;

// ---------------------------------------------------------------- screens

/**
 * The screens, in the order of the brief. `tab` is the app tab the page sits
 * in; `dark` adds a dark-mode capture; `overlay` draws the Create sheet or a
 * push banner over the page; `scroll` names a place of the page to scroll to
 * (SCROLLS).
 */
const SCREENS = [
  { id: "01-home", tab: "home", path: () => "/dashboard", dark: true },
  // Home scrolled to its pending requests, for the agenda under them (direction.md › 01).
  {
    id: "01b-home-requests",
    tab: "home",
    path: () => "/dashboard",
    dark: true,
    scroll: "home-requests",
  },
  // The list on its "Pending" filter (direction.md › 02).
  {
    id: "02-reservations",
    tab: "reservations",
    path: () => "/dashboard/reservations?view=list&status=pending&sort=number&sortDirection=desc",
  },
  {
    id: "03-request",
    tab: "reservations",
    path: (m) => `/dashboard/reservations/${m.reservations.request}`,
    dark: true,
    // Its two e-bikes on screen with the total and the deposit (direction.md › 03).
    scroll: "request-items",
  },
  {
    id: "04-reservation",
    tab: "reservations",
    path: (m) => `/dashboard/reservations/${m.reservations.paid}`,
  },
  {
    id: "04b-reservation-documents",
    tab: "reservations",
    path: (m) => `/dashboard/reservations/${m.reservations.paid}`,
    scroll: "reservation-documents",
  },
  // The week's calendar reads better on a phone than the planning's grid of
  // units (direction.md › 05): it is the listing's frame; the grid stays as 05b.
  {
    id: "05-planning",
    tab: "reservations",
    path: () => "/dashboard/reservations?view=calendar",
    dark: true,
    align: "calendar-days",
  },
  { id: "05b-timeline", tab: "reservations", path: () => "/dashboard/reservations?view=planning" },
  // Most reservations first: the regulars and their history, not this
  // morning's first-time bookers (the default sort, newest first).
  {
    id: "06-customers",
    tab: "customers",
    path: () => "/dashboard/customers?sort=reservations",
  },
  { id: "07-customer", tab: "customers", path: (m) => `/dashboard/customers/${m.customer}` },
  {
    id: "07b-customer-history",
    tab: "customers",
    path: (m) => `/dashboard/customers/${m.customer}`,
    scroll: "customer-history",
  },
  { id: "08-create", tab: "home", path: () => "/dashboard", overlay: "create" },
  {
    id: "09-push",
    tab: "reservations",
    path: () => "/dashboard/reservations?view=list&status=pending&sort=number&sortDirection=desc",
    overlay: "push",
  },
  { id: "09b-push-home", tab: "home", path: () => "/dashboard", overlay: "push" },
  { id: "10-storefront", storefront: true },
  { id: "11-menu", tab: "menu", path: () => "/dashboard/menu" },
  // #1044's departure inspection: its photos, the customer's signature (direction.md › 06).
  {
    id: "12-inspection",
    tab: "reservations",
    path: (m) => `/dashboard/reservations/${m.reservations.inspection}/inspection/departure`,
    dark: true,
    scroll: "inspection-equipment",
  },
];

/**
 * Scrolls the page so an element sits right under what stays at the top (the
 * status bar, and the dashboard's header if it sticks). Runs in the page.
 */
const SCROLLS = {
  "home-requests": () => {
    const head = document.querySelector("[data-home-head]");
    return head?.parentElement?.querySelector(":scope > .grid")?.firstElementChild ?? null;
  },
  // The reservation's papers: contract, invoice (reservation-documents-section.tsx).
  "reservation-documents": () => document.querySelector('ul[class*="@container/docs"]'),
  // A request's items (reservation-items-card.tsx), brought up to sit on the
  // action bar: the money block stays above them.
  "request-items": () => {
    const items = document.getElementById("items");
    const photo = items?.querySelector("img");
    // The first line (photo, name, quantity), not the price breakdown under it.
    let row = photo;
    while (row && row.parentElement !== items && row.getBoundingClientRect().height < 56) {
      row = row.parentElement;
    }
    return row ?? items;
  },
  // An inspection's equipment and its photos, the signature under them (inspection-view.tsx).
  "inspection-equipment": () =>
    document.querySelector("button.aspect-square img")?.closest(".space-y-l") ?? null,
  // The customer's reservations, with their title (customer-reservations-card.tsx).
  "customer-history": () =>
    document.querySelector('[data-demo-target="customer-history"]')?.parentElement ?? null,
};

/**
 * Sideways scrolls. The calendar centres today, which on a phone cuts a day
 * on either side, names and all ("ntoine Mercier"): yesterday is set flush
 * with the left edge instead, today next to it (calendar-view.tsx).
 */
const ALIGNS = {
  "calendar-days": () => {
    const scroller = document.querySelector("[data-reservations-calendar-scroll]");
    const today = scroller?.querySelector('[class*="bg-primary/10"]');
    if (!scroller || !today) return false;
    const box = today.getBoundingClientRect();
    scroller.scrollLeft += box.left - scroller.getBoundingClientRect().left - box.width;
    return true;
  },
};

/** Scrolls that bring their element's bottom up to what stays at the bottom, not its top down. */
const SCROLL_TO_END = new Set(["request-items"]);

async function scrollPage(page, name, safeTop) {
  const found = await page.evaluate(
    ({ find, safeTop, toEnd }) => {
      // eslint-disable-next-line no-new-func
      const target = new Function(`return (${find})()`)();
      if (!target) return false;
      const stuck = (y) =>
        document
          .elementsFromPoint(innerWidth / 2, y)
          .filter((element) => ["sticky", "fixed"].includes(getComputedStyle(element).position))
          .map((element) => element.getBoundingClientRect());
      const top = Math.max(safeTop, ...stuck(safeTop + 4).map((box) => box.bottom));
      if (toEnd) {
        const bottom = Math.min(innerHeight, ...stuck(innerHeight - 4).map((box) => box.top));
        target.style.scrollMarginBottom = `${innerHeight - bottom + 12}px`;
        target.scrollIntoView({ block: "end", behavior: "instant" });
        // Then, rather than a block cut under the header, the block above
        // whole, as long as the target stays on screen. The page may scroll
        // in a box of its own, under a header that is not sticky.
        let scroller = target.parentElement;
        while (scroller && scroller !== document.body) {
          const { overflowY } = getComputedStyle(scroller);
          if (/(auto|scroll)/.test(overflowY) && scroller.scrollHeight > scroller.clientHeight) break;
          scroller = scroller.parentElement;
        }
        const inBox = scroller && scroller !== document.body;
        const visibleTop = inBox ? Math.max(top, scroller.getBoundingClientRect().top) : top;
        const scrollBy = (_, dy) => (inBox ? (scroller.scrollTop += dy) : window.scrollBy(0, dy));
        const fits = (element) =>
          target.getBoundingClientRect().bottom -
            (element.getBoundingClientRect().top - (visibleTop + 12)) <=
          bottom;
        // The innermost block that the header cuts and that can come down whole.
        const settleOn = (element) => {
          const box = element.getBoundingClientRect();
          if (box.height === 0 || box.top >= visibleTop || box.bottom <= visibleTop) return false;
          if (fits(element)) {
            scrollBy(0, box.top - (visibleTop + 12));
            return true;
          }
          // No room to bring it down: a line or two cut short goes up out of
          // sight, the whole block rather than its last child (a note's text
          // left without its label).
          if (box.bottom - visibleTop <= 64) {
            scrollBy(0, box.bottom - visibleTop + 4);
            return true;
          }
          return [...element.children].some(settleOn);
        };
        for (let node = target; node && node !== document.body; node = node.parentElement) {
          for (let sibling = node.previousElementSibling; sibling; ) {
            if (settleOn(sibling)) return true;
            sibling = sibling.previousElementSibling;
          }
        }
        return true;
      }
      target.style.scrollMarginTop = `${top + 12}px`;
      target.scrollIntoView({ block: "start", behavior: "instant" });
      return true;
    },
    { find: SCROLLS[name].toString(), safeTop, toEnd: SCROLL_TO_END.has(name) },
  );
  if (!found) log(`  (nothing to scroll to for ${name})`);
}

// ---------------------------------------------------------------- assets

const ASSET_CACHE = join(CACHE_DIR, "assets");

const dataUrl = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;

/**
 * Product photos are public files of Louez's demo bucket: fetched once, then
 * served to the browser from the cache (no capture depends on the network).
 */
async function cachedFetch(url) {
  mkdirSync(ASSET_CACHE, { recursive: true });
  const file = join(ASSET_CACHE, createHash("sha1").update(url).digest("hex"));
  if (existsSync(file) && existsSync(`${file}.json`)) {
    return { file, ...JSON.parse(readFileSync(`${file}.json`, "utf8")) };
  }
  const response = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (louez-store-captures)" },
  });
  if (!response.ok) return null;
  writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  const meta = { type: response.headers.get("content-type") ?? "application/octet-stream" };
  writeFileSync(`${file}.json`, JSON.stringify(meta));
  return { file, ...meta };
}

/**
 * Roboto for Android's chrome (no SF Pro or Roboto on this machine; iOS uses
 * Inter, the dashboard's own font, for SF Pro). Google Fonts' stylesheet,
 * with every subset, its files served from the dashboard's origin.
 */
async function robotoCss() {
  const cssFile = join(ASSET_CACHE, "roboto.css");
  if (!existsSync(cssFile)) {
    const response = await fetch(
      "https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;600&display=block",
      {
        headers: {
          "user-agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36",
        },
      },
    );
    if (!response.ok) fail(`Roboto: ${response.status} from Google Fonts`);
    mkdirSync(ASSET_CACHE, { recursive: true });
    writeFileSync(cssFile, await response.text());
  }
  const css = readFileSync(cssFile, "utf8");
  const urls = [...css.matchAll(/url\((https:[^)]+)\)/g)].map((match) => match[1]);
  for (const url of urls) await cachedFetch(url);
  return css
    .replace(/font-family: 'Roboto'/g, "font-family: 'Louez Chrome Android'")
    .replace(
      /url\((https:[^)]+)\)/g,
      (_, url) => `url(/__louez-store/font/${createHash("sha1").update(url).digest("hex")})`,
    );
}

const INTER_CSS = `@font-face { font-family: "Louez Chrome iOS"; src: url(/fonts/Inter-4.1/web/InterVariable.woff2) format("woff2"); font-weight: 100 900; font-display: block; }`;

// ---------------------------------------------------------------- page setup

/** What hides the dev server's own tools, and scrollbars (none on a phone). */
const PAGE_CSS = `
  nextjs-portal, [data-nextjs-toast], [data-nextjs-dev-tools-button] { display: none !important; }
  [data-graphical-editor], #graphical-editor-root, graphical-editor { display: none !important; }
  html, body, * { scrollbar-width: none !important; }
  *::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
  *, *::before, *::after { caret-color: transparent !important; }
`;

/**
 * Before any page script: a native-looking transport for the app's injected
 * script (it accepts only a native `postMessage`: `console.debug` bound, read
 * back from the console), the styles above, then the app's script itself.
 */
function initScript({ injected, extraCss }) {
  return `(() => {
  window.ReactNativeWebView = { postMessage: console.debug.bind(console) };
  const style = () => {
    if (document.getElementById("louez-store-capture")) return;
    const element = document.createElement("style");
    element.id = "louez-store-capture";
    element.textContent = ${JSON.stringify(PAGE_CSS + extraCss)};
    (document.head || document.documentElement).appendChild(element);
  };
  if (document.documentElement) style();
  document.addEventListener("DOMContentLoaded", style, { once: true });
  // The dev server's "Dev states" menu (util.dev-states.ts): never in production.
  let queued = false;
  const hideDevMenus = () => {
    queued = false;
    for (const button of document.querySelectorAll("button")) {
      if (button.textContent.trim() === "Dev states") button.style.setProperty("display", "none", "important");
    }
  };
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(hideDevMenus);
  }).observe(document, { childList: true, subtree: true });
})();
${injected}`;
}

/**
 * Waits until the page has drawn its data (fonts, images, no skeleton left)
 * and stays put: a page that reloads itself is waited for again.
 */
async function settle(page) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let navigated = false;
    const onNavigation = (frame) => {
      if (frame === page.mainFrame()) navigated = true;
    };
    page.on("framenavigated", onNavigation);
    await settleOnce(page);
    await sleep(1500);
    page.off("framenavigated", onNavigation);
    if (!navigated) return;
  }
  log("  (the page kept navigating, capturing anyway)");
}

async function settleOnce(page) {
  await page.waitForLoadState("load").catch(() => {});
  await page
    .waitForFunction(
      () => {
        const busy = document.querySelector(
          '[data-slot="skeleton"], .animate-pulse, [aria-busy="true"]',
        );
        // Lazy images out of view never load: only those on screen count.
        const images = [...document.images]
          .filter((image) => {
            const box = image.getBoundingClientRect();
            return (
              box.width > 0 &&
              box.bottom > 0 &&
              box.top < innerHeight &&
              box.right > 0 &&
              box.left < innerWidth
            );
          })
          .every((image) => image.complete);
        return !busy && images && document.fonts.status === "loaded";
      },
      null,
      { timeout: 45_000, polling: 250 },
    )
    .catch(() => log("  (page still busy after 45 s, capturing anyway)"));
  await sleep(1200);
}

/** Shows the store's public address where the page prints the local one. */
async function rewriteStoreAddress(page, slug) {
  const local = new URL(WEB_ORIGIN).host;
  await page.evaluate(
    ({ slug, local, publicHost }) => {
      const patterns = [
        [`http://${slug}.${local}`, `https://${publicHost}`],
        [`${slug}.${local}`, publicHost],
        [`http://${local}/${slug}`, `https://${publicHost}`],
        [`${local}/${slug}`, publicHost],
      ];
      const fix = (text) =>
        patterns.reduce((value, [from, to]) => value.split(from).join(to), text);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeValue.includes(local)) node.nodeValue = fix(node.nodeValue);
      }
      for (const input of document.querySelectorAll("input, textarea")) {
        if (input.value.includes(local)) input.value = fix(input.value);
      }
    },
    { slug, local, publicHost: publicStoreHost(slug) },
  );
}

/** Puts the phone's chrome over the page, in a shadow root of its own. */
async function drawChrome(page, html) {
  await page.evaluate((markup) => {
    document.querySelector("louez-native-chrome")?.remove();
    const host = document.createElement("louez-native-chrome");
    host.style.cssText =
      "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
    host.attachShadow({ mode: "open" }).innerHTML = markup;
    document.documentElement.appendChild(host);
  }, html);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await page.evaluate(() => document.fonts.ready);
  const fit = await page.evaluate(fitTabLabels);
  if (process.env.LOUEZ_STORE_DEBUG) log(`  tab labels: ${JSON.stringify(fit)}`);
  await sleep(250);
}

/**
 * The app's tab labels shrink to fit their slot, down to 80 % of their size
 * (tab-bar-button.tsx: adjustsFontSizeToFit, minimumFontScale 0.8), before
 * the ellipsis.
 */
function fitTabLabels() {
  const root = document.querySelector("louez-native-chrome")?.shadowRoot;
  const labels = [...(root?.querySelectorAll(".tab-label") ?? [])];
  // The label's own scrollWidth hides the overflow behind the ellipsis, so
  // the text is measured unclipped, in a range over its glyphs.
  const textWidth = (label) => {
    const range = document.createRange();
    range.selectNodeContents(label);
    return range.getBoundingClientRect().width;
  };
  for (const label of labels) {
    const base = parseFloat(getComputedStyle(label).fontSize);
    // The slot's 2px side padding, and a pixel of slack: a label that fills
    // its slot to the pixel still rasterises a hair wider, into the ellipsis.
    const room = label.parentElement.clientWidth - 4 - 1;
    const natural = textWidth(label);
    if (natural <= room) continue;
    label.style.fontSize = `${Math.max(base * 0.8, (base * room) / natural - 0.05)}px`;
  }
  return labels.map((label) => [
    label.textContent,
    label.style.fontSize,
    Math.round(textWidth(label)),
    label.parentElement.clientWidth - 4,
  ]);
}

// ---------------------------------------------------------------- a phone

class Phone {
  constructor({ browser, app, assets, device, locale, entry, scheme }) {
    Object.assign(this, { browser, app, assets, device, locale, entry, scheme });
    this.now = new Date(entry.now);
  }

  async open() {
    const { device, locale, entry, scheme } = this;
    this.context = await this.browser.newContext({
      viewport: { width: device.width, height: device.height },
      deviceScaleFactor: device.scale,
      isMobile: true,
      hasTouch: true,
      userAgent: `${device.userAgent} LouezApp/${APP_VERSION} (${device.platform}; protocol 1)`,
      locale: chromeLang(locale),
      timezoneId: entry.timezone,
      colorScheme: scheme,
      reducedMotion: "reduce",
    });
    await this.context.clock.install({ time: this.now });
    await this.context.addCookies([{ name: "NEXT_LOCALE", value: locale, url: WEB_ORIGIN }]);
    await routeAssets(this.context, this.assets);
    // Signed in at the store's 9:41, so the session is current on that day.
    setServerClock(this.now);
    await sleep(400);
    await clearSignInLimit();
    const response = await this.context.request.post(`${WEB_ORIGIN}/api/auth/sign-in/email`, {
      data: { email: entry.email, password: this.assets.password },
      headers: { origin: WEB_ORIGIN },
    });
    if (!response.ok()) {
      throw new Error(`${locale}: sign-in failed (${response.status()}): ${await response.text()}`);
    }
  }

  async close() {
    await this.context?.close().catch(() => {});
    this.context = null;
  }

  /** The tab bar's room, as the app sets it (src/hooks/use-web-view-insets.ts). */
  insets(tabBarShown) {
    const { device } = this;
    return {
      top: device.safeTop,
      bottom: this.app.layout.webViewBottomInset({
        safeAreaBottom: device.safeBottom,
        keyboardVisible: false,
        tabBarShown,
        platform: device.platform,
      }),
    };
  }

  /** One page of the app, with the bridge and what the app answers it. */
  async load(screen) {
    const { device, app } = this;
    const page = await this.context.newPage();
    this.page = page;
    const signals = {};
    const nonce = randomBytes(16).toString("hex");
    const deliver = (message) =>
      page.evaluate(app.injected.deliverScript(message, WEB_ORIGIN)).catch(() => {});
    page.on("console", (message) => {
      if (message.type() !== "debug") return;
      const text = message.text();
      if (!text.startsWith('{"louezNonce":')) return;
      let body;
      try {
        body = JSON.parse(JSON.parse(text).body);
      } catch {
        return;
      }
      if (body.channel === "louez-shell") {
        signals[body.type] = body.params;
      } else if (body.channel === "louez" && typeof body.id === "string") {
        void (async () => {
          await deliver({ type: "accepted", id: body.id });
          if (body.type === "push.getStatus" || body.type === "push.register") {
            await deliver({
              type: "response",
              id: body.id,
              ok: true,
              result: {
                status: "granted",
                token: "ExponentPushToken[louez-store-captures]",
                installationId: `store-captures-${device.platform}`,
                deviceName: device.platform === "ios" ? "iPhone 17 Pro Max" : "Pixel 9",
              },
            });
          } else {
            await deliver({
              type: "response",
              id: body.id,
              ok: false,
              error: { code: "unsupported" },
            });
          }
        })();
      }
    });
    page.on("pageerror", (error) => log(`  page error: ${error.message.split("\n")[0]}`));
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame() && process.env.LOUEZ_STORE_DEBUG) log(`  → ${frame.url()}`);
    });

    const injected = app.injected.buildInjectedScript({
      origin: WEB_ORIGIN,
      platform: device.platform,
      appVersion: APP_VERSION,
      nonce,
      insets: this.insets(true),
      screen: "tab",
      tab: screen.tab,
    });
    await page.addInitScript(initScript({ injected, extraCss: this.assets.fontCss }));

    setServerClock(this.now);
    await this.context.clock.setSystemTime(this.now);
    await sleep(400);
    const url = `${WEB_ORIGIN}${screen.path(this.entry)}`;
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 180_000 });
    if (!response || response.status() >= 400) log(`  ${url} answered ${response?.status()}`);
    await settle(page);
    // The Reservations badge comes with the page's first counts: on Home,
    // loaded first, it may still be on its way once the page is still.
    for (let waited = 0; screen.tab && !signals.badge && waited < 10_000; waited += 250) {
      await sleep(250);
    }
    await rewriteStoreAddress(page, this.entry.slug);
    if (screen.scroll) {
      await scrollPage(page, screen.scroll, device.safeTop);
      await settleOnce(page);
    }
    if (screen.align) {
      const aligned = await page.evaluate(`(${ALIGNS[screen.align]})()`);
      if (!aligned) log(`  ${screen.align}: nothing to align`);
      await settleOnce(page);
    }

    // The tab bar steps aside when the page asks (a sticky action bar) or shows an overlay.
    const tabBarShown = !signals.chrome?.tabBarHidden && !signals.overlay?.open;
    if (!tabBarShown) {
      await page.evaluate(app.injected.setInsetsScript(this.insets(false)));
      await sleep(500);
    }
    return { page, signals, tabBarShown };
  }

  async capture(screen, file) {
    try {
      return await this.captureOnce(screen, file);
    } finally {
      // Also when the capture failed half-way: no page left behind.
      await this.page?.close().catch(() => {});
    }
  }

  async captureOnce(screen, file) {
    const { page, signals, tabBarShown } = await this.load(screen);
    const chrome = renderChrome(this.app, {
      device: this.device,
      scheme: this.scheme,
      locale: this.locale,
      island: true,
      assets: this.assets,
      tabBar:
        tabBarShown || screen.overlay === "create"
          ? {
              active: screen.tab,
              badge: signals.badge?.pendingReservations ?? 0,
              background: signals.page?.background,
            }
          : null,
      sheet: screen.overlay === "create" ? { storeUrl: signals.page?.storeUrl ?? null } : null,
      push: screen.overlay === "push" ? this.entry.push : null,
    });
    await drawChrome(page, chrome);
    await screenshot(page, file, this.device);
    return signals;
  }

  /** The storefront, as a customer sees it in the phone's browser. */
  async captureStorefront(file) {
    const { device, scheme, entry } = this;
    const browserTop = device.platform === "ios" ? device.safeTop : device.safeTop + 56;
    const context = await this.browser.newContext({
      viewport: { width: device.width, height: device.height - browserTop },
      deviceScaleFactor: device.scale,
      isMobile: true,
      hasTouch: true,
      userAgent: device.browserUserAgent,
      locale: chromeLang(this.locale),
      timezoneId: entry.timezone,
      colorScheme: scheme,
      reducedMotion: "reduce",
    });
    let shot;
    let themeColor;
    try {
      await context.clock.install({ time: this.now });
      await routeAssets(context, this.assets);
      const page = await context.newPage();
      await page.addInitScript(initScript({ injected: "", extraCss: "" }));
      setServerClock(this.now);
      await sleep(400);
      await page.goto(storefrontOrigin(entry.slug), {
        waitUntil: "domcontentloaded",
        timeout: 180_000,
      });
      await settle(page);
      await rewriteStoreAddress(page, entry.slug);
      shot = await page.screenshot({ type: "png" });
      themeColor = await page.evaluate(
        () =>
          document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ??
          getComputedStyle(document.body).backgroundColor,
      );
    } finally {
      await context.close().catch(() => {});
    }

    // The page's picture under the browser's own bars.
    const frame = await this.context.newPage();
    this.page = frame;
    await frame.setContent(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>${this.assets.fontCss} html,body{margin:0;background:${themeColor};} img{position:absolute;left:0;top:${browserTop}px;width:${device.width}px;display:block;}</style></head><body><img src="data:image/png;base64,${shot.toString("base64")}"></body></html>`,
    );
    const chrome = renderChrome(this.app, {
      device,
      scheme,
      locale: this.locale,
      island: true,
      assets: this.assets,
    });
    try {
      await drawChrome(frame, chrome + browserBar(device, scheme, publicStoreHost(entry.slug)));
      await screenshot(frame, file, device);
    } finally {
      await frame.close().catch(() => {});
    }
  }
}

/** The browser's address bar: Safari's floating bar (iOS 26), Chrome's top bar (Android). */
function browserBar(device, scheme, host) {
  const dark = scheme === "dark";
  if (device.platform === "ios") {
    return `<style>
      .safari { position: fixed; left: 14px; right: 14px; bottom: 22px; height: 50px; border-radius: 25px; display: flex; align-items: center; justify-content: center; gap: 6px; font: 500 16px/20px "Louez Chrome iOS", sans-serif; letter-spacing: -0.2px;
        color: ${dark ? "#fff" : "#000"}; background: ${dark ? "rgba(40,40,40,0.55)" : "rgba(255,255,255,0.55)"}; -webkit-backdrop-filter: blur(10px) saturate(1.9); backdrop-filter: blur(10px) saturate(1.9);
        box-shadow: 0 6px 20px rgba(0,0,0,0.12), inset 0 0.5px 0 rgba(255,255,255,0.9), inset 0 0 0 0.5px rgba(0,0,0,0.06); }
      </style><div class="safari">${host}</div>`;
  }
  return `<style>
    .chrome-bar { position: fixed; left: 0; right: 0; top: ${device.safeTop}px; height: 56px; background: ${dark ? "#1f1f1f" : "#ffffff"}; display: flex; align-items: center; padding: 0 8px 0 12px; gap: 10px; }
    .chrome-url { flex: 1; height: 44px; border-radius: 22px; background: ${dark ? "#3c3c3c" : "#eff1f2"}; display: flex; align-items: center; padding: 0 16px; font: 400 16px/20px "Louez Chrome Android", sans-serif; color: ${dark ? "#e8eaed" : "#1f1f1f"}; overflow: hidden; white-space: nowrap; }
    .chrome-tabs { width: 20px; height: 20px; border: 2px solid ${dark ? "#e8eaed" : "#444746"}; border-radius: 4px; font: 500 11px/16px "Louez Chrome Android", sans-serif; display: flex; align-items: center; justify-content: center; color: ${dark ? "#e8eaed" : "#444746"}; }
    .chrome-menu { width: 24px; display: flex; flex-direction: column; align-items: center; gap: 3px; }
    .chrome-menu i { width: 4px; height: 4px; border-radius: 2px; background: ${dark ? "#e8eaed" : "#444746"}; }
    .chrome-nav { position: fixed; left: 0; right: 0; bottom: 0; height: ${device.safeBottom}px; background: ${dark ? "#1f1f1f" : "#ffffff"}; }
    </style><div class="chrome-bar"><div class="chrome-url">${host}</div><div class="chrome-tabs">1</div><div class="chrome-menu"><i></i><i></i><i></i></div></div>`;
}

/** Product photos and Android's font, served from the cache. */
async function routeAssets(context, assets) {
  await context.route(/^https:\/\/louez(-dev)?\.s3\.fr-par\.scw\.cloud\//, async (route) => {
    const cached = await cachedFetch(route.request().url());
    if (!cached) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({
      status: 200,
      contentType: cached.type,
      body: readFileSync(cached.file),
    });
  });
  await context.route(`${WEB_ORIGIN}/__louez-store/font/*`, async (route) => {
    const hash = route.request().url().split("/").pop();
    const file = join(ASSET_CACHE, hash);
    if (!existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: "font/woff2", body: readFileSync(file) });
  });
  void assets;
}

/**
 * The phone's pixels: the viewport at the device's scale, cut to the device's
 * exact size (Android's 2.625 gives 1081.5 × 2401.9, Chrome rounds up: the
 * extra row and column go).
 */
async function screenshot(page, file, device) {
  mkdirSync(join(file, ".."), { recursive: true });
  const { width, height } = device.pixels;
  const buffer = await page.screenshot({
    type: "png",
    scale: "device",
    animations: "allow",
    caret: "hide",
    // A loaded machine paints slowly.
    timeout: 120_000,
  });
  writeFileSync(file, await cropPng(buffer, width, height));
}

/** Crops a PNG to `width` × `height` from its top-left corner, in a blank page's canvas. */
let cropper = null;
async function cropPng(buffer, width, height) {
  const size = buffer.readUInt32BE(16);
  const tall = buffer.readUInt32BE(20);
  if (size === width && tall === height) return buffer;
  return cropper(buffer, width, height);
}

// ---------------------------------------------------------------- main

async function main() {
  const { values } = parseListArgs({
    locale: { type: "string" },
    platform: { type: "string" },
    screen: { type: "string" },
    "no-dark": { type: "boolean" },
    missing: { type: "boolean" },
  });
  if (!existsSync(MANIFEST_FILE)) fail("No manifest: run the seeder first (README.md).");
  const manifest = JSON.parse(readFileSync(MANIFEST_FILE, "utf8"));
  const locales = pickFrom(LOCALES, values.locale, "locale").filter((locale) => {
    if (!manifest[locale]) log(`${locale}: not seeded, skipped`);
    return Boolean(manifest[locale]);
  });
  const platforms = pickFrom(Object.keys(DEVICES), values.platform, "platform");
  const screens = SCREENS.filter((screen) => !values.screen || values.screen.includes(screen.id));
  if (screens.length === 0)
    fail(`No screen matches. Known: ${SCREENS.map((s) => s.id).join(", ")}`);

  await waitForHttp(`${WEB_ORIGIN}/api/health`, {
    timeoutMs: 30_000,
    label: "The dev server (server.mjs start)",
  });
  const app = await loadAppModules();
  const assets = {
    password: (await import("./config.mjs")).OWNER_PASSWORD,
    appIcon: dataUrl(join(MOBILE_DIR, "assets", "icon.png"), "image/png"),
    notificationIcon: dataUrl(join(MOBILE_DIR, "assets", "notification-icon.png"), "image/png"),
  };
  const fontCss = { ios: INTER_CSS, android: await robotoCss() };

  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });
  const cropPage = await browser.newPage();
  cropper = async (buffer, width, height) => {
    const base64 = await cropPage.evaluate(
      async ({ data, width, height }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(image, 0, 0);
        return canvas.toDataURL("image/png").split(",")[1];
      },
      { data: buffer.toString("base64"), width, height },
    );
    return Buffer.from(base64, "base64");
  };

  // A screen that fails is tried once more, then listed at the end: one
  // slow page doesn't stop the run, and `--missing` takes the gaps again.
  const failures = [];
  const attempt = async (label, action) => {
    for (let tries = 1; tries <= 2; tries++) {
      try {
        await action();
        return true;
      } catch (error) {
        log(`  ${label} failed (${tries}/2): ${String(error?.message ?? error).split("\n")[0]}`);
      }
    }
    return false;
  };

  try {
    for (const locale of locales) {
      const entry = manifest[locale];
      for (const platform of platforms) {
        const device = DEVICES[platform];
        const schemes =
          values["no-dark"] || !screens.some((screen) => screen.dark)
            ? ["light"]
            : ["light", "dark"];
        for (const scheme of schemes) {
          const todo = screens
            .filter((screen) => scheme === "light" || screen.dark)
            .map((screen) => {
              const name = scheme === "dark" ? `${screen.id}-dark` : screen.id;
              return { screen, name, file: join(CAPTURES_DIR, platform, locale, `${name}.png`) };
            })
            .filter(({ file }) => !values.missing || !existsSync(file));
          if (todo.length === 0) continue;
          const phone = new Phone({
            browser,
            app,
            assets: { ...assets, fontCss: fontCss[platform] },
            device,
            locale,
            entry,
            scheme,
          });
          try {
            const opened = await attempt(`${platform}/${locale} (${scheme}): sign-in`, async () => {
              await phone.close();
              await phone.open();
            });
            if (!opened) {
              failures.push(...todo.map(({ name }) => `${platform}/${locale}/${name}`));
              continue;
            }
            for (const { screen, name, file } of todo) {
              const label = `${platform}/${locale}/${name}.png`;
              const started = Date.now();
              const done = await attempt(label, () =>
                screen.storefront ? phone.captureStorefront(file) : phone.capture(screen, file),
              );
              if (done) log(`${label} (${Math.round((Date.now() - started) / 1000)} s)`);
              else failures.push(`${platform}/${locale}/${name}`);
            }
          } finally {
            await phone.close();
          }
        }
      }
    }
  } finally {
    setServerClock(null);
    await browser.close();
  }
  if (failures.length > 0) {
    log(`${failures.length} screen(s) failed: ${failures.join(", ")}`);
    log("Run again with --missing to take only those.");
    process.exitCode = 1;
  }
}

await main();
