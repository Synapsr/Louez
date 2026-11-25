/**
 * A tab's section title repeats the tab's name (« Tarification » under the
 * Tarification tab): kept for screen readers, not shown. Its description and
 * its actions keep their place. Applied to the wrapper of the section's card.
 */
export const HIDE_SECTION_TITLE =
  "[&>[data-slot=card]>[data-slot=card-header]>[data-slot=card-title]]:sr-only";

/** The same, for the form's sections (`#section-*`) inside a wrapper. */
export const HIDE_FORM_SECTION_TITLES =
  "[&_[id^=section-]>[data-slot=card]>[data-slot=card-header]>[data-slot=card-title]]:sr-only";
