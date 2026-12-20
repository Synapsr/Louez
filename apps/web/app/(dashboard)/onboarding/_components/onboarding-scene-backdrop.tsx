import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";

/**
 * The ground of the onboarding right column. Under the live storefront
 * preview it is the Lagon Ciel, live, at full strength: the preview sits on
 * it like a screen on a cover, as the sign-in panel sits on its sky. Under a
 * panel of words (`shown` off) it fades away and the column is plain, so
 * running text never sits on a sky. Purely decorative. It breathes slowly (a
 * long loop, so it moves without drawing the eye), is drawn at full resolution
 * on a retina screen, and carries a finer grain than a small sky.
 */
export const OnboardingSceneBackdrop = ({ shown }: { shown: boolean }) => (
  <div
    aria-hidden
    className={cn(
      "ease-lagon pointer-events-none absolute inset-0 transition-opacity duration-700 motion-reduce:transition-none",
      shown ? "opacity-100" : "opacity-0",
    )}
  >
    <Ciel
      animated
      loop={60}
      workMax={2400}
      className="absolute inset-0 [--sky-grain:0.18]"
      name="lagon"
    />
  </div>
);
