import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { cn } from "@louez/utils";

interface UserAvatarProps {
  /** Image URL; when absent the deterministic sky fallback is shown. */
  src?: string | null;
  /** Stable seed (e.g. the user id) — the same seed always yields the same sky. */
  seed: string;
  /** Rendered size in pixels. Default: 32. */
  size?: number;
  className?: string;
}

const SKIES = ["sky-blue", "sky-pink", "sky-green"] as const;
/**
 * Deep grounds from the Lagon world, so an avatar stands out from the pale
 * sky of the app's ground instead of melting into it; the sky's streaks
 * light them from above (`soft-light`). Each one reads at 3:1 or more
 * against the pale ground (WCAG 1.4.11), measured on the rendered avatars.
 */
const GROUNDS = [
  ["#1a2f9c", "#1f6f9a"], // lagon → écume
  ["#4329b3", "#9a3d76"], // violet → rose
  ["#0a4a50", "#166b5e"], // deep teal → sea green
  ["#17213f", "#3f5bd0"], // ink → lagon
  ["#5e2478", "#9e4470"], // plum → pink
  ["#13317a", "#1f5aa6"], // ocean
] as const;

/** FNV-1a: a stable 32-bit hash of the seed, the same on server and client. */
const hashSeed = (seed: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

/**
 * A person without a photo gets a piece of the louez.io sky (globals.css,
 * Ciel) over a deep Lagon ground: which sky, which ground, its angle and
 * which part of the sky is framed all come from the seed. Pure CSS, so the
 * server's HTML already shows it.
 */
export function UserAvatar({ src, seed, size = 32, className }: UserAvatarProps) {
  const hash = hashSeed(seed);
  const sky = SKIES[hash % SKIES.length];
  const [from, to] = GROUNDS[(hash >>> 2) % GROUNDS.length];
  const angle = 100 + ((hash >>> 6) % 80);
  const x = (hash >>> 4) % 101;
  const y = (hash >>> 11) % 101;

  return (
    <Avatar className={cn("shrink-0", className)} style={{ width: size, height: size }}>
      <AvatarImage src={src || undefined} />
      <AvatarFallback
        className={cn(sky, "p-0 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.22)]")}
        style={{
          backgroundImage: `var(--sky-image), linear-gradient(${angle}deg, ${from}, ${to})`,
          backgroundSize: "360%, 100%",
          backgroundPosition: `${x}% ${y}%, center`,
          backgroundBlendMode: "soft-light, normal",
        }}
      />
    </Avatar>
  );
}
