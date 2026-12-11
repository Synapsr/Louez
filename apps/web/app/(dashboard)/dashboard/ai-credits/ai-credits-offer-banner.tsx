import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import type { AiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import { Ciel } from "@/components/shared/ciel";

const SUBSCRIPTION_PAGE = "/dashboard/settings/subscription";

interface AiCreditsOfferBannerProps {
  offer: AiCreditsOffer;
  /** `inset`: inside the plan's card, under its gauge; `standalone`: on its own on the page. */
  placement: "inset" | "standalone";
}

/**
 * "Did you know?": the plan that includes more monthly credits, on the
 * Prune Ciel (the AI's sky), live. A veil keeps the type on the left readable
 * (densest under it, thinning towards the right, top to bottom once the
 * button wraps under the text); the sky holds still for reduced motion.
 */
export const AiCreditsOfferBanner = ({ offer, placement }: AiCreditsOfferBannerProps) => {
  const t = useTranslations("dashboard.aiCredits.upsell");

  return (
    <Ciel
      animated
      className={cn("@container/offer", placement === "standalone" ? "corner-xl" : "corner-l")}
      name="prune"
    >
      <span
        aria-hidden
        // Over the sky, under its grain: densest under the words, so the
        // eyebrow and the line hold their contrast at the sky's worst pixel,
        // by day and by night.
        className="from-card/80 via-card/60 pointer-events-none absolute inset-0 -z-1 bg-linear-to-b to-card/10 @xl/offer:bg-linear-to-r @xl/offer:via-card/55 dark:from-card/90 dark:via-card/80 dark:to-card/20 dark:@xl/offer:via-card/80"
      />
      <div
        className={cn(
          "flex flex-col gap-xl @xl/offer:flex-row @xl/offer:items-center @xl/offer:justify-between @xl/offer:gap-xxl",
          placement === "standalone" ? "p-xl sm:px-xxl sm:py-xxl" : "p-xl sm:px-xxl",
        )}
      >
        <div className="min-w-0 space-y-xs">
          {/* The AI's rose ink on the sky: a shade deeper than the page's own
              (AI_INK) in light, since the veil thins out towards the right. */}
          <p className="text-brand-eyebrow text-body-s font-heavy tracking-[0.08em] uppercase">
            {t("didYouKnow")}
          </p>
          <p className="text-foreground text-body-l font-heavy text-balance">
            {t("benefit", { plan: offer.name, count: offer.monthlyCredits })}
          </p>
        </div>
        {/* The ink pill (Button default), flat: no tinted shadow on the sky. */}
        <Button
          touch
          className="shrink-0 @max-xl/offer:w-full"
          render={<Link href={SUBSCRIPTION_PAGE} />}
        >
          {t("upgrade", { plan: offer.name })}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </Ciel>
  );
};
