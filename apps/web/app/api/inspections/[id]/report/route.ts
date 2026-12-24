import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";

import { db, inspections, reservations } from "@louez/db";

import { preferredLocaleFromAcceptLanguage } from "@/i18n/config";
import { log } from "@/lib/evlog";
import { isLocale } from "@/lib/i18n/format-locale";
import { getInspectionReportPdf } from "@/lib/pdf/generate-inspection";
import type { SupportedLocale } from "@/lib/pdf/inspection-report";
import { getCurrentStore } from "@/lib/store-context";

/**
 * An inspection's report, for a member of its store: once signed, the PDF the
 * customer signed, as it was signed; before, rendered in the language asked
 * (`?lang`), the reservation's, or the browser's.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: inspectionId } = await params;

  const store = await getCurrentStore();
  if (!store) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const [row] = await db
    .select({ id: inspections.id, reservationLocale: reservations.locale })
    .from(inspections)
    .innerJoin(
      reservations,
      and(eq(reservations.id, inspections.reservationId), eq(reservations.storeId, store.id)),
    )
    .where(eq(inspections.id, inspectionId))
    .limit(1);
  if (!row) {
    return new NextResponse("Inspection not found", { status: 404 });
  }

  const langParam = new URL(request.url).searchParams.get("lang");
  const locale: SupportedLocale =
    langParam !== null && isLocale(langParam)
      ? langParam
      : row.reservationLocale && isLocale(row.reservationLocale)
        ? row.reservationLocale
        : (preferredLocaleFromAcceptLanguage(request.headers.get("Accept-Language")) ?? "fr");

  const result = await getInspectionReportPdf(inspectionId, locale).catch((error: unknown) => {
    log.error(
      "reservation",
      `inspection report failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  });
  if (!result) {
    return new NextResponse("Failed to generate inspection report", { status: 500 });
  }

  return new NextResponse(new Uint8Array(result.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
      ...(result.locale ? { "Content-Language": result.locale } : {}),
    },
  });
}
