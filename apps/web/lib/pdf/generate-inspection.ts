import type {
  RenderedSignedDocument,
  SignedDocumentTarget,
} from "@louez/api/platform/ports/signed-documents";
import { ensureDocumentNumber } from "@louez/api/services/document-numbers";
import { currentInspectionReport } from "@louez/api/services/signed-documents";
import { db, inspections } from "@louez/db";
import { renderToBuffer } from "@react-pdf/renderer";
import { eq } from "drizzle-orm";

import { snapshotFingerprint } from "@/lib/signing/document-snapshot";

import { readStoreLogoForPdf, readStoredImageForPdf } from "./image-utils";
import { readInspectionContent, type InspectionContent } from "./inspection-content";
import { getInspectionTranslations } from "./inspection-i18n";
import {
  INSPECTION_REPORT_PHOTOS_PER_ITEM,
  InspectionReportDocument,
  SupportedLocale,
} from "./inspection-report";
import { storedPdfBuffer } from "./util.stored-pdf";

/**
 * A photo the report shows could not be read from storage: a report to sign
 * is not rendered without it, as the customer would sign less than the page
 * holds.
 */
export class ReportPhotoUnreadable extends Error {
  constructor(readonly photoId: string) {
    super(`inspection photo ${photoId} could not be read`);
  }
}

/** The customer's signature as a report prints it. */
interface InspectionSignatureFacts {
  signedAt: Date;
  signatureIp: string | null;
  /** The drawn signature, a PNG data URL. */
  image: string;
  /** The name the customer signed under; none for a report signed before signing links. */
  signerName: string | null;
  /**
   * Recorded before Louez kept signed PDFs: the report printed from the
   * inspection as it stands is marked as not the copy the customer signed.
   */
  signedVersionMissing: boolean;
}

const inspectionFileName = (
  locale: SupportedLocale,
  type: "departure" | "return",
  reservationNumber: string,
) =>
  locale === "fr"
    ? `etat-des-lieux-${type === "departure" ? "depart" : "retour"}-${reservationNumber}.pdf`
    : `inspection-${type}-${reservationNumber}.pdf`;

const pdfDataUrl = (buffer: Buffer) => `data:application/pdf;base64,${buffer.toString("base64")}`;

/** The report's content, numbered first when it is not yet. */
async function numberedInspectionContent(
  target: Extract<SignedDocumentTarget, { inspectionId: string }>,
): Promise<InspectionContent | null> {
  await ensureDocumentNumber(target);
  const content = await readInspectionContent(db, target.inspectionId);
  return content?.reservationId === target.reservationId ? content : null;
}

/**
 * Renders the report from its content, with the signature given, or none.
 * `toSign`: every photo it shows is read, or it throws ReportPhotoUnreadable;
 * otherwise one that cannot be read is left out.
 */
async function renderInspectionPdf(
  content: InspectionContent,
  {
    locale,
    signature,
    toSign,
  }: { locale: SupportedLocale; signature: InspectionSignatureFacts | null; toSign: boolean },
): Promise<Buffer> {
  const { store } = content;

  // Each item's photos in their order, of which only the shown ones are read
  // from storage, by key: one item after the other, so at most one item's
  // photos load at once.
  const items = [];
  for (const item of content.items) {
    const shownPhotos = await Promise.all(
      item.photos.slice(0, INSPECTION_REPORT_PHOTOS_PER_ITEM).map(async (photo) => {
        const src = await readStoredImageForPdf(photo.photoKey, `${store.id}/inspections`, "photo");
        if (!src && toSign) throw new ReportPhotoUnreadable(photo.id);
        return { src, caption: photo.caption };
      }),
    );
    items.push({
      productName: item.productName,
      condition: item.condition,
      notes: item.notes,
      photos: shownPhotos,
      photoCount: item.photos.length,
    });
  }

  return renderToBuffer(
    InspectionReportDocument({
      inspection: {
        ...content.inspection,
        status: signature ? "signed" : content.inspection.status,
        signedAt: signature?.signedAt ?? null,
        signatureIp: signature?.signatureIp ?? null,
        customerSignature: signature?.image ?? null,
        signerName: signature?.signerName ?? null,
        signedVersionMissing: signature?.signedVersionMissing ?? false,
        items,
      },
      store: {
        name: store.name,
        logoUrl: await readStoreLogoForPdf(store),
        address: store.address,
        phone: store.phone,
        email: store.email,
        primaryColor: store.primaryColor,
      },
      document: { number: content.number, generatedAt: signature?.signedAt ?? new Date() },
      locale,
      translations: getInspectionTranslations(locale),
      timezone: content.timezone ?? undefined,
    }),
  );
}

/**
 * The inspection's report: once signed, the PDF the customer signed, never
 * rendered again, in the language it was signed in (null when not recorded);
 * until then, rendered from the inspection as it stands, in the language
 * asked. A report signed before Louez kept signed PDFs prints its signature on
 * the report as it stands, marked as not the copy signed.
 */
export async function getInspectionReportPdf(
  inspectionId: string,
  locale: SupportedLocale,
): Promise<{ buffer: Buffer; fileName: string; locale: string | null } | null> {
  const inspection = await db.query.inspections.findFirst({
    where: eq(inspections.id, inspectionId),
    columns: {
      id: true,
      reservationId: true,
      type: true,
      status: true,
      signedAt: true,
      signatureIp: true,
      customerSignature: true,
    },
  });
  if (!inspection) return null;
  const signed = await currentInspectionReport(inspection);
  if (signed) {
    const buffer = storedPdfBuffer(signed);
    return buffer ? { buffer, fileName: signed.fileName, locale: signed.locale } : null;
  }

  const content = await numberedInspectionContent({
    type: inspection.type === "departure" ? "departure_inspection" : "return_inspection",
    reservationId: inspection.reservationId,
    inspectionId,
  });
  if (!content) return null;
  const unarchived =
    inspection.status === "signed" && inspection.signedAt && inspection.customerSignature
      ? {
          signedAt: inspection.signedAt,
          signatureIp: inspection.signatureIp,
          image: inspection.customerSignature,
          signerName: null,
          signedVersionMissing: true,
        }
      : null;
  return {
    buffer: await renderInspectionPdf(content, { locale, signature: unarchived, toSign: false }),
    fileName: inspectionFileName(locale, inspection.type, content.inspection.reservationNumber),
    locale,
  };
}

/**
 * The report as it stands, with the signature given, in the language given:
 * the PDF a signature keeps as the report's next version, and the
 * fingerprint of what it printed. Never without one of its photos
 * (ReportPhotoUnreadable).
 */
export async function renderInspectionToSign(
  target: Extract<SignedDocumentTarget, { inspectionId: string }>,
  {
    locale,
    signature,
  }: {
    locale: SupportedLocale;
    signature: Omit<InspectionSignatureFacts, "signedVersionMissing"> | null;
  },
): Promise<(RenderedSignedDocument & { buffer: Buffer }) | null> {
  const content = await numberedInspectionContent(target);
  if (!content) return null;
  const buffer = await renderInspectionPdf(content, {
    locale,
    signature: signature && { ...signature, signedVersionMissing: false },
    toSign: true,
  });
  return {
    buffer,
    contentHash: snapshotFingerprint({ type: "inspection", content }),
    number: content.number,
    fileName: inspectionFileName(
      locale,
      content.inspection.type,
      content.inspection.reservationNumber,
    ),
    fileUrl: pdfDataUrl(buffer),
    locale,
  };
}
