// The back office as the films show it: the reservation card of the list
// (reservations-card-view.tsx) and the dashboard shell (sidebar, header, the Reservations page),
// light or dark, in French or English. Real app sizes in CSS px.
import { h } from "../lib/dom.js";
import { lockup } from "./brand.js";
import { icon } from "./icons.js";
import { STATES, statusBadge, button, skyAvatar, kbd, counter } from "./kit.js";
import { orb } from "./orb.js";
import { skySurface } from "./sky.js";
import { photo } from "./photo.js";

const T = {
  nav: {
    fr: [
      "Accueil",
      "Réservations",
      "Clients",
      "Assistant IA",
      "Produits",
      "Se faire connaître",
      "Analyses",
      "Équipe",
      "Paramètres",
    ],
    en: [
      "Home",
      "Reservations",
      "Customers",
      "AI Assistant",
      "Products",
      "Get known",
      "Analytics",
      "Team",
      "Settings",
    ],
  },
  navIcons: [
    "house",
    "calendar-days",
    "users",
    null,
    "package",
    "megaphone",
    "chart-column",
    "briefcase",
    "settings",
  ],
  setupTitle: { fr: "Mise en route", en: "Getting started" },
  setupNext: { fr: "Activez les paiements en ligne", en: "Activate online payments" },
  whatsNew: { fr: "Nouveautés", en: "What's new" },
  help: { fr: "Aide", en: "Help" },
  search: { fr: "Rechercher…", en: "Search…" },
  newReservation: { fr: "Nouvelle réservation", en: "New reservation" },
  pageTitle: { fr: "Réservations", en: "Reservations" },
  pageDescription: {
    fr: "Gérez vos réservations et suivez leur statut",
    en: "Manage your reservations and track their status",
  },
  views: { fr: ["Liste", "Calendrier", "Planning"], en: ["List", "Calendar", "Planning"] },
  tabs: {
    fr: ["Toutes", "En attente", "Devis", "Confirmée", "En cours", "Terminée", "Annulée"],
    en: ["All", "Pending", "Quote", "Confirmed", "Ongoing", "Completed", "Cancelled"],
  },
  searchReservation: { fr: "Rechercher une réservation...", en: "Search for a reservation..." },
  allPeriods: { fr: "Toutes les périodes", en: "All periods" },
  reject: { fr: "Refuser", en: "Reject" },
  accept: { fr: "Accepter", en: "Accept" },
};

/** The ReservationStatusTile glyph per state (Lucide stand-ins for the app's Nucleo line icons). */
const TILE_GLYPH = {
  pending: "hourglass",
  quote: "file-text",
  payment: "credit-card",
  confirmed: "calendar-check",
  ongoing: "timer",
  completed: "circle-check",
  cancelled: "circle-x",
};

/**
 * One card of the reservations list, wide layout (dates inline). `r` = { number, state,
 * customer: { name, initials, ciel }, items, start, end, amount, photos: ["ski/pack-sensation"…] }.
 */
export function reservationCard(r, lang, { dark = false, width = 964 } = {}) {
  const tileSky = skySurface(STATES[r.state].ciel, { live: false, radius: 10 });
  Object.assign(tileSky.el.style, { inset: 0 });
  const tile = h(
    "div.res-tile",
    tileSky.el,
    h("span.res-tile-glyph", icon(TILE_GLYPH[r.state], 20, { stroke: 1.75 })),
  );
  const badge = statusBadge(r.state, lang, { dark });
  const accept = button(T.accept[lang], {
    variant: "default",
    shape: "rect",
    iconStart: "circle-check",
  });
  const reject = button(T.reject[lang], {
    variant: "outline",
    shape: "rect",
    iconStart: "circle-x",
    className: "res-reject",
  });
  const actions = h("div.res-actions", r.state === "pending" ? [reject, accept] : []);
  const el = h(
    "div.res-card",
    { style: { width } },
    tile,
    h(
      "div.res-grid",
      h(
        "div.res-main",
        h("div.res-head", h("span.res-number.mono", `#${r.number}`), badge.el),
        h(
          "div.res-who",
          h(
            "span.res-customer",
            skyAvatar(r.customer.initials, r.customer.ciel, 20),
            h("span", r.customer.name),
          ),
          h("span.res-items", r.items),
          h(
            "span.res-dates",
            h("span", r.start[0]),
            " ",
            h("span.muted", r.start[1]),
            icon("arrow-right", 14),
            h("span", r.end[0]),
            " ",
            h("span.muted", r.end[1]),
          ),
        ),
      ),
      h(
        "div.res-pile",
        r.photos.map((name) => photo(name, "res-photo")),
      ),
      h("div.res-amount", h("span.tnum", r.amount), icon("chevron-right", 20)),
      actions,
    ),
  );
  return { el, tile, badge, accept, reject, actions };
}

/**
 * The dashboard on the Reservations page, CSS 1280 × 720 by default. `data` = { store,
 * user: { name, initials }, pendingCount, setup: "4/6", cards: [card data…] }.
 * Returns the element and the parts the films animate.
 */
export function dashboard(
  lang,
  data,
  { dark = false, width = 1280, height = 720, liveSetupSky = false } = {},
) {
  const navRows = T.nav[lang].map((label, i) => {
    const glyph = i === 3 ? orb(18).el : icon(T.navIcons[i], 18);
    const current = i === 1;
    return h(
      "div.nav-row",
      { class: current ? "is-current" : "" },
      h("span.nav-icon", glyph),
      h("span.nav-label", label),
      current && data.pendingCount ? counter(data.pendingCount) : null,
    );
  });

  const setupSky = skySurface("terreCuite", {
    live: liveSetupSky,
    radius: 16,
    veil: "oklch(0.22 0.04 45 / 72%)",
  });
  Object.assign(setupSky.el.style, { inset: 0 });
  const setupWords = h(
    "div.setup-words",
    h(
      "div.setup-title",
      h("span", T.setupTitle[lang]),
      h("span.setup-count.tnum", data.setup ?? "4/6"),
    ),
    h("div.setup-next", T.setupNext[lang]),
  );
  const setupCard = h(
    "div.setup-card",
    setupSky.el,
    setupWords,
    h("span.setup-chevron", icon("chevron-right", 16)),
  );

  const storeCard = h(
    "div.store-card",
    h("span.store-logo", data.store.initials ?? "CG"),
    h("span.store-name", data.store.name),
    icon("square-arrow-out-up-right", 14),
    icon("chevrons-up-down", 14),
  );

  const sidebar = h(
    "aside.dash-sidebar",
    h("div.dash-head", lockup(1)),
    storeCard,
    h("nav.dash-nav", navRows),
    h(
      "div.dash-foot",
      setupCard,
      h(
        "div.nav-row.is-quiet",
        h("span.nav-icon", icon("gift", 18)),
        h("span.nav-label", T.whatsNew[lang]),
      ),
      h(
        "div.nav-row.is-quiet",
        h("span.nav-icon", icon("circle-help", 18)),
        h("span.nav-label", T.help[lang]),
      ),
      h(
        "div.nav-row.is-user",
        skyAvatar(data.user.initials, "lagon", 24),
        h("span.nav-label", data.user.name),
      ),
    ),
  );

  const bellDot = h("span.bell-dot");
  const header = h(
    "header.dash-header",
    icon("panel-left", 18),
    h("span.dash-sep"),
    h("span.dash-crumb", T.pageTitle[lang]),
    h("span.dash-spacer"),
    h("span.dash-search", icon("search", 14), h("span", T.search[lang]), kbd("⌘", "K")),
    h("span.dash-bell", icon("bell", 18), bellDot),
    h("span.dash-orb", orb(28).el),
    h(
      "span.split",
      button(T.newReservation[lang], { size: "md" }),
      h("span.split-more", icon("chevron-down", 16)),
    ),
  );

  const cards = data.cards.map((c) => reservationCard(c, lang, { dark, width: "100%" }));
  const tabs = T.tabs[lang].map((label, i) =>
    h(
      "span.tab",
      { class: i === 1 ? "is-chosen" : "" },
      label,
      i === 1 && data.pendingCount ? h("span.tab-count", String(data.pendingCount)) : null,
    ),
  );
  const page = h(
    "main.dash-page",
    h(
      "div.page-head",
      h(
        "div",
        h("h1.page-title", T.pageTitle[lang]),
        h("p.page-description", T.pageDescription[lang]),
      ),
      h(
        "div.page-actions",
        h(
          "span.segmented",
          T.views[lang].map((v, i) => h("span.seg", { class: i === 0 ? "is-chosen" : "" }, v)),
        ),
      ),
    ),
    h("div.tabs", tabs),
    h(
      "div.list-bar",
      h("span.list-search", icon("search", 14), T.searchReservation[lang]),
      h("span.list-filter", T.allPeriods[lang], icon("chevron-down", 14)),
    ),
    h(
      "div.res-list",
      cards.map((c) => c.el),
    ),
  );

  const sheet = h("section.dash-sheet", header, page);
  const el = h("div.dash", { class: dark ? "dark" : "", style: { width, height } }, sidebar, sheet);
  return {
    el,
    sidebar,
    sheet,
    header,
    page,
    cards,
    setupCard,
    setupSky,
    setupWords,
    bellDot,
    navRows,
  };
}
