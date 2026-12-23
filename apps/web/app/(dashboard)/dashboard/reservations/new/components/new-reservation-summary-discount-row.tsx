"use client";

import { useRef, useState } from "react";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, InputPrice, ToggleGroup, ToggleGroupItem } from "@louez/ui";
import { formatPercent } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";

import { AmountActionSlot } from "./new-reservation-summary-amount-row";
import { NewReservationInlineEdit } from "./new-reservation-inline-edit";
import type { ReservationDiscount } from "./new-reservation-summary-panel";

interface NewReservationSummaryDiscountRowProps {
  discount: ReservationDiscount;
  /** Discount resolved in currency units, already clamped to the subtotal. */
  discountAmount: number;
  /** What the discount applies to: the products, custom items and insurance, not the delivery. */
  discountBase: number;
  onDiscountChange: (discount: ReservationDiscount) => void;
}

/**
 * The commercial discount, set where it is read: "+ Ajouter une remise"
 * opens a field in the row itself, and a set discount ("Remise (10 %)") is
 * changed by clicking its amount. Enter or leaving the row applies it,
 * Escape leaves it as it was.
 */
export const NewReservationSummaryDiscountRow = ({
  discount,
  discountAmount,
  discountBase,
  onDiscountChange,
}: NewReservationSummaryDiscountRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { intl: formatLocale } = useFormatLocale();
  const formatMoney = useFormatMoney();
  const [isEditing, setIsEditing] = useState(false);
  // The unit chosen while editing; applied with the amount, dropped by Escape.
  const [draftMode, setDraftMode] = useState(discount.mode);
  // Escape unmounts the field: a blur fired on the way out must not apply the draft.
  const cancelledRef = useRef(false);

  const startEditing = () => {
    cancelledRef.current = false;
    setDraftMode(discount.mode);
    setIsEditing(true);
  };

  if (isEditing) {
    return (
      <NewReservationInlineEdit
        onClose={() => setIsEditing(false)}
        className="flex min-h-8 items-center justify-between gap-m"
      >
        <span className="text-muted-foreground">{t("globalDiscount.label")}</span>
        <span className="flex items-center gap-s">
          {/* Keeps the focus in the field, so switching the unit does not end the edit. */}
          <span onMouseDown={(event) => event.preventDefault()}>
            <ToggleGroup
              value={[draftMode]}
              onValueChange={(groupValue) => {
                const mode = groupValue[0] as ReservationDiscount["mode"] | undefined;
                if (mode) setDraftMode(mode);
              }}
            >
              <ToggleGroupItem value="amount" aria-label="€" className="h-8 min-w-8 px-m">
                €
              </ToggleGroupItem>
              <ToggleGroupItem value="percent" aria-label="%" className="h-8 min-w-8 px-m">
                %
              </ToggleGroupItem>
            </ToggleGroup>
          </span>
          <InputPrice
            value={discount.value ?? 0}
            displayEmpty={discount.value == null}
            autoFocus
            onValueCommitted={(value) => {
              if (!cancelledRef.current) {
                onDiscountChange({ mode: draftMode, value: Math.max(0, value) });
              }
            }}
            onEmptyCommitted={() => {
              if (!cancelledRef.current) onDiscountChange({ mode: draftMode, value: null });
            }}
            onCancel={() => {
              cancelledRef.current = true;
            }}
            placeholder="0.00"
            suffix={draftMode === "amount" ? "€" : "%"}
            ariaLabel={t("globalDiscount.label")}
            // At 32px, the field inside too: the figure (or its placeholder)
            // sits centred, and the box has room for a few figures.
            className="h-8 w-28 leading-8 *:h-8 *:leading-8"
          />
        </span>
      </NewReservationInlineEdit>
    );
  }

  if (discount.value == null) {
    // Nothing to discount yet (no product): the delivery is not discounted.
    if (discountBase <= 0) return null;
    return (
      <Button
        type="button"
        variant="ghost"
        touch
        className="text-primary hover:text-primary -ml-l h-8 text-body-m"
        onClick={startEditing}
      >
        <Plus data-slot="icon" className="size-4" />
        {t("globalDiscount.add")}
      </Button>
    );
  }

  // An amount above what it applies to is capped: said, not silently zeroed.
  const isCapped = discount.mode === "amount" && discount.value > discountBase;

  return (
    <div className="space-y-xxs">
      <div className="flex min-h-8 items-center gap-m">
        <span className="text-muted-foreground min-w-0 flex-1">
          {t("globalDiscount.label")}
          {discount.mode === "percent" && ` (${formatPercent(discount.value, formatLocale)})`}
        </span>
        <button
          type="button"
          onClick={startEditing}
          aria-label={t("globalDiscount.edit")}
          className="corner-s tabular-nums underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11"
        >
          -{formatMoney(discountAmount)}
        </button>
        <AmountActionSlot>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            touch
            className="text-muted-foreground hover:text-destructive"
            aria-label={t("globalDiscount.remove")}
            onClick={() => onDiscountChange({ mode: discount.mode, value: null })}
          >
            <X className="size-3.5" />
          </Button>
        </AmountActionSlot>
      </div>
      {isCapped && (
        <p className="text-muted-foreground text-body-s">
          {t("globalDiscount.capped", {
            amount: formatMoney(discount.value),
            base: formatMoney(discountBase),
          })}
        </p>
      )}
    </div>
  );
};
