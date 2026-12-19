"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";

import type { PreparationLine } from "@louez/api/contracts/reservation-preparation-sheet";

import { getUnitPosition } from "@/app/(dashboard)/dashboard/reservations/[id]/util.reservation-item-details";

import { PreparationSheetFieldValue } from "./preparation-sheet-field-value";
import { PreparationSheetTickBox } from "./preparation-sheet-tick-box";

interface PreparationSheetLineProps {
  line: PreparationLine;
  /** Whether the table has a units column (some line of the sheet has units). */
  showUnits: boolean;
}

/**
 * One line to take out of the stock, as rows of the sheet's table: what (with
 * its options and accessories), which units, how many; then, under it, what
 * was recorded for each unit. One `tbody` per line, so a line never splits
 * across two printed pages.
 */
export const PreparationSheetLine = ({ line, showUnits }: PreparationSheetLineProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const tReservations = useTranslations("dashboard.reservations");

  return (
    <tbody className="edge-b-s break-inside-avoid">
      <tr className="align-top">
        <td className="py-m pe-m">
          <PreparationSheetTickBox className="mt-xxs size-4" />
        </td>
        <td className="py-m pe-l">
          <p className="font-medium break-words">{line.name}</p>
          {line.options.length > 0 ? (
            <p className="text-body-s text-muted-foreground">
              {line.options
                .map((option) => `${option.label}: ${option.value ?? tReservations("openChoice")}`)
                .join(" · ")}
            </p>
          ) : null}
          {line.accessories.length > 0 ? (
            <ul className="mt-xxs flex flex-wrap gap-x-m text-body-s text-muted-foreground">
              {line.accessories.map((accessory) => (
                <li key={accessory.productId}>
                  + <span className="font-medium text-foreground">{accessory.name}</span> (
                  {accessory.required
                    ? t("requiredAccessory", {
                        perUnit: accessory.quantityPerUnit,
                        booked: accessory.booked,
                      })
                    : t("optionalAccessory", { booked: accessory.booked })}
                  )
                </li>
              ))}
            </ul>
          ) : null}
        </td>
        {showUnits ? (
          <td className="py-m pe-l">
            {line.units ? (
              <div className="flex flex-wrap items-center gap-xs">
                {line.units.assigned.map((unit) => (
                  <span
                    key={unit.id}
                    className="inline-flex items-center gap-xs corner-s edge-s px-xs py-xxs font-mono text-body-s"
                  >
                    <PreparationSheetTickBox className="size-2.5" />
                    {unit.identifier}
                  </span>
                ))}
                {line.units.deleted.map((unit) => (
                  <span
                    key={unit.id}
                    className="corner-s edge-s border-dashed px-xs py-xxs font-mono text-body-s text-muted-foreground"
                  >
                    {t("deletedUnit", { identifier: unit.identifier })}
                  </span>
                ))}
                {line.units.missing > 0 ? (
                  <span className="inline-flex items-center gap-xs text-body-s font-medium text-destructive">
                    <TriangleAlert aria-hidden="true" className="size-3.5" />
                    {t("unitsToAssign", { count: line.units.missing })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </td>
        ) : null}
        <td className="py-m text-right text-body-l font-medium whitespace-nowrap tabular-nums">
          {t("quantity", { count: line.quantity })}
        </td>
      </tr>
      {line.details.length > 0 ? (
        <tr>
          <td />
          <td colSpan={showUnits ? 3 : 2} className="pb-m">
            <ul className="space-y-xxs text-body-s">
              {line.details.map((unit) => {
                const position = getUnitPosition(unit.unitIndex, line.quantity);
                const title = [position && t("unit", { position }), unit.participantName]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={unit.unitIndex} className="flex flex-wrap gap-x-l gap-y-xxs">
                    {title ? <span className="font-medium">{title}</span> : null}
                    {unit.fields.length > 0 ? (
                      <dl className="flex flex-wrap gap-x-l gap-y-xxs">
                        {unit.fields.map((field) => (
                          <PreparationSheetFieldValue key={field.id} field={field} />
                        ))}
                      </dl>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </td>
        </tr>
      ) : null}
    </tbody>
  );
};
