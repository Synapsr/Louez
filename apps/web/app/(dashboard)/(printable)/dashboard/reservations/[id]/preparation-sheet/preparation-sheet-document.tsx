"use client";

import { useFormatter, useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";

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
  const format = useFormatter();
  const { reservation, store } = sheet;

  return (
    <main className="min-h-screen bg-muted px-xl py-xxl print:min-h-0 print:bg-transparent print:p-zero">
      <PreparationSheetToolbar reservationId={reservation.id} />
      <article className="light mx-auto max-w-3xl corner-xl bg-background p-xl text-foreground shadow-card sm:p-xxl print:max-w-none print:corner-zero print:p-zero print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-xl edge-b-s pb-xl">
          <div className="min-w-0">
            <p className="text-body-m text-muted-foreground">{store.name}</p>
            <h1 className="text-body-xxl font-medium">{t("title")}</h1>
          </div>
          <div className="flex flex-col items-end gap-xs">
            <p className="text-body-l font-medium tabular-nums">
              {t("reservation", { number: reservation.number })}
            </p>
            <ReservationStatusBadge status={reservation.status} />
          </div>
        </header>

        <div className="grid gap-l edge-b-s py-xl sm:grid-cols-2 print:grid-cols-2">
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

        <section className="py-xl">
          <h2 className="text-body-s font-medium text-muted-foreground">
            {t("items")}
          </h2>
          <ul className="mt-m divide-y edge-y-s">
            {sheet.lines.map((line) => (
              <PreparationSheetLine key={line.id} line={line} />
            ))}
          </ul>
        </section>

        <PreparationSheetNotes notes={sheet.notes} />

        <footer className="mt-xxl flex items-end gap-m text-body-m break-inside-avoid">
          <span>{t("preparedBy")}</span>
          <span aria-hidden="true" className="mb-xs flex-1 edge-b-s border-dashed" />
        </footer>
      </article>
    </main>
  );
};
