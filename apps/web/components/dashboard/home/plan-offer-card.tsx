"use client";

import { useEffect, useRef, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import type { PlanOfferView } from "@louez/api/contracts/billing";

import { readAffiliateReferral } from "@/lib/acquisition/klibon-browser";
import { apiErrorKey } from "@/lib/orpc/errors";
import { billingMutations } from "@/lib/queries/billing.queries";

import { HomeOfferDismiss } from "./home-offer-dismiss";
import { HomeOfferTile } from "./home-offer-tile";
import { PlanOfferVignette } from "./home-offer-vignettes";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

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
  /** The same rounded to the unit: the title's figure, read at a glance. */
  savingsRounded: string;
  /** What the store paid, rounded to the unit: the vignette's tall bar. */
  paidRounded: string;
  /** The plan's price with VAT, rounded to the unit: the vignette's short bar. */
  planPriceRounded: string;
  /** The plan's price with VAT over what the store paid (0 to 1): the vignette's short bar. */
  planShare: number;
}

/**
 * The plan offer on the home, kept minimal: what the plan would have saved as
 * its figure, one short line, "Passer à Pro" opening Stripe's Checkout, and a
 * light button opening the calculation in a dialog. Closing it hides it 30
 * days for the whole store; it stays until the close is saved.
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
  savingsRounded,
  paidRounded,
  planPriceRounded,
  planShare,
}: PlanOfferCardProps) => {
  const t = useTranslations("dashboard.home.planOffer");
  const tCommon = useTranslations("common");
  const [detailsOpen, setDetailsOpen] = useState(false);
  // An offer to buy: never inside the Louez app (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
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

  if (dismissal.isSuccess || !purchasesAllowed) return null;

  const startCheckout = () => checkout.mutate({ affiliateReferral: readAffiliateReferral() });
  const checkoutPending = checkout.isPending || checkout.isSuccess;

  return (
    <>
      <HomeOfferTile
        ref={cardRef}
        tone="louez"
        vignette={
          <PlanOfferVignette
            planName={planName}
            paid={paidRounded}
            planPrice={planPriceRounded}
            planShare={planShare}
          />
        }
        // The saving rounded, as the bars beside it: the dialog has it to the cent.
        title={t("title", { plan: planName, savings: savingsRounded })}
        text={t(period === "current" ? "textCurrent" : "textPrevious")}
        actions={
          <>
            <Button size="sm" onClick={startCheckout} isPending={checkoutPending}>
              {t("cta", { plan: planName })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDetailsOpen(true)}>
              {t("detailsToggle")}
            </Button>
          </>
        }
        dismiss={
          <HomeOfferDismiss
            label={t("dismiss")}
            disabled={dismissal.isPending}
            onDismiss={() => dismissal.mutate({})}
          />
        }
      />
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("detailsToggle")}</DialogTitle>
            {/* What the figures below leave out; the figures themselves are the list. */}
            <DialogDescription>{t("detailsNote")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <DescriptionList layout="stacked" className="sm:gap-m">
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
                <DescriptionItem
                  key={term}
                  className="gap-zero sm:grid sm:grid-cols-[10rem_1fr] sm:gap-xl"
                >
                  <DescriptionTerm>{term}</DescriptionTerm>
                  <DescriptionDetails className={strong ? "font-medium" : undefined}>
                    {value}
                  </DescriptionDetails>
                </DescriptionItem>
              ))}
            </DescriptionList>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>{tCommon("close")}</DialogClose>
            <Button onClick={startCheckout} isPending={checkoutPending}>
              {t("cta", { plan: planName })}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
};
