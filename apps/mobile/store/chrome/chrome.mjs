/**
 * The phone around the dashboard's page, redrawn in HTML and CSS over the
 * captured WebView: the status bar, the app's floating tab bar, its Create
 * sheet, and a push banner. The tab bar and the sheet are computed with the
 * app's own code (src/tab-bar-layout.ts, src/theme.ts, the generated
 * messages and icons), so their geometry, colours and labels follow the app.
 * What the system draws (status bar, sheet frame, banner) is modelled on
 * iOS 26 and Android 15 (README.md › Native chrome).
 *
 * `renderChrome()` returns markup for a shadow root: capture.mjs puts it over
 * the page, so the glass blurs the page itself.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { MOBILE_DIR, REPO_DIR } from "../config.mjs";

// ---------------------------------------------------------------- the app's code

/** The app's pure modules (no React Native), loaded through tsx. */
export async function loadAppModules() {
  const load = (path) => import(pathToFileURL(join(MOBILE_DIR, path)).href);
  const [layout, theme, lucide, messages, injected, icons] = await Promise.all([
    load("src/tab-bar-layout.ts"),
    load("src/theme.ts"),
    load("src/components/lucide-icons.ts"),
    load("src/i18n/dashboard-messages.ts"),
    load("src/bridge/injected.ts"),
    load("scripts/generate-tab-icons.mjs"),
  ]);
  return {
    layout,
    palettes: theme.PALETTES,
    lucide: lucide.LUCIDE_ICONS,
    messages: messages.DASHBOARD_MESSAGES,
    injected,
    tabShapes: readTabShapes(icons.readShapes),
  };
}

/**
 * The tab icons, read from nucleo-ui-outline-18 as the app's postinstall
 * does (scripts/generate-tab-icons.mjs): never copied into the repository.
 */
function readTabShapes(readShapes) {
  const ICONS = {
    home: "IconHouse3Outline18",
    reservations: "IconCalendarOutline18",
    customers: "IconUsersOutline18",
    menu: "IconGridOutline18",
  };
  const require = createRequire(join(REPO_DIR, "packages", "ui", "package.json"));
  const root = dirname(require.resolve("nucleo-ui-outline-18/package.json"));
  return Object.fromEntries(
    Object.entries(ICONS).map(([tab, name]) => [
      tab,
      readShapes(readFileSync(join(root, "dist/components", `${name}.js`), "utf8")),
    ]),
  );
}

// ---------------------------------------------------------------- helpers

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char],
  );

/** A line icon as LineIcon draws it (src/components/line-icon.tsx). */
function lineIcon(shapes, { size, viewBox, strokeWidth, color }) {
  const body = shapes
    .map(
      ({ tag, attrs }) =>
        `<${tag} ${Object.entries(attrs)
          .map(([key, value]) => `${kebab(key)}="${escapeHtml(value)}"`)
          .join(" ")}/>`,
    )
    .join("");
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${viewBox} ${viewBox}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

/** [r, g, b] of a CSS colour the page reports (#rgb, #rrggbb, rgb(), rgba()). */
function rgbOf(color, fallback) {
  const value = String(color ?? "").trim();
  let match = /^#([0-9a-f]{6})/i.exec(value);
  if (match) return [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16));
  match = /^#([0-9a-f]{3})$/i.exec(value);
  if (match) return [...match[1]].map((c) => parseInt(c + c, 16));
  match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(value);
  if (match) return [match[1], match[2], match[3]].map(Number);
  return fallback ? rgbOf(fallback) : [255, 255, 255];
}

/** "now" as each system writes it on a notification. */
const NOW = {
  ios: {
    fr: "maintenant",
    en: "now",
    de: "jetzt",
    es: "ahora",
    it: "ora",
    nl: "nu",
    pt: "agora",
    pl: "teraz",
    ru: "сейчас",
    ja: "今",
    ko: "지금",
    zh: "现在",
    id: "sekarang",
  },
  android: {
    fr: "maintenant",
    en: "now",
    de: "Jetzt",
    es: "ahora",
    it: "ora",
    nl: "nu",
    pt: "agora",
    pl: "teraz",
    ru: "сейчас",
    ja: "たった今",
    ko: "지금",
    zh: "现在",
    id: "sekarang",
  },
};

/** CSS `lang` for the CJK fonts' regional glyphs. */
export const chromeLang = (locale) => ({ zh: "zh-CN", ja: "ja", ko: "ko" })[locale] ?? locale;

// ---------------------------------------------------------------- status bar

/** A ring sector, for the Wi-Fi fan. */
function sector(cx, cy, r1, r2, half) {
  const point = (r, angle) => {
    const radians = ((angle - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(radians)).toFixed(2)} ${(cy + r * Math.sin(radians)).toFixed(2)}`;
  };
  if (r1 === 0) {
    return `M${cx} ${cy} L${point(r2, -half)} A${r2} ${r2} 0 0 1 ${point(r2, half)} Z`;
  }
  return `M${point(r1, -half)} L${point(r2, -half)} A${r2} ${r2} 0 0 1 ${point(r2, half)} L${point(r1, half)} A${r1} ${r1} 0 0 0 ${point(r1, -half)} Z`;
}

function iosStatusBar({ color, island }) {
  const bars = [4.2, 6.4, 8.7, 11]
    .map((h, i) => `<rect x="${i * 4.7}" y="${11 - h}" width="3.2" height="${h}" rx="1"/>`)
    .join("");
  const wifi = [
    sector(8, 11.4, 7.7, 10.6, 45),
    sector(8, 11.4, 4.3, 6.4, 45),
    sector(8, 11.4, 0, 3.1, 45),
  ]
    .map((d) => `<path d="${d}" stroke="${color}" stroke-width="0.9" stroke-linejoin="round"/>`)
    .join("");
  return `
  <div class="sb sb-ios" style="color:${color}">
    <div class="sb-time">9:41</div>
    ${island ? '<div class="island"></div>' : ""}
    <div class="sb-icons">
      <svg width="18" height="11" viewBox="0 0 18 11" fill="${color}">${bars}</svg>
      <svg width="16" height="12" viewBox="0 0 16 12" fill="${color}">${wifi}</svg>
      <svg width="28" height="13" viewBox="0 0 28 13">
        <rect x="0.5" y="0.5" width="24" height="12" rx="3.8" fill="none" stroke="${color}" stroke-opacity="0.35"/>
        <rect x="2" y="2" width="21" height="9" rx="2.4" fill="${color}"/>
        <path d="M26 4.4v4.2c.8-.3 1.4-1.1 1.4-2.1s-.6-1.8-1.4-2.1Z" fill="${color}" fill-opacity="0.4"/>
      </svg>
    </div>
  </div>`;
}

function androidStatusBar({ color }) {
  return `
  <div class="sb sb-android" style="color:${color}">
    <div class="sb-time">9:41</div>
    <div class="sb-icons">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="${color}"><path d="M12 21 .6 7.6C3.7 4.9 7.7 3.3 12 3.3s8.3 1.6 11.4 4.3Z"/></svg>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="${color}"><path d="M2.5 21.5h19v-19Z"/></svg>
      <svg width="9" height="16" viewBox="0 0 9 16" fill="${color}"><rect x="2.75" y="0" width="3.5" height="2" rx="0.6"/><rect x="0" y="1.5" width="9" height="14.5" rx="2"/></svg>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- tab bar

/**
 * The capsule and the ring around the + melted into one glass shape (the
 * GlassContainer of src/components/tab-bar-island.tsx), with 8px fillets.
 */
function glassPath(width, height, layout, dy = 0) {
  const r = height / 2;
  const cx = width / 2;
  const R = layout.CREATE_NOTCH_SIZE / 2;
  const cy = layout.NOTCH_CENTER_Y + 1;
  const f = 8;
  const dx = Math.sqrt((R + f) ** 2 - (cy + f) ** 2);
  const tx = (R * dx) / (R + f);
  const ty = cy - (R * (cy + f)) / (R + f);
  const n = (value) => Math.round(value * 100) / 100;
  const y = (value) => n(value + dy);
  return [
    `M${r},${y(0)}`,
    `H${n(cx - dx)}`,
    `A${f},${f} 0 0 0 ${n(cx - tx)},${y(ty)}`,
    `A${R},${R} 0 0 1 ${n(cx + tx)},${y(ty)}`,
    `A${f},${f} 0 0 0 ${n(cx + dx)},${y(0)}`,
    `H${n(width - r)}`,
    `A${r},${r} 0 0 1 ${n(width - r)},${y(height)}`,
    `H${r}`,
    `A${r},${r} 0 0 1 ${r},${y(0)}`,
    "Z",
  ].join(" ");
}

function tabBar(app, { device, palette, labels, active, badge, background, createOpen, glass }) {
  const { layout: L } = app;
  const safeArea = { top: device.safeTop, bottom: device.safeBottom, left: 0, right: 0 };
  const layout = L.islandLayout(device.width, safeArea, device.platform);
  const height = layout.bottom + L.ISLAND_HEIGHT + L.CREATE_BUTTON_RISE;
  const [r, g, b] = rgbOf(background, palette.background);
  const scrim = `linear-gradient(to bottom, rgba(${r},${g},${b},0) 0%, rgba(${r},${g},${b},0.9) 45%, rgba(${r},${g},${b},1) 100%)`;
  const W = layout.width;
  const H = L.ISLAND_HEIGHT;

  let surface;
  if (glass) {
    const rise = L.CREATE_NOTCH_SIZE / 2 - L.NOTCH_CENTER_Y - 1;
    const d = glassPath(W, H, L);
    const dark = palette.scheme === "dark";
    surface = `
      <svg class="glass-shadow" width="${W + 80}" height="${H + rise + 80}" viewBox="-40 ${-rise - 40} ${W + 80} ${H + rise + 80}">
        <defs>
          <filter id="glass-blur" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="12"/></filter>
          <mask id="glass-out"><rect x="-40" y="${-rise - 40}" width="${W + 80}" height="${H + rise + 80}" fill="white"/><path d="${d}" fill="black"/></mask>
        </defs>
        <g mask="url(#glass-out)"><path d="${d}" transform="translate(0 8)" fill="rgba(0,0,0,${dark ? 0.45 : 0.12})" filter="url(#glass-blur)"/></g>
      </svg>
      <div class="glass ${dark ? "glass-dark" : ""}" style="top:${-rise}px;height:${H + rise}px;clip-path:path('${glassPath(W, H, L, rise)}')"></div>
      <svg class="glass-rim" width="${W}" height="${H + rise}" viewBox="0 ${-rise} ${W} ${H + rise}" style="top:${-rise}px">
        <defs>
          <linearGradient id="rim" x1="0" y1="${-rise}" x2="0" y2="${H}" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="white" stop-opacity="${dark ? 0.35 : 0.95}"/>
            <stop offset="0.55" stop-color="white" stop-opacity="${dark ? 0.08 : 0.35}"/>
            <stop offset="1" stop-color="white" stop-opacity="${dark ? 0.18 : 0.75}"/>
          </linearGradient>
        </defs>
        <path d="${d}" fill="none" stroke="${dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.07)"}" stroke-width="0.6"/>
        <path d="${d}" fill="none" stroke="url(#rim)" stroke-width="1.1" transform="translate(0 0.4)"/>
      </svg>`;
  } else {
    const d = L.islandPath(W);
    const hairline = 1 / device.scale;
    const androidEdge =
      device.platform === "android"
        ? `<path d="${d}" transform="translate(0 1)" fill="none" stroke="${palette.hairline}" stroke-opacity="0.35" stroke-width="1"/>`
        : "";
    const shadow =
      device.platform === "android"
        ? ""
        : `filter: drop-shadow(0 8px 10px rgba(0,0,0,${palette.shadowOpacity}));`;
    surface = `
      <svg class="island-svg" width="${W}" height="${H + 1}" viewBox="0 0 ${W} ${H + 1}" style="${shadow}">
        ${androidEdge}
        <path d="${d}" fill="${palette.surface}" stroke="${palette.hairline}" stroke-width="${hairline}"/>
      </svg>`;
  }

  const pill = active ? L.activePillFrame(active, layout.slotWidth) : null;
  const slots = L.TAB_BAR_ITEMS.map((item) => {
    if (item === "create") return `<div class="slot" style="width:${layout.slotWidth}px"></div>`;
    const color = active === item ? palette.accent : palette.textMuted;
    const count = item === "reservations" ? L.badgeText(badge ?? 0) : null;
    return `
      <div class="slot" style="width:${layout.slotWidth}px">
        <div class="tab-icon">
          ${lineIcon(app.tabShapes[item], { size: 20, viewBox: 18, strokeWidth: 1.5, color })}
          ${count ? `<div class="badge" style="background:${palette.badge};color:${palette.onBadge}">${count}</div>` : ""}
        </div>
        <div class="tab-label" style="color:${color}">${escapeHtml(labels[item])}</div>
      </div>`;
  }).join("");

  const disc = `
    <div class="create" style="left:${layout.create.left}px;background:${palette.ink}">
      <div style="transform:rotate(${createOpen ? 45 : 0}deg);display:flex">
        ${lineIcon(app.lucide.plus, { size: 24, viewBox: 24, strokeWidth: 2, color: palette.onInk })}
      </div>
    </div>`;

  return `
  <div class="tabbar" style="height:${height}px">
    <div class="scrim" style="background:${scrim}"></div>
    <div class="frame" style="left:${layout.left}px;width:${W}px;bottom:${layout.bottom}px">
      <div class="island" style="width:${W}px">
        ${surface}
        ${pill ? `<div class="pill" style="left:${pill.translateX}px;top:${pill.top}px;width:${pill.width}px;height:${pill.height}px;background:${glass ? palette.glassPill : palette.muted}"></div>` : ""}
        <div class="row">${slots}</div>
      </div>
      ${disc}
    </div>
  </div>`;
}

// ---------------------------------------------------------------- create sheet

function createSheet(app, { device, palette, strings, storeUrl }) {
  const ground = palette.scheme === "dark" ? palette.background : palette.muted;
  const row = (label, icon, primary) => `
    <div class="action ${primary ? "primary" : ""}" style="${
      primary
        ? `background:${palette.ink};color:${palette.onInk}`
        : `background:${palette.surface};color:${palette.text};box-shadow:inset 0 0 0 ${1 / device.scale}px ${palette.pillHairline}`
    }">
      ${lineIcon(icon, { size: 20, viewBox: 24, strokeWidth: 2, color: primary ? palette.onInk : palette.textMuted })}
      <span>${escapeHtml(label)}</span>
    </div>`;
  const rows = [
    row(strings.newReservation, app.lucide.plus, true),
    row(strings.newProduct, app.lucide.packagePlus),
    row(strings.newCustomer, app.lucide.userPlus),
    storeUrl
      ? `<div class="separator" style="background:${palette.border}"></div>${row(strings.shareStore, app.lucide.share)}`
      : "",
  ].join("");
  const dark = palette.scheme === "dark";
  if (device.platform === "android") {
    return `
    <div class="sheet-scrim" style="background:rgba(0,0,0,0.32)"></div>
    <div class="sheet sheet-android" style="background:${ground};padding-bottom:${Math.max(device.safeBottom, 12) + 12}px">
      <div class="handle-target"><div class="handle" style="background:${palette.border}"></div></div>
      <div class="sheet-title" style="color:${palette.text}">${escapeHtml(strings.create)}</div>
      <div class="actions">${rows}</div>
    </div>`;
  }
  return `
    <div class="sheet-scrim" style="background:rgba(0,0,0,${dark ? 0.4 : 0.2})"></div>
    <div class="sheet sheet-ios" style="background:${ground}">
      <div class="grabber" style="background:${dark ? "rgba(235,235,245,0.3)" : "rgba(60,60,67,0.3)"}"></div>
      <div class="sheet-title" style="color:${palette.text}">${escapeHtml(strings.create)}</div>
      <div class="actions">${rows}</div>
    </div>`;
}

// ---------------------------------------------------------------- push

function pushBanner({ device, palette, locale, push, appIcon, notificationIcon }) {
  const dark = palette.scheme === "dark";
  const now = NOW[device.platform][locale] ?? "now";
  if (device.platform === "android") {
    return `
    <div class="push push-android" style="top:${device.safeTop + 6}px;background:${dark ? "#2b2930" : "#f3eff4"};color:${dark ? "#e6e1e5" : "#1d1b20"}">
      <div class="push-icon-android" style="background:#100e0b"><img src="${notificationIcon}" alt=""/></div>
      <div class="push-body">
        <div class="push-head" style="color:${dark ? "#cac4d0" : "#49454f"}">Louez · ${escapeHtml(now)}</div>
        <div class="push-title">${escapeHtml(push.title)}</div>
        <div class="push-text" style="color:${dark ? "#cac4d0" : "#49454f"}">${escapeHtml(push.body)}</div>
      </div>
    </div>`;
  }
  return `
    <div class="push push-ios ${dark ? "push-dark" : ""}">
      <img class="push-app-icon" src="${appIcon}" alt=""/>
      <div class="push-body">
        <div class="push-title-row"><span class="push-title">${escapeHtml(push.title)}</span><span class="push-time">${escapeHtml(now)}</span></div>
        <div class="push-text">${escapeHtml(push.body)}</div>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- the whole

/**
 * Markup and styles of the phone's chrome for one capture.
 *
 * `tabBar`: { active, badge, background, createOpen } or null (hidden).
 * `sheet`: { storeUrl } for the Create sheet, or null.
 * `push`: { title, body } for a banner, or null.
 */
export function renderChrome(app, options) {
  const { device, scheme, locale, tabBar: bar, sheet, push, island = true, assets } = options;
  const palette = app.palettes[scheme];
  const strings = app.messages[locale] ?? app.messages.en;
  const glass = device.platform === "ios";
  const statusColor = scheme === "dark" || options.statusBarLight ? "#ffffff" : "#000000";
  const font =
    device.platform === "ios"
      ? '"Louez Chrome iOS", "Noto Sans CJK JP", sans-serif'
      : '"Louez Chrome Android", "Noto Sans CJK JP", sans-serif';

  const parts = [];
  if (bar) {
    parts.push(
      tabBar(app, {
        device,
        palette,
        labels: {
          home: strings.home,
          reservations: strings.reservations,
          customers: strings.customers,
          menu: strings.menu,
        },
        active: bar.active,
        badge: bar.badge,
        background: bar.background,
        createOpen: Boolean(sheet),
        glass,
      }),
    );
  }
  if (sheet) parts.push(createSheet(app, { device, palette, strings, storeUrl: sheet.storeUrl }));
  parts.push(
    device.platform === "ios"
      ? iosStatusBar({ color: statusColor, island })
      : androidStatusBar({ color: statusColor }),
  );
  if (push) {
    parts.push(
      pushBanner({
        device,
        palette,
        locale,
        push,
        appIcon: assets.appIcon,
        notificationIcon: assets.notificationIcon,
      }),
    );
  }
  if (device.platform === "android") {
    parts.push(
      `<div class="gesture" style="background:${scheme === "dark" ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.8)"}"></div>`,
    );
  }

  const css = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .root { position: fixed; inset: 0; pointer-events: none; font-family: ${font}; -webkit-font-smoothing: antialiased; }

  .sb { position: absolute; left: 0; right: 0; top: 0; height: ${device.safeTop}px; }
  .sb-ios .sb-time { position: absolute; left: 0; top: 0; width: 162px; height: 59px; display: flex; align-items: center; justify-content: center; padding-left: 4px; font-size: 17px; font-weight: 600; letter-spacing: -0.3px; }
  .sb-ios .island { position: absolute; top: 11px; left: ${(device.width - 126) / 2}px; width: 126px; height: 37px; border-radius: 18.5px; background: #000; }
  .sb-ios .sb-icons { position: absolute; right: 0; top: 0; width: 162px; height: 59px; display: flex; align-items: center; justify-content: center; gap: 6px; padding-right: 2px; }
  .sb-android .sb-time { position: absolute; left: 22px; top: 0; height: ${device.safeTop}px; display: flex; align-items: center; font-size: 14.5px; font-weight: 500; letter-spacing: 0.1px; }
  .sb-android .sb-icons { position: absolute; right: 20px; top: 0; height: ${device.safeTop}px; display: flex; align-items: center; gap: 5px; }
  .gesture { position: absolute; bottom: ${(device.safeBottom - 4) / 2}px; left: ${(device.width - 108) / 2}px; width: 108px; height: 4px; border-radius: 2px; }

  .tabbar { position: absolute; left: 0; right: 0; bottom: 0; }
  .scrim { position: absolute; inset: 0; }
  .frame { position: absolute; height: 84px; }
  .island { position: absolute; top: 20px; height: 64px; }
  .island-svg { position: absolute; left: 0; top: 0; overflow: visible; }
  .glass-shadow { position: absolute; left: -40px; top: ${-(app.layout.CREATE_NOTCH_SIZE / 2 - app.layout.NOTCH_CENTER_Y - 1) - 40}px; }
  .glass { position: absolute; left: 0; width: 100%; background: rgba(255,255,255,0.45); -webkit-backdrop-filter: blur(9px) saturate(1.9) brightness(1.06); backdrop-filter: blur(9px) saturate(1.9) brightness(1.06); }
  .glass-dark { background: rgba(40,38,36,0.45); -webkit-backdrop-filter: blur(9px) saturate(1.6) brightness(0.85); backdrop-filter: blur(9px) saturate(1.6) brightness(0.85); }
  .glass-rim { position: absolute; left: 0; overflow: visible; }
  .pill { position: absolute; border-radius: 26px; }
  .row { position: absolute; inset: 0; display: flex; flex-direction: row; padding: 0 6px; }
  .slot { height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0 2px; }
  .tab-icon { position: relative; width: 20px; height: 20px; }
  .tab-icon svg { display: block; }
  .badge { position: absolute; top: -6px; left: 13px; min-width: 18px; height: 18px; border-radius: 9px; padding: 0 4px; display: flex; align-items: center; justify-content: center; font-size: 10px; line-height: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
  .tab-label { max-width: 100%; font-size: 10px; line-height: 12px; font-weight: 500; letter-spacing: 0.1px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .create { position: absolute; top: 0; width: 54px; height: 54px; border-radius: 27px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0,0,0,0.16)${device.platform === "android" ? ", 0 1px 3px rgba(0,0,0,0.2)" : ""}; }

  .sheet-scrim { position: absolute; inset: 0; }
  .sheet { position: absolute; left: 0; right: 0; bottom: 0; padding-left: 12px; padding-right: 12px; }
  .sheet-ios { left: 8px; right: 8px; bottom: 8px; border-radius: 38px 38px 46px 46px; padding-top: 24px; padding-bottom: 30px; box-shadow: 0 10px 40px rgba(0,0,0,0.12); }
  .grabber { position: absolute; top: 5px; left: 50%; margin-left: -18px; width: 36px; height: 5px; border-radius: 2.5px; }
  .sheet-android { border-radius: 28px 28px 0 0; }
  .handle-target { width: 48px; height: 32px; margin: 0 auto 4px; display: flex; align-items: center; justify-content: center; }
  .handle { width: 36px; height: 5px; border-radius: 3px; }
  .sheet-title { font-size: 14px; line-height: 21px; font-weight: 600; padding: 0 6px 8px; }
  .actions { display: flex; flex-direction: column; gap: 4px; }
  .action { min-height: 48px; display: flex; flex-direction: row; align-items: center; gap: 12px; padding: 0 16px; border-radius: 24px; font-size: 14px; line-height: 21px; font-weight: 500; }
  .action span { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .separator { height: 1px; margin: 4px 8px; }

  .push { position: absolute; display: flex; }
  .push-ios { top: 54px; left: 8px; right: 8px; padding: 13px 16px 14px 13px; gap: 11px; align-items: center; border-radius: 26px; background: rgba(245,245,245,0.72); -webkit-backdrop-filter: blur(24px) saturate(1.8); backdrop-filter: blur(24px) saturate(1.8); box-shadow: 0 8px 28px rgba(0,0,0,0.14), inset 0 0 0 0.5px rgba(255,255,255,0.6); color: #000; }
  .push-ios.push-dark { background: rgba(37,37,37,0.72); color: #fff; box-shadow: 0 8px 28px rgba(0,0,0,0.4), inset 0 0 0 0.5px rgba(255,255,255,0.12); }
  .push-app-icon { width: 38px; height: 38px; border-radius: 9px; flex: none; box-shadow: 0 0 0 0.5px rgba(0,0,0,0.08); }
  .push-body { flex: 1; min-width: 0; }
  .push-title-row { display: flex; align-items: baseline; gap: 8px; }
  .push-ios .push-title { flex: 1; font-size: 15px; line-height: 20px; font-weight: 600; letter-spacing: -0.2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .push-time { font-size: 13px; line-height: 18px; opacity: 0.5; white-space: nowrap; }
  .push-ios .push-text { font-size: 15px; line-height: 20px; letter-spacing: -0.2px; }
  .push-android { left: 8px; right: 8px; padding: 16px 18px 16px 16px; gap: 14px; align-items: flex-start; border-radius: 24px; box-shadow: 0 2px 6px rgba(0,0,0,0.12), 0 6px 16px rgba(0,0,0,0.08); }
  .push-icon-android { width: 32px; height: 32px; border-radius: 16px; flex: none; display: flex; align-items: center; justify-content: center; margin-top: 2px; }
  .push-icon-android img { width: 22px; height: 22px; }
  .push-head { font-size: 12px; line-height: 16px; letter-spacing: 0.2px; margin-bottom: 2px; }
  .push-android .push-title { font-size: 15px; line-height: 20px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .push-android .push-text { font-size: 14px; line-height: 20px; letter-spacing: 0.1px; }
  `;

  return `<style>${css}</style><div class="root" lang="${chromeLang(locale)}">${parts.join("")}</div>`;
}
