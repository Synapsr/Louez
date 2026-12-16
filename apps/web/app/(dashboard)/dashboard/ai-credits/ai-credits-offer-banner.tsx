import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import type { AiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import { planUpgradeHref } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { Ciel } from "@/components/shared/ciel";

interface AiCreditsOfferBannerProps {
  offer: AiCreditsOffer;
}

/**
 * "Did you know?": the plan that includes more monthly credits, on the
 * Prune Ciel (the AI's sky), live. A veil keeps the type on the left readable
 * (densest under it, thinning towards the right, top to bottom once the
 * button wraps under the text); the sky holds still for reduced motion.
 */
export const AiCreditsOfferBanner = ({ offer }: AiCreditsOfferBannerProps) => {
  const t = useTranslations("dashboard.aiCredits.upsell");

  return (
    <Ciel animated className="@container/offer corner-xl" name="prune">
      <span
        aria-hidden
        // Over the sky, under its grain: densest under the words, so the
        // eyebrow and the line hold their contrast at the sky's worst pixel,
        // by day and by night.
        className="from-card/80 via-card/60 pointer-events-none absolute inset-0 -z-1 bg-linear-to-b to-card/10 @xl/offer:bg-linear-to-r @xl/offer:via-card/55 dark:from-card/90 dark:via-card/80 dark:to-card/20 dark:@xl/offer:via-card/80"
      />
      <div className="flex flex-col gap-xl p-xl @xl/offer:flex-row @xl/offer:items-center @xl/offer:justify-between @xl/offer:gap-xxl sm:px-xxl">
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
        {/* As the limit dialog's: the plan named by its own mark for Ultra, the
            same 4px above, below and after it (`!`: Lagon's padding outranks). */}
        <Button
          className={cn(
            "shrink-0 @max-xl/offer:w-full",
            offer.slug === "ultra" && "gap-m !pe-[4px]",
          )}
          // Straight to the offered plan's confirmation on the plan page.
          render={<Link href={planUpgradeHref(offer.slug)} />}
        >
          {t.rich("upgrade", {
            plan: offer.name,
            mark: (chunks) =>
              offer.slug === "ultra" ? (
                <UltraMark className="h-7 px-m text-body-s ring-1 ring-white/25">
                  {chunks}
                </UltraMark>
              ) : (
                chunks
              ),
          })}
        </Button>
      </div>
    </Ciel>
  );
};
