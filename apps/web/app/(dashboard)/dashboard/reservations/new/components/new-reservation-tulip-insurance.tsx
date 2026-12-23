"use client";

import { Lock, Shield } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Spinner, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { TulipInsuranceDisplay } from "../utils/tulip-line-insurance";

/** The insurance of a new reservation, as its products' chips and the summary read it. */
export interface NewReservationTulipInsurance {
  /** The team chooses (optional mode); required mode insures without a choice. */
  canChoose: boolean;
  insurableCount: number;
  isInsured: (productId: string) => boolean;
  onToggle: (productId: string) => void;
  onSetAll: (insured: boolean) => void;
  display: TulipInsuranceDisplay;
  quoteErrorMessage: string | null;
}

/**
 * The chip on an insurable product: « Assurable » to protect it, « Assuré »
 * to take it out again, a tooltip saying what the click does. Required mode
 * shows it insured, locked.
 */
export const TulipInsuranceChip = ({
  insured,
  locked,
  lockedHint,
  onToggle,
}: {
  insured: boolean;
  locked: boolean;
  /** Why it is locked, when it is not the store's required insurance. */
  lockedHint?: string;
  onToggle: () => void;
}) => {
  const t = useTranslations("dashboard.reservations.manualForm.tulipInsurance");
  const Icon = locked ? Lock : Shield;
  const className = cn(
    "inline-flex h-6 shrink-0 items-center gap-xs corner-full px-m text-body-s font-medium whitespace-nowrap",
    "focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
    insured
      ? "bg-foreground text-background"
      : "bg-card shadow-hairline text-muted-foreground hover:text-foreground",
  );

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          locked ? (
            <span className={className} />
          ) : (
            <button
              type="button"
              aria-pressed={insured}
              data-attr="reservation-insurance-product"
              className={className}
              onClick={onToggle}
            />
          )
        }
      >
        <Icon aria-hidden className={cn("size-3", insured && !locked && "fill-current")} />
        {insured ? t("assuredProduct") : t("insurableProduct")}
      </TooltipTrigger>
      <TooltipContent>
        {locked
          ? (lockedHint ?? t("lockedHint"))
          : insured
            ? t("chipRemoveHint")
            : t("chipInsureHint")}
      </TooltipContent>
    </Tooltip>
  );
};

/**
 * The insurance in the summary column, above the confirmation e-mail: how
 * many products are covered, with « Tout assurer » / « Tout retirer » while
 * the team chooses. Nothing when the reservation has no insurable product.
 */
export const NewReservationInsuranceControl = ({
  insurance,
  lockedLabel,
  warning,
}: {
  insurance: NewReservationTulipInsurance;
  /** What it says when the team cannot choose for another reason than required mode. */
  lockedLabel?: string;
  /** A consequence to say under it (an edit's started period takes the insurance off). */
  warning?: string;
}) => {
  const t = useTranslations("dashboard.reservations.manualForm.tulipInsurance");
  const { display, insurableCount, canChoose } = insurance;
  if (insurableCount === 0) {
    // No insurable product left to choose: only the warning, when there is one.
    return warning ? (
      <div className="flex gap-m text-body-s" data-attr="reservation-insurance">
        <Shield aria-hidden className="text-warning-ink mt-xxs size-4 shrink-0" />
        <p role="status" className="text-warning-ink min-w-0">
          {warning}
        </p>
      </div>
    ) : null;
  }

  const insuredCount = display.state === "none" ? 0 : display.insuredCount;
  const allInsured = insuredCount === insurableCount;
  const label = !canChoose
    ? (lockedLabel ?? t("controlRequired"))
    : insuredCount === 0
      ? t("controlInsurable", { count: insurableCount })
      : allInsured
        ? t("controlAll", { count: insuredCount })
        : t("controlSome", { insured: insuredCount, count: insurableCount });

  return (
    <div className="space-y-xxs" data-attr="reservation-insurance">
      <div className="flex min-h-8 items-center gap-m text-body-m">
        <Shield aria-hidden className="text-muted-foreground size-4 shrink-0" />
        <span className="text-muted-foreground min-w-0 flex-1">{label}</span>
        {canChoose && (
          <Button
            type="button"
            variant="link"
            size="sm"
            data-attr="reservation-insurance-all"
            className="h-auto shrink-0 p-0! text-body-m in-[.theme-lagon]:text-body-m"
            onClick={() => insurance.onSetAll(!allInsured)}
          >
            {allInsured ? t("removeAll") : t("insureAll")}
          </Button>
        )}
      </div>
      {/* The quote failed: said with the reason, also when the amount shown
          is the one stored before (an edit), so it does not pass for current. */}
      {insuredCount > 0 && display.state !== "loading" && insurance.quoteErrorMessage && (
        <p role="status" className="text-warning-ink ps-xxl text-body-s">
          {display.state === "amount" && `${t("recalcFailed")} `}
          {insurance.quoteErrorMessage}
        </p>
      )}
      {warning && (
        <p role="status" className="text-warning-ink ps-xxl text-body-s">
          {warning}
        </p>
      )}
    </div>
  );
};

/**
 * The insurance's row in a summary: « Assurance (N) » and its amount (« ·
 * estimée » before the customer is chosen), « Incluse », or why there is no
 * price. Nothing when nothing is insured.
 */
export const useTulipInsuranceSummaryRow = (display: TulipInsuranceDisplay) => {
  const t = useTranslations("dashboard.reservations.manualForm.tulipInsurance");
  const formatMoney = useFormatMoney();
  if (display.state === "none") return null;
  const label = t("summaryLabel", { count: display.insuredCount });
  switch (display.state) {
    case "amount":
      return {
        label: display.estimated
          ? t("summaryLabelEstimated", { count: display.insuredCount })
          : label,
        value: formatMoney(display.amount),
        muted: false,
      };
    case "included":
      return { label, value: t("summaryIncluded"), muted: false };
    case "awaitingCustomer":
      return { label, value: t("summaryAwaitingCustomer"), muted: true };
    case "loading":
      return { label, value: <Spinner className="text-muted-foreground size-4" />, muted: true };
    case "unavailable":
      return { label, value: "—", muted: true };
  }
};
