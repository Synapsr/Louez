// B30 « Open source » — the developer's film (30 s, 1920 × 1080, 60 fps, English first).
// One pill is handed from role to role for 30 seconds: command → terminal → the :3000 port →
// the address bar → the light (Terre cuite) → Accept → the agent's tool → « Confirmed » →
// 13 languages → AGPL-3.0 → the command again → the repository on the end card.
// Times are frames at 60 fps (F() turns them into seconds).
import { h } from "../lib/dom.js";
import { F, typingSchedule, typeInto, caretTrack, press, drawStroke } from "../lib/motion.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { skySurface } from "../ui/sky.js";
import { dashboard } from "../ui/dashboard.js";
import { STATES, button } from "../ui/kit.js";
import { symbol, wordmark } from "../ui/brand.js";
import { icon } from "../ui/icons.js";
import { AGENT_NAME, COPY, cardsData } from "./b30-copy.js";

const MONO = 0.6; // JetBrains Mono advance, in em
const INK = "#f3f1ed";
const MUTED = "#a8a49e";

/** Places `el` absolutely at x, y with an optional size (px). */
const place = (el, x, y, w, hgt) => {
  Object.assign(el.style, { position: "absolute", left: `${x}px`, top: `${y}px` });
  if (w != null) el.style.width = `${w}px`;
  if (hgt != null) el.style.height = `${hgt}px`;
  return el;
};

/** A rect of `el` relative to `root`, in the root's pixels (before any film transform). */
const rectIn = (el, root) => {
  const r = el.getBoundingClientRect();
  const o = root.getBoundingClientRect();
  return {
    x: r.left - o.left,
    y: r.top - o.top,
    w: r.width,
    h: r.height,
    cx: r.left - o.left + r.width / 2,
    cy: r.top - o.top + r.height / 2,
  };
};

/** Cubic path points of a quadratic arc from a to b bowing `bow` of the chord off-axis. */
const arc = (a, b, bow = 0.18) => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = { x: mx - dy * bow, y: my + dx * bow };
  const c1 = { x: a.x + (2 / 3) * (c.x - a.x), y: a.y + (2 / 3) * (c.y - a.y) };
  const c2 = { x: b.x + (2 / 3) * (c.x - b.x), y: b.y + (2 / 3) * (c.y - b.y) };
  return [a, c1, c2, b];
};

/** The block cursor of the terminal. */
const blockCaret = () => h("span.b30-caret");

/** A neutral arrow pointer, 28 px tall, its tip at the element's origin. */
const pointer = () => {
  const el = h("div.b30-pointer", {
    html: `<svg width="22" height="28" viewBox="0 0 22 28" fill="none"><path d="M1.5 1.5v21.2l5.6-5.4 3.9 9.2 3.6-1.5-3.8-9h7.7L1.5 1.5Z" fill="${INK}" stroke="#0f0e0d" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  });
  return el;
};

export function b30(root) {
  const film = createFilm(root, { night: true, lang: currentLang("en") });
  const { tl, lang } = film;
  const t = (copy) => film.t(copy);
  const fr = lang === "fr";
  // French needs a longer hold on the promise: the end card comes 30 frames later.
  const late = (f) => (fr && f >= 1584 ? f + 30 : f);
  root.classList.add("b30");

  // The one live sky, timed by its own clip so it draws only while it can be seen. Mounted now
  // (HyperFrames wants frame sources before it starts); the scenes are built once fonts load.
  const w2 = film.layer("b30-w2");
  const dashSlot = h("div.layer");
  const skyWrap = h("div.layer.b30-skywrap");
  const skyInner = h("div.layer.b30-skyinner");
  const sky = skySurface("terreCuite", { live: true, workMax: 1920 });
  Object.assign(sky.el.style, { inset: "0" });
  skyInner.append(sky.el);
  skyWrap.append(skyInner);
  const frontSlot = h("div.layer");
  w2.append(dashSlot, skyWrap, frontSlot);
  sky.mount(film.timing(F(432), F(720)));

  film.whenReady(() => {
    const w1 = film.layer("b30-w1");
    root.insertBefore(w1, w2);
    const overlay = film.layer("b30-overlay");
    const cursor = pointer();
    film.layer("b30-top", cursor);

    const b1 = sceneB1(w1);
    sceneB2(w1, w2, overlay, b1);
    const b3 = sceneB3(w2);
    const b4 = sceneB4(overlay, cursor, b3);
    const b5 = sceneB5(overlay, cursor, b4);
    sceneB6B7(overlay, b5);
    film.finish();
  });

  // ---------------------------------------------------------------- B1 · Three commands (0–6 s)
  function sceneB1(w1) {
    const g = window.gsap;
    // The command pill at frame 0, centred on the screen; the world sits 196 px low until the
    // tilt at f180, so in world coordinates the pill is centred on y 344.
    const box = place(h("div.b30-box"), 453.5, 300, 1013, 88);
    box.style.borderRadius = "44px";
    const titleHome = h("span", "~");
    const titleRepo = h("span", { style: { display: "none" } }, "~/Louez");
    const bar = h("div.b30-bar", h("span.b30-bar-title", titleHome, titleRepo));
    box.append(bar);
    w1.append(box);

    const line = (x, y) => place(h("div.b30-line.mono"), x, y);
    const muted = (text) => h("span.b30-muted", text);

    // Line 1: « $ git clone … » in the pill, then line 1 of the window (« ~ $ … »).
    const tilde = h("span.b30-tilde", muted("~ "));
    const caret1 = blockCaret();
    const l1 = line(489.5, 320);
    l1.append(
      tilde,
      muted("$ "),
      h("span", "git clone https://github.com/Synapsr/Louez.git"),
      caret1,
    );
    const l2 = line(320, 240);
    l2.append(muted("Cloning into 'Louez'..."));
    const l3 = line(320, 288);
    const typed3 = h("span");
    const caret3 = blockCaret();
    l3.append(muted("~ $ "), typed3, caret3);
    const l4 = line(320, 336);
    const typed4 = h("span");
    const caret4 = blockCaret();
    l4.append(muted("~/Louez $ "), typed4, caret4);
    const l5 = line(320, 384);
    const caret5 = blockCaret();
    l5.append(muted("~/Louez $ "), caret5);
    w1.append(l1, l2, l3, l4, l5);
    for (const el of [l2, l3, l4, l5]) el.style.opacity = "0";

    // Enter #1 and the morph pill → window.
    press(tl, box, 36);
    tl.to(
      box,
      {
        left: 280,
        top: 96,
        width: 1360,
        height: 392,
        borderRadius: 32,
        duration: F(42),
        ease: "glide",
      },
      F(36),
    );
    tl.to(
      box,
      {
        boxShadow: "0 0 0 1px rgb(255 255 255 / 16%), 0 56px 140px -48px rgb(0 0 0 / 75%)",
        duration: F(42),
        ease: "glide",
      },
      F(36),
    );
    tl.to(l1, { left: 320, top: 192, duration: F(42), ease: "glide" }, F(36));
    tl.fromTo(
      tilde,
      { width: 0, opacity: 0 },
      { width: 2 * MONO * 32, opacity: 1, duration: F(12), ease: "lagon" },
      F(48),
    );
    tl.fromTo(bar, { opacity: 0 }, { opacity: 1, duration: F(18), ease: "lagon" }, F(60));
    tl.fromTo(l2, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: F(8), ease: "lagon" }, F(60));
    tl.set(l3, { opacity: 1 }, F(84));
    typeInto(tl, typed3, "cd Louez", typingSchedule("cd Louez", 88, { seed: 13, endBy: 106 }));
    tl.set(titleHome, { display: "none" }, F(114));
    tl.set(titleRepo, { display: "inline" }, F(114));
    tl.set(l4, { opacity: 1 }, F(114));
    typeInto(
      tl,
      typed4,
      "docker compose up -d",
      typingSchedule("docker compose up -d", 120, { seed: 14, endBy: 172 }),
    );
    tl.set(l5, { opacity: 1 }, F(294));

    caretTrack(tl, caret1, [
      [0, 36, "blink"],
      [36, 48, "solid"],
    ]);
    caretTrack(tl, caret3, [
      [84, 88, "blink"],
      [88, 114, "solid"],
    ]);
    caretTrack(tl, caret4, [
      [114, 120, "blink"],
      [120, 192, "solid"],
    ]);
    caretTrack(tl, caret5, [[294, 432, "blink"]]);
    tl.set(caret1, { opacity: 1 }, 0);

    // The stack: a tree in the DA's hairlines, not Compose's own output.
    const svg = h("svg.b30-tree", { width: "1920", height: "1080", viewBox: "0 0 1920 1080" });
    const dot = h("circle", { cx: "512", cy: "488", r: "3", fill: INK });
    const stem = h("path", { d: "M512 488V800", class: "b30-hair" });
    const branches = [584, 656, 728, 800].map((y) =>
      h("path", { d: `M512 ${y}H544`, class: "b30-hair" }),
    );
    const bracket = h("path", {
      d: "M1632 584H1640V728H1632M1640 656H1648C1672 656 1672 800 1648 800H1622M1628 794L1622 800L1628 806",
      class: "b30-hair",
    });
    svg.append(dot, stem, ...branches, bracket);
    w1.append(svg);

    const names = ["louez-db-1", "louez-minio-1", "louez-background-removal-1", "louez-louez-1"];
    const roles = t(COPY.roles);
    const ticks = [252, 261, 270, 288];
    let chip = null;
    names.forEach((name, i) => {
      const y = [584, 656, 728, 800][i];
      const glyph = h("svg.b30-status", {
        width: "28",
        height: "28",
        viewBox: "0 0 28 28",
        html: `<circle cx="14" cy="14" r="11" class="ring"/><circle cx="14" cy="14" r="11" class="arc" pathLength="1"/><path d="M9 14.5l3.4 3.4L19.2 11" class="tick" pathLength="1"/>`,
      });
      place(glyph, 560, y - 14);
      const nameEl = place(h("div.b30-row-name.mono", name), 608, y - 22);
      const role = place(h("div.b30-row-role", roles[i]), 1100, y - 22);
      if (i === 3) {
        chip = h("span.b30-chip.mono", ":3000");
        role.append(chip);
      }
      const state = h("div.b30-row-state.mono", "healthy");
      place(state, 1408, y - 22, 200);
      const row = h("div.b30-row", glyph, nameEl, role, state);
      w1.append(row);

      const start = 204 + 9 * i;
      tl.fromTo(
        row,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: F(19), ease: "lagon" },
        F(start),
      );
      const arcEl = glyph.querySelector(".arc");
      const tick = glyph.querySelector(".tick");
      arcEl.style.strokeDasharray = "0.25 1";
      tl.fromTo(
        arcEl,
        { rotation: 0 },
        {
          rotation: (360 * (ticks[i] - start)) / 24,
          duration: F(ticks[i] - start),
          ease: "none",
          svgOrigin: "14 14",
        },
        F(start),
      );
      tl.to(arcEl, { strokeDasharray: "1 1", duration: F(6), ease: "lagon" }, F(ticks[i]));
      tick.style.strokeDasharray = "1";
      tl.fromTo(
        tick,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: F(19), ease: "lagon" },
        F(ticks[i] + 2),
      );
      tl.fromTo(state, { opacity: 0 }, { opacity: 1, duration: F(6), ease: "lagon" }, F(ticks[i]));
    });
    tl.fromTo(dot, { opacity: 0 }, { opacity: 1, duration: F(6), ease: "lagon" }, F(180));
    drawStroke(tl, stem, 186, 24);
    branches.forEach((b, i) => drawStroke(tl, b, 204 + 9 * i, 12, { ease: "lagon" }));
    drawStroke(tl, bracket, 270, 18);
    tl.to(
      chip,
      { color: INK, boxShadow: "0 0 0 1px rgb(255 255 255 / 40%)", duration: F(19), ease: "lagon" },
      F(288),
    );

    const note = h(
      "div.b30-note",
      h("svg", {
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        html: `<path d="M5 12.5l4.2 4.2L19 7" class="tick" pathLength="1"/>`,
      }),
      h("span", t(COPY.noSecrets)),
    );
    place(note, 560, 850);
    w1.append(note);
    tl.fromTo(
      note,
      { opacity: 0, y: 6 },
      { opacity: 1, y: 0, duration: F(19), ease: "lagon" },
      F(288),
    );
    const noteTick = note.querySelector(".tick");
    noteTick.style.strokeDasharray = "1";
    tl.fromTo(
      noteTick,
      { strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: F(19), ease: "lagon" },
      F(290),
    );

    // The chip's place on screen at f330, before the world moves (the tilt ends at y 0 and the
    // drift has reached 1.016 about (960, 660)).
    const chipRect = rectIn(chip, root);
    const scaleAt330 = 1.016;
    const chipScreen = {
      cx: 960 + (chipRect.cx - 960) * scaleAt330,
      cy: 660 + (chipRect.cy - 660) * scaleAt330,
    };

    // Camera: low until Enter #3, then the tilt reveals the stack; drift on the holds.
    g.set(w1, { y: 196, transformOrigin: "960px 660px" });
    tl.fromTo(w1, { scale: 1 }, { scale: 1.004, duration: F(180), ease: "none" }, 0);
    tl.to(w1, { y: 0, duration: F(54), ease: "hero" }, F(180));
    tl.to(w1, { scale: 1.016, duration: F(96), ease: "none" }, F(234));
    // The world defocuses behind the lifted chip, then fades as the light opens.
    tl.to(
      w1,
      { filter: "blur(10px)", opacity: 0.18, scale: 1.056, duration: F(36), ease: "lagon" },
      F(360),
    );
    tl.to(w1, { opacity: 0, duration: F(36), ease: "exit" }, F(432));
    tl.set(chip, { opacity: 0 }, F(330));
    return { chipScreen };
  }

  // ----------------------------------------------------------- B2 · Light: localhost (6–9.6 s)
  function sceneB2(w1, w2, overlay, b1) {
    // The chip lifts out of the stack and becomes the address bar.
    const typed = h("span");
    const caret = h("span.b30-fieldcaret");
    const port = h("span", ":3000");
    const addr = h("div.b30-addr.mono", typed, caret, port);
    overlay.append(addr);
    const chipW = 120;
    const chipH = 48;
    window.gsap.set(addr, {
      left: b1.chipScreen.cx - chipW / 2,
      top: b1.chipScreen.cy - chipH / 2,
      width: chipW,
      height: chipH,
      opacity: 0,
      scale: 1.016,
    });
    tl.set(addr, { opacity: 1 }, F(330));
    tl.to(
      addr,
      {
        left: 960 - chipW / 2,
        top: 540 - chipH / 2,
        scale: 1.06,
        boxShadow: "0 0 0 1px rgb(255 255 255 / 40%), 0 10px 28px -10px rgb(0 0 0 / 60%)",
        duration: F(30),
        ease: "glide",
      },
      F(330),
    );
    tl.to(
      addr,
      {
        left: 520,
        top: 496,
        width: 880,
        height: 88,
        scale: 1,
        borderRadius: 44,
        paddingLeft: 40,
        fontSize: 32,
        boxShadow: "0 0 0 1px rgb(255 255 255 / 16%), 0 0 0 0 rgb(0 0 0 / 0%)",
        duration: F(24),
        ease: "glide",
      },
      F(360),
    );
    typeInto(
      tl,
      typed,
      "localhost",
      typingSchedule("localhost", 384, { seed: 21, perChar: 2, afterSpace: 0, endBy: 402 }),
    );
    caretTrack(tl, caret, [
      [384, 402, "solid"],
      [402, 432, "blink"],
      [432, 456, "solid"],
    ]);
    press(tl, addr, 432);
    tl.to(addr, { opacity: 0, y: -16, duration: F(18), ease: "exit" }, F(456));

    // The iris: your instance opens as light (Terre cuite, the getting-started sky).
    const ring = h("svg.layer.b30-ring", {
      width: "1920",
      height: "1080",
      viewBox: "0 0 1920 1080",
      html: `<circle cx="960" cy="540" r="46" />`,
    });
    overlay.insertBefore(ring, addr);
    const circle = ring.querySelector("circle");
    window.gsap.set(skyWrap, { clipPath: "circle(0px at 960px 540px)" });
    tl.fromTo(
      skyWrap,
      { clipPath: "circle(44px at 960px 540px)" },
      {
        clipPath: "circle(1102px at 960px 540px)",
        duration: F(62),
        ease: "hero",
        immediateRender: false,
      },
      F(432),
    );
    tl.fromTo(
      circle,
      { attr: { r: 46 }, opacity: 0.5 },
      { attr: { r: 1146 }, duration: F(62), ease: "hero" },
      F(432),
    );
    tl.set(ring, { opacity: 1 }, F(432));
    window.gsap.set(ring, { opacity: 0 });
    tl.to(circle, { opacity: 0, duration: F(18), ease: "lagon" }, F(476));
    tl.fromTo(
      skyInner,
      { scale: 1 },
      { scale: 1.017, duration: F(42), ease: "none", transformOrigin: "960px 540px" },
      F(494),
    );
    tl.to(skyInner, { scale: 1.02, duration: F(150), ease: "none" }, F(536));
  }

  // ------------------------------------------------- B3 · The request (9.6–11.4 s), with B2's end
  function sceneB3(w2) {
    const d = dashboard(
      lang,
      {
        store: { name: "Cimes & Glisse", initials: "CG" },
        user: { name: "Camille Durand", initials: "CD" },
        pendingCount: 2,
        setup: "4/6",
        cards: cardsData(lang),
      },
      { dark: true },
    );
    d.el.style.zoom = "1.5";
    d.setupWords.style.opacity = "0";
    dashSlot.append(d.el);

    // Where the light lands: the « Getting started » card, and the first request's Accept.
    const card = rectIn(d.setupCard, root);
    const card1 = rectIn(d.cards[0].el, root);
    const accept = rectIn(d.cards[0].accept, root);

    // The sky contracts into the card; the dashboard appears around the light.
    const inset = (r, rad) =>
      `inset(${r.y}px ${1920 - r.x - r.w}px ${1080 - r.y - r.h}px ${r.x}px round ${rad}px)`;
    tl.set(skyWrap, { clipPath: inset({ x: 0, y: 0, w: 1920, h: 1080 }, 0) }, F(528));
    tl.to(skyWrap, { clipPath: inset(card, 24), duration: F(42), ease: "glide" }, F(528));
    window.gsap.set(dashSlot, { opacity: 0 });
    tl.fromTo(dashSlot, { opacity: 0 }, { opacity: 1, duration: F(24), ease: "cam" }, F(528));
    tl.fromTo(
      dashSlot,
      { filter: "blur(10px)" },
      { filter: "blur(0px)", duration: F(36), ease: "cam" },
      F(528),
    );
    tl.fromTo(
      dashSlot,
      { scale: 1.03 },
      { scale: 1, duration: F(42), ease: "cam", transformOrigin: "960px 540px" },
      F(528),
    );

    // The card's veil, then its words, on top of the live sky.
    const veil = h("div.b30-setup-veil");
    const words = d.setupWords.cloneNode(true);
    words.style.opacity = "1";
    const frontCard = h(
      "div.setup-card.b30-setup-front",
      { style: { width: `${card.w / 1.5}px`, margin: "0" } },
      veil,
      words,
      h("span.setup-chevron", icon("chevron-right", 16)),
    );
    const front = place(h("div", h("div", { style: { zoom: "1.5" } }, frontCard)), card.x, card.y);
    frontSlot.append(front);
    window.gsap.set(front, { opacity: 0 });
    tl.set(front, { opacity: 1 }, F(552));
    tl.fromTo(veil, { opacity: 0 }, { opacity: 1, duration: F(12), ease: "lagon" }, F(552));
    tl.fromTo(
      words,
      { opacity: 0, y: 4 },
      { opacity: 1, y: 0, duration: F(12), ease: "lagon" },
      F(564),
    );

    // Camera: push to the first request (×1.95 on screen = world ×1.3), hold, then to Accept.
    const g = window.gsap;
    g.set(w2, { transformOrigin: "0px 0px" });
    const aim = (p, s) => ({ x: 960 - p.cx * s, y: 540 - p.cy * s, scale: s });
    tl.to(w2, { ...aim(card1, 1.3), duration: F(54), ease: "cam" }, F(576));
    tl.to(w2, { ...aim(card1, 1.3065), duration: F(30), ease: "none" }, F(630));
    tl.to(w2, { ...aim(accept, 2.6 / 1.5), duration: F(24), ease: "cam" }, F(660));
    // Pivot: the world dissolves around the Accept button, which the next scene carries on.
    tl.to(w2, { opacity: 0, filter: "blur(8px)", duration: F(18), ease: "exit" }, F(684));
    return { accept };
  }

  // ------------------------------------------------ B4 · One function, three doors (11.4–14.4 s)
  function sceneB4(overlay, cursor) {
    const w4 = h("div.layer.b30-w4");
    overlay.append(w4);

    // The Accept token: built at door size (zoom 2, 72 px tall), shown at 1.3 × over the
    // dashboard's Accept at f684 (same look, so the swap is invisible), then carried to door 1.
    const label = t(COPY.accept);
    const tokenIn = button(label, { variant: "default", shape: "rect", iconStart: "circle-check" });
    const token = h("div.b30-accept", h("div", { style: { zoom: "2" } }, tokenIn));
    w4.append(token);
    place(token, 0, 0);
    const tw = token.getBoundingClientRect().width;
    const g = window.gsap;
    g.set(token, {
      left: 960 - tw / 2,
      top: 540 - 36,
      scale: 1.3,
      opacity: 0,
      transformOrigin: "50% 50%",
    });
    tl.set(token, { opacity: 1 }, F(684));
    tl.fromTo(
      tokenIn,
      { borderRadius: 6 },
      { borderRadius: 18, duration: F(18), ease: "lagon" },
      F(684),
    );
    tl.to(token, { left: 160, top: 330, scale: 1, duration: F(54), ease: "cam" }, F(696));

    const label28 = (text, x, y) => place(h("div.b30-label", text), x, y);
    const code = (text, x, y) => place(h("div.b30-code.mono", text), x, y);
    const l1 = label28(t(COPY.doors.dashboard), 160, 286);
    const l2 = label28(t(COPY.doors.rest), 160, 468);
    const c21 = code("", 160, 512);
    c21.innerHTML = `<b>POST</b> /api/v1/reservations/{id}/status`;
    const c22 = code(`{ "status": "confirmed" }`, 160, 556);
    const l3 = label28(t(COPY.doors.mcp), 160, 658);
    const tag = place(h("div.b30-tag.mono", "io.github.Synapsr/louez"), 420, 664);
    const c31 = code("reservations_update_status", 160, 702);
    const c32 = code(`{ "id": "…", "status": "confirmed" }`, 160, 746);
    const nl = label28(t(COPY.doors.node), 1130, 468);
    const node = place(h("div.b30-node.mono", "reservations.updateStatus"), 1130, 504, 476, 72);
    const nodeOutline = h("svg.b30-node-outline", {
      width: "476",
      height: "72",
      viewBox: "0 0 476 72",
      html: `<rect x="0.5" y="0.5" width="475" height="71" rx="35.5" pathLength="1"/>`,
    });
    node.append(nodeOutline);
    const json = code(`{ "from": "pending", "to": "confirmed" }`, 1130, 696);
    json.classList.add("b30-muted");
    w4.append(l1, l2, c21, c22, l3, tag, c31, c32, nl, node, json);

    // Output badge (×2.4): « ● Pending » rolls to « ● Confirmed ».
    const badgeOut = rollBadge(
      [t(STATES.pending), t(STATES.confirmed)],
      [STATES.pending.dotDark, STATES.confirmed.dotDark],
    );
    place(badgeOut.el, 1130, 620);
    w4.append(badgeOut.el);

    // Connectors: leaders to the bus at x 860, then a curve into the node.
    const wires = h("svg.layer.b30-wires", {
      width: "1920",
      height: "1080",
      viewBox: "0 0 1920 1080",
    });
    const into = (x, y) => `M${x} ${y}H860C${980} ${y} ${1010} 540 1130 540`;
    const wire1 = h("path", { d: into(372, 366), class: "b30-hair" });
    const wire2 = h("path", { d: into(782, 532), class: "b30-hair" });
    const wire3 = h("path", { d: into(597, 722), class: "b30-hair" });
    const link = h("path", { d: "M1368 576V616", class: "b30-hair" });
    const pulse = h("path", { d: into(372, 366), class: "b30-pulse" });
    const pulseDown = h("path", { d: "M1368 576V616", class: "b30-pulse" });
    wires.append(wire1, wire2, wire3, link, pulse, pulseDown);
    w4.prepend(wires);

    const wipe = (el, f, frames = 18) =>
      tl.fromTo(
        el,
        { clipPath: "inset(0 100% 0 0)" },
        { clipPath: "inset(0 0% 0 0)", duration: F(frames), ease: "expo" },
        F(f),
      );
    const fade = (el, f, frames = 12) =>
      tl.fromTo(el, { opacity: 0 }, { opacity: 1, duration: F(frames), ease: "lagon" }, F(f));
    for (const el of [l1, l2, c21, c22, l3, tag, c31, c32, nl, node, json, badgeOut.el, link])
      g.set(el, { opacity: 0 });
    fade(l2, 714);
    tl.set([c21, c22], { opacity: 1 }, F(714));
    wipe(c21, 714);
    wipe(c22, 718);
    fade(l3, 732);
    fade(tag, 736);
    tl.set([c31, c32], { opacity: 1 }, F(732));
    wipe(c31, 732);
    wipe(c32, 736);
    tl.set(node, { opacity: 1 }, F(738));
    drawStroke(tl, nodeOutline.querySelector("rect"), 738, 24);
    tl.fromTo(
      node,
      { color: "rgb(243 241 237 / 0%)", backgroundColor: "rgb(22 21 19 / 0%)" },
      { color: INK, backgroundColor: "rgb(22 21 19 / 100%)", duration: F(12), ease: "lagon" },
      F(750),
    );
    fade(nl, 744);
    fade(l1, 744);
    tl.set(link, { opacity: 1 }, F(750));
    drawStroke(tl, link, 750, 12, { ease: "lagon" });
    fade(badgeOut.el, 750);
    drawStroke(tl, wire2, 750, 24);
    drawStroke(tl, wire3, 754, 24);
    drawStroke(tl, wire1, 758, 24);

    // The click, the pulse through the wire, and the status that changes.
    g.set(cursor, { x: 1500, y: 980, opacity: 0 });
    tl.to(cursor, { opacity: 1, duration: F(8), ease: "lagon" }, F(744));
    const target = { x: 160 + tw / 2 - 4, y: 366 + 4 };
    tl.to(
      cursor,
      {
        motionPath: { path: arc({ x: 1500, y: 980 }, target, -0.18), type: "cubic" },
        duration: F(26),
        ease: "glide",
      },
      F(744),
    );
    press(tl, token, 774);
    tl.to(cursor, { scale: 0.92, duration: F(6), ease: "lagon", transformOrigin: "0 0" }, F(774));
    tl.to(cursor, { scale: 1, duration: F(8), ease: "lagon" }, F(780));
    pulse.setAttribute("pathLength", "1");
    pulse.style.strokeDasharray = "0.07 2";
    tl.fromTo(
      pulse,
      { strokeDashoffset: 0.07, opacity: 1 },
      { strokeDashoffset: -1, duration: F(24), ease: "none" },
      F(780),
    );
    tl.set(pulse, { opacity: 0 }, F(805));
    g.set(pulse, { opacity: 0 });
    tl.to(wire1, { stroke: "rgb(243 241 237 / 60%)", duration: F(24), ease: "none" }, F(780));
    tl.fromTo(
      node,
      { boxShadow: "0 0 0 1px rgb(255 255 255 / 16%)" },
      {
        boxShadow: "0 0 0 1px rgb(255 255 255 / 60%)",
        duration: F(8),
        ease: "lagon",
        yoyo: true,
        repeat: 1,
      },
      F(800),
    );
    pulseDown.setAttribute("pathLength", "1");
    pulseDown.style.strokeDasharray = "0.5 2";
    g.set(pulseDown, { opacity: 0 });
    tl.set(pulseDown, { opacity: 1 }, F(804));
    tl.fromTo(
      pulseDown,
      { strokeDashoffset: 0.5 },
      { strokeDashoffset: -1, duration: F(12), ease: "none" },
      F(804),
    );
    tl.set(pulseDown, { opacity: 0 }, F(817));
    badgeOut.roll(tl, 1, 806);
    tl.set(json, { opacity: 1 }, F(816));
    wipe(json, 816);
    tl.to(cursor, { opacity: 0, duration: F(12), ease: "lagon" }, F(834));
    tl.fromTo(
      w4,
      { scale: 1 },
      { scale: 1.008, duration: F(30), ease: "none", transformOrigin: "960px 540px" },
      F(834),
    );

    // Push-through door 3 into the agent's terminal (B5).
    tl.to(w4, { scale: 3.2, duration: F(42), ease: "cam", transformOrigin: "378px 722px" }, F(864));
    tl.to(w4, { filter: "blur(6px)", duration: F(18), ease: "lagon" }, F(888));
    tl.to(w4, { opacity: 0, duration: F(9), ease: "none" }, F(888));
    return { w4 };
  }

  // -------------------------------------------- B5 · The agent asks, the owner approves (14.4–20.4 s)
  function sceneB5(overlay, cursor) {
    const g = window.gsap;
    const term = place(h("div.b30-term"), 160, 150, 1600, 512);
    const bar = h("div.b30-bar", h("span.b30-bar-title", "~"));
    term.append(bar);
    const body = h("div.b30-term-body.mono");
    term.append(body);
    overlay.append(term);

    const row = () => {
      const el = h("div.b30-term-line");
      body.append(el);
      return el;
    };
    // 1. The plain request, typed by the person at the agent.
    const r1 = row();
    const typed = h("span");
    const caret = blockCaret();
    r1.append(h("span.b30-muted", "> "), typed, caret);
    const request = t(COPY.request);
    const schedule = typingSchedule(request, fr ? 906 : 908, {
      perChar: 1,
      jitter: false,
      afterSpace: fr ? 1 : 2,
      afterComma: 4,
      endBy: 967,
    });
    typeInto(tl, typed, request, schedule);
    caretTrack(tl, caret, [
      [882, fr ? 906 : 908, "blink"],
      [fr ? 906 : 908, 984, "solid"],
    ]);
    row();
    // 3–5. The agent's tool call and the answer it gets.
    const r3 = row();
    r3.append(
      h("span.b30-tooldot"),
      h("span.b30-muted", "louez · "),
      h("span.b30-strong", "reservations_update_status"),
    );
    const r4 = row();
    r4.append(
      h("span.b30-muted", `  { "id": "…", "status": "confirmed", "allowOverbooking": true }`),
    );
    const r5 = row();
    const pause = h("span.b30-pause", h("i"), h("i"));
    r5.append(pause, h("span.b30-strong.b30-code600", "APPROVAL_REQUIRED"));
    row();
    const r7 = row();
    const done = h("svg.b30-done", {
      width: "24",
      height: "24",
      viewBox: "0 0 24 24",
      html: `<path d="M5 12.5l4.2 4.2L19 7" pathLength="1"/>`,
    });
    const confirmedWord = h("span", "confirmed");
    r7.append(done, h("span", " #R2612-5203  "), h("span.b30-muted", "pending → "), confirmedWord);
    // Where « confirmed » sits on screen once the terminal is at rest (B6 lifts it out).
    const word = rectIn(confirmedWord, root);
    g.set(term, { opacity: 0, transformOrigin: "800px 256px" });
    tl.fromTo(
      term,
      { opacity: 0, scale: 1.25 },
      { opacity: 1, scale: 1, duration: F(24), ease: "expo" },
      F(882),
    );
    for (const el of [r3, r4, r5, r7]) g.set(el, { opacity: 0 });
    tl.fromTo(
      r3,
      { opacity: 0, x: -8 },
      { opacity: 1, x: 0, duration: F(12), ease: "lagon" },
      F(978),
    );
    tl.fromTo(r4, { opacity: 0 }, { opacity: 1, duration: F(12), ease: "lagon" }, F(984));
    tl.set(r5, { opacity: 1 }, F(1008));
    tl.fromTo(
      pause.children,
      { scaleY: 0 },
      { scaleY: 1, duration: F(8), ease: "lagon", stagger: F(2) },
      F(1008),
    );
    tl.fromTo(r5.lastChild, { opacity: 0 }, { opacity: 1, duration: F(8), ease: "lagon" }, F(1008));

    // The approval page rises: the owner decides in Louez.
    tl.to(term, { scale: 0.96, opacity: 0.3, duration: F(24), ease: "lagon" }, F(1020));
    const a = COPY.approval;
    const check = h(
      "span.b30-check",
      h("svg", {
        width: "16",
        height: "16",
        viewBox: "0 0 16 16",
        html: `<path d="M3.5 8.4l2.9 2.9 6.1-6.3" pathLength="1"/>`,
      }),
    );
    const refuse = h("span.b30-btn.b30-btn--outline", t(a.refuse));
    const approve = h("span.b30-btn.b30-btn--ink", t(a.approve));
    const page = h(
      "div.b30-page",
      h("div.b30-page-addr.mono", "localhost:3000/handoffs/…"),
      h("div.b30-page-mark", wordmark(21)),
      h(
        "div.b30-page-card",
        h("h2.b30-page-title", t(a.title)),
        h(
          "p.b30-page-prov",
          t({ en: a.provenance.en(AGENT_NAME.en), fr: a.provenance.fr(AGENT_NAME.fr) }),
        ),
        h(
          "ul.b30-page-facts",
          t(a.facts).map((f) => h("li", f)),
        ),
        h("p.b30-page-trust", t(a.trust)),
        h("div.b30-page-alert", icon("triangle-alert", 16), h("span", t(a.alert))),
        h("div.b30-page-disclosure", icon("chevron-right", 14), h("span", t(a.details))),
        h("div.b30-page-disclosure", icon("chevron-right", 14), h("span", t(a.note))),
        h("label.b30-page-ack", check, h("span", t(a.acknowledge))),
        h("div.b30-page-actions", refuse, approve),
      ),
    );
    const panel = h("div.b30-panel", page);
    place(panel, 448, 40, 1024, 1300);
    overlay.append(panel);
    g.set(panel, { y: 1040 });
    tl.to(panel, { y: 0, duration: F(24), ease: "lagon" }, F(1020));
    g.set(approve, { opacity: 0.6 });

    // Read first, then use: the page scrolls, the cursor ticks the box and approves.
    tl.to(page, { y: -170, duration: F(24), ease: "lagon" }, F(1170));
    const ckRect = rectIn(check, root);
    const apRect = rectIn(approve, root);
    // Screen positions once the panel has risen (y 0) and the page scrolled 340 px (×2 zoom).
    const ck = { x: ckRect.cx, y: ckRect.cy - 1040 - 340 };
    const ap = { x: apRect.cx, y: apRect.cy - 1040 - 340 };
    tl.set(cursor, { x: 1500, y: 900, scale: 1 }, F(1170));
    tl.fromTo(cursor, { opacity: 0 }, { opacity: 1, duration: F(8), ease: "lagon" }, F(1170));
    tl.to(
      cursor,
      {
        motionPath: { path: arc({ x: 1500, y: 900 }, ck, 0.18), type: "cubic" },
        duration: F(30),
        ease: "glide",
      },
      F(1170),
    );
    tl.to(
      check,
      { backgroundColor: INK, borderColor: INK, duration: F(6), ease: "lagon" },
      F(1206),
    );
    const ckPath = check.querySelector("path");
    ckPath.style.strokeDasharray = "1";
    tl.fromTo(
      ckPath,
      { strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: F(12), ease: "lagon" },
      F(1206),
    );
    tl.to(approve, { opacity: 1, duration: F(8), ease: "lagon" }, F(1206));
    tl.to(
      cursor,
      { motionPath: { path: arc(ck, ap, 0.18), type: "cubic" }, duration: F(14), ease: "glide" },
      F(1208),
    );
    press(tl, approve, 1224);
    tl.to(cursor, { scale: 0.92, duration: F(6), ease: "lagon", transformOrigin: "0 0" }, F(1224));
    tl.to(cursor, { scale: 1, opacity: 0, duration: F(12), ease: "lagon" }, F(1230));

    // The page drops away; the agent's retry lands.
    tl.to(panel, { y: 1040, opacity: 0.6, duration: F(24), ease: "exit" }, F(1224));
    tl.to(term, { scale: 1, opacity: 1, duration: F(24), ease: "lagon" }, F(1224));
    tl.set(r7, { opacity: 1 }, F(1242));
    const donePath = done.querySelector("path");
    donePath.style.strokeDasharray = "1";
    tl.fromTo(
      donePath,
      { strokeDashoffset: 1 },
      { strokeDashoffset: 0, duration: F(8), ease: "lagon" },
      F(1242),
    );
    tl.fromTo(
      Array.from(r7.children).slice(1),
      { opacity: 0 },
      { opacity: 1, duration: F(8), ease: "lagon" },
      F(1242),
    );
    return { term, confirmedWord, word };
  }

  // ------------------------------------------------- B6 · Yours (20.4–26.4 s) and B7 · End card
  function sceneB6B7(overlay, b5) {
    const g = window.gsap;
    // « confirmed » lifts out of the line and becomes the badge; the badge rolls through the
    // 13 languages, then says so.
    const roll = COPY.roll[lang];
    const labels = roll.map(([, l]) => l).concat([t(COPY.languages)]);
    const badge = rollBadge(
      labels,
      labels.map((_, i) => (i < roll.length ? STATES.confirmed.dotDark : null)),
      {
        langs: roll.map(([code]) => code).concat([lang]),
        scale: 2.4,
      },
    );
    overlay.append(badge.el);
    g.set(badge.el, { left: 960 - badge.pillWidth(0) / 2, top: 540 - 26.5, opacity: 0 });
    const lift = h("span.b30-lift.mono", "confirmed");
    place(lift, b5.word.x, b5.word.y - (48 - b5.word.h) / 2);
    overlay.append(lift);
    g.set(lift, { opacity: 0 });
    tl.set(lift, { opacity: 1 }, F(1254));
    tl.set(b5.confirmedWord, { opacity: 0 }, F(1254));
    tl.to(
      lift,
      { left: 960 - b5.word.w / 2, top: 540 - 22, opacity: 0, duration: F(24), ease: "glide" },
      F(1254),
    );
    tl.to(badge.el, { opacity: 1, duration: F(12), ease: "lagon" }, F(1266));
    tl.to(b5.term, { opacity: 0, filter: "blur(8px)", duration: F(24), ease: "exit" }, F(1254));

    const ruler = h(
      "div.b30-ruler",
      labels.slice(0, 13).map(() => h("i")),
    );
    place(ruler, 960 - 121, 540 + 26.5 + 28, 242, 14);
    overlay.append(ruler);
    g.set(ruler, { opacity: 0 });
    tl.to(ruler, { opacity: 1, duration: F(6), ease: "lagon" }, F(1272));
    g.set(ruler.children[0], { opacity: 1 });
    const changes = [1283, 1288, 1292, 1295, 1298, 1301, 1304, 1307, 1310, 1313, 1317, 1321, 1326];
    changes.forEach((f, i) => {
      badge.roll(tl, i + 1, f, { recenter: 960 });
      if (i < 12) tl.to(ruler.children[i + 1], { opacity: 1, duration: F(2), ease: "none" }, F(f));
    });
    tl.to(ruler, { opacity: 0, duration: F(12), ease: "exit" }, F(1332));

    // Split: AGPL-3.0 slides out from behind; the pair re-centres.
    const agpl = h("div.b30-agpl.mono", h("span.b30-agpl-label", "AGPL-3.0"));
    overlay.insertBefore(agpl, badge.el);
    const langW = badge.pillWidth(labels.length - 1);
    const agplW = 170;
    const pairW = langW + 16 + agplW;
    const left0 = 960 - pairW / 2;
    g.set(agpl, { left: 960 - agplW / 2, top: 540 - 26.5, opacity: 0 });
    tl.set(agpl, { opacity: 1 }, F(1326));
    tl.to(agpl, { left: left0 + langW + 16, duration: F(18), ease: "glide" }, F(1326));
    tl.to(badge.el, { left: left0, duration: F(18), ease: "glide" }, F(1326));

    // « 13 languages » leaves; AGPL-3.0 becomes the command pill again (the bookend).
    tl.to(badge.el, { opacity: 0, y: -8, duration: F(12), ease: "exit" }, F(1398));
    const cmd = commandPill();
    overlay.append(cmd.el);
    g.set(cmd.el, { opacity: 0 });
    tl.to(agpl.firstChild, { yPercent: -60, opacity: 0, duration: F(9), ease: "exit" }, F(1398));
    tl.to(
      agpl,
      {
        left: 960 - 1013 / 2,
        top: 700 - 44,
        width: 1013,
        height: 88,
        borderRadius: 44,
        y: 0,
        duration: F(30),
        ease: "glide",
      },
      F(1398),
    );
    tl.set(cmd.el, { opacity: 1 }, F(1407));
    tl.fromTo(
      cmd.text,
      { yPercent: 60, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: F(12), ease: "odo" },
      F(1407),
    );
    tl.set(agpl, { opacity: 0 }, F(1428));

    // The promise, word by word, over the command.
    const promise = h(
      "div.b30-promise",
      t(COPY.promise).map((lineText) =>
        h(
          "div.b30-promise-line",
          lineText.split(" ").map((w) => [h("span.wi", w), " "]),
        ),
      ),
    );
    overlay.append(promise);
    const words = Array.from(promise.querySelectorAll(".wi"));
    tl.fromTo(
      words,
      { y: "0.35em", opacity: 0, filter: "blur(8px)" },
      { y: 0, opacity: 1, filter: "blur(0px)", duration: F(24), ease: "expo", stagger: F(4) },
      F(1416),
    );
    tl.fromTo(
      [promise, cmd.el],
      { scale: 1 },
      {
        scale: 1.006,
        duration: F(late(1584) - 1460),
        ease: "none",
        transformOrigin: "960px 560px",
      },
      F(1460),
    );

    // B7 · End card: the promise goes, the pill trims down to the repository, the lockup.
    const e = (f) => F(late(f));
    tl.to(
      words,
      { y: "-0.2em", opacity: 0, filter: "blur(6px)", duration: F(18), ease: "exit" },
      e(1584),
    );
    tl.to(cmd.trim, { opacity: 0, duration: F(10), ease: "exit" }, e(1590));
    tl.to(cmd.trim, { width: 0, duration: F(24), ease: "glide" }, e(1590));
    tl.to(
      cmd.el,
      {
        left: 960 - 248,
        top: 640 - 36,
        width: 496,
        height: 72,
        fontSize: 30,
        duration: F(24),
        ease: "glide",
      },
      e(1590),
    );
    tl.to(cmd.host, { color: MUTED, duration: F(24), ease: "glide" }, e(1590));
    const mark = symbol(96);
    const word = wordmark(68.6);
    const lock = h("div.b30-lockup", mark, word);
    overlay.append(lock);
    g.set(lock, { left: 960 - 375 / 2, top: 470 - 48 });
    tl.fromTo(
      mark,
      { opacity: 0, scale: 1.04 },
      { opacity: 1, scale: 1, duration: F(24), ease: "expo", transformOrigin: "50% 50%" },
      e(1602),
    );
    tl.fromTo(
      word,
      { clipPath: "inset(0 100% 0 0)" },
      { clipPath: "inset(0 0% 0 0)", duration: F(18), ease: "expo" },
      e(1608),
    );
    g.set(word, { clipPath: "inset(0 100% 0 0)" });
    g.set(mark, { opacity: 0 });
    tl.fromTo(
      [lock, cmd.el],
      { scale: 1 },
      {
        scale: 1.0075,
        duration: F(1770 - late(1620)),
        ease: "none",
        transformOrigin: "960px 560px",
      },
      e(1620),
    );
  }

  /** The command pill of frame 0 and of the bookend, its parts trimmable for the end card. */
  function commandPill() {
    const parts = {
      dollar: h("span.b30-trim", h("span.b30-muted", "$ ")),
      clone: h("span.b30-trim", "git clone "),
      scheme: h("span.b30-trim", "https://"),
      host: h("span", "github.com/"),
      repo: h("span", "Synapsr/Louez"),
      git: h("span.b30-trim", ".git"),
    };
    const text = h("span.b30-cmd-text", Object.values(parts));
    const el = h("div.b30-cmd.mono", text);
    place(el, 960 - 1013 / 2, 700 - 44, 1013, 88);
    return {
      el,
      text,
      trim: [parts.dollar, parts.clone, parts.scheme, parts.git],
      host: parts.host,
    };
  }

  /**
   * A status badge drawn at `scale` (CSS 22 px pill, 12 px words, 6 px dot) whose label rolls
   * like a counter. `roll(tl, i, f)` turns to label i at frame f (out −40 %, in from +40 %).
   */
  function rollBadge(labels, dots, { langs = [], scale = 2.4 } = {}) {
    const dot = h("span.ui-badge-dot", { style: { background: dots[0] } });
    const items = labels.map((text, i) =>
      h(
        "span.b30-roll-item",
        { lang: langs[i] || null, class: /^(zh|ja|ko)$/.test(langs[i] || "") ? "cjk" : "" },
        text,
      ),
    );
    const slot = h("span.b30-roll-slot", items);
    const pill = h("span.ui-badge.b30-roll", dot, slot);
    const inner = h("div", { style: { zoom: String(scale), display: "flex" } }, pill);
    const el = h("div.b30-badge", inner);
    // Each label's text width (CSS px), measured off screen, so the pill glides with the words.
    document.body.append(el);
    const textWidths = items.map((item) => {
      items.forEach((it) => (it.style.display = it === item ? "inline-block" : "none"));
      return item.getBoundingClientRect().width / scale;
    });
    el.remove();
    items.forEach((it, i) => {
      it.style.display = "inline-block";
      it.classList.add("is-stacked");
      if (i > 0) window.gsap.set(it, { yPercent: 100, opacity: 0 });
    });
    window.gsap.set(slot, { width: textWidths[0] });
    // The pill's full width for label i, in screen px: padding 8 + dot 6 + gap 6 + text + padding 8.
    const pillWidth = (i) => (dots[i] ? 28 + textWidths[i] : 16 + textWidths[i]) * scale;
    let current = 0;
    return {
      el,
      pillWidth,
      roll(timeline, i, f, { recenter } = {}) {
        timeline.to(
          items[current],
          { yPercent: -40, opacity: 0, duration: F(3), ease: "odo" },
          F(f),
        );
        timeline.fromTo(
          items[i],
          { yPercent: 40, opacity: 0 },
          { yPercent: 0, opacity: 1, duration: F(4), ease: "odo" },
          F(f),
        );
        timeline.to(slot, { width: textWidths[i], duration: F(4), ease: "lagon" }, F(f));
        if (dots[i] && dots[i] !== dots[current])
          timeline.to(dot, { backgroundColor: dots[i], duration: F(6), ease: "lagon" }, F(f));
        if (!dots[i] && dots[current])
          timeline.to(
            dot,
            { width: 0, marginRight: -6, opacity: 0, duration: F(6), ease: "lagon" },
            F(f),
          );
        if (recenter != null)
          timeline.to(
            el,
            { left: recenter - pillWidth(i) / 2, duration: F(4), ease: "lagon" },
            F(f),
          );
        current = i;
      },
    };
  }
}
