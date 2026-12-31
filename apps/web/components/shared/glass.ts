import { cn } from "@louez/utils";

/**
 * The frosted rim of the login's review cards over its sky: a translucent white
 * over the sky, a light sheen across it (brighter at the top left), a bright
 * hairline on its edge and the top's catch-light, and the shadow. The sky under
 * it is already soft, so the rim takes no backdrop filter: the cards slide under
 * a mask, and a blurred backdrop would be blurred again on every frame.
 */
export const GLASS_FRAME = cn(
  "relative shadow-l",
  "bg-linear-to-br from-white/50 via-white/20 to-white/35",
  "inset-ring-1 inset-ring-white/60 inset-shadow-[0_1px_0_rgb(255_255_255/0.9)]",
  "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit]",
  "before:bg-[radial-gradient(120%_80%_at_0%_0%,rgb(255_255_255/0.45),transparent_55%)]",
  "dark:from-white/15 dark:via-white/5 dark:to-white/10 dark:inset-ring-white/15",
);

/**
 * The same glass on a dark sky, carrying white words: the frost thinned so the
 * white text keeps its contrast, the hairline and catch-light softer. The same
 * by day and by night, since the sky under it does not change.
 */
export const GLASS_FRAME_ON_DARK = cn(
  "relative backdrop-blur-xl backdrop-saturate-150 shadow-l",
  "bg-linear-to-br from-white/18 via-white/6 to-white/12",
  "inset-ring-1 inset-ring-white/25 inset-shadow-[0_1px_0_rgb(255_255_255/0.35)]",
  "before:pointer-events-none before:absolute before:inset-0 before:rounded-[inherit]",
  "before:bg-[radial-gradient(120%_80%_at_0%_0%,rgb(255_255_255/0.18),transparent_55%)]",
);
