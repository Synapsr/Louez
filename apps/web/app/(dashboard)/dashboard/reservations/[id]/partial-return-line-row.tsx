"use client";

import { useTranslations } from "next-intl";

import { Checkbox, InputQuantity, Label } from "@louez/ui";

import type { LineReturnState } from "./util.partial-returns";

interface PartialReturnLineRowProps {
  line: LineReturnState;
  /** The bulk quantity coming back. */
  bulk: number;
  /** The units of the line coming back. */
  selectedUnitIds: readonly string[];
  /** The units coming back damaged, into maintenance. */
  maintenanceUnitIds: readonly string[];
  /** Whether a unit may go into maintenance from here. */
  maintenanceAllowed: boolean;
  disabled: boolean;
  onBulkChange: (quantity: number) => void;
  onUnitChange: (unitId: string, selected: boolean) => void;
  onMaintenanceChange: (unitId: string, damaged: boolean) => void;
}

/**
 * One line of the partial return: its tracked units still out, each ticked on
 * its own (and, ticked, maybe damaged), then the quantity no unit names.
 */
export const PartialReturnLineRow = ({
  line,
  bulk,
  selectedUnitIds,
  maintenanceUnitIds,
  maintenanceAllowed,
  disabled,
  onBulkChange,
  onUnitChange,
  onMaintenanceChange,
}: PartialReturnLineRowProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 font-medium break-words">{line.name}</p>
        <p className="text-muted-foreground text-xs">
          {t("stillOut", { outstanding: line.outstanding, quantity: line.quantity })}
        </p>
      </div>

      {line.unitsOut.length > 0 && (
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium">{t("unitsLabel")}</p>
          <ul className="space-y-1">
            {line.unitsOut.map((unit) => {
              const selected = selectedUnitIds.includes(unit.productUnitId);
              return (
                <li
                  key={unit.productUnitId}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
                >
                  <Label className="flex min-h-11 items-center gap-3 sm:min-h-9">
                    <Checkbox
                      checked={selected}
                      disabled={disabled}
                      onCheckedChange={(next) => onUnitChange(unit.productUnitId, next === true)}
                    />
                    <span className="font-mono text-sm">{unit.identifier}</span>
                  </Label>
                  {selected && maintenanceAllowed && (
                    <Label className="text-muted-foreground flex min-h-11 items-center gap-2 text-xs sm:min-h-9">
                      <Checkbox
                        checked={maintenanceUnitIds.includes(unit.productUnitId)}
                        disabled={disabled}
                        onCheckedChange={(next) =>
                          onMaintenanceChange(unit.productUnitId, next === true)
                        }
                      />
                      {t("damaged")}
                    </Label>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {line.bulkOut > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground text-xs font-medium">
            {line.unitsOut.length > 0 ? t("withoutUnitLabel") : t("quantityLabel")}
          </p>
          <InputQuantity
            value={bulk}
            min={0}
            max={line.bulkOut}
            disabled={disabled}
            ariaLabel={t("quantityAria", { product: line.name })}
            onChange={onBulkChange}
          />
        </div>
      )}
    </div>
  );
};
