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
    <div className="space-y-l corner-m edge-s p-l">
      <div className="flex flex-wrap items-baseline justify-between gap-x-l gap-y-xs">
        <p className="min-w-0 text-body-m font-medium break-words">{line.name}</p>
        <p className="text-body-s text-muted-foreground tabular-nums">
          {t("stillOut", { outstanding: line.outstanding, quantity: line.quantity })}
        </p>
      </div>

      {line.unitsOut.length > 0 && (
        <div className="space-y-xs">
          <p className="text-body-s font-medium text-muted-foreground">{t("unitsLabel")}</p>
          <ul className="space-y-xxs">
            {line.unitsOut.map((unit) => {
              const selected = selectedUnitIds.includes(unit.productUnitId);
              return (
                <li
                  key={unit.productUnitId}
                  className="flex flex-wrap items-center justify-between gap-x-xl gap-y-xs"
                >
                  <Label className="flex min-h-11 items-center gap-l sm:min-h-9">
                    <Checkbox
                      checked={selected}
                      disabled={disabled}
                      onCheckedChange={(next) => onUnitChange(unit.productUnitId, next === true)}
                    />
                    <span className="font-mono text-body-m">{unit.identifier}</span>
                  </Label>
                  {selected && maintenanceAllowed && (
                    <Label className="flex min-h-11 items-center gap-m text-body-s text-muted-foreground sm:min-h-9">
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
        <div className="flex flex-wrap items-center justify-between gap-l">
          <p className="text-body-s font-medium text-muted-foreground">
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
