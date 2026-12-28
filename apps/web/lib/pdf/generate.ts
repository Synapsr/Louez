import { validateReservationContract } from "@louez/api/services";
import type {
  RenderedSignedDocument,
  SignedDocumentTarget,
} from "@louez/api/platform/ports/signed-documents";
import { ensureDocumentNumber } from "@louez/api/services/document-numbers";
import { readContractState } from "@louez/api/services/signed-documents";
import {
  db,
  documents,
  reservationContractSignatures,
  reservations,
  type ContractSignatureMethod,
} from "@louez/db";
import { renderToBuffer } from "@react-pdf/renderer";
import { and, asc, eq, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";

import { isLocale } from "@/lib/i18n/format-locale";
import { snapshotFingerprint } from "@/lib/signing/document-snapshot";
import { formatStoreDate } from "@/lib/utils/store-date";

import { ContractDocument, SupportedLocale } from "./contract";
import { readContractContent, type ContractContent } from "./contract-content";
import {
  formatContractLateFee,
  formatContractPickupDayUnbilled,
  getContractTestWatermark,
  getContractTranslations,
} from "./contract-i18n";
import { readStoreLogoForPdf } from "./image-utils";
import { readArchivedContract } from "./stored-contract";
import { getContractCustomerFieldLines } from "./util.contract-customer-fields";
import { getContractItemDetailLines } from "./util.contract-item-details";

interface GenerateContractOptions {
  reservationId: string;
  regenerate?: boolean;
  locale?: SupportedLocale;
}

type ContractDocumentRow = typeof documents.$inferSelect;

/** The customer's signature as a contract prints it. */
interface ContractSignatureFacts {
  signedAt: Date;
  signatureMethod: ContractSignatureMethod;
  signatureIp: string | null;
  /** The signature drawn on a device, with the signer's name. */
  drawnSignature: { signerName: string; image: string } | null;
  /** When the contract became final, printed beside a signature at booking. */
  validatedAt: Date | null;
  /**
   * Recorded before Louez kept signed PDFs: the contract printed from the
   * reservation as it stands is marked as not the copy the customer signed.
   */
  signedVersionMissing: boolean;
}

const contractLocaleOf = (reservation: { locale: string | null }): SupportedLocale =>
  reservation.locale && isLocale(reservation.locale) ? reservation.locale : "fr";

const contractFileName = (locale: SupportedLocale, reservationNumber: string) =>
  locale === "fr" ? `contrat-${reservationNumber}.pdf` : `contract-${reservationNumber}.pdf`;

const pdfDataUrl = (buffer: Buffer) => `data:application/pdf;base64,${buffer.toString("base64")}`;

/**
 * The reservation's contract as generated, apart from its signed versions:
 * always the same working copy (the first by id), should downloads at the same
 * moment have stored two.
 */
const workingContractRow = (reservationId: string) =>
  db.query.documents.findFirst({
    where: and(
      eq(documents.reservationId, reservationId),
      eq(documents.type, "contract"),
      isNull(documents.version),
    ),
    orderBy: asc(documents.id),
  });

const documentRow = (id: string) => db.query.documents.findFirst({ where: eq(documents.id, id) });

/** The contract's content, numbered first when it is not yet. */
async function numberedContractContent(reservationId: string): Promise<ContractContent | null> {
  await ensureDocumentNumber({ type: "contract", reservationId });
  return readContractContent(db, reservationId);
}

/**
 * A signature the reservation carries without its signed PDF, recorded
 * before Louez kept them: printed with what is known of it.
 */
async function unarchivedSignatureOf(reservation: {
  id: string;
  signedAt: Date | null;
  signatureMethod: ContractSignatureMethod | null;
  signatureIp: string | null;
  contractValidatedAt: Date | null;
}): Promise<ContractSignatureFacts | null> {
  if (!reservation.signedAt || !reservation.signatureMethod) return null;
  const drawn = await db.query.reservationContractSignatures.findFirst({
    where: eq(reservationContractSignatures.reservationId, reservation.id),
    columns: { signerName: true, image: true },
  });
  return {
    signedAt: reservation.signedAt,
    signatureMethod: reservation.signatureMethod,
    signatureIp: reservation.signatureIp,
    drawnSignature: drawn ?? null,
    validatedAt: reservation.contractValidatedAt,
    signedVersionMissing: true,
  };
}

/** Renders the contract from its content, with the signature given, or none. */
async function renderContractPdf(
  content: ContractContent,
  { locale, signature }: { locale: SupportedLocale; signature: ContractSignatureFacts | null },
): Promise<Buffer> {
  const translations = getContractTranslations(locale);
  const pdfLogoUrl = await readStoreLogoForPdf(content.store);

  // A calendar day has no timezone: noon UTC never slips to the day before.
  const formatFieldDate = (isoDate: string) =>
    formatStoreDate(new Date(`${isoDate}T12:00:00Z`), "UTC", "MEDIUM_DATE", locale);
  // Stored as "80.5": the contract reads "80,5" in French.
  const numberFormat = new Intl.NumberFormat(locale);
  const formatFieldNumber = (value: number) => numberFormat.format(value);
  const customFieldLines = getContractCustomerFieldLines(
    content.customerFields.definitions,
    content.customerFields.values,
    {
      customerType: content.customerFields.customerType,
      formatDate: formatFieldDate,
      formatNumber: formatFieldNumber,
    },
  );
  const itemDetailLines = getContractItemDetailLines(content.itemDetails, {
    formatDate: formatFieldDate,
    formatNumber: formatFieldNumber,
  });

  return renderToBuffer(
    ContractDocument({
      reservation: {
        ...content.reservation,
        signedAt: signature?.signedAt ?? null,
        contractValidatedAt: signature?.validatedAt ?? null,
        signatureMethod: signature?.signatureMethod ?? null,
        signatureIp: signature?.signatureIp ?? null,
        drawnSignature: signature?.drawnSignature ?? null,
        signedVersionMissing: signature?.signedVersionMissing ?? false,
        customer: { ...content.customer, customFieldLines },
        pickupDayUnbilledNote: content.billedPeriod
          ? formatContractPickupDayUnbilled(locale, content.billedPeriod)
          : null,
        lateFeeCondition: content.lateFeeRule
          ? formatContractLateFee(locale, content.lateFeeRule, content.currency)
          : null,
        items: content.items.map((item) => ({
          productSnapshot: item.productSnapshot,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          assignedUnitIdentifiers: item.assignedUnitIdentifiers,
          insured: item.insured,
          detailLines: itemDetailLines.get(item.id) ?? [],
        })),
        payments: content.payments,
      },
      store: {
        name: content.store.name,
        slug: content.store.slug,
        logoUrl: pdfLogoUrl,
        address: content.store.address,
        phone: content.store.phone,
        email: content.store.email,
        siret: null, // SIRET can be added to store settings in future
        tvaNumber: content.store.tvaNumber,
        primaryColor: content.store.primaryColor,
        billingAddress: content.store.billingAddress,
      },
      // Dated from the reservation's creation, whatever the render.
      document: { number: content.number, generatedAt: content.reservation.createdAt },
      locale,
      translations,
      currency: content.currency,
      timezone: content.timezone ?? undefined,
      fullCgvHtml: content.cgvHtml,
      watermark: content.isTest ? getContractTestWatermark(locale) : null,
    }),
  );
}

/**
 * The contract as it stands, with the signature given, in the language given:
 * the PDF a signature keeps as the contract's next version, and the
 * fingerprint of what it printed.
 */
export async function renderContractToSign(
  target: Extract<SignedDocumentTarget, { type: "contract" }>,
  {
    locale,
    signature,
  }: {
    locale: SupportedLocale;
    signature: Omit<ContractSignatureFacts, "validatedAt" | "signedVersionMissing"> | null;
  },
): Promise<(RenderedSignedDocument & { buffer: Buffer }) | null> {
  const content = await numberedContractContent(target.reservationId);
  if (!content) return null;
  const buffer = await renderContractPdf(content, {
    locale,
    signature: signature && { ...signature, validatedAt: null, signedVersionMissing: false },
  });
  return {
    buffer,
    contentHash: snapshotFingerprint({ type: "contract", content }),
    number: content.number,
    fileName: contractFileName(locale, content.reservation.number),
    fileUrl: pdfDataUrl(buffer),
    locale,
  };
}

/**
 * The reservation's contract: as the customer signed it when they signed its
 * current terms, never rendered again; otherwise rendered from the
 * reservation as it stands and stored as its working copy: without any
 * earlier signature, or with a signature recorded before Louez kept signed
 * PDFs, marked as not the copy signed. An archived reservation's stored
 * contract is returned as it is.
 */
export async function generateContract({
  reservationId,
  regenerate = false,
  locale: requestedLocale,
}: GenerateContractOptions): Promise<ContractDocumentRow | undefined> {
  // The stored contract is dated from this read, not from the end of the render: a signature
  // recorded while it renders is newer, so the next download renders it again.
  const readAt = new Date();

  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    columns: {
      id: true,
      storeId: true,
      number: true,
      locale: true,
      archivedAt: true,
      signedAt: true,
      signatureMethod: true,
      signatureIp: true,
      contractValidatedAt: true,
    },
    with: { payments: { columns: { type: true, status: true, amount: true } } },
  });
  if (!reservation) {
    throw new Error("Reservation not found");
  }

  // An archived reservation's stored contract is its record: returned as stored,
  // never validated or rendered again, whoever asks for it.
  if (reservation.archivedAt) {
    const archived = await readArchivedContract(reservationId);
    if (archived) return archived.document;
  }

  const locale = requestedLocale ?? contractLocaleOf(reservation);

  const automaticallyValidatedAt = !reservation.contractValidatedAt
    ? await db.transaction((tx) =>
        validateReservationContract(
          tx,
          reservation.id,
          reservation.storeId,
          reservation.payments.some(
            (payment) =>
              payment.type === "rental" &&
              payment.status === "completed" &&
              Number(payment.amount) > 0,
          )
            ? "payment"
            : "confirmation",
        ),
      )
    : null;
  if (automaticallyValidatedAt) {
    reservation.contractValidatedAt = automaticallyValidatedAt;
  } else if (!reservation.contractValidatedAt) {
    // Another request may have validated it in the meantime.
    const current = await db.query.reservations.findFirst({
      where: and(
        eq(reservations.id, reservation.id),
        eq(reservations.storeId, reservation.storeId),
      ),
      columns: { contractValidatedAt: true },
    });
    if (current) {
      reservation.contractValidatedAt = current.contractValidatedAt;
    }
  }

  // A signed contract is the PDF the customer signed.
  const state = await readContractState(reservationId);
  if (state?.status === "signed" && state.signedDocument) {
    return documentRow(state.signedDocument.id);
  }

  const existingContract = await workingContractRow(reservationId);

  // Never signed: the stored copy holds while nothing asks for a new one.
  if (existingContract && !regenerate && !automaticallyValidatedAt && !reservation.signedAt) {
    return existingContract;
  }

  const content = await numberedContractContent(reservationId);
  if (!content) throw new Error("Reservation not found");
  // Signed before Louez kept signed PDFs: printed with that signature, marked as such.
  // Signed before its terms changed: rendered again, without the earlier signature.
  const signature = state?.status === "signed" ? await unarchivedSignatureOf(reservation) : null;
  const pdfBuffer = await renderContractPdf(content, { locale, signature });

  const fileUrl = pdfDataUrl(pdfBuffer);
  const fileName = contractFileName(locale, reservation.number);
  // A final contract keeps the rental terms it is first stored with.
  const isFinalContract = Boolean(reservation.signedAt || reservation.contractValidatedAt);
  const cgvSnapshot =
    isFinalContract && !existingContract?.cgvSnapshot && content.cgvHtml !== null
      ? content.cgvHtml
      : undefined;

  // A reservation has one working copy: a stale or regenerated one is updated in place.
  if (existingContract) {
    await db
      .update(documents)
      .set({
        number: content.number,
        fileUrl,
        fileName,
        locale,
        generatedAt: readAt,
        ...(cgvSnapshot !== undefined ? { cgvSnapshot } : {}),
      })
      .where(eq(documents.id, existingContract.id));

    return documentRow(existingContract.id);
  }

  const documentId = nanoid();
  await db.insert(documents).values({
    id: documentId,
    reservationId: reservation.id,
    type: "contract",
    number: content.number,
    fileName,
    fileUrl,
    locale,
    cgvSnapshot: cgvSnapshot ?? null,
    generatedAt: readAt,
  });

  return documentRow(documentId);
}
