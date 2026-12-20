/**
 * A tab's section title repeats the tab's name (« Tarification » under the
 * Tarification tab): kept for screen readers, not shown. Its description and
 * its actions keep their place. Applied to the wrapper of the section's card.
 */
export const HIDE_SECTION_TITLE =
  "[&>[data-slot=card]>[data-slot=card-header]>[data-slot=card-title]]:sr-only";

/**
 * The same, for the form's sections (`#section-*`) inside a wrapper. A header
 * left with its title only goes the same way, whole: otherwise its empty row
 * pushes the tab's content down from under the tabs. Delivery keeps its
 * title: it sits under the Stock tab, whose name it does not repeat.
 */
export const HIDE_FORM_SECTION_TITLES = [
  "[&_[id^=section-]:not(#section-delivery)>[data-slot=card]>[data-slot=card-header]>[data-slot=card-title]]:sr-only",
  "[&_[id^=section-]:not(#section-delivery)>[data-slot=card]>[data-slot=card-header]:not(:has(>:not([data-slot=card-title])))]:sr-only",
].join(" ");

/**
 * The Réservations tab's sections read as the tab's content: their own card
 * (marked `data-tab-section` on its wrapper) loses frame, fill and padding,
 * but what they hold — the reservation cards of the list — keeps its own.
 * Important utilities: a card's edge is an `!important` (globals.css,
 * `.theme-lagon … .shadow-card`) and the Graphical editor paints fill, edge
 * and corner as `!important` in development, which left a padless frame
 * around the planning's toolbar.
 */
export const FLAT_TAB_SECTIONS = [
  "space-y-[calc(var(--space-xxl)*4/3)]",
  "[&_[data-tab-section]>[data-slot=card]]:corner-zero! [&_[data-tab-section]>[data-slot=card]]:bg-transparent! [&_[data-tab-section]>[data-slot=card]]:shadow-none!",
  "[&_[data-tab-section]>[data-slot=card]>[data-slot=card-header]]:[--card-padding:0px] [&_[data-tab-section]>[data-slot=card]>[data-slot=card-panel]]:[--card-padding:0px] [&_[data-tab-section]>[data-slot=card]>[data-slot=card-footer]]:[--card-padding:0px]",
].join(" ");
