"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { cn } from "@louez/utils";

import { CIEL_SKY_CLASS } from "@/components/shared/ciel";
import type { Ciel } from "@/lib/matieres/ciels";

interface UserAvatarProps {
  /** Image URL; when absent the deterministic ciel fallback is shown. */
  src?: string | null;
  /** Stable seed (e.g. the user id) — the same seed always yields the same light. */
  seed: string;
  /** Rendered size in pixels. Default: 32. */
  size?: number;
  className?: string;
}

/**
 * The softer Matière Ciels (globals.css `sky-ciel-*`): the dark ones would
 * read as a hole at avatar size.
 */
const AVATAR_LIGHTS = [
  "lagon",
  "bleu",
  "prune",
  "jade",
  "terreCuite",
  "violet",
  "corail",
  "ambre",
] as const satisfies readonly Ciel[];

/**
 * Where the crop sits in the ciel. Zoomed in five times, a crop shows one
 * or two colours melting into each other, never the whole rainbow.
 */
const AVATAR_CROPS = ["upperLeft", "lowerLeft", "upperRight", "lowerRight"] as const;

/** Each crop's position in the ciel. */
const AVATAR_CROP_CLASSES: Record<(typeof AVATAR_CROPS)[number], string> = {
  upperLeft: "[--sky-position:18%_30%]",
  lowerLeft: "[--sky-position:42%_70%]",
  upperRight: "[--sky-position:66%_40%]",
  lowerRight: "[--sky-position:84%_76%]",
};

/** FNV-1a: a small, stable hash of the seed. */
const hashSeed = (seed: string) => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/**
 * A person without a photo: a fragment of one of the Matière Ciels, with
 * its grain, picked from the seed — the same person always gets the same
 * light. Pure CSS, so the server's HTML is already the final picture.
 */
export function UserAvatar({ src, seed, size = 32, className }: UserAvatarProps) {
  const hash = hashSeed(seed);
  const light = AVATAR_LIGHTS[hash % AVATAR_LIGHTS.length];
  const crop = AVATAR_CROPS[(hash >>> 8) % AVATAR_CROPS.length];
  return (
    <Avatar className={cn("shrink-0", className)} style={{ width: size, height: size }}>
      <AvatarImage src={src || undefined} />
      <AvatarFallback
        aria-hidden
        className={cn(
          "sky relative overflow-hidden p-zero [--sky-grain:0.22] [--sky-size:500%]",
          CIEL_SKY_CLASS[light],
          AVATAR_CROP_CLASSES[crop],
        )}
      />
    </Avatar>
  );
}
