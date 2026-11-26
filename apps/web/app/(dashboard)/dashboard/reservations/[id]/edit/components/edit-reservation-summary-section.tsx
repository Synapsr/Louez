"use client";

import type { ReactNode } from "react";

import { AlertTriangle, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Card, CardContent, CardHeader, CardTitle, Checkbox, Separator } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { CustomerIdentity } from "@/components/dashboard/customer-combobox";
import type { DashboardCustomer } from "@/components/dashboard/customer.types";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { getDetailedDuration } from "@/lib/utils/duration";
import { formatStoreDate } from "@/lib/utils/store-date";

import { useReservationDurationLabel } from "../../../new/hooks/use-reservation-duration-label";
import type { EditSummaryFigures } from "../hooks/use-edit-reservation-pricing";
import type { AvailabilityWarning, ReservationCalculations } from "../types";

interface EditReservationSummarySectionProps {
  customer: DashboardCustomer;
  startDate: Date | undefined;
  endDate: Date | undefined;
  timezone: string | null | undefined;
  /** How many units the lines hold. */
  itemCount: number;
  /** The lines' savings, as their struck prices show them (rates, discounts set on a line). */
  lineSavings: number;
  insuranceAmount: number;
  availabilityWarnings: AvailabilityWarning[];
  /** Totals tax included, stored now and about to be written (`editSummaryFigures`). */
  figures: EditSummaryFigures;
  originalDeposit: number;
  originalDeliveryFee: number;
  calculations: ReservationCalculations;
  deliveryFee: number;
  /** The reservation's currency: every amount is shown in it, at its precision. */
  currency: string;
  isLoading: boolean;
  isDeliveryCalculating: boolean;
  hasChanges: boolean;
  notifyCustomerByEmail: boolean;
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
      "flex min-h-7 items-center justify-between gap-3",
      tone === "saving" && "text-green-700 dark:text-green-500",
    )}
  >
    <span
      className={cn(
        "min-w-0",
        strong ? "text-foreground font-semibold" : tone !== "saving" && "text-muted-foreground",
      )}
    >
      {label}
    </span>
    <span
      className={cn(
        "tabular-nums",
        tone === "muted" && "text-muted-foreground",
        strong && "text-foreground font-semibold",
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
  customer,
  startDate,
  endDate,
  timezone,
  itemCount,
  lineSavings,
  insuranceAmount,
  availabilityWarnings,
  figures,
  originalDeposit,
  originalDeliveryFee,
  calculations,
  deliveryFee,
  currency,
  isLoading,
  isDeliveryCalculating,
  hasChanges,
  notifyCustomerByEmail,
  onNotifyCustomerByEmailChange,
  hasScheduleChanges,
  onSave,
}: EditReservationSummarySectionProps) => {
  const t = useTranslations("dashboard.reservations");
  const tForm = useTranslations("dashboard.reservations.manualForm");
  const { intl: formatLocale } = useFormatLocale();
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);
  const { difference, balance } = figures;
  const tz = timezone ?? undefined;

  const hasPeriod = Boolean(startDate && endDate && endDate > startDate);
  const detailedDuration = hasPeriod && startDate && endDate ? getDetailedDuration(startDate, endDate) : null;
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
  };

  return (
    <Card className="lg:sticky lg:top-24">
      <CardHeader>
        <CardTitle render={<h2 />}>{t("edit.summary")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Who and when, as the new reservation's recap shows them. */}
        <div className="flex min-w-0 items-center gap-3 text-sm">
          <CustomerIdentity customer={customer} />
        </div>

        {hasPeriod && startDate && endDate && (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{tForm("startDate")}</span>
              <span className="tabular-nums">
                {formatStoreDate(startDate, tz, "d MMM yyyy HH:mm", formatLocale)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{tForm("endDate")}</span>
              <span className="tabular-nums">
                {formatStoreDate(endDate, tz, "d MMM yyyy HH:mm", formatLocale)}
              </span>
            </div>
            <div className="flex justify-between gap-2 font-medium">
              <span>{tForm("duration")}</span>
              <span>{durationLabel}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{tForm("steps.products")}</span>
              <span className="tabular-nums">{t("itemsCount", { count: itemCount })}</span>
            </div>
          </div>
        )}

        <Separator />

        {/* The amounts, in the order they are reckoned, one height per row. */}
        <div className="text-sm">
          {lineSavings > 0 && (
            <Row label={tForm("originalPrice")} tone="muted">
              {money(calculations.subtotal + lineSavings)}
            </Row>
          )}
          {lineSavings > 0 && (
            <Row label={tForm("totalSavings")} tone="saving">
              -{money(lineSavings)}
            </Row>
          )}
          <Row label={tForm("subtotal")} strong>
            {money(calculations.subtotal)}
          </Row>
          <div className="h-2" />
          {insuranceAmount > 0 && (
            <Row label={tForm("tulipInsurance.title")}>{money(insuranceAmount)}</Row>
          )}
          {(deliveryFee > 0 || originalDeliveryFee > 0) && (
            <Row label={t("edit.delivery.deliveryFee")}>
              {originalDeliveryFee !== deliveryFee && originalDeliveryFee > 0 && (
                <span className="text-muted-foreground mr-2 line-through">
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

          <Separator className="my-2" />
          <div className="flex min-h-8 items-center justify-between gap-3 text-base font-semibold">
            <span>{tForm("total")}</span>
            <span className="tabular-nums">{money(figures.after)}</span>
          </div>

          {/* What the edit changes against what was stored: the total before,
              the difference, and what it means for the money. */}
          <Row label={t("edit.before")} tone="muted">
            {money(figures.before)}
          </Row>
          <div className="flex min-h-7 items-center justify-between gap-3">
            <span className="font-medium">{t("edit.difference")}</span>
            <span
              className={cn(
                "font-semibold tabular-nums",
                difference > 0 && "text-green-700 dark:text-green-500",
                difference < 0 && "text-red-600 dark:text-red-500",
              )}
            >
              {difference > 0 ? "+" : ""}
              {money(difference)}
            </span>
          </div>
          {/* What the edit leaves to give back or to pay, from what was paid, not the difference. */}
          {difference !== 0 && balance && (
            <p className="text-muted-foreground mt-1 text-xs">
              {balance.kind === "refund"
                ? t("edit.adjustmentNegative", { amount: money(balance.amount) })
                : t("payment.rentalRemaining", { formattedAmount: money(balance.amount) })}
            </p>
          )}

          {/* The deposit is held, not charged: after the total, on its own tinted row. */}
          <div className="bg-muted/60 -mx-3 mt-3 rounded-lg px-3 py-1">
            <Row label={t("edit.deposit")}>
              {originalDeposit !== calculations.deposit && (
                <span className="text-muted-foreground mr-2 line-through">
                  {money(originalDeposit)}
                </span>
              )}
              {money(calculations.deposit)}
            </Row>
          </div>
        </div>

        {availabilityWarnings.length > 0 && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-1.5 text-amber-700 dark:text-amber-400">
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
              className="h-7 shrink-0 px-2 text-xs max-sm:h-11"
              onClick={scrollToFirstConflict}
            >
              {t("edit.seeConflict")}
            </Button>
          </div>
        )}

        <Separator />

        <label
          htmlFor="notifyCustomerByEmailSummary"
          className={cn(
            // A tinted surface, no frame inside the card.
            "flex items-start gap-3 rounded-xl p-3 text-sm",
            hasChanges ? "cursor-pointer bg-muted/50" : "cursor-not-allowed bg-muted/30",
          )}
        >
          <Checkbox
            id="notifyCustomerByEmailSummary"
            checked={notifyCustomerByEmail}
            disabled={!hasChanges || isLoading}
            onCheckedChange={(checked) => onNotifyCustomerByEmailChange(checked === true)}
            className="mt-0.5"
          />
          <span className="space-y-1">
            <span className="block font-medium">{t("edit.notifyCustomerByEmail")}</span>
            {/* What the e-mail will say, only once it is going to be sent. */}
            {(!hasChanges || notifyCustomerByEmail) && (
              <span className="text-muted-foreground block text-xs">
                {!hasChanges
                  ? t("edit.notifyCustomerDisabledHelp")
                  : hasScheduleChanges
                    ? t("edit.notifyCustomerScheduleHelp")
                    : t("edit.notifyCustomerHelp")}
              </span>
            )}
          </span>
        </label>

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
