"use client";

import { useEffect, useRef } from "react";

import { useMutation } from "@tanstack/react-query";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger, toastManager } from "@louez/ui";
import { AccentSparklesIcon, CrownIcon } from "@louez/ui/icons";

import type { PlanOfferView } from "@louez/api/contracts/billing";

import { readAffiliateReferral } from "@/lib/acquisition/klibon-browser";
import { apiErrorKey } from "@/lib/orpc/errors";
import { billingMutations } from "@/lib/queries/billing.queries";

import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HOME_TILE_ACTION_CLASS, HomeOfferTile, HomeTileIconMark } from "./home-offer-tile";

export interface PlanOfferCardProps {
  /** The offer as the API gave it: counted as seen with these figures. */
  offer: PlanOfferView;
  planName: string;
  source: "legacy" | "service";
  period: "current" | "previous";
  /** The month the figures are about, written out ("Novembre 2026"). */
  month: string;
  /** What the store paid Louez that month, VAT included, formatted. */
  paid: string;
  /** The plan's monthly price excluding VAT, formatted. */
  price: string;
  /** The same with the VAT of the store's country; null where Louez charges none. */
  priceWithVat: string | null;
  /** That VAT rate, formatted ("20 %"). */
  vatRate: string;
  savings: string;
}

/**
 * The plan offer on the home: what the store paid, what the plan would have cost, a
 * button to Stripe's Checkout, and the calculation behind a disclosure. Closing it
 * hides it 30 days for the whole store; it stays until the close is saved.
 */
export const PlanOfferCard = ({
  offer,
  planName,
  source,
  period,
  month,
  paid,
  price,
  priceWithVat,
  vatRate,
  savings,
}: PlanOfferCardProps) => {
  const t = useTranslations("dashboard.home.planOffer");
  const tErrors = useTranslations("errors");
  const showError = (error: unknown) => {
    const key = apiErrorKey(error);
    toastManager.add({
      title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
      type: "error",
    });
  };
  const dismissal = useMutation({ ...billingMutations.dismissPlanOffer(), onError: showError });
  const checkout = useMutation({
    ...billingMutations.startPlanOffer(),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: showError,
  });
  // Counted as seen once half of it is on screen, once per visit of the home.
  const { mutate: markShown } = useMutation(billingMutations.recordPlanOfferShown());
  const cardRef = useRef<HTMLDivElement>(null);
  const counted = useRef(false);
  useEffect(() => {
    const node = cardRef.current;
    if (!node || counted.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // The first report comes at once, whatever the ratio: wait for half on screen.
        const seen = entries.some((entry) => entry.intersectionRatio >= 0.5);
        if (counted.current || !seen) return;
        counted.current = true;
        observer.disconnect();
        markShown({ offer });
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [offer, markShown]);

  if (dismissal.isSuccess) return null;

  const titleKey =
    source === "service"
      ? period === "current"
        ? "titleCurrentCommission"
        : "titlePreviousCommission"
      : period === "current"
        ? "titleCurrentFees"
        : "titlePreviousFees";

  return (
    <HomeOfferTile
      ref={cardRef}
      tone="louez"
      // The plan's own mark, as the sidebar's plan badge shows it.
      mark={<HomeTileIconMark icon={planName === "Ultra" ? CrownIcon : AccentSparklesIcon} />}
      title={t(titleKey, { paid })}
      text={
        priceWithVat
          ? t("comparisonWithVat", { plan: planName, price, priceWithVat })
          : t("comparison", { plan: planName, price })
      }
      fullText
      action={
        <>
          <Button
            variant="link"
            size="sm"
            className={HOME_TILE_ACTION_CLASS}
            onClick={() => checkout.mutate({ affiliateReferral: readAffiliateReferral() })}
            isPending={checkout.isPending || checkout.isSuccess}
          >
            {t("cta", { plan: planName })}
            <ArrowRight />
          </Button>
          <span className="text-muted-foreground text-xs">{t("noCommitment")}</span>
        </>
      }
      dismiss={
        <HomeOfferDismiss
          label={t("dismiss")}
          disabled={dismissal.isPending}
          onDismiss={() => dismissal.mutate({})}
        />
      }
    >
      <Collapsible className="mt-2">
        <CollapsibleTrigger className="text-muted-foreground hover:text-foreground group flex items-center gap-1 text-xs">
          {t("detailsToggle")}
          <ChevronDown className="size-3.5 transition-transform group-data-[panel-open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <dl className="mt-3 space-y-3 text-sm sm:space-y-2">
            {[
              { term: t("detailsMonth"), value: month },
              {
                term: source === "service" ? t("detailsPaidCommission") : t("detailsPaidFees"),
                value: paid,
              },
              {
                term: t("detailsPlan", { plan: planName }),
                value: priceWithVat
                  ? t("detailsPlanPriceWithVat", { price, priceWithVat, vatRate })
                  : t("detailsPlanPrice", { price }),
              },
              { term: t("detailsSavings"), value: savings, strong: true },
            ].map(({ term, value, strong }) => (
              <div key={term} className="sm:grid sm:grid-cols-[12rem_1fr] sm:gap-6">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className={strong ? "font-medium" : undefined}>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground mt-3 text-xs">{t("detailsNote")}</p>
        </CollapsiblePanel>
      </Collapsible>
    </HomeOfferTile>
  );
};
