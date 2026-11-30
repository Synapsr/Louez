"use client";

import { Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Separator,
} from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { CustomerIdentity } from "@/components/dashboard/customer-combobox";
import { useReservationDurationLabel } from "../hooks/use-reservation-duration-label";
import type { Customer, DetailedDuration, ReservationStepId } from "../types";
import { AmountActionSlot, AmountRow } from "./new-reservation-summary-amount-row";
import { NewReservationSummaryDepositRow } from "./new-reservation-summary-deposit-row";
import { NewReservationSummaryDiscountRow } from "./new-reservation-summary-discount-row";

export type ReservationSectionId = Exclude<ReservationStepId, "confirm">;

export interface ReservationDiscount {
  mode: "amount" | "percent";
  value: number | null;
}

interface NewReservationSummaryPanelProps {
  selectedCustomer: Customer | undefined;
  /** True while the selected customer was created from this form. */
  isNewCustomer: boolean;
  startDate: Date | undefined;
  endDate: Date | undefined;
  duration: number;
  detailedDuration: DetailedDuration | null;
  timezone: string | undefined;
  itemCount: number;
  isDeliveryEnabled: boolean;
  isDeliveryReady: boolean;
  subtotal: number;
  /** Before tiered rates and packages; equal to the subtotal when nothing was saved. */
  originalSubtotal: number;
  totalSavings: number;
  tulipInsuranceAmount: number;
  isTulipInsuranceQuoteLoading: boolean;
  deliveryFee: number;
  /** The total the creation writes, tax included: the tax engine's. */
  total: number;
  /** Taxes on: the mode the prices read in, and the tax added on top of prices given before tax. */
  taxDisplay: { mode: "inclusive" | "exclusive"; taxOnTop: number } | null;
  deposit: number;
  discount: ReservationDiscount;
  /** Discount resolved in currency units, already clamped to the subtotal. */
  discountAmount: number;
  onDiscountChange: (discount: ReservationDiscount) => void;
  depositOverride: number | null;
  onDepositOverrideChange: (value: number | null) => void;
  sendConfirmationEmail: boolean;
  onSendConfirmationEmailChange: (checked: boolean) => void;
}

export function NewReservationSummaryPanel({
  selectedCustomer,
  isNewCustomer,
  startDate,
  endDate,
  duration,
  detailedDuration,
  timezone,
  itemCount,
  isDeliveryEnabled,
  isDeliveryReady,
  subtotal,
  originalSubtotal,
  totalSavings,
  tulipInsuranceAmount,
  isTulipInsuranceQuoteLoading,
  deliveryFee,
  total,
  taxDisplay,
  deposit,
  discount,
  discountAmount,
  onDiscountChange,
  depositOverride,
  onDepositOverrideChange,
  sendConfirmationEmail,
  onSendConfirmationEmailChange,
}: NewReservationSummaryPanelProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCheckout = useTranslations("storefront.checkout");
  const tReservations = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();

  const isCustomerDone = Boolean(selectedCustomer);
  const isPeriodDone = Boolean(startDate && endDate && endDate > startDate);

  // Filled sections show their content below; "Prêt" says when all are: a
  // customer, the dates and an item (one section), the delivery if offered.
  const isReady =
    isCustomerDone &&
    isPeriodDone &&
    itemCount > 0 &&
    (!isDeliveryEnabled || isDeliveryReady);


  const durationLabel = useReservationDurationLabel(detailedDuration, duration);

  return (
    <Card>
      {/* Below `lg` this card sheds its recap half — the confirmation sheet
          owns that job now — and keeps only the three controls that live
          nowhere else. Swapped in CSS rather than JS so the heading never
          flashes the wrong wording during hydration. */}
      {/* The "Prêt" badge is hidden below lg: one column there, or the title is squeezed beside its description. */}
      <CardHeader className="max-lg:has-data-[slot=card-action]:grid-cols-1">
        <CardTitle>
          <span className="max-lg:hidden">{t("confirmTitle")}</span>
          <span className="lg:hidden">{t("adjustmentsTitle")}</span>
        </CardTitle>
        <CardDescription>
          <span className="max-lg:hidden">{t("confirmDescription")}</span>
          <span className="lg:hidden">{t("adjustmentsDescription")}</span>
        </CardDescription>
        {/* Everything filled: said once, beside the title, in the colour of done. */}
        {isReady && (
          <CardAction className="max-lg:hidden">
            <Badge variant="success" className="gap-1">
              <Check className="size-3" />
              {t("ready")}
            </Badge>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Customer recap — duplicated by the confirmation sheet on a phone. */}
        {selectedCustomer && (
          <div className="max-lg:hidden flex min-w-0 items-center gap-3 text-sm">
            {/* The picker's own avatar and lines, so the customer reads the same. */}
            <CustomerIdentity customer={selectedCustomer} />
            {isNewCustomer && (
              <Badge variant="progress" className="h-5 shrink-0 px-1.5 text-[10px]">
                {t("newCustomerBadge")}
              </Badge>
            )}
          </div>
        )}

        {/* Period recap — duplicated by the confirmation sheet on a phone. */}
        {isPeriodDone && startDate && endDate && (
          <div className="max-lg:hidden space-y-1 pr-9 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{t("startDate")}</span>
              <span className="tabular-nums">
                {formatStoreDate(startDate, timezone, "d MMM yyyy HH:mm", formatLocale)}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{t("endDate")}</span>
              <span className="tabular-nums">
                {formatStoreDate(endDate, timezone, "d MMM yyyy HH:mm", formatLocale)}
              </span>
            </div>
            <div className="flex justify-between gap-2 font-medium">
              <span>{t("duration")}</span>
              <span>{durationLabel}</span>
            </div>
            {itemCount > 0 && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">{t("steps.products")}</span>
                <span className="tabular-nums">
                  {tReservations("itemsCount", { count: itemCount })}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Under the recap, once there is one; nothing to separate otherwise. */}
        {(selectedCustomer || isPeriodDone) && <Separator className="max-lg:hidden" />}

        {/* The page's only amounts, one column of figures: every row keeps the
            same slot at its end for its action (remove, edit), so no figure is
            pushed aside. */}
        {/* Rows of one height, close together; one equal step between the
            blocks: items, what is added or taken, the total, the deposit. */}
        <div className="text-sm">
          {/* The items' block, as main's totals read it, in the order it is
              reckoned: the price before savings; the savings; the
              subtotal they leave, green when savings brought it down. The
              subtotal is what the discount, the delivery and the total build on. */}
          {totalSavings > 0 && (
            <AmountRow label={t("originalPrice")} muted>
              {formatCurrency(originalSubtotal)}
            </AmountRow>
          )}
          {totalSavings > 0 && (
            <AmountRow label={t("totalSavings")} tone="saving">
              -{formatCurrency(totalSavings)}
            </AmountRow>
          )}
          <AmountRow label={t("subtotal")} strong>
            {formatCurrency(subtotal)}
          </AmountRow>
          {/* What follows is added to the subtotal or taken from it, down
              to the total. */}
          <div className="h-2" />
          {(tulipInsuranceAmount > 0 || isTulipInsuranceQuoteLoading) && (
            <AmountRow label={t("tulipInsurance.title")}>
              {isTulipInsuranceQuoteLoading ? (
                <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />
              ) : (
                formatCurrency(tulipInsuranceAmount)
              )}
            </AmountRow>
          )}
          {deliveryFee > 0 && (
            <AmountRow label={t("totalDeliveryFee")}>{formatCurrency(deliveryFee)}</AmountRow>
          )}

          <NewReservationSummaryDiscountRow
            discount={discount}
            discountAmount={discountAmount}
            onDiscountChange={onDiscountChange}
          />

          {taxDisplay?.mode === "exclusive" && (
            <AmountRow label={t("taxLine")}>{formatCurrency(taxDisplay.taxOnTop)}</AmountRow>
          )}

          <Separator className="my-2 mr-9" />
          <div className="flex min-h-8 items-center gap-2 text-base font-semibold">
            <span className="flex-1">{t("total")}</span>
            <span className="tabular-nums">{formatCurrency(total)}</span>
            <AmountActionSlot />
          </div>
          {taxDisplay && (
            <p className="text-muted-foreground text-xs">
              {tCheckout(taxDisplay.mode === "inclusive" ? "pricesIncludeTax" : "pricesExcludeTax")}
            </p>
          )}

          {/* The deposit is held, not charged: after the total, on its own
              tinted row, so it never reads as part of the sum. */}
          <div className="bg-muted/60 -mx-3 mt-2 rounded-lg px-3 py-1">
            <NewReservationSummaryDepositRow
              deposit={deposit}
              depositOverride={depositOverride}
              onDepositOverrideChange={onDepositOverrideChange}
            />
          </div>
        </div>

        <Separator />

        <div className="flex items-center space-x-2">
          <Checkbox
            id="sendConfirmationEmail"
            checked={sendConfirmationEmail}
            onCheckedChange={(checked) => onSendConfirmationEmailChange(checked === true)}
          />
          <label
            htmlFor="sendConfirmationEmail"
            className="text-muted-foreground min-w-0 cursor-pointer text-sm leading-tight"
          >
            {t("sendConfirmationEmail")}
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
