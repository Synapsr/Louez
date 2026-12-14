/**
 * reeent's logo as the marketplace draws it: an r built from the arch and dot of
 * Louez's symbol on a short stem, then « eeent » in light geometric lowercase.
 */

/** The r, in its 1000-unit drawing box; `REEENT_R_TRANSFORM` places it beside the letters. */
export const REEENT_R_PATHS = [
  "M459.8 1007.3L459.8 900.9A422.5 404 0 0 1 943 501L943 660.2A258 247.6 0 0 0 624.3 900.9L624.3 1007.3Z",
  "M437.9 501.8A95 90 0 1 0 627.9 501.8A95 90 0 1 0 437.9 501.8Z",
] as const;

export const REEENT_R_TRANSFORM = "translate(-88.04 -202.52) scale(0.201049)";

/** « eeent »: baseline at y = 0, x-height 100 units. */
export const REEENT_LETTER_PATHS = [
  "M203.1 -42.5A48 51.8 0 1 0 192.3 -16.7L179.3 -26.4A31 36.8 0 1 1 185.9 -42.5Z",
  "M124.1 -42.5L194.4 -42.5L194.4 -57.5L124.1 -57.5Z",
  "M306.1 -42.5A48 51.8 0 1 0 295.3 -16.7L282.3 -26.4A31 36.8 0 1 1 288.9 -42.5Z",
  "M227.1 -42.5L297.4 -42.5L297.4 -57.5L227.1 -57.5Z",
  "M409.1 -42.5A48 51.8 0 1 0 398.3 -16.7L385.3 -26.4A31 36.8 0 1 1 391.9 -42.5Z",
  "M330.1 -42.5L400.4 -42.5L400.4 -57.5L330.1 -57.5Z",
  "M418.6 0L435.6 0L435.6 -100L418.6 -100Z",
  "M506.6 -56A44 45.8 0 0 0 418.6 -56L435.6 -56A27 30.8 0 0 1 489.6 -56Z",
  "M489.6 0L506.6 0L506.6 -58L489.6 -58Z",
  "M525.6 0L542.6 0L542.6 -126L525.6 -126Z",
  "M510.6 -85L564.6 -85L564.6 -100L510.6 -100Z",
] as const;
