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
    <li className="flex gap-l py-l break-inside-avoid">
      {/* A box to tick on paper once the line is ready. */}
      <span aria-hidden="true" className="mt-xxs size-5 shrink-0 corner-xs edge-m" />
      <div className="min-w-0 flex-1 space-y-m">
        <div className="flex items-start justify-between gap-l">
          <div className="min-w-0">
            <p className="font-medium break-words">{line.name}</p>
            {line.options.length > 0 ? (
              <p className="text-body-m text-muted-foreground">
                {line.options
                  .map(
                    (option) => `${option.label}: ${option.value ?? tReservations("openChoice")}`,
                  )
                  .join(" · ")}
              </p>
            ) : null}
          </div>
          <p className="shrink-0 text-body-l font-medium tabular-nums">
            {t("quantity", { count: line.quantity })}
          </p>
        </div>

        {line.units ? (
          <div className="flex flex-wrap items-center gap-s text-body-m">
            <span className="text-muted-foreground">{t("units")}</span>
            {line.units.assigned.map((unit) => (
              <span key={unit.id} className="corner-s edge-s px-xs py-xxs font-mono text-body-s">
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
              <span className="inline-flex items-center gap-xs font-medium text-destructive">
                <TriangleAlert aria-hidden="true" className="size-3.5" />
                {t("unitsToAssign", { count: line.units.missing })}
              </span>
            ) : null}
          </div>
        ) : null}

        {line.accessories.length > 0 ? (
          <div className="flex flex-wrap gap-x-s text-body-m">
            <span className="text-muted-foreground">{t("accessories")}</span>
            <ul className="flex flex-wrap gap-x-xl gap-y-xxs">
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
          <ul className="space-y-s corner-l edge-s p-l text-body-m">
            {line.details.map((unit) => {
              const position = getUnitPosition(unit.unitIndex, line.quantity);
              const title = [position && t("unit", { position }), unit.participantName]
                .filter(Boolean)
                .join(" · ");
              return (
                <li key={unit.unitIndex} className="space-y-xxs">
                  {title ? <p className="font-medium">{title}</p> : null}
                  {unit.fields.length > 0 ? (
                    <dl className="flex flex-wrap gap-x-xl gap-y-xxs">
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
