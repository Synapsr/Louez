"use client";

import type { SeasonalCalendarPricing } from "@/lib/utils/util.storefront-seasonal-pricing";

import { useContext } from "react";
import { PeriodInteractionContext } from "./period-interaction-context";
import { useTranslations } from "next-intl";

import { Dialog, DialogHeader, DialogPopup, DialogTitle } from "@louez/ui";

import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

import type { RentalPeriodField, RentalPeriodValue } from "./core/types";
import { PeriodEditor } from "./period-editor";

interface PeriodSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: RentalPeriodValue | null;
  seasonalPricing?: SeasonalCalendarPricing;
  initialField?: RentalPeriodField;
  rules: RentalPeriodRules;
  minDate?: Date;
  title?: string;
  /** The one product the period is for: the calendar and "Valider" check its stock. */
  productId?: string;
  onApply: (period: RentalPeriodValue) => void;
}

/**
 * Bottom sheet on the phone (`Dialog` turns into a drawer under `sm`),
 * centered dialog above: range calendar with 44 px cells, time chips, live
 * summary and a "Valider" footer that clears the home indicator.
 */
export const PeriodSheet = ({
  open,
  onOpenChange,
  value,
  seasonalPricing,
  initialField,
  rules,
  minDate,
  title,
  productId,
  onApply,
}: PeriodSheetProps) => {
  const { autoFocus, modal } = useContext(PeriodInteractionContext);
  const t = useTranslations("storefront.dateSelection");

  return (
    <Dialog modal={modal} open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        initialFocus={autoFocus}
        finalFocus={autoFocus}
        // "Valider" stays in view on a short screen, the keyboard of a field
        // around the sheet included: the calendar alone scrolls.
        pinFooter
        className="sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{title ?? t("modifyDates")}</DialogTitle>
        </DialogHeader>
        <PeriodEditor
          seasonalPricing={seasonalPricing}
          value={value}
          initialField={initialField}
          rules={rules}
          minDate={minDate}
          productId={productId}
          variant="sheet"
          onApply={(period) => {
            onApply(period);
            onOpenChange(false);
          }}
        />
      </DialogPopup>
    </Dialog>
  );
};
