"use client";

import { useRef, useState } from "react";

import { PenLine, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, InputPrice, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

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
 * it as it was. Once set by hand, ↺ brings back the products' deposit.
 */
export const NewReservationSummaryDepositRow = ({
  deposit,
  depositOverride,
  onDepositOverrideChange,
}: NewReservationSummaryDepositRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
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
        className="flex items-center justify-between gap-2"
      >
        <span className="text-muted-foreground">{t("deposit")}</span>
        <InputPrice
          value={effectiveDeposit}
          autoFocus
          onValueCommitted={(value) => {
            if (!cancelledRef.current) onDepositOverrideChange(Math.max(0, value));
          }}
          onCancel={() => {
            cancelledRef.current = true;
          }}
          placeholder="0.00"
          suffix="€"
          ariaLabel={t("deposit")}
          className="h-8 w-32"
        />
      </NewReservationInlineEdit>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{t("deposit")}</span>
      <span className="flex items-center">
        {depositOverride != null && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-foreground size-11 sm:size-7"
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
                  "focus-visible:ring-ring rounded-md px-1 tabular-nums underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none max-sm:min-h-11",
                  depositOverride != null && "font-medium text-orange-600 dark:text-orange-500",
                )}
              />
            }
          >
            {formatCurrency(effectiveDeposit)}
          </TooltipTrigger>
          <TooltipContent className="max-w-64">
            {depositOverride != null
              ? t("priceOverride.depositModified", { amount: formatCurrency(deposit) })
              : t("depositEdit")}
          </TooltipContent>
        </Tooltip>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-foreground size-11 sm:size-7"
          aria-label={t("depositEdit")}
          onClick={startEditing}
        >
          <PenLine className="size-3.5" />
        </Button>
      </span>
    </div>
  );
};
