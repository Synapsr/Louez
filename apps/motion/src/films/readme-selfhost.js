// README loop R2 « Self-host terminal » (from the B30 film): 1600 × 900, 30 fps, 9.6 s, silent,
// seamless. The README's three commands run, the bundled stack comes up, the :3000 port becomes
// the address and a still Terre cuite iris opens on the first screen of a self-hosted instance
// (the sign-up page, dark), which then dissolves back to frame 0.
// Frames here are the loop's own 30 fps frames.
import { fromHTML, h } from "../lib/dom.js";
import { typingSchedule } from "../lib/motion.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { skySurface } from "../ui/sky.js";
import { lockup } from "../ui/brand.js";
import eyeIcon from "lucide-static/icons/eye.svg";
import { COPY } from "./b30-copy.js";

// ------------------------------------------------- helpers (the shared ones are exported for R3)

export const FPS = 30;
export const INK = "#f3f1ed";

/**
 * Seconds of frame `f`, half a frame early: whatever the rounding of a frame's time, a `set`
 * placed here shows on frame f and never on frame f − 1.
 */
export const at = (f) => (f - 0.5) / FPS;
/** Seconds of `n` frames. */
export const dur = (n) => n / FPS;

/** Places `el` absolutely at x, y with an optional size (px). */
export const place = (el, x, y, w, hgt) => {
  Object.assign(el.style, { position: "absolute", left: `${x}px`, top: `${y}px` });
  if (w != null) el.style.width = `${w}px`;
  if (hgt != null) el.style.height = `${hgt}px`;
  return el;
};

/** A rect of `el` relative to `root`, in the root's pixels (before any film transform). */
export const rectIn = (el, root) => {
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

/** Typing frames of `text` from `start` (30 fps): `perChar` frames a character, more after a space. */
const typeFrames = (text, start, { perChar = 1, afterSpace = 2, afterComma = 0, endBy } = {}) =>
  typingSchedule(text, start, { perChar, afterSpace, afterComma, jitter: false, endBy });

/** Puts `text` in `el`, one hidden span per character, each shown from its frame. */
export function typeAt(tl, el, text, frames) {
  const chars = Array.from(text).map((c) => h("span.ch", { style: { display: "none" } }, c));
  el.append(...chars);
  chars.forEach((span, i) => tl.set(span, { display: "inline" }, at(frames[i])));
  return chars;
}

/**
 * A caret's life as [from, to, mode] segments (frames): "solid", or "blink" (9 frames on, 9 off,
 * on at every beat of 18 frames). Off outside the segments. Frame 0 is set by the caller.
 */
export function caretLife(tl, caret, segments) {
  for (const [from, to, mode] of segments) {
    if (mode === "solid") tl.set(caret, { opacity: 1 }, at(from));
    else
      for (let f = from; f < to; f++)
        if (f === from || f % 9 === 0) tl.set(caret, { opacity: f % 18 < 9 ? 1 : 0 }, at(f));
    tl.set(caret, { opacity: 0 }, at(to));
  }
}

/** A key or button press: down to 0.98 in 3 frames, back with a 0.6 % overshoot. */
export function pressAt(tl, el, f, { depth = 0.98 } = {}) {
  tl.to(el, { scale: depth, duration: dur(3), ease: "lagon" }, at(f));
  tl.to(el, { scale: 1.006, duration: dur(3.5), ease: "lagon" }, at(f + 3));
  tl.to(el, { scale: 1, duration: dur(2.5), ease: "sine.inOut" }, at(f + 6.5));
}

/** Draws an SVG stroke from nothing over `n` frames. */
function drawAt(tl, el, f, n, { ease = "glide" } = {}) {
  el.setAttribute("pathLength", "1");
  el.style.strokeDasharray = "1";
  el.style.strokeDashoffset = "1";
  tl.fromTo(
    el,
    { strokeDashoffset: 1 },
    { strokeDashoffset: 0, duration: dur(n), ease, immediateRender: false },
    at(f),
  );
}

/** Fades `el` in (opacity, optional rise) over `n` frames from frame `f`; hidden before. */
export function fadeInAt(tl, el, f, n, { y = 0, x = 0, ease = "lagon" } = {}) {
  window.gsap.set(el, { opacity: 0 });
  tl.fromTo(
    el,
    { opacity: 0, y, x },
    { opacity: 1, y: 0, x: 0, duration: dur(n), ease, immediateRender: false },
    at(f),
  );
}

/** A Lucide glyph (ISC, the app's UI icon set) from its SVG source, `size` px. */
function lucide(markup, size = 16) {
  const el = fromHTML(markup.replace(/<!--.*?-->/s, ""));
  el.setAttribute("width", size);
  el.setAttribute("height", size);
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("class", "icon");
  return el;
}

/** The terminal's block cursor. */
export const blockCaret = () => h("span.rl-caret");

/** A terminal window: night sheet, a centred title in the bar, a mono body. */
export function terminalWindow({ x, y, width, height, title = "~" }) {
  const titleEl = h("span.rl-term-title", title);
  const bar = h("div.rl-term-bar", titleEl);
  const body = h("div.rl-term-body.mono");
  const el = place(h("div.rl-term", bar, body), x, y, width, height);
  const line = (...children) => {
    const row = h("div.rl-term-line", ...children);
    body.append(row);
    return row;
  };
  return { el, bar, body, titleEl, line };
}

/** A neutral arrow pointer, 28 px tall, its tip at the element's origin. */
export const pointer = () =>
  h("div.rl-pointer", {
    html: `<svg width="22" height="28" viewBox="0 0 22 28" fill="none"><path d="M1.5 1.5v21.2l5.6-5.4 3.9 9.2 3.6-1.5-3.8-9h7.7L1.5 1.5Z" fill="${INK}" stroke="#0f0e0d" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  });

/** Cubic path points of a quadratic arc from a to b bowing `bow` of the chord off-axis. */
export const arc = (a, b, bow = 0.18) => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = { x: mx - dy * bow, y: my + dx * bow };
  const c1 = { x: a.x + (2 / 3) * (c.x - a.x), y: a.y + (2 / 3) * (c.y - a.y) };
  const c2 = { x: b.x + (2 / 3) * (c.x - b.x), y: b.y + (2 / 3) * (c.y - b.y) };
  return [a, c1, c2, b];
};

// ------------------------------------------------------------------------------------ copy

/** The sign-up door of a self-hosted (standalone) instance: the password step in sign-up mode
 * (login-password-step.tsx), words from apps/web/messages/{en,fr}.json (auth.*). */
const SIGNUP = {
  title: { en: "Create your rental store", fr: "Créez votre boutique de location" },
  description: {
    en: "Bookings, payments and contracts in one place. Start with your email.",
    fr: "Réservations, paiements et contrats au même endroit. Commencez avec votre e-mail.",
  },
  name: { en: "Name", fr: "Nom" },
  namePlaceholder: { en: "Your name", fr: "Votre nom" },
  email: { en: "Email", fr: "Email" },
  emailPlaceholder: { en: "you@example.com", fr: "vous@exemple.com" },
  password: { en: "Password", fr: "Mot de passe" },
  // auth.passwordRules.minLength with MIN_PASSWORD_LENGTH (packages/auth/src/password-policy.ts).
  rule: { en: "At least 8 characters", fr: "Au moins 8 caractères" },
  submit: { en: "Create an account", fr: "Créer un compte" },
};

// ------------------------------------------------------------------------------------- film

const COMMAND = "git clone https://github.com/Synapsr/Louez.git";
const ROW_Y = [500, 568, 636, 704];
const NOTE_Y = 776;
/** The sign-up page is laid out at a 1024 × 576 CSS viewport (the app's lg layout), × 1.5625. */
const PAGE_ZOOM = 1600 / 1024;

export function readmeSelfhost(root) {
  const film = createFilm(root, { night: true, lang: currentLang("en") });
  const { tl } = film;
  const t = (copy) => film.t(copy);
  const g = window.gsap;
  root.classList.add("rl");

  film.whenReady(() => {
    // Back to front: the frame-0 window (also the last frames), the live terminal world, the
    // sign-up page, then the address pill and the iris ring.
    const poster = film.layer("rl-poster");
    const world = film.layer("rl-world");
    const signup = film.layer("rl-signup-layer");
    const overlay = film.layer("rl-overlay");

    // Frame 0 and the last frames: the window with one prompt and a solid cursor.
    const W = { x: 100, y: 60, width: 1400, height: 360 };
    const still = terminalWindow(W);
    still.line(h("span.rl-muted", "~ $ "), h("span"), h("span.rl-caret.is-on"));
    poster.append(still.el);

    const term = terminalWindow(W);
    world.append(term.el);
    buildTerminal(term);
    const chip = buildStack();
    buildSignup();
    lightAndReturn(chip);

    // Who is on screen: the still at both ends, the live world in between, the page after the iris.
    g.set(poster, { opacity: 1 });
    g.set(world, { opacity: 0 });
    g.set(signup, { opacity: 0 });
    tl.set(poster, { opacity: 0 }, at(15));
    tl.set(world, { opacity: 1 }, at(15));
    tl.set(world, { opacity: 0 }, at(232));
    tl.set(poster, { opacity: 1 }, at(232));
    film.finish();

    // -------------------------------------------------------------- the three commands (f15–f132)
    function buildTerminal(w) {
      const muted = (text) => h("span.rl-muted", text);
      const typed1 = h("span");
      const caret1 = blockCaret();
      w.line(muted("~ $ "), typed1, caret1);
      const l2 = w.line(muted("Cloning into 'Louez'..."));
      const typed3 = h("span");
      const caret3 = blockCaret();
      const l3 = w.line(muted("~ $ "), typed3, caret3);
      const typed4 = h("span");
      const caret4 = blockCaret();
      const l4 = w.line(muted("~/Louez $ "), typed4, caret4);
      const caret5 = blockCaret();
      const l5 = w.line(muted("~/Louez $ "), caret5);
      for (const el of [l2, l3, l4, l5]) g.set(el, { opacity: 0 });

      typeAt(tl, typed1, COMMAND, typeFrames(COMMAND, 15, { endBy: 65 }));
      fadeInAt(tl, l2, 72, 4, { y: 6 });
      tl.set(l3, { opacity: 1 }, at(84));
      typeAt(tl, typed3, "cd Louez", typeFrames("cd Louez", 87, { endBy: 97 }));
      tl.set(l4, { opacity: 1 }, at(102));
      tl.set(w.titleEl, { textContent: "~/Louez" }, at(102));
      typeAt(
        tl,
        typed4,
        "docker compose up -d",
        typeFrames("docker compose up -d", 105, { endBy: 131 }),
      );
      tl.set(l5, { opacity: 1 }, at(174));

      for (const c of [caret1, caret3, caret4, caret5]) g.set(c, { opacity: 0 });
      g.set(caret1, { opacity: 1 });
      caretLife(tl, caret1, [[15, 72, "solid"]]);
      caretLife(tl, caret3, [[84, 102, "solid"]]);
      caretLife(tl, caret4, [[102, 138, "solid"]]);
      caretLife(tl, caret5, [[174, 232, "blink"]]);
    }

    // ------------------------------------------------------- the stack comes up (f132–f174)
    function buildStack() {
      // The tree hangs from the `d` of `docker` (line 4: ten characters of prompt, mono 34 px).
      const ax = 140 + 10.5 * 0.6 * 34;
      const svg = h("svg.rl-tree", { width: "1600", height: "900", viewBox: "0 0 1600 900" });
      const dot = h("circle", { cx: String(ax), cy: "420", r: "3", fill: INK });
      const stem = h("path", { d: `M${ax} 420V${ROW_Y[3]}`, class: "rl-hair" });
      const branches = ROW_Y.map((y) =>
        h("path", { d: `M${ax} ${y}H${ax + 30}`, class: "rl-hair" }),
      );
      // depends_on: the app waits for the three services, so the bracket points at its row.
      const bx = 1532;
      const bracket = h("path", {
        d: `M${bx - 8} ${ROW_Y[0]}H${bx}V${ROW_Y[2]}H${bx - 8}M${bx} ${ROW_Y[1]}H${bx + 8}C${bx + 32} ${ROW_Y[1]} ${bx + 32} ${ROW_Y[3]} ${bx + 8} ${ROW_Y[3]}H${bx - 18}M${bx - 12} ${ROW_Y[3] - 6}L${bx - 18} ${ROW_Y[3]}L${bx - 12} ${ROW_Y[3] + 6}`,
        class: "rl-hair",
      });
      svg.append(dot, stem, ...branches, bracket);
      world.append(svg);

      const names = ["louez-db-1", "louez-minio-1", "louez-background-removal-1", "louez-louez-1"];
      const roles = t(COPY.roles);
      const rises = [138, 141, 144, 147];
      const ticks = [153, 157, 161, 171];
      const glyphX = ax + 44;
      const nameX = glyphX + 42;
      const roleX = nameX + 26 * 0.6 * 30 + 28;
      let chip = null;
      names.forEach((name, i) => {
        const y = ROW_Y[i];
        const glyph = h("svg.rl-status", {
          width: "28",
          height: "28",
          viewBox: "0 0 28 28",
          html: `<circle cx="14" cy="14" r="11" class="ring"/><circle cx="14" cy="14" r="11" class="arc" pathLength="1"/><path d="M9 14.5l3.4 3.4L19.2 11" class="tick" pathLength="1"/>`,
        });
        place(glyph, glyphX - 14, y - 14);
        const nameEl = place(h("div.rl-row-name.mono", name), nameX, y - 22);
        const role = place(h("div.rl-row-role", roles[i]), roleX, y - 22);
        if (i === 3) {
          chip = h("span.rl-chip.mono", ":3000");
          role.append(chip);
        }
        const state = place(h("div.rl-row-state.mono", "healthy"), 1300, y - 22, 200);
        const row = h("div.rl-row", glyph, nameEl, role, state);
        world.append(row);

        fadeInAt(tl, row, rises[i], 10, { y: 8 });
        const arcEl = glyph.querySelector(".arc");
        const tick = glyph.querySelector(".tick");
        arcEl.style.strokeDasharray = "0.25 1";
        tl.fromTo(
          arcEl,
          { rotation: 0 },
          {
            rotation: (360 * (ticks[i] - rises[i])) / 12,
            duration: dur(ticks[i] - rises[i]),
            ease: "none",
            svgOrigin: "14 14",
            immediateRender: false,
          },
          at(rises[i]),
        );
        tl.to(arcEl, { strokeDasharray: "1 1", duration: dur(3), ease: "lagon" }, at(ticks[i]));
        tick.style.strokeDasharray = "1";
        tick.style.strokeDashoffset = "1";
        tl.fromTo(
          tick,
          { strokeDashoffset: 1 },
          { strokeDashoffset: 0, duration: dur(10), ease: "lagon", immediateRender: false },
          at(ticks[i] + 1),
        );
        fadeInAt(tl, state, ticks[i], 3);
      });
      fadeInAt(tl, dot, 132, 3);
      drawAt(tl, stem, 135, 12);
      branches.forEach((b, i) => drawAt(tl, b, rises[i], 6, { ease: "lagon" }));
      drawAt(tl, bracket, 164, 6);
      tl.to(
        chip,
        {
          color: INK,
          boxShadow: "0 0 0 1px rgb(255 255 255 / 40%)",
          duration: dur(10),
          ease: "lagon",
        },
        at(171),
      );

      const noteTick = h("svg", {
        width: "24",
        height: "24",
        viewBox: "0 0 24 24",
        html: `<path d="M5 12.5l4.2 4.2L19 7" class="tick" pathLength="1"/>`,
      });
      const note = place(
        h("div.rl-note", noteTick, h("span", t(COPY.noSecrets))),
        glyphX - 12,
        NOTE_Y - 22,
      );
      world.append(note);
      fadeInAt(tl, note, 171, 10, { y: 6 });
      const tickPath = noteTick.querySelector(".tick");
      tickPath.style.strokeDasharray = "1";
      tickPath.style.strokeDashoffset = "1";
      tl.fromTo(
        tickPath,
        { strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: dur(10), ease: "lagon", immediateRender: false },
        at(172),
      );
      return chip;
    }

    // ------------------------------------------------------------------- the sign-up page
    function buildSignup() {
      const field = (label, placeholder, extra) =>
        h(
          "div.rl-field",
          h("div.rl-field-label", label),
          h("div.rl-input", h("span.rl-placeholder", placeholder), extra),
        );
      const eye = h("span.rl-eye", lucide(eyeIcon, 18));
      const column = h(
        "div.rl-signup-col",
        h("div.rl-signup-lockup", lockup(1)),
        h(
          "div.rl-signup-block",
          h("div.rl-signup-head", h("h1", t(SIGNUP.title)), h("p", t(SIGNUP.description))),
          h(
            "div.rl-signup-form",
            h(
              "div.rl-signup-fields",
              field(t(SIGNUP.name), t(SIGNUP.namePlaceholder)),
              field(t(SIGNUP.email), t(SIGNUP.emailPlaceholder)),
              h(
                "div.rl-field",
                h("div.rl-field-label", t(SIGNUP.password)),
                h("div.rl-input.rl-input--password", h("span.rl-placeholder", "••••••••"), eye),
                h("div.rl-rule", h("span.rl-rule-dot"), h("span", t(SIGNUP.rule))),
              ),
            ),
            h("div.rl-submit", t(SIGNUP.submit)),
          ),
        ),
      );
      const skySlot = h("div.rl-signup-skyslot");
      const sheet = h("div.rl-signup", column, skySlot);
      signup.append(sheet);

      // The right half: the still sky (its grain at film scale), 16 px CSS corners.
      const r = rectIn(skySlot, root);
      const sky = skySurface("terreCuite", { live: false, radius: 16 * PAGE_ZOOM });
      place(sky.el, r.x, r.y, r.w, r.h);
      signup.append(sky.el);
    }

    // ---------------------------------- :3000 → the address, the light, and back to frame 0
    function lightAndReturn(chipEl) {
      // The chip becomes the address pill (its rect at rest: the world is not moved before f201).
      const from = rectIn(chipEl, root);
      const slide = h("span.rl-addr-host", h("span", "localhost"));
      const caret = h("span.rl-fieldcaret");
      const addr = h("div.rl-addr.mono", slide, caret, h("span", ":3000"));
      overlay.append(addr);
      g.set(addr, {
        left: from.x,
        top: from.y,
        width: from.w,
        height: from.h,
        opacity: 0,
        transformOrigin: "50% 50%",
      });
      g.set(slide, { maxWidth: 0 });
      g.set(caret, { opacity: 0 });
      tl.set(chipEl, { opacity: 0 }, at(201));
      tl.set(addr, { opacity: 1 }, at(201));
      tl.to(
        addr,
        {
          left: 360,
          top: 406,
          width: 880,
          height: 88,
          borderRadius: 44,
          paddingLeft: 40,
          fontSize: 32,
          boxShadow: "0 0 0 1px rgb(255 255 255 / 16%)",
          duration: dur(12),
          ease: "glide",
        },
        at(201),
      );
      tl.to(slide, { maxWidth: 220, duration: dur(8), ease: "glide" }, at(205));
      caretLife(tl, caret, [[205, 222, "solid"]]);
      pressAt(tl, addr, 216);
      tl.to(addr, { opacity: 0, y: -12, duration: dur(8), ease: "exit" }, at(218));

      // The terminal defocuses behind the address.
      g.set(world, { filter: "blur(0px)", scale: 1, transformOrigin: "800px 450px" });
      tl.to(
        world,
        { filter: "blur(10px)", opacity: 0.18, scale: 1.03, duration: dur(18), ease: "lagon" },
        at(201),
      );

      // Enter: a still Terre cuite iris opens the instance's first screen.
      const ring = h("svg.layer.rl-ring", {
        width: "1600",
        height: "900",
        viewBox: "0 0 1600 900",
        html: `<circle cx="800" cy="450" r="46"/>`,
      });
      overlay.insertBefore(ring, addr);
      const circle = ring.querySelector("circle");
      g.set(ring, { opacity: 0 });
      g.set(signup, { clipPath: "circle(0px at 800px 450px)" });
      tl.set(signup, { opacity: 1 }, at(216));
      tl.fromTo(
        signup,
        { clipPath: "circle(44px at 800px 450px)" },
        {
          clipPath: "circle(920px at 800px 450px)",
          duration: dur(15),
          ease: "hero",
          immediateRender: false,
        },
        at(216),
      );
      tl.set(ring, { opacity: 1 }, at(216));
      tl.fromTo(
        circle,
        { attr: { r: 46 }, opacity: 0.5 },
        { attr: { r: 957 }, duration: dur(15), ease: "hero", immediateRender: false },
        at(216),
      );
      tl.to(circle, { opacity: 0, duration: dur(6), ease: "lagon" }, at(225));
      tl.set(ring, { opacity: 0 }, at(232));

      // Hold on the page, then dissolve back to the frame-0 window (under it since f232).
      g.set(signup, { filter: "blur(0px)" });
      tl.to(signup, { opacity: 0, filter: "blur(6px)", duration: dur(15), ease: "glide" }, at(264));
    }
  });
}
