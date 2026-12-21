// A30 « Le loueur » — the owner's film (30 s, 1920 × 1080, 60 fps, French first).
// Sunday, 22:14: the ski shop is closed, its store is not. One booking travels the whole
// product: booked alone at night, accepted in one click, paid, signed and secured before the
// day, handed over, checked back in with photos. Each time the owner acts, the booking's sky
// changes (Ambre → Jade → Bleu → Lagon); the last time, it opens into the film's one light.
// Times are frames at 60 fps (F() turns them into seconds).
import { h } from "../lib/dom.js";
import { F, press } from "../lib/motion.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { skySurface } from "../ui/sky.js";
import { counterCard, fold, unfold } from "../ui/counter.js";
import {
  phoneScreen,
  addressCapsule,
  closedPill,
  storeHome,
  storeProduct,
} from "../ui/storefront.js";
import { inspectionPage } from "../ui/inspection.js";
import { symbol, wordmark } from "../ui/brand.js";
import { icon } from "../ui/icons.js";
import { a30Copy } from "./a30-copy.js";

const INK = "#100e0b";

const place = (el, x, y, w, hgt) => {
  Object.assign(el.style, { position: "absolute", left: `${x}px`, top: `${y}px` });
  if (w != null) el.style.width = `${w}px`;
  if (hgt != null) el.style.height = `${hgt}px`;
  return el;
};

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

/** Cubic points of a quadratic arc a → b through control c (or bowing 18 % of the chord). */
const arc = (a, b, c) => {
  const ctrl = c ?? {
    x: (a.x + b.x) / 2 - (b.y - a.y) * 0.18,
    y: (a.y + b.y) / 2 + (b.x - a.x) * 0.18,
  };
  return [
    a,
    { x: a.x + (2 / 3) * (ctrl.x - a.x), y: a.y + (2 / 3) * (ctrl.y - a.y) },
    { x: b.x + (2 / 3) * (ctrl.x - b.x), y: b.y + (2 / 3) * (ctrl.y - b.y) },
    b,
  ];
};

/** The light pointer: ink arrow with a white outline, its tip at the origin. */
const pointer = () =>
  h("div.a30-pointer", {
    html: `<svg width="22" height="28" viewBox="0 0 22 28" fill="none"><path d="M1.5 1.5v21.2l5.6-5.4 3.9 9.2 3.6-1.5-3.8-9h7.7L1.5 1.5Z" fill="${INK}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  });

/** Splits a line into word spans for the promise reveals. */
const wordsOf = (line) =>
  line.split(" ").flatMap((w, i, all) => [h("span.wi", w), i < all.length - 1 ? " " : null]);

export function a30(root) {
  const film = createFilm(root, { lang: currentLang("fr") });
  const { tl, lang } = film;
  const c = a30Copy(lang);
  root.classList.add("a30");

  // The one live sky (A6), timed by its own clip; mounted now, before HyperFrames starts.
  const skyLayer = film.layer("a30-sky");
  const skyWin = h("div.layer");
  const skyScale = h("div.layer");
  const skyDrift = h("div.layer");
  const sky = skySurface("lagon", { live: true, workMax: 1920 });
  Object.assign(sky.el.style, { inset: "0" });
  skyDrift.append(sky.el);
  skyScale.append(skyDrift);
  skyWin.append(skyScale);
  const veil = h("div.layer.a30-veil");
  const promise = h(
    "div.a30-promise",
    c.promise.map((line) => h("div.a30-promise-line", wordsOf(line))),
  );
  skyLayer.append(skyWin, veil, promise);
  window.gsap.set(skyLayer, { opacity: 0 });
  sky.mount(film.timing(F(1146), F(1446)));

  film.whenReady(() => {
    const phoneWorld = film.layer("a30-phone-world");
    const dot = h("div.a30-dot");
    const desk = film.layer("a30-desk");
    const owner = film.layer("a30-owner");
    root.append(skyLayer);
    const stone = film.layer("a30-stone");
    const end = film.layer("a30-end");
    const cursor = pointer();
    film.layer("a30-top", dot, cursor);

    sceneA1A2(phoneWorld, dot);
    const a3 = sceneA3(desk, dot, cursor);
    sceneA4(desk, cursor, a3);
    sceneA5(owner, desk, cursor, a3);
    sceneA6(desk, a3);
    sceneA7(stone, end);
    film.finish();
  });

  // ------------------------------------------- A1 · Dimanche, 22 h 14 and A2 · La boutique (0–7.2 s)
  function sceneA1A2(world, dot) {
    const g = window.gsap;
    // The phone moves as one: its shadow, its white screen (the whole frame at first) and content.
    const move = h("div.layer");
    world.append(move);
    const shadow = place(h("div.a30-phone-shadow"), 570, 24, 780, 1688);
    const white = place(h("div.a30-white"), 0, 0, 1920, 1712);
    const phone = phoneScreen();
    const screen = place(h("div.a30-screen"), 570, 24, 780, 1688);
    const inner = h("div", { style: { zoom: "2" } }, phone.el);
    screen.append(inner);
    move.append(shadow, white, screen);

    // Inside the phone: the home page and, behind it, the product page.
    const home = storeHome(c.store);
    const product = storeProduct(c.store);
    const capsule = addressCapsule(c.store.address);
    phone.viewport.append(home.el, product.el, product.bar, capsule);

    // The hook, on the white screen seen too close to tell.
    const hook = h("div.a30-statement", c.hook);
    world.append(hook);
    // The closed pill travels from the centre (×2.5) to its place in the hero (×2).
    const pill = h(
      "div.a30-pill-travel",
      h("div", { style: { zoom: "2.5" } }, closedPill(c.store.closed)),
    );
    world.append(pill);

    // Measure the layout at rest (phone at top 24, nothing moved yet).
    const heroPill = rectIn(home.pill, root);
    const pillRect = rectIn(pill, root);
    const bookRect = rectIn(product.book, root);
    const bookingTop = rectIn(product.card, root).y;

    // A1: the hook, then the shop's own sign.
    g.set(pill, { left: 960 - pillRect.w / 2, top: 540 - pillRect.h / 2, opacity: 0 });
    tl.fromTo(
      world,
      { scale: 1 },
      { scale: 1.01, duration: F(61), ease: "none", transformOrigin: "960px 540px" },
      0,
    );
    tl.to(hook, { y: -24, opacity: 0, filter: "blur(6px)", duration: F(18), ease: "exit" }, F(61));
    tl.fromTo(
      pill,
      { y: 20, opacity: 0 },
      { y: 0, opacity: 1, duration: F(19), ease: "lagon", immediateRender: false },
      F(78),
    );
    // The white floor was the customer's phone all along: it contracts to the screen.
    g.set(white, { clipPath: "inset(0px 0px 0px 0px round 0px)" });
    tl.to(
      white,
      { clipPath: "inset(24px 570px 0px 570px round 56px)", duration: F(61), ease: "hero" },
      F(97),
    );
    tl.to(
      pill,
      {
        left: heroPill.cx - (pillRect.w * 0.8) / 2,
        top: heroPill.cy - (pillRect.h * 0.8) / 2,
        scale: 0.8,
        transformOrigin: "0 0",
        duration: F(61),
        ease: "hero",
      },
      F(97),
    );
    tl.set(pill, { opacity: 0 }, F(158));
    g.set(home.pill, { opacity: 0 });
    tl.set(home.pill, { opacity: 1 }, F(158));
    const enterOrder = [
      capsule,
      home.header,
      home.hero.children[0],
      home.hero.children[2],
      home.hero.children[3],
      home.grid,
    ];
    enterOrder.forEach((el, i) =>
      tl.fromTo(
        el,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: F(19), ease: "lagon" },
        F(114 + 4 * i),
      ),
    );
    tl.fromTo(shadow, { opacity: 0 }, { opacity: 1, duration: F(32), ease: "lagon" }, F(126));

    // A2: brand on the surface, a flick to the grid, a tap on Pack Sensation.
    tl.to(world, { scale: 1.015, duration: F(28), ease: "none" }, F(158));
    tl.to(home.el, { y: -560, duration: F(36), ease: "lagon" }, F(186));
    press(tl, home.cards[1], 240);
    tl.to(
      home.el,
      {
        filter: "blur(12px)",
        scale: 0.98,
        opacity: 0,
        duration: F(18),
        ease: "exit",
        transformOrigin: "50% 0%",
      },
      F(246),
    );
    // The phone rises so its bottom (the booking area and the sticky bar) fills the frame.
    tl.to(move, { y: -792, duration: F(36), ease: "glide" }, F(246));
    // The product page is already scrolled to its booking area.
    const scroll = (bookingTop - 792 - 66) / 2;
    g.set(product.el, { y: -scroll, opacity: 0 });
    tl.fromTo(
      product.el,
      { opacity: 0, filter: "blur(12px)", scale: 1.02 },
      {
        opacity: 1,
        filter: "blur(0px)",
        scale: 1,
        duration: F(30),
        ease: "lagon",
        transformOrigin: "50% 100%",
      },
      F(252),
    );
    g.set(product.bar, { opacity: 0 });
    tl.to(product.bar, { opacity: 1, duration: F(18), ease: "lagon" }, F(258));
    tl.to(world, { scale: 1.022, duration: F(84), ease: "none" }, F(282));

    // « Réserver »: the tap leaves as a notification.
    press(tl, product.book, 366);
    tl.to(
      product.book,
      { backgroundColor: "#1a45c2", duration: F(6), ease: "lagon", yoyo: true, repeat: 1 },
      F(366),
    );
    const bookAt = { x: bookRect.cx, y: bookRect.cy - 792 };
    g.set(dot, { left: bookAt.x - 8, top: bookAt.y - 8, scale: 0, opacity: 0 });
    tl.set(dot, { opacity: 1 }, F(372));
    tl.to(dot, { scale: 1, duration: F(9), ease: "lagon" }, F(372));
    tl.to(move, { y: -792 + 900, duration: F(36), ease: "exit" }, F(378));
    tl.to(move, { opacity: 0, duration: F(20), ease: "lagon" }, F(392));
    tl.to(world, { opacity: 0, duration: F(1), ease: "none" }, F(414));
    const toastIcon = { x: 648, y: 421 };
    tl.to(
      dot,
      {
        motionPath: {
          path: arc(
            { x: bookAt.x - 8, y: bookAt.y - 8 },
            { x: toastIcon.x - 8, y: toastIcon.y - 8 },
            { x: 1060 - 8, y: 300 - 8 },
          ),
          type: "cubic",
        },
        left: 0,
        top: 0,
        duration: F(48),
        ease: "glide",
      },
      F(384),
    );
    return { toastIcon };
  }

  // ---------------------------------------------------- A3 · La demande (7.2–11.4 s)
  function sceneA3(desk, dot, cursor) {
    const g = window.gsap;
    // The toast that unfurls from the dot.
    const toastIcon = h("span.a30-toast-icon", icon("info", 16));
    const toastTitle = h("div.a30-toast-title", c.toast.title);
    const toastDesc = h("div.a30-toast-desc", c.toast.description);
    const toastBody = h("div.a30-toast", toastIcon, h("div", toastTitle, toastDesc));
    const toast = place(
      h("div.a30-toast-wrap", h("div", { style: { zoom: "2" } }, toastBody)),
      600,
      0,
    );
    desk.append(toast);
    const tr = rectIn(toast, root);
    const toastTop = 470 - tr.h / 2;
    g.set(toast, { top: toastTop });

    // The counter card at ×2, x 576, its top at y −88 in the desk (look-down framing). The camera
    // moves the desk: y 0 = look-down, UP − DOWN = look-up (card top +88), and the points framing.
    const card = counterCard(c.counter);
    const cardWrap = place(h("div.a30-card", h("div", { style: { zoom: "2" } }, card.el)), 576, 0);
    desk.append(cardWrap);
    // Measured with the card's top at 0 (rel = offset from the card's top).
    const cardH = rectIn(cardWrap, root).h;
    const iconAt = rectIn(toastIcon, root);
    const accept = rectIn(card.primary, root);
    const bandRect = rectIn(card.band, root);
    const DOWN = -88;
    const UP = 88;
    cardWrap.style.top = `${DOWN}px`;

    // The dot lands on the toast's icon; the toast unfurls from it.
    const ix = iconAt.cx - 600;
    const iy = iconAt.cy - toastTop;
    g.set(toast, { clipPath: `circle(0px at ${ix}px ${iy}px)` });
    tl.set(toast, { clipPath: `circle(24px at ${ix}px ${iy}px)` }, F(432));
    tl.to(
      toast,
      { clipPath: `circle(800px at ${ix}px ${iy}px)`, duration: F(22), ease: "lagon" },
      F(432),
    );
    tl.to(dot, { scale: 2, opacity: 0, duration: F(6), ease: "lagon" }, F(432));
    tl.fromTo(
      [toastTitle, toastDesc],
      { x: -6, opacity: 0 },
      { x: 0, opacity: 1, duration: F(18), ease: "lagon", stagger: F(4) },
      F(438),
    );
    tl.fromTo(
      desk,
      { scale: 1 },
      { scale: 1.008, duration: F(50), ease: "none", transformOrigin: "960px 470px" },
      F(454),
    );

    // Container morph: the toast becomes the reservation's counter.
    const box = h("div.a30-morph");
    desk.insertBefore(box, toast);
    g.set(box, {
      left: 600,
      top: toastTop,
      width: tr.w,
      height: tr.h,
      borderRadius: 24,
      opacity: 0,
    });
    tl.set(box, { opacity: 1 }, F(504));
    tl.to(
      box,
      {
        left: 576,
        top: DOWN,
        width: 768,
        height: cardH,
        borderRadius: 32,
        duration: F(36),
        ease: "glide",
      },
      F(504),
    );
    tl.to(toast, { opacity: 0, duration: F(11), ease: "lagon" }, F(504));
    g.set(cardWrap, { opacity: 0 });
    tl.to(cardWrap, { opacity: 1, duration: F(14), ease: "lagon" }, F(526));
    tl.set(box, { opacity: 0 }, F(540));
    tl.to(desk, { scale: 1.014, duration: F(63), ease: "none" }, F(540));

    // One click accepts it.
    const acceptAt = { x: accept.x + (accept.w - 80) / 2, y: DOWN + accept.cy };
    g.set(cursor, { x: 1480, y: 880, opacity: 0 });
    tl.to(cursor, { opacity: 1, duration: F(8), ease: "lagon" }, F(573));
    tl.to(
      cursor,
      {
        motionPath: { path: arc({ x: 1480, y: 880 }, acceptAt), type: "cubic" },
        duration: F(30),
        ease: "glide",
      },
      F(573),
    );
    press(tl, card.primary, 603);
    tl.to(
      card.primary,
      { backgroundColor: "#373532", duration: F(6), ease: "lagon", yoyo: true, repeat: 1 },
      F(603),
    );
    tl.to(cursor, { scale: 0.92, duration: F(6), ease: "lagon", transformOrigin: "0 0" }, F(603));
    tl.to(cursor, { scale: 1, duration: F(8), ease: "lagon" }, F(609));

    // Look up: the booking's sky turns from Ambre to Jade.
    tl.to(desk, { y: UP - DOWN, duration: F(48), ease: "glide" }, F(612));
    card.sky(tl, 1, 618);
    fold(tl, card.subtitle, 621);
    fold(tl, card.inStock, 621);
    card.title.to(tl, 1, 624);
    tl.to(
      card.primary,
      {
        backgroundColor: "#ffffff",
        color: INK,
        boxShadow: "0 0 0 1px rgb(0 0 0 / 14%)",
        duration: F(18),
        ease: "lagon",
      },
      F(627),
    );
    card.primaryLabel.to(tl, 1, 627);
    card.primaryIcons.to(tl, 1, 627);
    card.depositDetail.to(tl, 1, 627);
    tl.to(card.rows.deposit.valueEl, { color: "#866100", duration: F(18), ease: "lagon" }, F(627));
    unfold(tl, card.rows.invoice.el, 627, 18);
    unfold(tl, card.pointsBlock, 627, 18);
    tl.to(cursor, { opacity: 0, duration: F(12), ease: "none" }, F(627));
    tl.to(desk, { scale: 1.02, duration: F(60), ease: "none" }, F(624));
    // The card's box (CSS px ×2) relative to the desk, for the next framings.
    return { card, cardWrap, DOWN, UP, bandRect, look: { down: 0, up: UP - DOWN } };
  }

  // ---------------------------------------------------- A4 · Le jour J (11.4–15.6 s)
  function sceneA4(desk, cursor, a3) {
    const { card } = a3;
    // Where the points sit once unfolded: measure them with the final layout of this scene.
    const saved = [
      card.pointsBlock.style.height,
      card.rows.invoice.el.style.height,
      card.subtitle.style.height,
      card.inStock.style.height,
    ];
    card.pointsBlock.style.height = "auto";
    card.rows.invoice.el.style.height = "auto";
    card.subtitle.style.display = "none";
    card.inStock.style.display = "none";
    const cardTop = rectIn(a3.cardWrap, root).y - (window.gsap.getProperty(desk, "y") || 0);
    const pointsRect = rectIn(card.pointsBlock, root);
    const primaryRect = rectIn(card.primary, root);
    card.subtitle.style.display = "";
    card.inStock.style.display = "";
    [
      card.pointsBlock.style.height,
      card.rows.invoice.el.style.height,
      card.subtitle.style.height,
      card.inStock.style.height,
    ] = saved;
    // Framing on the points: the block's bottom at y 900.
    const POINTS = 900 - (pointsRect.y - cardTop + pointsRect.h) - a3.DOWN;

    tl.to(desk, { y: POINTS, duration: F(48), ease: "cam" }, F(684));
    tl.to(desk, { scale: 1.024, duration: F(141), ease: "none" }, F(684));
    // The three points clear on 8ths; the money turns with them.
    [756, 774, 792].forEach((f, i) => {
      const p = card.points[i];
      p.lead.to(tl, 1, f);
      tl.to(p.lead.el, { color: "#009966", duration: F(9), ease: "lagon" }, F(f));
      tl.to(p.actionEl, { opacity: 0, duration: F(9), ease: "lagon" }, F(f));
      tl.to(p.labelEl, { color: "#6e6b68", duration: F(9), ease: "lagon" }, F(f));
    });
    card.paidValue.to(tl, 1, 777);
    tl.to(card.rows.paid.valueEl, { color: "#00704a", duration: F(12), ease: "lagon" }, F(777));
    card.dueValue.to(tl, 1, 777);
    tl.to(card.rows.due.valueEl, { color: "#6e6b68", duration: F(12), ease: "lagon" }, F(777));
    card.depositDetail.to(tl, 2, 795);
    tl.to(card.rows.deposit.valueEl, { color: "#00704a", duration: F(12), ease: "lagon" }, F(795));
    fold(tl, card.pointsBlock, 810, 21);
    card.last.to(tl, 1, 816);

    // Look up: Saturday. « jours » becomes « minutes »; one click hands over.
    tl.to(desk, { y: a3.look.up, duration: F(48), ease: "glide" }, F(825));
    card.lastWord.to(tl, 1, 855, { out: 9, inn: 12 });
    tl.to(
      card.primary,
      {
        backgroundColor: INK,
        color: "#ffffff",
        boxShadow: "0 0 0 0px rgb(0 0 0 / 0%)",
        duration: F(18),
        ease: "lagon",
      },
      F(858),
    );
    card.primaryLabel.to(tl, 2, 858);
    const handAt = {
      x: primaryRect.x + (primaryRect.w - 80) / 2,
      y: a3.UP + (primaryRect.cy - cardTop),
    };
    tl.set(cursor, { x: 1480, y: 760, scale: 1 }, F(846));
    tl.to(cursor, { opacity: 1, duration: F(8), ease: "lagon" }, F(846));
    tl.to(
      cursor,
      {
        motionPath: { path: arc({ x: 1480, y: 760 }, handAt), type: "cubic" },
        duration: F(30),
        ease: "glide",
      },
      F(846),
    );
    press(tl, card.primary, 876);
    tl.to(cursor, { scale: 0.92, duration: F(6), ease: "lagon", transformOrigin: "0 0" }, F(876));
    tl.to(cursor, { scale: 1, duration: F(8), ease: "lagon" }, F(882));
    card.sky(tl, 2, 888);
    card.title.to(tl, 2, 891);
    card.primaryLabel.to(tl, 3, 894);
    card.primaryIcons.to(tl, 3, 894);
    tl.to(cursor, { opacity: 0, duration: F(12), ease: "none" }, F(894));
    tl.to(desk, { scale: 1.03, duration: F(52), ease: "none" }, F(884));
    // Cut #1 (f936): the desk goes, the owner's phone comes.
    tl.set(desk, { opacity: 0 }, F(936));
    a3.handAt = handAt;
  }

  // ---------------------------------------------------- A5 · Le retour (15.6–19.2 s)
  function sceneA5(ownerLayer, desk, cursor, a3) {
    const g = window.gsap;
    const { card } = a3;
    const ph = phoneScreen({ owner: true });
    const page = inspectionPage(c.inspection);
    ph.viewport.append(page.el);
    const screen = place(
      h("div.a30-screen.a30-owner-screen", h("div", { style: { zoom: "2" } }, ph.el)),
      570,
      24,
      780,
      1688,
    );
    const shadow = place(h("div.a30-phone-shadow"), 570, 24, 780, 1688);
    const world = h("div.layer", shadow, screen);
    ownerLayer.append(world);
    g.set(ownerLayer, { opacity: 0 });
    tl.set(ownerLayer, { opacity: 1 }, F(936));
    tl.fromTo(
      world,
      { scale: 1 },
      { scale: 1.005, duration: F(48), ease: "none", transformOrigin: "960px 600px" },
      F(936),
    );

    // Three photos develop; the add tile moves one slot each time.
    const slot = rectIn(page.shots[1], root).x - rectIn(page.shots[0], root).x;
    g.set(page.add, { x: -3 * (slot / 2) });
    page.shots.forEach((shot, i) => {
      const f = 948 + 12 * i;
      g.set(shot, { opacity: 0, clipPath: "inset(50% round 12px)" });
      tl.to(
        shot,
        { opacity: 1, clipPath: "inset(0% round 12px)", duration: F(15), ease: "lagon" },
        F(f),
      );
      tl.to(page.add, { x: -(2 - i) * (slot / 2), duration: F(15), ease: "glide" }, F(f));
      tl.set(page.count, { textContent: String(i + 1) }, F(f));
      tl.set(page.addCount, { textContent: `${i + 1}/10` }, F(f));
    });
    tl.to(world, { scale: 1.15, duration: F(60), ease: "cam" }, F(984));

    // Cut #2 (f1080): back at the counter, Saturday a week later: « Retour dans 6 minutes ».
    tl.set(ownerLayer, { opacity: 0 }, F(1080));
    tl.set(desk, { opacity: 1, y: a3.look.up, scale: 1 }, F(1080));
    card.title.to(tl, 3, 1079, { out: 1, inn: 1 });
    card.last.to(tl, 2, 1079, { out: 1, inn: 1 });
    tl.set(cursor, { x: a3.handAt.x, y: a3.handAt.y, opacity: 1, scale: 1 }, F(1080));
    press(tl, card.primary, 1086);
    tl.to(cursor, { scale: 0.92, duration: F(6), ease: "lagon", transformOrigin: "0 0" }, F(1086));
    tl.to(cursor, { scale: 1, duration: F(8), ease: "lagon" }, F(1092));
    card.sky(tl, 3, 1098);
    card.title.to(tl, 4, 1101);
    unfold(tl, card.closed, 1107, 12);
    fold(tl, card.primary, 1107, 18);
    unfold(tl, card.settled, 1110, 18);
    // All settled: the card hold was released in the return flow.
    card.depositDetail.to(tl, 3, 1112);
    tl.to(card.rows.deposit.valueEl, { color: "#6e6b68", duration: F(12), ease: "lagon" }, F(1112));
    tl.to(cursor, { opacity: 0, duration: F(12), ease: "none" }, F(1110));
    tl.to(
      desk,
      {
        scale: 1.02,
        duration: F(36),
        ease: "lagon",
        transformOrigin: `960px ${a3.DOWN + a3.bandRect.cy}px`,
      },
      F(1116),
    );
  }

  // ---------------------------------------------------- A6 · La promesse (19.2–24.1 s)
  function sceneA6(desk, a3) {
    const g = window.gsap;
    // The band's place on screen at f1152 (look-up framing, pushed 2 %).
    const b = a3.bandRect;
    const bandY = b.y + a3.UP;
    const push = 1.02;
    const ox = 960;
    const oy = a3.UP + b.cy;
    const at = (x, y) => ({ x: ox + (x - ox) * push, y: oy + (y - oy) * push });
    const tlc = at(b.x, bandY);
    const brc = at(b.x + b.w, bandY + b.h);
    const band = { x: tlc.x, y: tlc.y, w: brc.x - tlc.x, h: brc.y - tlc.y };
    const s0 = band.w / 1920;
    const cy0 = band.y + band.h / 2;

    tl.set(skyLayer, { opacity: 1 }, F(1152));
    const inset = (r, rad) =>
      `inset(${r.y}px ${1920 - r.x - r.w}px ${1080 - r.y - r.h}px ${r.x}px round ${rad}px)`;
    g.set(skyWin, { clipPath: inset(band, 16 * push) });
    tl.to(
      skyWin,
      { clipPath: inset({ x: 0, y: 0, w: 1920, h: 1080 }, 0), duration: F(62), ease: "hero" },
      F(1152),
    );
    g.set(skyScale, { scale: s0, y: cy0 - 540, transformOrigin: "960px 540px" });
    tl.to(skyScale, { scale: 1, y: 0, duration: F(62), ease: "hero" }, F(1152));
    tl.to(desk, { opacity: 0, duration: F(18), ease: "lagon" }, F(1152));
    tl.fromTo(
      skyDrift,
      { scale: 1 },
      {
        scale: 1.03,
        duration: F(60),
        ease: "none",
        transformOrigin: "960px 540px",
        immediateRender: false,
      },
      F(1214),
    );
    tl.to(skyDrift, { scale: 1.058, duration: F(172), ease: "none" }, F(1274));
    g.set(veil, { opacity: 0 });
    tl.to(veil, { opacity: 1, duration: F(30), ease: "lagon" }, F(1232));

    // The promise, in ink on the veiled sky (the app's welcome-overlay reveal).
    const lines = Array.from(promise.children);
    lines.forEach((line, li) => {
      const words = Array.from(line.querySelectorAll(".wi"));
      g.set(words, { opacity: 0 });
      tl.fromTo(
        words,
        { y: 18, opacity: 0, filter: "blur(10px)" },
        {
          y: 0,
          opacity: 1,
          filter: "blur(0px)",
          duration: F(48),
          ease: "odo",
          stagger: 0.11,
          immediateRender: false,
        },
        F(li === 0 ? 1244 : 1280),
      );
    });
    tl.to(
      promise,
      {
        opacity: 0,
        scale: 0.97,
        y: -10,
        filter: "blur(8px)",
        duration: F(24),
        ease: "exit",
        transformOrigin: "960px 540px",
      },
      F(1404),
    );
  }

  // ---------------------------------------------------- A7 · Fin (23.8–30 s)
  function sceneA7(stone, end) {
    const g = window.gsap;
    g.set(stone, { opacity: 0 });
    tl.to(stone, { opacity: 1, duration: F(36), ease: "none" }, F(1410));
    const mark = symbol(96);
    const word = wordmark(68.6);
    const lock = h("div.a30-lockup", mark, word);
    const umbrella = h(
      "div.a30-umbrella",
      c.umbrella.map((line) => h("div", wordsOf(line))),
    );
    const url = h("div.a30-url", c.url);
    end.append(lock, umbrella, url);
    g.set(lock, { left: 960 - 375 / 2, top: 380 - 48 });
    g.set(url, { left: 960 - 92, top: 700 - 36 });
    g.set(mark, { opacity: 0 });
    tl.fromTo(
      mark,
      { opacity: 0, scale: 1.04 },
      {
        opacity: 1,
        scale: 1,
        duration: F(24),
        ease: "expo",
        transformOrigin: "50% 50%",
        immediateRender: false,
      },
      F(1428),
    );
    g.set(word, { clipPath: "inset(0 100% 0 0)" });
    tl.to(word, { clipPath: "inset(0 0% 0 0)", duration: F(18), ease: "lagon" }, F(1440));
    const words = Array.from(umbrella.querySelectorAll(".wi"));
    g.set(words, { opacity: 0 });
    tl.fromTo(
      words,
      { y: 12, opacity: 0, filter: "blur(6px)" },
      {
        y: 0,
        opacity: 1,
        filter: "blur(0px)",
        duration: F(30),
        ease: "expo",
        stagger: F(4),
        immediateRender: false,
      },
      F(1440),
    );
    g.set(url, { opacity: 0 });
    tl.fromTo(
      url,
      { y: 8, opacity: 0 },
      { y: 0, opacity: 1, duration: F(18), ease: "lagon", immediateRender: false },
      F(1470),
    );
    tl.fromTo(
      end,
      { scale: 1 },
      { scale: 1.006, duration: F(132), ease: "none", transformOrigin: "960px 540px" },
      F(1488),
    );
    tl.to(
      umbrella,
      { y: -8, opacity: 0, filter: "blur(6px)", duration: F(18), ease: "exit" },
      F(1620),
    );
    tl.to(lock, { top: 470 - 48, duration: F(36), ease: "glide" }, F(1626));
    tl.to(url, { top: 640 - 36, duration: F(36), ease: "glide" }, F(1626));
    tl.to(end, { scale: 1.009, duration: F(108), ease: "none" }, F(1662));
  }
}
