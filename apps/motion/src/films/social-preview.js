// S1 — the GitHub social preview (1280 × 640): the owner film's light as a still. Lagon under
// the app's welcome veil (white 62 %), static grain, the ink lockup and the umbrella line.
import { h } from "../lib/dom.js";
import { createFilm } from "../lib/film.js";
import { currentLang } from "../lib/i18n.js";
import { skySurface } from "../ui/sky.js";
import { symbol, wordmark } from "../ui/brand.js";
import { a30Copy } from "./a30-copy.js";

export function socialPreview(root) {
  const film = createFilm(root, { lang: currentLang("en") });
  const c = a30Copy(film.lang);
  root.classList.add("social-preview");
  const sky = skySurface("lagon", { live: false, veil: "oklch(1 0 0 / 62%)" });
  Object.assign(sky.el.style, { inset: "0" });
  film.layer("", sky.el);
  film.whenReady(() => {
    const lock = h("div.sp-lockup", symbol(64), wordmark(45.7));
    const line = h(
      "div.sp-umbrella",
      c.umbrella.map((l) => h("div", l)),
    );
    film.layer("sp-content", lock, line);
    film.finish();
  });
}
