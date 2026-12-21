// R1 « La réservation, en boucle » — the README hero loop (from the A30 film): one booking's
// counter card goes from « Demande à traiter » to « Rendue » in three clicks, its sky turning
// Ambre → Jade → Bleu → Lagon; then the next request takes its place, pixel-identical to frame 0.
// 1600 × 900, 30 fps, 288 frames, silent, still skies, no cursor (presses only), no drift.
import { h } from "../lib/dom.js";
import { press } from "../lib/motion.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { counterCard, fold, unfold } from "../ui/counter.js";
import { a30Copy } from "./a30-copy.js";

/** Frames of this loop are counted at 30 fps; the helpers count at 60. */
const f30 = (f) => f * 2;
const S = (f) => f / 30;

export function readmeHero(root) {
  const theme = String(
    window.__hyperframes?.getVariables?.()?.theme ||
      new URLSearchParams(location.search).get("theme") ||
      "light",
  );
  const dark = theme === "dark";
  const film = createFilm(root, { lang: currentLang("en"), night: dark });
  const { tl, lang } = film;
  const c = a30Copy(lang);
  root.classList.add("readme-hero", dark ? "is-dark" : "is-light");

  film.whenReady(() => {
    const g = window.gsap;
    const stage = film.layer("rh-stage");
    const make = () => {
      const card = counterCard(c.counter, { dark });
      const wrap = h("div.rh-card", h("div", { style: { zoom: "2.2" } }, card.el));
      stage.append(wrap);
      return { card, wrap };
    };
    const next = make();
    const a = make();
    g.set(next.wrap, { opacity: 0, y: 24 });
    const { card } = a;
    const ink = dark ? "#f3f1ed" : "#100e0b";
    const onInk = dark ? "#161513" : "#ffffff";
    const success = dark ? "#00bc7d" : "#00704a";
    const muted = dark ? "#a8a49e" : "#6e6b68";
    const warning = dark ? "#fcbb00" : "#866100";
    const outline = dark
      ? { backgroundColor: "#1b1a18", color: ink, boxShadow: "0 0 0 1px rgb(255 255 255 / 16%)" }
      : { backgroundColor: "#ffffff", color: ink, boxShadow: "0 0 0 1px rgb(0 0 0 / 14%)" };
    const filled = { backgroundColor: ink, color: onInk, boxShadow: "0 0 0 0px rgb(0 0 0 / 0%)" };

    // Accept: the request is confirmed (Ambre → Jade).
    press(tl, card.primary, f30(18));
    card.sky(tl, 1, f30(22));
    fold(tl, card.subtitle, f30(22));
    fold(tl, card.inStock, f30(22));
    card.title.to(tl, 1, f30(22));
    tl.to(card.primary, { ...outline, duration: S(9), ease: "lagon" }, S(24));
    card.primaryLabel.to(tl, 1, f30(24));
    card.primaryIcons.to(tl, 1, f30(24));
    card.depositDetail.to(tl, 1, f30(24));
    tl.to(card.rows.deposit.valueEl, { color: warning, duration: S(9), ease: "lagon" }, S(24));
    unfold(tl, card.rows.invoice.el, f30(24), 18);

    // Saturday: « jours » → « minutes », everything settled before the day.
    card.lastWord.to(tl, 1, f30(84));
    card.paidValue.to(tl, 1, f30(86));
    tl.to(card.rows.paid.valueEl, { color: success, duration: S(6), ease: "lagon" }, S(86));
    card.dueValue.to(tl, 1, f30(86));
    tl.to(card.rows.due.valueEl, { color: muted, duration: S(6), ease: "lagon" }, S(86));
    card.depositDetail.to(tl, 2, f30(88));
    tl.to(card.rows.deposit.valueEl, { color: success, duration: S(6), ease: "lagon" }, S(88));
    tl.to(card.primary, { ...filled, duration: S(9), ease: "lagon" }, S(86));
    card.primaryLabel.to(tl, 2, f30(86));

    // Hand over (Jade → Bleu).
    press(tl, card.primary, f30(108));
    card.sky(tl, 2, f30(112));
    card.title.to(tl, 2, f30(113));
    card.primaryLabel.to(tl, 3, f30(115));
    card.primaryIcons.to(tl, 3, f30(115));

    // Confirm the return (Bleu → Lagon): returned, closed, all settled.
    press(tl, card.primary, f30(162));
    card.sky(tl, 3, f30(166));
    card.title.to(tl, 4, f30(167));
    unfold(tl, card.closed, f30(170), 12);
    fold(tl, card.primary, f30(170), 18);
    unfold(tl, card.settled, f30(172), 18);
    card.depositDetail.to(tl, 3, f30(172));
    tl.to(card.rows.deposit.valueEl, { color: muted, duration: S(6), ease: "lagon" }, S(172));

    // The card files away; the next request rises into place (pixel-identical to frame 0).
    tl.to(
      a.wrap,
      { opacity: 0, y: -16, scale: 0.98, duration: S(12), ease: "exit", transformOrigin: "50% 0%" },
      S(234),
    );
    tl.to(next.wrap, { opacity: 1, y: 0, duration: S(13), ease: "lagon" }, S(243));
    tl.set(a.wrap, { opacity: 0 }, S(255));
    film.finish();
  });
}
