"use client";

import { useRef, useState } from "react";

import { PenLine, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, InputPrice, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import { AmountActionSlot } from "./new-reservation-summary-amount-row";
import { NewReservationInlineEdit } from "./new-reservation-inline-edit";

interface NewReservationSummaryDepositRowProps {
  /** The deposit the products add up to. */
  deposit: number;
  /** The deposit typed by hand, or null to follow the products. */
  depositOverride: number | null;
  onDepositOverrideChange: (value: number | null) => void;
}

/**
 * The deposit, changed in its own row: clicking the amount or the pencil
 * turns it into a field, Enter or leaving the row applies it, Escape leaves
 * it as it was. Left as it was, nothing is set by hand; typed back to the
 * products' deposit, it follows them again. Once set by hand, ↺ brings back
 * the products' deposit. Both states are 32px tall: nothing moves.
 */
export const NewReservationSummaryDepositRow = ({
  deposit,
  depositOverride,
  onDepositOverrideChange,
}: NewReservationSummaryDepositRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const formatMoney = useFormatMoney();
  const [isEditing, setIsEditing] = useState(false);
  // Escape unmounts the field: a blur fired on the way out must not apply the draft.
  const cancelledRef = useRef(false);
  const effectiveDeposit = depositOverride ?? deposit;

  const startEditing = () => {
    cancelledRef.current = false;
    setIsEditing(true);
  };

  if (isEditing) {
    return (
      <NewReservationInlineEdit
        onClose={() => setIsEditing(false)}
        className="flex min-h-8 items-center justify-between gap-m"
      >
        <span className="text-muted-foreground">{t("deposit")}</span>
        <InputPrice
          value={effectiveDeposit}
          autoFocus
          onValueCommitted={(value) => {
            if (cancelledRef.current) return;
            const next = Math.max(0, value);
            // Unchanged: no edit. The products' own deposit: follow them again.
            if (Math.abs(next - effectiveDeposit) < 0.005) return;
            onDepositOverrideChange(Math.abs(next - deposit) < 0.005 ? null : next);
          }}
          onCancel={() => {
            cancelledRef.current = true;
          }}
          placeholder="0.00"
          suffix="€"
          ariaLabel={t("deposit")}
          className="h-8 w-32 leading-8"
        />
      </NewReservationInlineEdit>
    );
  }

  return (
    <div className="flex min-h-8 items-center gap-m">
      <span className="text-muted-foreground min-w-0 flex-1">{t("deposit")}</span>
      {depositOverride != null && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                touch
                className="text-muted-foreground hover:text-foreground"
                aria-label={t("priceOverride.resetAuto")}
                onClick={() => onDepositOverrideChange(null)}
              />
            }
          >
            <RotateCcw className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{t("priceOverride.resetAuto")}</TooltipContent>
        </Tooltip>
      )}
      {/* Orange says "set by hand"; the tooltip says it in words, with the
          amount the products would give. */}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={startEditing}
              className={cn(
                "corner-s",
                "tabular-nums underline-offset-4",
                "focus-visible:ring-ring hover:underline focus-visible:ring-2 focus-visible:outline-none pointer-coarse:min-h-11",
                depositOverride != null && "font-medium text-warning-ink",
              )}
            />
          }
        >
          {formatMoney(effectiveDeposit)}
        </TooltipTrigger>
        <TooltipContent className="max-w-64">
          {depositOverride != null
            ? t("priceOverride.depositModified", { amount: formatMoney(deposit) })
            : t("depositEdit")}
        </TooltipContent>
      </Tooltip>
      <AmountActionSlot>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          touch
          className="text-muted-foreground hover:text-foreground"
          aria-label={t("depositEdit")}
          onClick={startEditing}
        >
          <PenLine className="size-3.5" />
        </Button>
      </AmountActionSlot>
    </div>
  );
};
