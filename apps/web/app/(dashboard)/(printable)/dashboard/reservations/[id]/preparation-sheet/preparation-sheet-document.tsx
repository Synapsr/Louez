"use client";

import { useFormatter, useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

import { PreparationSheetCustomer } from "./preparation-sheet-customer";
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
  const tReservations = useTranslations("dashboard.reservations");
  const format = useFormatter();
  const { reservation, store } = sheet;

  return (
    <main className="min-h-screen bg-muted/40 px-4 py-6 sm:py-10 print:min-h-0 print:bg-transparent print:p-0">
      <PreparationSheetToolbar reservationId={reservation.id} />
      <article className="light mx-auto max-w-3xl rounded-2xl bg-background p-5 text-foreground shadow-card sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{store.name}</p>
            <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          </div>
          <div className="space-y-1 text-right">
            <p className="text-lg font-semibold tabular-nums">
              {t("reservation", { number: reservation.number })}
            </p>
            <p className="inline-flex rounded-md border px-2 py-0.5 text-xs font-medium">
              {tReservations(`status.${reservation.status}`)}
            </p>
          </div>
        </header>

        <div className="grid gap-3 border-b py-5 sm:grid-cols-2 print:grid-cols-2">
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
        </div>

        {sheet.customer ? (
          <PreparationSheetCustomer customer={sheet.customer} fields={sheet.customerFields} />
        ) : null}

        {sheet.missingAccessories.length > 0 ? (
          <section className="mt-5 rounded-lg border-2 border-destructive p-4 text-sm break-inside-avoid">
            <h2 className="flex items-center gap-1.5 font-semibold text-destructive">
              <TriangleAlert aria-hidden="true" className="h-4 w-4" />
              {t("missingAccessories")}
            </h2>
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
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

        <section className="py-5">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {t("items")}
          </h2>
          <ul className="mt-2 divide-y border-y">
            {sheet.lines.map((line) => (
              <PreparationSheetLine key={line.id} line={line} />
            ))}
          </ul>
        </section>

        <PreparationSheetNotes notes={sheet.notes} />

        <footer className="mt-6 flex items-end gap-2 text-sm break-inside-avoid">
          <span>{t("preparedBy")}</span>
          <span aria-hidden="true" className="mb-1 flex-1 border-b border-dashed" />
        </footer>
      </article>
    </main>
  );
};
