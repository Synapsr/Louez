import {
  db,
  documents,
  reservations,
  SIGNED_DOCUMENT_TYPES,
  users,
  type ContractSignatureMethod,
  type SignedDocumentType,
  type Transaction,
} from "@louez/db";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";

import type { ContractStatus } from "../contracts/signing";
import { contractTermsHash, readContractTerms } from "./contract-terms";

/**
 * The documents a customer signed: each signature is recorded with the PDF
 * the customer read, in one transaction, as a new version of its document,
 * and that row is never written again. A download of a signed document serves
 * those bytes; a change of its terms after the signature asks for a new
 * version, signed apart, and the older versions stay as they were.
 */

type Executor = Pick<Transaction, "select">;

/** A signed version, without its bytes. */
export interface SignedDocumentRecord {
  id: string;
  type: SignedDocumentType;
  inspectionId: string | null;
  version: number;
  contentHash: string | null;
  locale: string | null;
  fileName: string;
  signedAt: Date;
  signerName: string | null;
  signatureMethod: ContractSignatureMethod | null;
  signingLinkId: string | null;
  initiatedBy: { id: string; name: string | null } | null;
}

const signedColumns = {
  id: documents.id,
  type: documents.type,
  inspectionId: documents.inspectionId,
  version: documents.version,
  contentHash: documents.contentHash,
  locale: documents.locale,
  fileName: documents.fileName,
  signedAt: documents.signedAt,
  signerName: documents.signerName,
  signatureMethod: documents.signatureMethod,
  signingLinkId: documents.signingLinkId,
  initiatedByUserId: documents.initiatedByUserId,
  initiatedByName: users.name,
};

type SignedRow = {
  id: string;
  type: string;
  inspectionId: string | null;
  version: number | null;
  contentHash: string | null;
  locale: string | null;
  fileName: string;
  signedAt: Date | null;
  signerName: string | null;
  signatureMethod: ContractSignatureMethod | null;
  signingLinkId: string | null;
  initiatedByUserId: string | null;
  initiatedByName: string | null;
};

const isSignedType = (type: string): type is SignedDocumentType =>
  SIGNED_DOCUMENT_TYPES.some((signed) => signed === type);

function toRecord(row: SignedRow): SignedDocumentRecord | null {
  if (row.version === null || row.signedAt === null || !isSignedType(row.type)) return null;
  return {
    id: row.id,
    type: row.type,
    inspectionId: row.inspectionId,
    version: row.version,
    contentHash: row.contentHash,
    locale: row.locale,
    fileName: row.fileName,
    signedAt: row.signedAt,
    signerName: row.signerName,
    signatureMethod: row.signatureMethod,
    signingLinkId: row.signingLinkId,
    initiatedBy: row.initiatedByUserId
      ? { id: row.initiatedByUserId, name: row.initiatedByName }
      : null,
  };
}

const signedOnly = (reservationId: string) =>
  and(
    eq(documents.reservationId, reservationId),
    isNotNull(documents.version),
    inArray(documents.type, [...SIGNED_DOCUMENT_TYPES]),
  );

/** Every signed version of the reservation's documents: by document, newest version first. */
export async function listSignedDocuments(
  reservationId: string,
  executor: Executor = db,
): Promise<SignedDocumentRecord[]> {
  const rows = await executor
    .select(signedColumns)
    .from(documents)
    .leftJoin(users, eq(users.id, documents.initiatedByUserId))
    .where(signedOnly(reservationId))
    .orderBy(documents.type, desc(documents.version));
  return rows.flatMap((row) => toRecord(row) ?? []);
}

/** The newest signed version of one of the reservation's documents, or null. */
export async function latestSignedDocument(
  executor: Executor,
  reservationId: string,
  type: SignedDocumentType,
): Promise<SignedDocumentRecord | null> {
  const [row] = await executor
    .select(signedColumns)
    .from(documents)
    .leftJoin(users, eq(users.id, documents.initiatedByUserId))
    .where(and(signedOnly(reservationId), eq(documents.type, type)))
    .orderBy(desc(documents.version))
    .limit(1);
  return row ? toRecord(row) : null;
}

/** A signed version of a store's reservation, with its bytes (a `data:application/pdf;base64,` URL), or null. */
export async function readSignedDocumentFile(
  scope: { storeId: string; reservationId: string },
  documentId: string,
  executor: Executor = db,
): Promise<(SignedDocumentRecord & { fileUrl: string }) | null> {
  const [row] = await executor
    .select({ ...signedColumns, fileUrl: documents.fileUrl })
    .from(documents)
    .innerJoin(
      reservations,
      and(eq(reservations.id, documents.reservationId), eq(reservations.storeId, scope.storeId)),
    )
    .leftJoin(users, eq(users.id, documents.initiatedByUserId))
    .where(and(signedOnly(scope.reservationId), eq(documents.id, documentId)))
    .limit(1);
  const record = row ? toRecord(row) : null;
  return record && row ? { ...record, fileUrl: row.fileUrl } : null;
}

const PDF_DATA_URL_PREFIX = "data:application/pdf;base64,";

/** The PDF's base64 from a stored `data:application/pdf;base64,` URL; null for anything else. */
export const pdfBase64Of = (fileUrl: string): string | null =>
  fileUrl.startsWith(PDF_DATA_URL_PREFIX) ? fileUrl.slice(PDF_DATA_URL_PREFIX.length) : null;

/** What a new signed version holds. */
export interface SignedDocumentValues {
  id: string;
  reservationId: string;
  type: SignedDocumentType;
  inspectionId: string | null;
  version: number;
  number: string;
  fileName: string;
  /** The PDF, as `documents.file_url` holds it: a `data:application/pdf;base64,` URL. */
  fileUrl: string;
  contentHash: string;
  locale: string;
  signedAt: Date;
  signerName: string | null;
  signatureMethod: ContractSignatureMethod;
  signatureIp: string | null;
  signingLinkId: string | null;
  initiatedByUserId: string | null;
}

/** Adds a signed version, in the signature's transaction. Never updated afterwards. */
export async function insertSignedDocument(
  tx: Pick<Transaction, "insert">,
  values: SignedDocumentValues,
): Promise<void> {
  await tx.insert(documents).values({
    ...values,
    generatedAt: values.signedAt,
    createdAt: values.signedAt,
  });
}

// --- The contract's state ----------------------------------------------------

export interface ContractState {
  status: ContractStatus;
  /** The current terms' version: the signed one, or the one to sign. */
  version: number;
  /** The current terms' fingerprint (services/contract-terms.ts). */
  termsHash: string;
  /**
   * The signed version of the current signature. Null before any, and for a
   * signature recorded before signed versions whose PDF was not kept.
   */
  signedDocument: SignedDocumentRecord | null;
}

/**
 * The contract's state from its signature, its current terms and its newest
 * signed version, which belongs to the signature when it carries its date. A
 * signature covers the current terms when it recorded them
 * (`signedTermsHash`); one recorded before terms were (null) stands as it is,
 * its terms unknown.
 */
export function contractStateOf(
  signature: { signedAt: Date | null; signedTermsHash: string | null },
  termsHash: string,
  latest: SignedDocumentRecord | null,
): ContractState {
  const next = (latest?.version ?? 0) + 1;
  if (!signature.signedAt) {
    return { status: "unsigned", version: next, termsHash, signedDocument: null };
  }
  const signedDocument =
    latest && latest.signedAt.getTime() === signature.signedAt.getTime() ? latest : null;
  const current = signature.signedTermsHash === null || signature.signedTermsHash === termsHash;
  return {
    status: current ? "signed" : "outdated",
    version: current && signedDocument ? signedDocument.version : next,
    termsHash,
    signedDocument,
  };
}

/** The reservation's contract state as stored now; null when the reservation is gone. */
export async function readContractState(
  reservationId: string,
  executor: Executor = db,
): Promise<ContractState | null> {
  const [signature] = await executor
    .select({ signedAt: reservations.signedAt, signedTermsHash: reservations.signedTermsHash })
    .from(reservations)
    .where(eq(reservations.id, reservationId))
    .limit(1);
  if (!signature) return null;
  const [terms, latest] = await Promise.all([
    readContractTerms(executor, reservationId),
    latestSignedDocument(executor, reservationId, "contract"),
  ]);
  if (!terms) return null;
  return contractStateOf(signature, contractTermsHash(terms), latest);
}

/** A second-precise date: what a `timestamp` column stores, so a value read back compares equal. */
export const signatureDate = (now = new Date()): Date =>
  new Date(Math.floor(now.getTime() / 1000) * 1000);

/**
 * The signed version of an inspection's current signature, with its bytes;
 * null while it is not signed, or was signed before signed versions and its
 * PDF was not kept. A report reopened and signed again has a newer version:
 * the earlier ones stay as they were.
 */
export async function currentInspectionReport(
  inspection: { id: string; status: string; signedAt: Date | null },
  executor: Executor = db,
): Promise<{ id: string; fileName: string; fileUrl: string } | null> {
  if (inspection.status !== "signed" || !inspection.signedAt) return null;
  const [row] = await executor
    .select({ id: documents.id, fileName: documents.fileName, fileUrl: documents.fileUrl })
    .from(documents)
    .where(
      and(
        eq(documents.inspectionId, inspection.id),
        isNotNull(documents.version),
        eq(documents.signedAt, inspection.signedAt),
      ),
    )
    .orderBy(desc(documents.version))
    .limit(1);
  return row ?? null;
}
