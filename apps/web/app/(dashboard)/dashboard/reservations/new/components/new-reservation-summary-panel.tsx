"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { Checkbox, Separator } from "@louez/ui";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { ReservationStepId } from "../types";
import type { ReservationRecapItemLine } from "../utils/recap-lines";
import { AmountActionSlot, AmountRow } from "./new-reservation-summary-amount-row";
import { NewReservationSummaryDepositRow } from "./new-reservation-summary-deposit-row";
import { NewReservationSummaryDiscountRow } from "./new-reservation-summary-discount-row";
import {
  NewReservationSummaryPickupDayUnbilledRow,
  type PickupDayUnbilledSummaryControl,
} from "./new-reservation-summary-pickup-day-unbilled-row";
import {
  NewReservationInsuranceControl,
  type NewReservationTulipInsurance,
  useTulipInsuranceSummaryRow,
} from "./new-reservation-tulip-insurance";

export type ReservationSectionId = Exclude<ReservationStepId, "confirm">;

export interface ReservationDiscount {
  mode: "amount" | "percent";
  value: number | null;
}

interface NewReservationSummaryPanelProps {
  /** What is rented, line by line, as the confirmation sheet lists it. */
  itemLines: ReservationRecapItemLine[];
  subtotal: number;
  /** "Don't bill the pickup day", under the subtotal; null where it changes no price. */
  pickupDayUnbilled: PickupDayUnbilledSummaryControl | null;
  /** Before tiered rates and packages; equal to the subtotal when nothing was saved. */
  originalSubtotal: number;
  totalSavings: number;
  /** The premium the customer pays (0 when included or not priced yet): part of the discount's base. */
  tulipInsuranceAmount: number;
  /** The insurance: its amount row, and its control above the confirmation e-mail. */
  tulipInsurance: NewReservationTulipInsurance;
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
  /** The page's two decisions (create, send a quote), closing the column. */
  actions: ReactNode;
}

/**
 * The new reservation's right column, flat like the page (piste A): what is
 * rented line by line, the amounts down to the total, the deposit held on its
 * own tinted row, the discount as a quiet link (rarely used), the
 * confirmation e-mail, then the two decisions. Sticky beside the page from
 * `lg`; under it on a phone, closing the page with its buttons.
 */
export function NewReservationSummaryPanel({
  itemLines,
  subtotal,
  pickupDayUnbilled,
  originalSubtotal,
  totalSavings,
  tulipInsuranceAmount,
  tulipInsurance,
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
  actions,
}: NewReservationSummaryPanelProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCheckout = useTranslations("storefront.checkout");
  const formatMoney = useFormatMoney();
  const insuranceRow = useTulipInsuranceSummaryRow(tulipInsurance.display);

  return (
    <section aria-labelledby="new-reservation-summary-title" className="space-y-xl">
      <h2 id="new-reservation-summary-title" className="text-body-l font-heavy">
        {t("confirmTitle")}
      </h2>

      {itemLines.length > 0 ? (
        <ul className="space-y-xs text-body-m">
          {itemLines.map((line) => (
            <li key={line.id} className="flex items-baseline gap-m">
              <span className="text-muted-foreground min-w-0 flex-1 truncate">
                {line.quantity} × {line.name}
                {line.attributes.length > 0 ? ` · ${line.attributes.join(", ")}` : ""}
              </span>
              <span className="tabular-nums">{formatMoney(line.total)}</span>
              {/* The amounts' column, as the rows below keep it. */}
              <AmountActionSlot />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-body-m">{t("summaryEmpty")}</p>
      )}

      <Separator />

      <div className="space-y-xl">
        {/* The page's only amounts, one column of figures: every row keeps the
            same slot at its end for its action (remove, edit), so no figure is
            pushed aside. */}
        {/* Rows of one height, close together; one equal step between the
            blocks: items, what is added or taken, the total, the deposit. */}
        <div className="text-body-m">
          {/* The items' block, as main's totals read it, in the order it is
              reckoned: the price before savings; the savings; the
              subtotal they leave. The
              subtotal is what the discount, the delivery and the total build on. */}
          {totalSavings > 0 && (
            <AmountRow label={t("originalPrice")} muted>
              {formatMoney(originalSubtotal)}
            </AmountRow>
          )}
          {totalSavings > 0 && (
            <AmountRow label={t("totalSavings")}>-{formatMoney(totalSavings)}</AmountRow>
          )}
          <AmountRow label={t("subtotal")} strong>
            {formatMoney(subtotal)}
          </AmountRow>
          {/* What follows is added to the subtotal or taken from it, down
              to the total. */}
          <div className="h-2" />
          {/* The pickup day billed or not: it sets the subtotal right above. */}
          {pickupDayUnbilled && (
            <NewReservationSummaryPickupDayUnbilledRow {...pickupDayUnbilled} inAmountColumn />
          )}
          {insuranceRow && (
            <AmountRow label={insuranceRow.label} muted={insuranceRow.muted}>
              {insuranceRow.value}
            </AmountRow>
          )}
          {/* The discount right under what it applies to (the items and the
              insurance), before the delivery it leaves untouched. */}
          <NewReservationSummaryDiscountRow
            discount={discount}
            discountAmount={discountAmount}
            discountBase={subtotal + tulipInsuranceAmount}
            onDiscountChange={onDiscountChange}
          />
          {deliveryFee > 0 && (
            <AmountRow label={t("totalDeliveryFee")}>{formatMoney(deliveryFee)}</AmountRow>
          )}

          {taxDisplay?.mode === "exclusive" && (
            <AmountRow label={t("taxLine")}>{formatMoney(taxDisplay.taxOnTop)}</AmountRow>
          )}

          <Separator className="my-m mr-[calc(var(--space-xxl)*1.5)]" />
          <div className="flex min-h-8 items-center gap-m text-body-l font-heavy">
            <span className="flex-1">{t("total")}</span>
            <span className="tabular-nums">{formatMoney(total)}</span>
            <AmountActionSlot />
          </div>
          {taxDisplay && (
            <p className="text-muted-foreground text-body-s">
              {tCheckout(taxDisplay.mode === "inclusive" ? "pricesIncludeTax" : "pricesExcludeTax")}
            </p>
          )}

          {/* The deposit is held, not charged: after the total, on its own
              tinted row, so it never reads as part of the sum. */}
          <div className="bg-muted -mx-m mt-m corner-m px-m py-xs">
            <NewReservationSummaryDepositRow
              deposit={deposit}
              depositOverride={depositOverride}
              onDepositOverrideChange={onDepositOverrideChange}
            />
          </div>
        </div>

        <Separator />

        {/* What the reservation insures, chosen per product on its chip or
            all at once here, beside the other choices before sending. */}
        <NewReservationInsuranceControl insurance={tulipInsurance} />

        <div className="flex items-center space-x-m" data-attr="reservation-send-confirmation">
          <Checkbox
            id="sendConfirmationEmail"
            checked={sendConfirmationEmail}
            onCheckedChange={(checked) => onSendConfirmationEmailChange(checked === true)}
          />
          <label
            htmlFor="sendConfirmationEmail"
            className="text-muted-foreground min-w-0 cursor-pointer text-body-m"
          >
            {t("sendConfirmationEmail")}
          </label>
        </div>

        {actions}
      </div>
    </section>
  );
}
