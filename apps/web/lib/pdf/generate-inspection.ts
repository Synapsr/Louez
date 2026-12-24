import { getInspectionTranslations } from "./inspection-i18n";
import { renderToBuffer } from "@react-pdf/renderer";
import {
  INSPECTION_REPORT_PHOTOS_PER_ITEM,
  InspectionReportDocument,
  SupportedLocale,
} from "./inspection-report";
import { db } from "@louez/db";
import {
  inspections,
  inspectionItems,
  inspectionPhotos,
  reservations,
  stores,
  customers,
  users,
} from "@louez/db";
import { asc, eq, and, gte, sql } from "drizzle-orm";
import { readStoreLogoForPdf, readStoredImageForPdf } from "./image-utils";
import type { ConditionRating } from "@louez/types";
import { toStoreDate, toStoreInstant } from "@louez/utils";

interface GenerateInspectionReportOptions {
  inspectionId: string;
  regenerate?: boolean;
  locale?: SupportedLocale;
}

export async function generateInspectionReport({
  inspectionId,
  regenerate: _regenerate = false,
  locale = "fr",
}: GenerateInspectionReportOptions) {
  // Get inspection with items
  const inspection = await db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
  });

  if (!inspection) {
    throw new Error("Inspection not found");
  }

  // Get reservation
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, inspection.reservationId),
  });

  if (!reservation) {
    throw new Error("Reservation not found");
  }

  // Get store
  const store = await db.query.stores.findFirst({
    where: eq(stores.id, reservation.storeId),
  });

  if (!store) {
    throw new Error("Store not found");
  }

  // Get customer
  const customer = await db.query.customers.findFirst({
    where: eq(customers.id, reservation.customerId),
  });

  const customerName = customer ? `${customer.firstName} ${customer.lastName}` : "Client";

  // Get performer name if available
  let performedByName: string | null = null;
  if (inspection.performedById) {
    const performer = await db.query.users.findFirst({
      where: eq(users.id, inspection.performedById),
    });
    performedByName = performer?.name || null;
  }

  // Get inspection items with photos
  const items = await db
    .select({
      id: inspectionItems.id,
      productSnapshot: inspectionItems.productSnapshot,
      overallCondition: inspectionItems.overallCondition,
      notes: inspectionItems.notes,
    })
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, inspectionId));

  // Each item's photos in their order, of which only the shown ones are read
  // from storage, by key: one item after the other, so at most one item's
  // photos load at once.
  const itemsWithPhotos = [];
  for (const item of items) {
    const photos = await db
      .select({
        photoKey: inspectionPhotos.photoKey,
        caption: inspectionPhotos.caption,
      })
      .from(inspectionPhotos)
      .where(eq(inspectionPhotos.inspectionItemId, item.id))
      .orderBy(asc(inspectionPhotos.displayOrder), asc(inspectionPhotos.createdAt));

    const shownPhotos = await Promise.all(
      photos.slice(0, INSPECTION_REPORT_PHOTOS_PER_ITEM).map(async (photo) => ({
        src: await readStoredImageForPdf(photo.photoKey, `${store.id}/inspections`, "photo"),
        caption: photo.caption,
      })),
    );

    const productSnapshot = item.productSnapshot as {
      name?: string;
      unitIdentifier?: string | null;
    } | null;
    const productName = productSnapshot?.unitIdentifier
      ? `${productSnapshot.name || "Équipement"} — ${productSnapshot.unitIdentifier}`
      : productSnapshot?.name || "Équipement";

    itemsWithPhotos.push({
      productName,
      condition: item.overallCondition as ConditionRating,
      notes: item.notes,
      photos: shownPhotos,
      photoCount: photos.length,
    });
  }

  // Generate document number
  const documentNumber = await generateInspectionDocumentNumber(store.id, store.settings?.timezone);

  // Get translations for the locale
  const translations = getInspectionTranslations(locale);

  const pdfLogoUrl = await readStoreLogoForPdf(store);

  // Generate PDF buffer
  const pdfBuffer = await renderToBuffer(
    InspectionReportDocument({
      inspection: {
        id: inspection.id,
        type: inspection.type as "departure" | "return",
        status: inspection.status as "draft" | "completed" | "signed",
        reservationNumber: reservation.number,
        customerName,
        hasDamage: inspection.hasDamage,
        notes: inspection.notes,
        performedByName,
        createdAt: inspection.createdAt,
        signedAt: inspection.signedAt,
        signatureIp: inspection.signatureIp,
        customerSignature: inspection.customerSignature,
        items: itemsWithPhotos,
      },
      store: {
        name: store.name,
        logoUrl: pdfLogoUrl,
        address: store.address,
        phone: store.phone,
        email: store.email,
        primaryColor: store.theme?.primaryColor || "#0066FF",
      },
      document: {
        number: documentNumber,
        generatedAt: new Date(),
      },
      locale,
      translations,
      timezone: store.settings?.timezone || undefined,
    }),
  );

  // Generate filename
  const typeLabel =
    locale === "fr" ? (inspection.type === "departure" ? "depart" : "retour") : inspection.type;
  const fileName =
    locale === "fr"
      ? `etat-des-lieux-${typeLabel}-${reservation.number}.pdf`
      : `inspection-${typeLabel}-${reservation.number}.pdf`;

  return {
    buffer: pdfBuffer,
    fileName,
    documentNumber,
  };
}

async function generateInspectionDocumentNumber(
  storeId: string,
  timezone: string | undefined,
): Promise<string> {
  const [year] = toStoreDate(new Date(), timezone).split("-");
  const prefix = "EDL"; // État Des Lieux

  // Count existing inspections for this store this year
  const storeReservations = await db.query.reservations.findMany({
    where: eq(reservations.storeId, storeId),
    columns: { id: true },
  });

  const reservationIds = storeReservations.map((r) => r.id);

  if (reservationIds.length === 0) {
    return `${prefix}-${year}-0001`;
  }

  // Get count of inspections for these reservations this year
  const [result] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(inspections)
    .where(
      and(
        sql`${inspections.reservationId} IN (${sql.join(
          reservationIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
        gte(inspections.createdAt, toStoreInstant(`${year}-01-01`, timezone)),
      ),
    );

  const sequence = (result?.count || 0) + 1;

  return `${prefix}-${year}-${sequence.toString().padStart(4, "0")}`;
}

export async function getInspectionReportPdfBuffer(
  inspectionId: string,
  locale: SupportedLocale = "fr",
): Promise<{ buffer: Buffer; fileName: string } | null> {
  try {
    const result = await generateInspectionReport({
      inspectionId,
      locale,
    });

    return {
      buffer: result.buffer as Buffer,
      fileName: result.fileName,
    };
  } catch (error) {
    console.error("Error generating inspection report:", error);
    return null;
  }
}
