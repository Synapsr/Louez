/**
 * The accents of the surfaces that belong to the AI (the AI credits page).
 * The AI's colour lives in its Lumière (Prisme); in the interface it speaks
 * the back office's three roles like every page: what is put forward (inks,
 * links, washes, markers, focus) is Outremer; what carries a state (success,
 * errors, Low / Used up) keeps its own semantic colour. The names stay so
 * the page's call sites do not move.
 */

/** Outremer text: figures put forward, accent links. */
export const AI_INK = "text-primary-ink";

/** An accent link: Outremer, a step deeper on hover. */
export const AI_LINK =
  "text-primary-ink hover:text-outremer-700 dark:hover:text-outremer-300";

/** The focus ring of the page's own controls (links, rows, the perks row). */
export const AI_FOCUS = "focus-visible:ring-ring";

/** A light Outremer wash behind a highlighted sentence. */
export const AI_WASH = "bg-outremer-50 dark:bg-outremer-500/12";

/** A solid Outremer marker (a position dot). */
export const AI_DOT = "bg-primary";

/** The skeleton keeps its stone ground. */
export const AI_SKELETON = "";
