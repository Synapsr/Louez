"use client";

import { useTranslations } from "next-intl";

import { Checkbox, Label } from "@louez/ui";
import type { ReservationListColumnSetting, ReservationListSettings } from "@louez/types";
import { cn } from "@louez/utils";

import { isOnlyVisibleColumn, setColumnVisible } from "./util.reservation-table-layout";

interface ReservationTableViewToggleProps {
  column: ReservationListColumnSetting;
  layout: ReservationListSettings;
  onChange: (layout: ReservationListSettings) => void;
}

/** A column's box in « View »: shows or hides it; the last column shown stays. */
export const ReservationTableViewToggle = ({
  column,
  layout,
  onChange,
}: ReservationTableViewToggleProps) => {
  const t = useTranslations("dashboard.reservations.table");

  return (
    <Label className="min-w-0 flex-1 gap-m px-xs py-xs">
      <Checkbox
        checked={column.visible}
        // The table always shows a column.
        disabled={column.visible && isOnlyVisibleColumn(layout, column.id)}
        onCheckedChange={(checked) => onChange(setColumnVisible(layout, column.id, checked))}
      />
      <span className={cn("truncate text-body-m", !column.visible && "text-muted-foreground")}>
        {t(`columns.${column.id}`)}
      </span>
    </Label>
  );
};
