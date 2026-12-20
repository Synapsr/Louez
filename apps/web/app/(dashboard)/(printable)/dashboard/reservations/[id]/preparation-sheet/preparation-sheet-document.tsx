"use client";

import { useFormatter, useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

import { cn } from "@louez/utils";

import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";

import { PreparationSheetCustomer } from "./preparation-sheet-customer";
import { PreparationSheetFieldValue } from "./preparation-sheet-field-value";
import { PreparationSheetHandover } from "./preparation-sheet-handover";
import { PreparationSheetLine } from "./preparation-sheet-line";
import { PreparationSheetNotes } from "./preparation-sheet-notes";
import { PreparationSheetToolbar } from "./preparation-sheet-toolbar";

interface PreparationSheetDocumentProps {
  sheet: PreparationSheetOutput;
}

/**
 * The sheet as a sheet of paper: light whatever the dashboard's theme (the
 * `light` subtree of @louez/ui), so the screen shows what the printer prints.
 * The toolbar and the page's margins stay off the printed page.
 */
export const PreparationSheetDocument = ({ sheet }: PreparationSheetDocumentProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const format = useFormatter();
  const { reservation, store } = sheet;
  // The units column only when a line is tracked unit by unit.
  const hasUnits = sheet.lines.some((line) => line.units !== null);

  return (
    <main
      // In the app, its stone runs under the status bar (app/styles/native-app.css).
      data-page-ground
      className="min-h-screen bg-muted px-xl py-xxl print:min-h-0 print:bg-transparent print:p-zero"
    >
      <PreparationSheetToolbar reservationId={reservation.id} />
      <article className="light mx-auto max-w-3xl corner-xl bg-background p-xl text-foreground shadow-card sm:p-xxl print:max-w-none print:corner-zero print:p-zero print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-xl">
          <div className="min-w-0">
            <p className="text-body-m text-muted-foreground">{store.name}</p>
            <h1 className="text-body-xxl font-medium">{t("title")}</h1>
          </div>
          <div className="flex flex-col items-start gap-xs sm:items-end print:items-end">
            <p className="text-body-l font-medium tabular-nums">
              {t("reservation", { number: reservation.number })}
            </p>
            <ReservationStatusBadge status={reservation.status} />
          </div>
        </header>

        {/* When it leaves, when it comes back, for whom: one strip, read at a glance. */}
        <div
          className={cn(
            "mt-xl grid divide-y corner-l edge-s sm:divide-x sm:divide-y-0 print:divide-x print:divide-y-0",
            sheet.customer
              ? "sm:grid-cols-3 print:grid-cols-3"
              : "sm:grid-cols-2 print:grid-cols-2",
          )}
        >
          <PreparationSheetHandover
            kind="outbound"
            date={reservation.startDate}
            leg={sheet.outbound}
            timezone={store.timezone}
          />
          <PreparationSheetHandover
            kind="return"
            date={reservation.endDate}
            leg={sheet.return}
            timezone={store.timezone}
          />
          {sheet.customer ? <PreparationSheetCustomer customer={sheet.customer} /> : null}
        </div>

        {sheet.customer && sheet.customerFields.length > 0 ? (
          <dl className="mt-l flex flex-wrap gap-x-xl gap-y-xs px-l text-body-m">
            {sheet.customerFields.map((field) => (
              <PreparationSheetFieldValue key={field.id} field={field} />
            ))}
          </dl>
        ) : null}

        {sheet.missingAccessories.length > 0 ? (
          <section className="mt-xl corner-l edge-m border-destructive p-l text-body-m break-inside-avoid">
            <h2 className="flex items-center gap-s font-medium text-destructive">
              <TriangleAlert aria-hidden="true" className="size-4" />
              {t("missingAccessories")}
            </h2>
            <ul className="mt-m list-disc space-y-xxs ps-xl">
              {sheet.missingAccessories.map((missing) => (
                <li key={missing.accessoryId}>
                  {t("missingAccessory", {
                    accessory: missing.accessoryName,
                    products: format.list(
                      missing.products.map((product) => product.productName),
                      { type: "conjunction" },
                    ),
                    booked: missing.booked,
                    required: missing.required,
                  })}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* The list to tick, one row per line: what, which units, how many. */}
        <table className="mt-xl w-full border-collapse text-body-m">
          <thead>
            <tr className="edge-b-s border-foreground text-left text-body-s text-muted-foreground">
              <th className="w-0 pb-s" aria-hidden="true" />
              <th className="pb-s font-medium">{t("items")}</th>
              {hasUnits ? <th className="pb-s font-medium">{t("units")}</th> : null}
              <th className="pb-s text-right font-medium">{t("quantityColumn")}</th>
            </tr>
          </thead>
          {sheet.lines.map((line) => (
            <PreparationSheetLine key={line.id} line={line} showUnits={hasUnits} />
          ))}
        </table>

        <PreparationSheetNotes notes={sheet.notes} />

        <footer className="mt-xxl grid gap-xxl text-body-m break-inside-avoid sm:grid-cols-2 print:grid-cols-2">
          {[t("preparedBy"), t("checkedBy")].map((label) => (
            <p key={label} className="flex items-end gap-m">
              <span>{label}</span>
              <span aria-hidden="true" className="mb-xs flex-1 edge-b-s border-dashed" />
            </p>
          ))}
        </footer>
      </article>
    </main>
  );
};
