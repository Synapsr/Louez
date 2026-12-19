import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge, type ConfigExtension } from "tailwind-merge";

import { graphicalTailwindMerge } from "./graphical-tailwind-merge";

// Louez's own shadow steps (packages/ui globals.css), on top of Graphical's
// s/m/l: sizes, so `cn("shadow-card", "shadow-none")` keeps the last one and
// `cn("shadow-raised", "shadow-black/10")` keeps both (a size and a colour).
// Kept here, not in graphical-tailwind-merge.ts, which Graphical recopies.
const LOUEZ_SHADOWS = ["card", "raised", "overlay", "hairline", "hairline-hover", "key"];

const louezTailwindMerge: ConfigExtension<string, string> = {
  ...graphicalTailwindMerge,
  extend: {
    ...graphicalTailwindMerge.extend,
    theme: {
      ...graphicalTailwindMerge.extend?.theme,
      shadow: [...(graphicalTailwindMerge.extend?.theme?.shadow ?? []), ...LOUEZ_SHADOWS],
    },
  },
};

const twMerge = extendTailwindMerge<string, string>(louezTailwindMerge);

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
