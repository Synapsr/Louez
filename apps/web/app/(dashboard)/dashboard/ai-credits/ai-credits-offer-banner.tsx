import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import type { AiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";

const SUBSCRIPTION_PAGE = "/dashboard/settings/subscription";

/**
 * The AI's rose ink on the sky: a shade deeper than the page's own (AI_INK)
 * in light, since the veil thins out towards the right.
 */
const EYEBROW_INK = "text-[oklch(0.45_0.19_350)] dark:text-[oklch(0.86_0.1_350)]";

interface AiCreditsOfferBannerProps {
  offer: AiCreditsOffer;
  /** `inset`: inside the plan's card, under its gauge; `standalone`: on its own on the page. */
  placement: "inset" | "standalone";
}

/**
 * "Did you know?": the plan that includes more monthly credits, on the
 * Prisme (the AI's Lumière). A veil keeps the type on the left readable
 * (densest under it, thinning towards the right, top to bottom once the
 * button wraps under the text); the Lumière drifts and stops for reduced
 * motion.
 */
export const AiCreditsOfferBanner = ({ offer, placement }: AiCreditsOfferBannerProps) => {
  const t = useTranslations("dashboard.aiCredits.upsell");

  return (
    <div
      className={cn(
        "@container/offer sky sky-pink sky-drift relative overflow-hidden",
        placement === "standalone" ? "rounded-2xl" : "rounded-xl",
      )}
    >
      <span
        aria-hidden
        // Measured on the Prisme at both ends of the drift, worst pixel: by
        // day the eyebrow holds 6.5:1 and the line 15:1; by night this
        // deeper veil keeps the light text at 5:1 (the former one fell to 3.7).
        className="from-card/80 via-card/60 pointer-events-none absolute inset-0 -z-1 bg-linear-to-b to-card/10 @xl/offer:bg-linear-to-r @xl/offer:via-card/55 dark:from-card/90 dark:via-card/80 dark:to-card/20 dark:@xl/offer:via-card/80"
      />
      <div
        className={cn(
          "flex flex-col gap-4 @xl/offer:flex-row @xl/offer:items-center @xl/offer:justify-between @xl/offer:gap-6",
          placement === "standalone" ? "p-4 sm:px-6 sm:py-5" : "p-4 sm:px-5",
        )}
      >
        <div className="min-w-0 space-y-1">
          <p className={cn("text-xs font-bold tracking-[0.08em] uppercase", EYEBROW_INK)}>
            {t("didYouKnow")}
          </p>
          <p className="text-foreground text-lg leading-snug font-semibold tracking-tight text-balance">
            {t("benefit", { plan: offer.name, count: offer.monthlyCredits })}
          </p>
        </div>
        {/* The ink pill (Button default), flat: no tinted shadow on the Prisme. */}
        <Button
          className="shrink-0 max-sm:h-11 @max-xl/offer:w-full"
          render={<Link href={SUBSCRIPTION_PAGE} />}
        >
          {t("upgrade", { plan: offer.name })}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
};
