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

/**
 * The one filled button on the sky: the dashboard's ink, so it never competes
 * with the page's primary "Recharge" (white on the dark theme's sky).
 */
const INK_BUTTON =
  "bg-foreground text-background shadow-[0_8px_20px_-10px_oklch(0.3_0.12_300/55%)] hover:bg-foreground/90 hover:text-background in-[.theme-lagon]:hover:bg-foreground/90 in-[.theme-lagon]:active:bg-foreground/80 dark:hover:bg-foreground/90";

interface AiCreditsOfferBannerProps {
  offer: AiCreditsOffer;
  /** `inset`: inside the plan's card, under its gauge; `standalone`: on its own on the page. */
  placement: "inset" | "standalone";
}

/**
 * "Did you know?": the plan that includes more monthly credits, on the
 * app's pink sky. A veil keeps the type on the left readable (densest under
 * it, thinning towards the right, top to bottom once the button wraps under
 * the text); the sky drifts and stops for reduced motion.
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
        className="from-card/80 via-card/60 pointer-events-none absolute inset-0 -z-1 bg-linear-to-b to-card/10 @xl/offer:bg-linear-to-r @xl/offer:via-card/55 dark:from-card/70 dark:via-card/45 dark:to-transparent"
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
        <Button
          variant="ghost"
          className={cn("shrink-0 max-sm:h-11 @max-xl/offer:w-full", INK_BUTTON)}
          render={<Link href={SUBSCRIPTION_PAGE} />}
        >
          {t("upgrade", { plan: offer.name })}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </div>
  );
};
