/**
 * The AI's rose, for the surfaces that belong to it (the AI credits page):
 * what is decorative or identity (inks, links, washes, markers, focus) takes
 * it; what carries a state (success, errors, Low / Used up) keeps its own
 * semantic colour. Written out with their alpha: they are not theme tokens.
 *
 * Measured on the rendered page (WCAG AA): the ink reads 6.7:1 on the light
 * cards and 9:1 on the dark ones; the marker 4.4:1 and 7.9:1.
 */

/** Rose text: figures put forward, accent links. */
export const AI_INK = "text-[oklch(0.5_0.2_350)] dark:text-[oklch(0.84_0.12_350)]";

/** An accent link: the rose ink, a shade deeper on hover. */
export const AI_LINK =
  "text-[oklch(0.5_0.2_350)] hover:text-[oklch(0.42_0.18_350)] dark:text-[oklch(0.84_0.12_350)] dark:hover:text-[oklch(0.9_0.08_350)]";

/** The focus halo of the page's own controls (links, rows, the perks row). */
export const AI_FOCUS =
  "focus-visible:ring-[oklch(0.6_0.215_355/45%)] dark:focus-visible:ring-[oklch(0.8_0.14_350/50%)]";

/** A light rose wash behind a highlighted sentence. */
export const AI_WASH = "bg-[oklch(0.6_0.215_355/6%)] dark:bg-[oklch(0.8_0.14_350/10%)]";

/** A solid rose marker (a position dot). */
export const AI_DOT = "bg-[oklch(0.6_0.215_355)] dark:bg-[oklch(0.8_0.14_350)]";

/** The skeleton's ground, tinted: `Skeleton` paints `--color-muted`. */
export const AI_SKELETON =
  "[--color-muted:oklch(0.6_0.215_355/12%)] dark:[--color-muted:oklch(0.8_0.14_350/14%)]";
