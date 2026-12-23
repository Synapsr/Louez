import { getInspectionTranslations } from "./inspection-i18n";
import { renderToBuffer } from "@react-pdf/renderer";
import {
  INSPECTION_REPORT_PHOTOS_PER_ITEM,
  InspectionReportDocument,
  SupportedLocale,
} from "./inspection-report";
import { inspectionContentHash } from "@louez/api/services/inspection-content";
import {
  freezeInspectionSignature,
  signedInspectionReport,
} from "@louez/api/services/signed-documents";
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
import { isLocale } from "@/lib/i18n/format-locale";
import { readStoreLogoForPdf, readStoredImageForPdf } from "./image-utils";
import { storedPdfBuffer } from "./util.stored-pdf";
import type { ConditionRating } from "@louez/types";
import { toStoreDate, toStoreInstant } from "@louez/utils";

/** The customer's signature as a report prints it. */
export interface InspectionSignatureFacts {
  signedAt: Date;
  signatureIp: string | null;
  /** The drawn signature, a PNG data URL. */
  image: string;
  /** The name the customer signed under; none for a report signed before signing links. */
  signerName: string | null;
}

/** The inspection, its reservation and store, and its items with their photos, as stored now. */
async function loadInspectionSource(inspectionId: string) {
  const inspection = await db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
  });
  if (!inspection) return null;
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, inspection.reservationId),
  });
  if (!reservation) return null;
  const store = await db.query.stores.findFirst({ where: eq(stores.id, reservation.storeId) });
  if (!store) return null;
  const customer = await db.query.customers.findFirst({
    where: eq(customers.id, reservation.customerId),
  });
  const performer = inspection.performedById
    ? await db.query.users.findFirst({
        columns: { name: true },
        where: eq(users.id, inspection.performedById),
      })
    : undefined;

  const items = await db
    .select({
      id: inspectionItems.id,
      productSnapshot: inspectionItems.productSnapshot,
      overallCondition: inspectionItems.overallCondition,
      notes: inspectionItems.notes,
    })
    .from(inspectionItems)
    .where(eq(inspectionItems.inspectionId, inspectionId));
  const itemsWithPhotos = [];
  for (const item of items) {
    const photos = await db
      .select({
        id: inspectionPhotos.id,
        photoKey: inspectionPhotos.photoKey,
        caption: inspectionPhotos.caption,
      })
      .from(inspectionPhotos)
      .where(eq(inspectionPhotos.inspectionItemId, item.id))
      .orderBy(asc(inspectionPhotos.displayOrder), asc(inspectionPhotos.createdAt));
    itemsWithPhotos.push({ ...item, photos });
  }

  return {
    inspection,
    reservation,
    store,
    customerName: customer ? `${customer.firstName} ${customer.lastName}` : "Client",
    performedByName: performer?.name || null,
    items: itemsWithPhotos,
  };
}

type InspectionSource = NonNullable<Awaited<ReturnType<typeof loadInspectionSource>>>;

/** The fingerprint of what the report states, as the signature covers it. */
const contentHashOf = ({ inspection, items }: InspectionSource) =>
  inspectionContentHash({ ...inspection, items });

export const inspectionFileName = (
  locale: SupportedLocale,
  type: "departure" | "return",
  reservationNumber: string,
) =>
  locale === "fr"
    ? `etat-des-lieux-${type === "departure" ? "depart" : "retour"}-${reservationNumber}.pdf`
    : `inspection-${type}-${reservationNumber}.pdf`;

const pdfDataUrl = (buffer: Buffer) => `data:application/pdf;base64,${buffer.toString("base64")}`;

/** Renders the report from what the inspection holds, with the signature given, or none. */
async function renderInspectionPdf(
  source: InspectionSource,
  {
    locale,
    number,
    signature,
  }: { locale: SupportedLocale; number: string; signature: InspectionSignatureFacts | null },
): Promise<Buffer> {
  const { inspection, reservation, store } = source;

  // Each item's photos in their order, of which only the shown ones are read
  // from storage, by key: one item after the other, so at most one item's
  // photos load at once.
  const itemsWithPhotos = [];
  for (const item of source.items) {
    const shownPhotos = await Promise.all(
      item.photos.slice(0, INSPECTION_REPORT_PHOTOS_PER_ITEM).map(async (photo) => ({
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
      photoCount: item.photos.length,
    });
  }

  const pdfLogoUrl = await readStoreLogoForPdf(store);

  return renderToBuffer(
    InspectionReportDocument({
      inspection: {
        id: inspection.id,
        type: inspection.type,
        // A report is signed only with its signature: an unsigned one is at most completed.
        status: signature ? "signed" : inspection.status === "draft" ? "draft" : "completed",
        reservationNumber: reservation.number,
        customerName: source.customerName,
        hasDamage: inspection.hasDamage,
        notes: inspection.notes,
        performedByName: source.performedByName,
        createdAt: inspection.createdAt,
        signedAt: signature?.signedAt ?? null,
        signatureIp: signature?.signatureIp ?? null,
        customerSignature: signature?.image ?? null,
        signerName: signature?.signerName ?? null,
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
        number,
        generatedAt: signature?.signedAt ?? new Date(),
      },
      locale,
      translations: getInspectionTranslations(locale),
      timezone: store.settings?.timezone || undefined,
    }),
  );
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

/**
 * The report of an inspection signed on the store's device before signing
 * links, kept as its signed version the first time it is read: in the
 * reservation's language, the one it was signed in.
 */
async function freezeLegacySignature(source: InspectionSource) {
  const { inspection, reservation, store } = source;
  if (inspection.status !== "signed" || !inspection.customerSignature || !inspection.signedAt) {
    return null;
  }
  const locale: SupportedLocale =
    reservation.locale && isLocale(reservation.locale) ? reservation.locale : "fr";
  const number = await generateInspectionDocumentNumber(store.id, store.settings?.timezone);
  const buffer = await renderInspectionPdf(source, {
    locale,
    number,
    signature: {
      signedAt: inspection.signedAt,
      signatureIp: inspection.signatureIp,
      image: inspection.customerSignature,
      signerName: null,
    },
  });
  await freezeInspectionSignature(inspection.id, {
    contentHash: contentHashOf(source),
    number,
    fileName: inspectionFileName(locale, inspection.type, reservation.number),
    fileUrl: pdfDataUrl(buffer),
    locale,
  });
  return signedInspectionReport(inspection.id);
}

/**
 * The inspection's report: once signed, the PDF the customer signed, never
 * rendered again; until then, rendered from the inspection as it stands, in
 * the language asked.
 */
export async function getInspectionReportPdf(
  inspectionId: string,
  locale: SupportedLocale,
): Promise<{ buffer: Buffer; fileName: string } | null> {
  const signed = await signedInspectionReport(inspectionId);
  const source = signed ? null : await loadInspectionSource(inspectionId);
  const frozen = signed ?? (source ? await freezeLegacySignature(source) : null);
  if (frozen) {
    const buffer = storedPdfBuffer(frozen);
    return buffer ? { buffer, fileName: frozen.fileName } : null;
  }
  if (!source) return null;
  const buffer = await renderInspectionPdf(source, {
    locale,
    number: await generateInspectionDocumentNumber(
      source.store.id,
      source.store.settings?.timezone,
    ),
    signature: null,
  });
  return {
    buffer,
    fileName: inspectionFileName(locale, source.inspection.type, source.reservation.number),
  };
}

/**
 * The report for the customer to read on a signing link, in the language they
 * chose: with their signature once they sign, the PDF kept as the version they
 * signed. `contentHash` is the fingerprint of what it was rendered from.
 */
export async function renderInspectionForSigning(
  inspectionId: string,
  { locale, signature }: { locale: SupportedLocale; signature: InspectionSignatureFacts | null },
) {
  const source = await loadInspectionSource(inspectionId);
  if (!source) return null;
  const number = await generateInspectionDocumentNumber(
    source.store.id,
    source.store.settings?.timezone,
  );
  const buffer = await renderInspectionPdf(source, { locale, number, signature });
  return {
    buffer,
    fileUrl: pdfDataUrl(buffer),
    fileName: inspectionFileName(locale, source.inspection.type, source.reservation.number),
    number,
    contentHash: contentHashOf(source),
  };
}
