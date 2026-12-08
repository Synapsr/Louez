import { cn } from "@louez/utils";

/**
 * The ground of the onboarding right column. Under the live storefront
 * preview it is the Aube, drifting, at full strength: the preview sits on it
 * like a screen on a cover, the same Lumière as the sign-in panel. Under a
 * panel of words (`lumiere` off) it fades away and the column is plain, so
 * running text never sits on a Lumière. Purely decorative.
 */
export const OnboardingSceneBackdrop = ({ lumiere }: { lumiere: boolean }) => (
  <div
    aria-hidden
    className={cn(
      "sky sky-blue sky-drift ease-lagon pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 motion-reduce:transition-none",
      lumiere ? "opacity-100" : "opacity-0",
    )}
  />
);
