import { validateReservationContract } from "@louez/api/services";
import { reservationBilledPeriod } from "@louez/api/services/billed-period";
import {
  getCustomerFieldValues,
  listCustomerFieldDefinitions,
} from "@louez/api/services/customer-fields";
import { listReservationItemDetails } from "@louez/api/services/customer-fields-online";
import { yearlyNumbers } from "@louez/api/services/yearly-number";
import { renderToBuffer } from "@react-pdf/renderer";
import { ContractDocument, SupportedLocale } from "./contract";
import { contractTermsHash } from "@louez/api/services/contract-terms";
import { freezeContractSignature, readContractState } from "@louez/api/services/signed-documents";
import {
  db,
  documents,
  reservationContractSignatures,
  reservations,
  stores,
  type ContractSignatureMethod,
} from "@louez/db";
import { eq, and, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { readStoreLogoForPdf } from "./image-utils";
import { getContractCustomerFieldLines } from "./util.contract-customer-fields";
import { getContractItemDetailLines } from "./util.contract-item-details";
import { getReservationInsuredProductIds } from "@/lib/reservations/get-insured-product-ids";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getCustomerPaymentRows } from "@/lib/reservations/util.payment-status";
import { isReservationItemInsured, resolveReservationBilling } from "@louez/utils";

import {
  formatContractPickupDayUnbilled,
  getContractTestWatermark,
  getContractTranslations,
} from "./contract-i18n";
import { isLocale } from "@/lib/i18n/format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";
import { readArchivedContract } from "./stored-contract";

interface GenerateContractOptions {
  reservationId: string;
  regenerate?: boolean;
  locale?: SupportedLocale;
}

function toNonEmptyString(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  return value.trim().length > 0 ? value : null;
}

type ContractDocumentRow = typeof documents.$inferSelect;

/** The customer's signature as a contract prints it. */
export interface ContractSignatureFacts {
  signedAt: Date;
  signatureMethod: ContractSignatureMethod;
  signatureIp: string | null;
  /** The signature drawn on a device, with the signer's name. */
  drawnSignature: { signerName: string; image: string } | null;
}

/** The reservation and the store a contract is rendered from, as stored now. */
async function loadContractSource(reservationId: string) {
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    with: {
      items: {
        with: {
          assignedUnits: true,
          // What tells whether a line is billed by calendar days.
          product: { columns: { pricingKind: true, pricingMode: true, basePeriodMinutes: true } },
        },
      },
      customer: true,
      payments: true,
    },
  });
  if (!reservation) return null;
  const store = await db.query.stores.findFirst({ where: eq(stores.id, reservation.storeId) });
  return store ? { reservation, store } : null;
}

type ContractSource = NonNullable<Awaited<ReturnType<typeof loadContractSource>>>;

const contractLocaleOf = (reservation: { locale: string | null }): SupportedLocale =>
  reservation.locale && isLocale(reservation.locale) ? reservation.locale : "fr";

export const contractFileName = (locale: SupportedLocale, reservationNumber: string) =>
  locale === "fr" ? `contrat-${reservationNumber}.pdf` : `contract-${reservationNumber}.pdf`;

const pdfDataUrl = (buffer: Buffer) => `data:application/pdf;base64,${buffer.toString("base64")}`;

/** The reservation's contract as generated, apart from its signed versions. */
const workingContractRow = (reservationId: string) =>
  db.query.documents.findFirst({
    where: and(
      eq(documents.reservationId, reservationId),
      eq(documents.type, "contract"),
      isNull(documents.version),
    ),
  });

const documentRow = (id: string) => db.query.documents.findFirst({ where: eq(documents.id, id) });

/** The signature the reservation carries, with the drawn one when there is one. */
async function storedSignatureOf(
  reservation: ContractSource["reservation"],
): Promise<ContractSignatureFacts | null> {
  if (!reservation.signedAt || !reservation.signatureMethod) return null;
  const drawn =
    reservation.signatureMethod === "in_store" || reservation.signatureMethod === "signing_link"
      ? await db.query.reservationContractSignatures.findFirst({
          where: eq(reservationContractSignatures.reservationId, reservation.id),
          columns: { signerName: true, image: true },
        })
      : undefined;
  return {
    signedAt: reservation.signedAt,
    signatureMethod: reservation.signatureMethod,
    signatureIp: reservation.signatureIp,
    drawnSignature: drawn ?? null,
  };
}

/**
 * The rental terms a contract includes in full: a validated or signed contract
 * keeps the snapshot it was stored with, whatever the store's setting now.
 * `snapshotToPersist`: an older final contract's first snapshot.
 */
function resolveContractCgv(
  store: ContractSource["store"],
  working: Pick<ContractDocumentRow, "cgvSnapshot"> | undefined,
  isFinalContract: boolean,
): { html: string | null; snapshotToPersist?: string } {
  const storeCgvRaw = store.cgv ?? "";
  const hasExistingCgvSnapshot =
    working?.cgvSnapshot !== null && working?.cgvSnapshot !== undefined;
  if (isFinalContract && (store.includeCgvInContract || hasExistingCgvSnapshot)) {
    const resolvedSnapshotRaw = hasExistingCgvSnapshot ? (working?.cgvSnapshot ?? "") : storeCgvRaw;
    return {
      html: toNonEmptyString(resolvedSnapshotRaw),
      ...(hasExistingCgvSnapshot ? {} : { snapshotToPersist: resolvedSnapshotRaw }),
    };
  }
  return { html: store.includeCgvInContract ? toNonEmptyString(storeCgvRaw) : null };
}

/** Renders the contract from what the reservation holds, with the signature given, or none. */
async function renderContractPdf(
  { reservation, store }: ContractSource,
  {
    locale,
    number,
    signature,
    fullCgvHtml,
  }: {
    locale: SupportedLocale;
    number: string;
    signature: ContractSignatureFacts | null;
    fullCgvHtml: string | null;
  },
): Promise<Buffer> {
  // Get translations for the locale
  const translations = getContractTranslations(locale);

  const pdfLogoUrl = await readStoreLogoForPdf(store);

  const insuredProductIds = await getReservationInsuredProductIds(reservation);

  // Read at generation time: the stored PDF keeps these values even if the
  // customer record, the rented units' details or the field definitions
  // change afterwards.
  const [customerFieldDefinitions, customerFieldValues, itemDetails] = await Promise.all([
    listCustomerFieldDefinitions(reservation.storeId, { activeOnly: true, scope: "customer" }),
    getCustomerFieldValues(reservation.storeId, reservation.customer.id),
    listReservationItemDetails({
      storeId: reservation.storeId,
      reservationId: reservation.id,
      audience: "team",
    }),
  ]);
  // A calendar day has no timezone: noon UTC never slips to the day before.
  const formatFieldDate = (isoDate: string) =>
    formatStoreDate(new Date(`${isoDate}T12:00:00Z`), "UTC", "MEDIUM_DATE", locale);
  // Stored as "80.5": the contract reads "80,5" in French.
  const numberFormat = new Intl.NumberFormat(locale);
  const formatFieldNumber = (value: number) => numberFormat.format(value);
  const customFieldLines = getContractCustomerFieldLines(
    customerFieldDefinitions,
    customerFieldValues,
    {
      customerType: reservation.customer.customerType,
      formatDate: formatFieldDate,
      formatNumber: formatFieldNumber,
    },
  );
  const itemDetailLines = getContractItemDetailLines(itemDetails, {
    formatDate: formatFieldDate,
    formatNumber: formatFieldNumber,
  });

  // The days billed when the reservation does not bill its pickup day.
  const billedPeriod = reservationBilledPeriod(reservation, store.settings?.timezone);

  // Generate PDF buffer
  return renderToBuffer(
    ContractDocument({
      reservation: {
        number: reservation.number,
        startDate: reservation.startDate,
        endDate: reservation.endDate,
        subtotalAmount: reservation.subtotalAmount,
        depositAmount: reservation.depositAmount,
        totalAmount: reservation.totalAmount,
        deliveryFee: reservation.deliveryFee,
        discountAmount: reservation.discountAmount,
        subtotalExclTax: reservation.subtotalExclTax,
        taxAmount: reservation.taxAmount,
        taxRate: reservation.taxRate,
        taxDisplayMode: reservation.taxDisplayMode,
        signedAt: signature?.signedAt ?? null,
        contractValidatedAt: reservation.contractValidatedAt,
        signatureMethod: signature?.signatureMethod ?? null,
        signatureIp: signature?.signatureIp ?? null,
        drawnSignature: signature?.drawnSignature ?? null,
        createdAt: reservation.createdAt,
        customer: {
          ...reservation.customer,
          ...resolveReservationBilling(reservation, reservation.customer),
          customFieldLines,
        },
        outboundMethod: reservation.outboundMethod,
        returnMethod: reservation.returnMethod,
        deliveryAddress: reservation.deliveryAddress,
        deliveryCity: reservation.deliveryCity,
        deliveryPostalCode: reservation.deliveryPostalCode,
        returnAddress: reservation.returnAddress,
        returnCity: reservation.returnCity,
        returnPostalCode: reservation.returnPostalCode,
        pickupLocationSnapshot: reservation.pickupLocationSnapshot,
        returnLocationSnapshot: reservation.returnLocationSnapshot,
        pickupDayUnbilledNote: billedPeriod
          ? formatContractPickupDayUnbilled(locale, billedPeriod)
          : null,
        items: reservation.items.map((item) => ({
          productSnapshot: item.productSnapshot as { name: string; description?: string | null },
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
          assignedUnitIdentifiers:
            item.assignedUnits?.map((au) => au.identifierSnapshot).filter(Boolean) || [],
          insured: isReservationItemInsured(item, insuredProductIds),
          detailLines: itemDetailLines.get(item.id) ?? [],
        })),
        // Of the deposit holds, the contract states the one on the customer's card, held
        // or captured: an attempt, a refusal, a second authorization and a released
        // hold are no payment of the contract.
        payments: getCustomerPaymentRows(reservation.payments, reservation.depositPaymentIntentId)
          .filter((payment) => !(payment.type === "deposit_hold" && payment.status === "cancelled"))
          .map((payment) => ({
            id: payment.id,
            amount: payment.amount,
            type: payment.type as "rental" | "deposit" | "deposit_return" | "damage",
            method: payment.method as "stripe" | "cash" | "card" | "transfer" | "check" | "other",
            status: payment.status as "pending" | "completed" | "failed" | "refunded",
            paidAt: payment.paidAt,
            createdAt: payment.createdAt,
          })),
      },
      store: {
        name: store.name,
        slug: store.slug,
        logoUrl: pdfLogoUrl,
        address: store.address,
        phone: store.phone,
        email: store.email,
        siret: null, // SIRET can be added to store settings in future
        tvaNumber: store.settings?.tax?.taxNumber || null,
        primaryColor: store.theme?.primaryColor || "#0066FF",
        billingAddress: store.settings?.billingAddress || null,
      },
      // Dated from the reservation's creation, whatever the render.
      document: { number, generatedAt: reservation.createdAt },
      locale,
      translations,
      currency: reservationCurrency(reservation.currency, store.settings),
      timezone: store.settings?.timezone || undefined,
      fullCgvHtml,
      // A test reservation's contract binds no one (packages/db test-reservations.ts).
      watermark: reservation.isTest ? getContractTestWatermark(locale) : null,
    }),
  );
}

/**
 * The PDF of the reservation's signature, rendered from the terms it covers and
 * kept as the contract's new version, once. Null when the reservation carries no
 * signature to freeze, or its terms changed meanwhile.
 */
async function freezeContract(source: ContractSource): Promise<ContractDocumentRow | null> {
  const { reservation, store } = source;
  const signature = await storedSignatureOf(reservation);
  if (!signature) return null;
  const working = await workingContractRow(reservation.id);
  const number =
    working?.number ?? (await generateDocumentNumber(store.id, store.settings?.timezone));
  const locale = contractLocaleOf(reservation);
  const buffer = await renderContractPdf(source, {
    locale,
    number,
    signature,
    fullCgvHtml: resolveContractCgv(store, working, true).html,
  });
  const id = await freezeContractSignature(
    reservation.id,
    { signedAt: signature.signedAt, signerName: signature.drawnSignature?.signerName ?? null },
    {
      contentHash: contractTermsHash(reservation),
      number,
      fileName: contractFileName(locale, reservation.number),
      fileUrl: pdfDataUrl(buffer),
      locale,
    },
  );
  if (id) return (await documentRow(id)) ?? null;
  // Frozen meanwhile by another request, or the terms changed since the read.
  const state = await readContractState(reservation.id);
  return state?.status === "signed" && state.signedDocument
    ? ((await documentRow(state.signedDocument.id)) ?? null)
    : null;
}

/** The signed version of the reservation's current signature, frozen first when it is not yet. */
async function currentSignedContract(source: ContractSource) {
  const state = await readContractState(source.reservation.id);
  if (state?.status === "signed" && state.signedDocument) {
    return (await documentRow(state.signedDocument.id)) ?? null;
  }
  return state?.awaitsFreeze ? freezeContract(source) : null;
}

/**
 * Keeps the PDF of a signature just recorded (from the customer's account, the
 * payment page, the marketplace or at checkout) as the contract's new version.
 */
export async function freezeSignedContract(reservationId: string): Promise<void> {
  const source = await loadContractSource(reservationId);
  if (source) await currentSignedContract(source);
}

/**
 * The reservation's contract: as the customer signed it when they signed its
 * current terms, never rendered again; otherwise the contract to sign,
 * rendered from the reservation as it stands and stored as its working copy,
 * without any earlier signature. An archived reservation's stored contract is
 * returned as it is.
 */
export async function generateContract({
  reservationId,
  regenerate = false,
  locale: requestedLocale,
}: GenerateContractOptions): Promise<ContractDocumentRow | undefined> {
  // The stored contract is dated from this read, not from the end of the render: a signature
  // recorded while it renders is newer, so the next download renders it again.
  const readAt = new Date();

  const source = await loadContractSource(reservationId);
  if (!source) {
    throw new Error("Reservation not found");
  }
  const { reservation, store } = source;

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
  const signed = await currentSignedContract(source);
  if (signed) return signed;

  const existingContract = await workingContractRow(reservationId);

  // Never signed: the stored copy holds while nothing asks for a new one. Signed
  // before its terms changed: rendered again, without the earlier signature.
  if (existingContract && !regenerate && !automaticallyValidatedAt && !reservation.signedAt) {
    return existingContract;
  }

  // Generate document number
  const documentNumber =
    existingContract?.number ?? (await generateDocumentNumber(store.id, store.settings?.timezone));

  const isFinalContract = Boolean(reservation.signedAt || reservation.contractValidatedAt);
  const cgv = resolveContractCgv(store, existingContract, isFinalContract);

  const pdfBuffer = await renderContractPdf(source, {
    locale,
    number: documentNumber,
    signature: null,
    fullCgvHtml: cgv.html,
  });

  const fileUrl = pdfDataUrl(pdfBuffer);
  const fileName = contractFileName(locale, reservation.number);

  // A reservation has one working copy: a stale or regenerated one is updated in place.
  if (existingContract) {
    await db
      .update(documents)
      .set({
        fileUrl,
        fileName,
        generatedAt: readAt,
        ...(cgv.snapshotToPersist !== undefined ? { cgvSnapshot: cgv.snapshotToPersist } : {}),
      })
      .where(eq(documents.id, existingContract.id));

    return documentRow(existingContract.id);
  }

  // Create new document record
  const documentId = nanoid();
  await db.insert(documents).values({
    id: documentId,
    reservationId: reservation.id,
    type: "contract",
    number: documentNumber,
    fileName,
    fileUrl,
    cgvSnapshot: isFinalContract && store.includeCgvInContract ? (store.cgv ?? "") : null,
    generatedAt: readAt,
  });

  return documentRow(documentId);
}

/**
 * The contract for the customer to read on a signing link, rendered from the
 * reservation as it stands in the language they chose: with their signature
 * once they sign, the PDF kept as the version they signed. `contentHash` is the
 * fingerprint of the terms it was rendered from.
 */
export async function renderContractForSigning(
  reservationId: string,
  { locale, signature }: { locale: SupportedLocale; signature: ContractSignatureFacts | null },
) {
  const working = await generateContract({ reservationId });
  const source = await loadContractSource(reservationId);
  if (!working || !source) return null;
  const draft = working.version === null ? working : undefined;
  const buffer = await renderContractPdf(source, {
    locale,
    number: working.number,
    signature,
    fullCgvHtml: resolveContractCgv(source.store, draft, true).html,
  });
  return {
    buffer,
    fileUrl: pdfDataUrl(buffer),
    fileName: contractFileName(locale, source.reservation.number),
    number: working.number,
    contentHash: contractTermsHash(source.reservation),
  };
}

async function generateDocumentNumber(
  storeId: string,
  timezone: string | undefined,
): Promise<string> {
  const numbers = yearlyNumbers(documents.number, timezone);
  const [last] = await db
    .select({ sequence: numbers.highest })
    .from(documents)
    .innerJoin(reservations, eq(reservations.id, documents.reservationId))
    .where(and(eq(reservations.storeId, storeId), numbers.given));
  return numbers.after(last?.sequence);
}
