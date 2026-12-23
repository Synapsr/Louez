"use client";

import type { ReactNode } from "react";

import { AlertTriangle, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  Separator,
  Spinner,
} from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { ResponsiveStoreDate } from "@/components/shared/responsive-store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { getDetailedDuration } from "@/lib/utils/duration";

import {
  NewReservationInsuranceControl,
  type NewReservationTulipInsurance,
} from "../../../new/components/new-reservation-tulip-insurance";
import {
  NewReservationSummaryPickupDayUnbilledRow,
  type PickupDayUnbilledSummaryControl,
} from "../../../new/components/new-reservation-summary-pickup-day-unbilled-row";
import { useReservationDurationLabel } from "../../../new/hooks/use-reservation-duration-label";
import type { TulipInsuranceDisplay } from "../../../new/utils/tulip-line-insurance";
import type { EditSummaryFigures } from "../hooks/use-edit-reservation-pricing";
import type { AvailabilityWarning, ReservationCalculations } from "../types";

interface EditReservationSummarySectionProps {
  startDate: Date | undefined;
  endDate: Date | undefined;
  timezone: string | null | undefined;
  /** How many units the lines hold. */
  itemCount: number;
  /** The lines' savings, as their struck prices show them (rates, discounts set on a line). */
  lineSavings: number;
  /** The insurance's row in the amounts: « Assurance (N) » and its price. */
  insuranceDisplay: TulipInsuranceDisplay;
  /** The products' insurance, above the e-mail notice, as at creation; none without Tulip. */
  insurance?: NewReservationTulipInsurance;
  /** What the insurance says when it cannot be changed (a period already started). */
  insuranceLockedLabel?: string;
  /** What saving does to the insurance (a started period takes it off). */
  insuranceWarning?: string;
  availabilityWarnings: AvailabilityWarning[];
  /** Totals tax included, stored now and about to be written (`editSummaryFigures`). */
  figures: EditSummaryFigures;
  originalDeposit: number;
  originalDeliveryFee: number;
  calculations: ReservationCalculations;
  /** "Don't bill the pickup day", under the subtotal; null where it is not offered. */
  pickupDayUnbilled: PickupDayUnbilledSummaryControl | null;
  deliveryFee: number;
  /** The reservation's currency: every amount is shown in it, at its precision. */
  currency: string;
  isLoading: boolean;
  isDeliveryCalculating: boolean;
  hasChanges: boolean;
  notifyCustomerByEmail: boolean;
  /** Opens the e-mail the save will send, shown once the notice is on. */
  emailPreview?: ReactNode;
  onNotifyCustomerByEmailChange: (checked: boolean) => void;
  hasScheduleChanges: boolean;
  onSave: () => void;
}

/** One line of the amounts: its label on the left, its figure on the right, one height for all. */
const Row = ({
  label,
  children,
  tone,
  strong = false,
}: {
  label: ReactNode;
  children: ReactNode;
  tone?: "muted" | "saving";
  strong?: boolean;
}) => (
  <div
    className={cn(
      "flex min-h-7 items-center justify-between gap-l",
      tone === "saving" && "text-success-ink",
    )}
  >
    <span
      className={cn(
        "min-w-0",
        strong ? "text-foreground font-heavy" : tone !== "saving" && "text-muted-foreground",
      )}
    >
      {label}
    </span>
    <span
      className={cn(
        "tabular-nums",
        tone === "muted" && "text-muted-foreground",
        strong && "text-foreground font-heavy",
      )}
    >
      {children}
    </span>
  </div>
);

/**
 * The edit's recap, as a new reservation's reads: who, when, the amounts in
 * the order they are reckoned, the total; then what the edit changes against
 * what was stored, the deposit, and saving.
 */
export const EditReservationSummarySection = ({
  startDate,
  endDate,
  timezone,
  itemCount,
  lineSavings,
  insuranceDisplay,
  insurance,
  insuranceLockedLabel,
  insuranceWarning,
  availabilityWarnings,
  figures,
  originalDeposit,
  originalDeliveryFee,
  calculations,
  pickupDayUnbilled,
  deliveryFee,
  currency,
  isLoading,
  isDeliveryCalculating,
  hasChanges,
  notifyCustomerByEmail,
  emailPreview,
  onNotifyCustomerByEmailChange,
  hasScheduleChanges,
  onSave,
}: EditReservationSummarySectionProps) => {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const tInsurance = useTranslations("dashboard.reservations.manualForm.tulipInsurance");
  const { intl: formatLocale } = useFormatLocale();
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);
  const { difference, balance } = figures;
  const tz = timezone ?? undefined;

  const hasPeriod = Boolean(startDate && endDate && endDate > startDate);
  const detailedDuration =
    hasPeriod && startDate && endDate ? getDetailedDuration(startDate, endDate) : null;
  const durationLabel = useReservationDurationLabel(
    detailedDuration,
    detailedDuration ? detailedDuration.days : 0,
  );

  const scrollToFirstConflict = () => {
    const target = document.getElementById(
      `edit-item-product-${availabilityWarnings[0]?.productId}`,
    );
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "center",
    });
    // The line lights up once there, so "View" lands somewhere you can see.
    if (target) {
      target.removeAttribute("data-flash");
      requestAnimationFrame(() => target.setAttribute("data-flash", ""));
      window.setTimeout(() => target.removeAttribute("data-flash"), 1800);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle render={<h2 />}>{t("edit.summary")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-xxl">
        {hasPeriod && startDate && endDate && (
          <div className="space-y-xs text-body-m">
            {/* The label keeps its width; the date takes the rest of the row,
                in full where it fits, its day abbreviated where not. */}
            <div className="flex items-baseline justify-between gap-m">
              <span className="text-muted-foreground shrink-0">{tForm("startDate")}</span>
              <ResponsiveStoreDate
                date={startDate}
                timezone={tz}
                className="flex-1 text-end tabular-nums"
              />
            </div>
            <div className="flex items-baseline justify-between gap-m">
              <span className="text-muted-foreground shrink-0">{tForm("endDate")}</span>
              <ResponsiveStoreDate
                date={endDate}
                timezone={tz}
                className="flex-1 text-end tabular-nums"
              />
            </div>
            <div className="flex justify-between gap-m font-medium">
              <span>{tForm("duration")}</span>
              <span>{durationLabel}</span>
            </div>
            <div className="flex justify-between gap-m">
              <span className="text-muted-foreground">{tForm("steps.products")}</span>
              <span className="tabular-nums">{t("itemsCount", { count: itemCount })}</span>
            </div>
          </div>
        )}

        <Separator />

        {/* The amounts, in the order they are reckoned, one height per row. */}
        <div className="text-body-m">
          {lineSavings > 0 && (
            <Row label={tForm("originalPrice")} tone="muted">
              {money(calculations.linesSubtotal + lineSavings)}
            </Row>
          )}
          {lineSavings > 0 && (
            <Row label={tForm("totalSavings")} tone="saving">
              -{money(lineSavings)}
            </Row>
          )}
          {/* The products alone: the insurance has its own row under it.
              Prices before tax: « Sous-total HT ». */}
          <Row label={figures.subtotalExclTax ? t("subtotalExclTax") : tForm("subtotal")} strong>
            {money(calculations.linesSubtotal)}
          </Row>
          <div className="h-2" />
          {/* The pickup day billed or not: it sets the subtotal right above. */}
          {pickupDayUnbilled && (
            <NewReservationSummaryPickupDayUnbilledRow {...pickupDayUnbilled} />
          )}
          {insuranceDisplay.state !== "none" && (
            <Row
              label={
                insuranceDisplay.state === "amount" && insuranceDisplay.estimated
                  ? tInsurance("summaryLabelEstimated", { count: insuranceDisplay.insuredCount })
                  : tInsurance("summaryLabel", { count: insuranceDisplay.insuredCount })
              }
              tone={
                insuranceDisplay.state === "amount" || insuranceDisplay.state === "included"
                  ? undefined
                  : "muted"
              }
            >
              {insuranceDisplay.state === "amount" ? (
                money(insuranceDisplay.amount)
              ) : insuranceDisplay.state === "included" ? (
                tInsurance("summaryIncluded")
              ) : insuranceDisplay.state === "loading" ? (
                <Spinner className="text-muted-foreground size-4" />
              ) : insuranceDisplay.state === "awaitingCustomer" ? (
                tInsurance("summaryAwaitingCustomer")
              ) : (
                "—"
              )}
            </Row>
          )}
          {(deliveryFee > 0 || originalDeliveryFee > 0) && (
            <Row label={t("edit.delivery.deliveryFee")}>
              {originalDeliveryFee !== deliveryFee && originalDeliveryFee > 0 && (
                <span className="text-muted-foreground mr-m line-through">
                  {money(originalDeliveryFee)}
                </span>
              )}
              {money(deliveryFee)}
            </Row>
          )}
          {figures.discount > 0 && (
            <Row label={tForm("globalDiscount.label")} tone="saving">
              -{money(figures.discount)}
            </Row>
          )}
          {figures.taxLines && <Row label={tForm("taxLine")}>{money(figures.taxLines.tax)}</Row>}

          <Separator className="my-m" />
          <div className="flex min-h-8 items-center justify-between gap-l text-body-l font-heavy">
            <span>{tForm("total")}</span>
            <span className="tabular-nums">{money(figures.after)}</span>
          </div>

          {/* What the edit changes against what was stored: the total before,
              the difference, and what it means for the money. */}
          <Row label={t("edit.before")} tone="muted">
            {money(figures.before)}
          </Row>
          <div className="flex min-h-7 items-center justify-between gap-l">
            <span className="font-medium">{t("edit.difference")}</span>
            <span
              className={cn(
                "font-heavy tabular-nums",
                difference > 0 && "text-success-ink",
                difference < 0 && "text-destructive",
              )}
            >
              {difference > 0 ? "+" : ""}
              {money(difference)}
            </span>
          </div>
          {/* What the edit leaves to give back or to pay, from what was paid, not the difference. */}
          {difference !== 0 && balance && (
            <p className="text-muted-foreground mt-xs text-body-s">
              {balance.kind === "refund"
                ? t("edit.adjustmentNegative", { amount: money(balance.amount) })
                : t("payment.rentalRemaining", { formattedAmount: money(balance.amount) })}
            </p>
          )}

          {/* The deposit is held, not charged: after the total, on its own tinted row. */}
          <div className="bg-muted -mx-l mt-l corner-m px-l py-xs">
            <Row label={t("edit.deposit")}>
              {originalDeposit !== calculations.deposit && (
                <span className="text-muted-foreground mr-m line-through">
                  {money(originalDeposit)}
                </span>
              )}
              {money(calculations.deposit)}
            </Row>
          </div>
          {/* A conflict right under the deposit, on the same inset. */}
          {availabilityWarnings.length > 0 && (
            <div className="-mx-l mt-s flex items-center justify-between gap-m corner-m bg-warning/10 py-xs ps-l pe-xs text-body-m">
              <span className="flex min-w-0 items-center gap-s font-medium text-warning-ink">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {t("edit.availabilityConflicts", {
                    count: availabilityWarnings.length,
                  })}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                touch
                className="shrink-0 text-warning-ink hover:text-warning-ink"
                onClick={scrollToFirstConflict}
              >
                {t("edit.seeConflict")}
              </Button>
            </div>
          )}
        </div>

        <Separator />

        {/* The products' insurance, above the e-mail notice, as at creation. */}
        {insurance && (
          <NewReservationInsuranceControl
            insurance={insurance}
            lockedLabel={insuranceLockedLabel}
            warning={insuranceWarning}
          />
        )}

        {/* A tinted surface, no frame inside the card; the e-mail's preview beside it. */}
        <div
          className={cn(
            "flex items-start gap-m corner-l p-l text-body-m",
            hasChanges ? "bg-muted" : "bg-muted/60",
          )}
        >
          <label
            htmlFor="notifyCustomerByEmailSummary"
            className={cn(
              "flex min-w-0 flex-1 items-start gap-l",
              hasChanges ? "cursor-pointer" : "cursor-not-allowed",
            )}
          >
            <Checkbox
              id="notifyCustomerByEmailSummary"
              checked={notifyCustomerByEmail}
              disabled={!hasChanges || isLoading}
              onCheckedChange={(checked) => onNotifyCustomerByEmailChange(checked === true)}
              className="mt-xxs"
            />
            <span className="space-y-xs">
              <span className="block font-medium">{t("edit.notifyCustomerByEmail")}</span>
              {/* What the e-mail will say, only once it is going to be sent. */}
              {(!hasChanges || notifyCustomerByEmail) && (
                <span className="text-muted-foreground block text-body-s">
                  {!hasChanges
                    ? t("edit.notifyCustomerDisabledHelp")
                    : hasScheduleChanges
                      ? t("edit.notifyCustomerScheduleHelp")
                      : t("edit.notifyCustomerHelp")}
                </span>
              )}
            </span>
          </label>
          {hasChanges && notifyCustomerByEmail && emailPreview}
        </div>

        <Button
          className="w-full"
          size="lg"
          onClick={onSave}
          isPending={isLoading}
          disabled={isDeliveryCalculating || !hasChanges}
        >
          <ChevronRight data-slot="icon" />
          {t("edit.save")}
        </Button>
      </CardContent>
    </Card>
  );
};
