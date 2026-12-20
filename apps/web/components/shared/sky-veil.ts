import { cn } from "@louez/utils";

/**
 * A veil of ink over a Ciel, deepest in the middle where white text sits and gone by the
 * edges, so the sky keeps its light around it: white straight on a light sky measured 1.6 to
 * 1.8:1 at worst (Ambre, Lagon, Corail, 10 dec. 2026). The login panel's, and the welcome's
 * dark look.
 */
export const INK_SKY_VEIL = cn(
  "pointer-events-none absolute inset-0",
  "bg-[radial-gradient(ellipse_65%_60%_at_50%_50%,rgb(16_14_11/0.42),rgb(16_14_11/0.3)_55%,transparent)]",
);
