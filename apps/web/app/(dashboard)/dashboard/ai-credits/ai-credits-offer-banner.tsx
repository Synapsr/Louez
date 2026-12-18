import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import type { AiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import { planUpgradeHref } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { Ciel } from "@/components/shared/ciel";
import { GLASS_FRAME_ON_DARK } from "@/components/shared/glass";

interface AiCreditsOfferBannerProps {
  offer: AiCreditsOffer;
}

/**
 * "Did you know?": the plan that includes more monthly credits, on the
 * Nuit Ciel (the AI's sky), live, its words in white on a pane of frosted glass
 * (GLASS_FRAME_ON_DARK) that fills it; the sky holds still for reduced motion.
 */
export const AiCreditsOfferBanner = ({ offer }: AiCreditsOfferBannerProps) => {
  const t = useTranslations("dashboard.aiCredits.upsell");

  return (
    <Ciel animated className="@container/offer corner-xl text-white" name="nuit">
      <div
        className={cn(
          GLASS_FRAME_ON_DARK,
          "flex flex-col gap-xl corner-xl p-xl *:relative @xl/offer:flex-row @xl/offer:items-center @xl/offer:justify-between @xl/offer:gap-xxl sm:px-xxl",
        )}
      >
        <div className="min-w-0 space-y-xs">
          <p className="text-body-s font-heavy tracking-[0.08em] text-white/70 uppercase">
            {t("didYouKnow")}
          </p>
          <p className="text-body-l font-heavy text-balance">
            {t("benefit", { plan: offer.name, count: offer.monthlyCredits })}
          </p>
        </div>
        {/* The white pill on the dark glass, flat: no tinted shadow on the sky. */}
        {/* As the limit dialog's: the plan named by its own mark for Ultra, the
            same 4px above, below and after it (`!`: Lagon's padding outranks). */}
        <Button
          className={cn(
            "shrink-0 bg-white! text-black! shadow-none! hover:bg-white/90! @max-xl/offer:w-full",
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
