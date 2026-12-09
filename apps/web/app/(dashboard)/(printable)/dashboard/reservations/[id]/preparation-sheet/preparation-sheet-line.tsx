"use client";

import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";

import type { PreparationLine } from "@louez/api/contracts/reservation-preparation-sheet";

import { getUnitPosition } from "@/app/(dashboard)/dashboard/reservations/[id]/util.reservation-item-details";

import { PreparationSheetFieldValue } from "./preparation-sheet-field-value";

interface PreparationSheetLineProps {
  line: PreparationLine;
}

/** One line to take out of the stock: what, how many, which units, and what goes with it. */
export const PreparationSheetLine = ({ line }: PreparationSheetLineProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const tReservations = useTranslations("dashboard.reservations");

  return (
    <li className="flex gap-3 py-4 break-inside-avoid">
      {/* A box to tick on paper once the line is ready. */}
      <span aria-hidden="true" className="mt-0.5 size-5 shrink-0 rounded-sm border-2" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold break-words">{line.name}</p>
            {line.options.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                {line.options
                  .map(
                    (option) => `${option.label}: ${option.value ?? tReservations("openChoice")}`,
                  )
                  .join(" · ")}
              </p>
            ) : null}
          </div>
          <p className="shrink-0 text-lg font-semibold tabular-nums">
            {t("quantity", { count: line.quantity })}
          </p>
        </div>

        {line.units ? (
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-muted-foreground">{t("units")}</span>
            {line.units.assigned.map((unit) => (
              <span key={unit.id} className="rounded-md border px-1.5 py-0.5 font-mono text-xs">
                {unit.identifier}
              </span>
            ))}
            {line.units.deleted.map((unit) => (
              <span
                key={unit.id}
                className="rounded-md border border-dashed px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
              >
                {t("deletedUnit", { identifier: unit.identifier })}
              </span>
            ))}
            {line.units.missing > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-destructive">
                <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />
                {t("unitsToAssign", { count: line.units.missing })}
              </span>
            ) : null}
          </div>
        ) : null}

        {line.accessories.length > 0 ? (
          <div className="flex flex-wrap gap-x-1.5 text-sm">
            <span className="text-muted-foreground">{t("accessories")}</span>
            <ul className="flex flex-wrap gap-x-4 gap-y-0.5">
              {line.accessories.map((accessory) => (
                <li key={accessory.productId}>
                  <span className="font-medium">{accessory.name}</span>{" "}
                  <span className="text-muted-foreground">
                    (
                    {accessory.required
                      ? t("requiredAccessory", {
                          perUnit: accessory.quantityPerUnit,
                          booked: accessory.booked,
                        })
                      : t("optionalAccessory", { booked: accessory.booked })}
                    )
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {line.details.length > 0 ? (
          <ul className="space-y-1.5 rounded-lg border p-3 text-sm">
            {line.details.map((unit) => {
              const position = getUnitPosition(unit.unitIndex, line.quantity);
              const title = [position && t("unit", { position }), unit.participantName]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={unit.unitIndex} className="space-y-0.5">
                  {title ? <p className="font-medium">{title}</p> : null}
                  {unit.fields.length > 0 ? (
                    <dl className="flex flex-wrap gap-x-5 gap-y-0.5">
                      {unit.fields.map((field) => (
                        <PreparationSheetFieldValue key={field.id} field={field} />
                      ))}
                    </dl>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </li>
  );
};
