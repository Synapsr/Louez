"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { LateFee } from "@louez/api/contracts/late-fees";
import { Popover, PopoverDescription, PopoverPopup, PopoverTrigger } from "@louez/ui";

import { useLateFeeWords } from "@/hooks/use-late-fee-words";
import { reservationsQueries } from "@/lib/queries/reservations.queries";

import { useReservationMoney } from "./use-reservation-money";

interface LateFeeEstimateProps {
  reservationId: string;
  lateFee: LateFee;
  currency: string;
  /** The landing demos show what their fixture says. */
  readOnly: boolean;
}

/** The estimate moves with the clock: read again as often as the page's own clock turns. */
const REFRESH_MS = 60_000;

/**
 * What returning everything now would cost for its lateness, beside "Late by
 * …": the amount alone, its detail in a popover. Nothing when it costs nothing.
 */
export const LateFeeEstimate = ({
  reservationId,
  lateFee,
  currency,
  readOnly,
}: LateFeeEstimateProps) => {
  const t = useTranslations("dashboard.reservations.lateFee");
  const tTerms = useTranslations("common.lateFee");
  const money = useReservationMoney(currency);
  const { terms } = useLateFeeWords(currency);
  const query = useQuery({
    ...reservationsQueries.lateFeePreview({ id: reservationId }),
    enabled: !readOnly,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
  });

  const amount = Number(query.data ? query.data.computed : (lateFee.estimated?.amount ?? 0));
  const suggestedOnly = query.data?.suggestedOnly ?? lateFee.estimated?.suggestedOnly ?? false;
  if (amount <= 0) return null;

  return (
    <>
      {" · "}
      <Popover>
        <PopoverTrigger
          data-attr="reservation-detail.late-fee-estimate"
          aria-label={t("estimateLabel", { amount: money(amount) })}
          className="corner-s tabular-nums underline decoration-dotted decoration-1 underline-offset-4 outline-none hover:decoration-solid focus-visible:ring-2 focus-visible:ring-ring"
        >
          {money(amount)}
        </PopoverTrigger>
        <PopoverPopup side="bottom" align="start" className="max-w-72" aria-label={tTerms("title")}>
          <div className="space-y-m p-xs">
            <p className="flex items-baseline justify-between gap-xl text-body-m font-medium">
              {tTerms("title")}
              <span className="tabular-nums">{money(amount)}</span>
            </p>
            <PopoverDescription>
              {t(suggestedOnly ? "estimateSuggestedHelp" : "estimateHelp")}
            </PopoverDescription>
            <PopoverDescription>{terms(lateFee.ruleSnapshot).join(" ")}</PopoverDescription>
          </div>
        </PopoverPopup>
      </Popover>
    </>
  );
};
