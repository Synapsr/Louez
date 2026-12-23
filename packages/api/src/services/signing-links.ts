import { randomBytes, timingSafeEqual } from "node:crypto";

import {
  db,
  inspections,
  reservationActivity,
  reservationContractSignatures,
  reservations,
  signingLinks,
  users,
  type SignedDocumentType,
  type Transaction,
} from "@louez/db";
import { isSupportedLocale, type SupportedLocale } from "@louez/types";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { nanoid } from "nanoid";

import { reservationErrors } from "../contracts/reservations";
import {
  SIGNING_LINK_TTL_MINUTES,
  signingErrors,
  type SigningLinkStatus,
  type SigningLinkView,
} from "../contracts/signing";
import { sha256 } from "../platform/hash";
import type { UrlsPort } from "../platform/ports";
import { inspectionContentHash, readInspectionContent } from "./inspection-content";
import { CONTRACT_SIGNABLE_STATUSES } from "./reservation-sign";
import {
  insertSignedDocument,
  latestSignedDocument,
  readContractState,
  type SignedDocumentValues,
} from "./signed-documents";

/**
 * Signing links: the page a store opens on a tablet, or gives the customer as
 * a QR code, for them to read one document of one reservation and sign it.
 * The link carries its own credential, never a member's session: its id then
 * a secret, of which the row keeps the hash. It opens for
 * `SIGNING_LINK_TTL_MINUTES`, once: a signature, a revocation or a newer link
 * for the same document closes it.
 */

const TTL_MS = SIGNING_LINK_TTL_MINUTES * 60_000;

/** The link's id (21 characters) then its secret (43). */
const TOKEN_PATTERN = /^([A-Za-z0-9_-]{21})([A-Za-z0-9_-]{43})$/;

/** The page of a link, on any of the deployment's hosts. */
export const signingPath = (token: string) => `/sign/${token}`;

const INSPECTION_TYPES = {
  departure_inspection: "departure",
  return_inspection: "return",
} as const;

type InspectionDocumentType = keyof typeof INSPECTION_TYPES;

const isInspectionDocument = (type: SignedDocumentType): type is InspectionDocumentType =>
  type !== "contract";

type LinkRow = typeof signingLinks.$inferSelect;

/** What a link is for and where it stands: never its secret's hash. */
const LINK_STATE_COLUMNS = {
  id: signingLinks.id,
  storeId: signingLinks.storeId,
  reservationId: signingLinks.reservationId,
  documentType: signingLinks.documentType,
  inspectionId: signingLinks.inspectionId,
  documentVersion: signingLinks.documentVersion,
  locale: signingLinks.locale,
  createdByUserId: signingLinks.createdByUserId,
  expiresAt: signingLinks.expiresAt,
  usedAt: signingLinks.usedAt,
  revokedAt: signingLinks.revokedAt,
};

/** What the dashboard sees of a link. */
const LINK_VIEW_COLUMNS = {
  ...LINK_STATE_COLUMNS,
  createdAt: signingLinks.createdAt,
  documentId: signingLinks.documentId,
};

export function signingLinkStatus(
  row: Pick<LinkRow, "usedAt" | "revokedAt" | "expiresAt">,
  now = new Date(),
): SigningLinkStatus {
  if (row.usedAt) return "used";
  if (row.revokedAt) return "revoked";
  return row.expiresAt.getTime() > now.getTime() ? "active" : "expired";
}

function viewOf(
  row: Pick<LinkRow, keyof typeof LINK_VIEW_COLUMNS>,
  creatorName: string | null,
): SigningLinkView {
  return {
    id: row.id,
    reservationId: row.reservationId,
    documentType: row.documentType,
    inspectionId: row.inspectionId,
    documentVersion: row.documentVersion,
    locale: isSupportedLocale(row.locale) ? row.locale : "en",
    status: signingLinkStatus(row),
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    revokedAt: row.revokedAt,
    createdBy: row.createdByUserId ? { id: row.createdByUserId, name: creatorName } : null,
    signedDocumentId: row.documentId,
  };
}

/** Links that still open, for one document of one reservation. */
const openLinks = (reservationId: string, documentType: SignedDocumentType, now: Date) =>
  and(
    eq(signingLinks.reservationId, reservationId),
    eq(signingLinks.documentType, documentType),
    isNull(signingLinks.usedAt),
    isNull(signingLinks.revokedAt),
    gt(signingLinks.expiresAt, now),
  );

async function lockReservation(tx: Transaction, storeId: string, reservationId: string) {
  const [row] = await tx
    .select({ id: reservations.id, status: reservations.status, locale: reservations.locale })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
    .for("update");
  return row ?? null;
}

const isContractSignable = (status: string) =>
  CONTRACT_SIGNABLE_STATUSES.some((signable) => signable === status);

/**
 * The document a link may be created for, and the version the customer
 * signs: refused when there is nothing to sign.
 */
async function documentToSign(
  tx: Transaction,
  reservation: { id: string; status: string },
  storeId: string,
  documentType: SignedDocumentType,
): Promise<{ inspectionId: string | null; version: number }> {
  if (!isInspectionDocument(documentType)) {
    if (!isContractSignable(reservation.status)) {
      throw signingErrors.contractNotSignable(reservation.id);
    }
    const state = await readContractState(reservation.id, tx);
    if (!state) throw reservationErrors.notFound(reservation.id);
    if (state.status === "signed") throw signingErrors.contractAlreadySigned(reservation.id);
    return { inspectionId: null, version: state.version };
  }
  const [inspection] = await tx
    .select({ id: inspections.id, status: inspections.status })
    .from(inspections)
    .where(
      and(
        eq(inspections.reservationId, reservation.id),
        eq(inspections.storeId, storeId),
        eq(inspections.type, INSPECTION_TYPES[documentType]),
      ),
    )
    .limit(1);
  if (!inspection) throw signingErrors.inspectionNotSignable(reservation.id, "missing");
  if (inspection.status !== "completed") {
    throw signingErrors.inspectionNotSignable(
      inspection.id,
      inspection.status === "draft" ? "draft" : "signed",
    );
  }
  const latest = await latestSignedDocument(tx, reservation.id, documentType);
  return { inspectionId: inspection.id, version: (latest?.version ?? 0) + 1 };
}

export interface SigningLinkCaller {
  storeId: string;
  /** The member, or the key's or token's owner, recorded as who created it. */
  userId: string;
  /** The store's language, when the reservation has none. */
  storeLocale: string | null | undefined;
  urls: UrlsPort;
}

/**
 * A new link for the customer to sign one document of the reservation. It
 * closes the document's earlier links: one link at a time opens for a
 * document. Returns the link with its URL, which holds its secret: given
 * once, never stored.
 */
export async function createSigningLink(
  caller: SigningLinkCaller,
  input: { reservationId: string; documentType: SignedDocumentType; locale?: SupportedLocale },
): Promise<SigningLinkView & { url: string }> {
  const id = nanoid();
  const secret = randomBytes(32).toString("base64url");
  const now = new Date();
  const row = await db.transaction(async (tx) => {
    const reservation = await lockReservation(tx, caller.storeId, input.reservationId);
    if (!reservation) throw reservationErrors.notFound(input.reservationId);
    const target = await documentToSign(tx, reservation, caller.storeId, input.documentType);
    const locale =
      input.locale ??
      (isSupportedLocale(reservation.locale) ? reservation.locale : null) ??
      (isSupportedLocale(caller.storeLocale) ? caller.storeLocale : "fr");

    await tx
      .update(signingLinks)
      .set({ revokedAt: now })
      .where(openLinks(reservation.id, input.documentType, now));
    const values = {
      id,
      storeId: caller.storeId,
      reservationId: reservation.id,
      documentType: input.documentType,
      inspectionId: target.inspectionId,
      secretHash: sha256(secret),
      locale,
      documentVersion: target.version,
      createdByUserId: caller.userId,
      createdAt: now,
      expiresAt: new Date(now.getTime() + TTL_MS),
    };
    await tx.insert(signingLinks).values(values);
    return { ...values, revokedAt: null, usedAt: null, documentId: null };
  });
  const [creator] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, caller.userId))
    .limit(1);
  return {
    ...viewOf(row, creator?.name ?? null),
    url: caller.urls.dashboard(signingPath(`${id}${secret}`)),
  };
}

async function readLink(storeId: string, reservationId: string, linkId: string) {
  const [found] = await db
    .select({ link: LINK_VIEW_COLUMNS, creatorName: users.name })
    .from(signingLinks)
    .leftJoin(users, eq(users.id, signingLinks.createdByUserId))
    .where(
      and(
        eq(signingLinks.id, linkId),
        eq(signingLinks.storeId, storeId),
        eq(signingLinks.reservationId, reservationId),
      ),
    )
    .limit(1);
  return found ?? null;
}

/** A link of the reservation, as it stands: without its URL, which only its creation gives. */
export async function getSigningLink(
  storeId: string,
  input: { reservationId: string; linkId: string },
): Promise<SigningLinkView> {
  const found = await readLink(storeId, input.reservationId, input.linkId);
  if (!found) throw signingErrors.linkNotFound(input.linkId);
  return viewOf(found.link, found.creatorName);
}

/**
 * Closes a link at once. A link already closed (used, revoked or expired) is
 * left as it is: a used link keeps the signature it recorded.
 */
export async function revokeSigningLink(
  storeId: string,
  input: { reservationId: string; linkId: string },
): Promise<SigningLinkView> {
  const now = new Date();
  await db
    .update(signingLinks)
    .set({ revokedAt: now })
    .where(
      and(
        eq(signingLinks.id, input.linkId),
        eq(signingLinks.storeId, storeId),
        eq(signingLinks.reservationId, input.reservationId),
        isNull(signingLinks.usedAt),
        isNull(signingLinks.revokedAt),
        gt(signingLinks.expiresAt, now),
      ),
    );
  return getSigningLink(storeId, input);
}

// --- The customer's page -------------------------------------------------------

function sameHash(stored: string, value: string): boolean {
  const a = Buffer.from(stored, "hex");
  const b = Buffer.from(sha256(value), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** What the customer's page knows of its link. */
export interface OpenedSigningLink {
  id: string;
  storeId: string;
  reservationId: string;
  documentType: SignedDocumentType;
  inspectionId: string | null;
  documentVersion: number;
  locale: SupportedLocale;
  status: SigningLinkStatus;
  expiresAt: Date;
  createdByUserId: string | null;
}

/** The link a token names, or null for a token that names none. */
export async function openSigningLink(token: string): Promise<OpenedSigningLink | null> {
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;
  const [, id = "", secret = ""] = match;
  const [row] = await db
    .select({ ...LINK_STATE_COLUMNS, secretHash: signingLinks.secretHash })
    .from(signingLinks)
    .where(eq(signingLinks.id, id))
    .limit(1);
  if (!row || !sameHash(row.secretHash, secret)) return null;
  return {
    id: row.id,
    storeId: row.storeId,
    reservationId: row.reservationId,
    documentType: row.documentType,
    inspectionId: row.inspectionId,
    documentVersion: row.documentVersion,
    locale: isSupportedLocale(row.locale) ? row.locale : "en",
    status: signingLinkStatus(row),
    expiresAt: row.expiresAt,
    createdByUserId: row.createdByUserId,
  };
}

/** The fingerprint of what the link's document holds now: the customer's page reads it open. */
export async function readSigningLinkContentHash(
  link: Pick<OpenedSigningLink, "reservationId" | "inspectionId" | "documentType">,
  executor: Pick<Transaction, "select"> = db,
): Promise<string | null> {
  if (!isInspectionDocument(link.documentType)) {
    return (await readContractState(link.reservationId, executor))?.contentHash ?? null;
  }
  if (!link.inspectionId) return null;
  const content = await readInspectionContent(executor, link.inspectionId);
  return content ? inspectionContentHash(content) : null;
}

/** The customer's signature, as the link's page took it. */
export interface LinkSignature {
  /** The fingerprint of the document as the page showed it. */
  openedHash: string;
  signerName: string;
  /** The drawn signature, a PNG data URL. */
  image: string;
  ip: string | null;
  /** Second-precise (`signatureDate`): the date the PDF prints. */
  signedAt: Date;
}

/** The signed PDF, rendered with the signature before the write. */
export interface RenderedSignedDocument {
  /** The fingerprint of what it was rendered from. */
  contentHash: string;
  number: string;
  fileName: string;
  /** A `data:application/pdf;base64,` URL. */
  fileUrl: string;
  locale: SupportedLocale;
}

/**
 * Records the customer's signature through a link, with the PDF they signed
 * as the document's new version. Refused with `DOCUMENT_STALE` when the
 * document changed since the page showed it, or since the PDF was rendered:
 * the customer reads it again first. The link closes with the signature.
 */
export async function signWithLink(
  token: string,
  signature: LinkSignature,
  rendered: RenderedSignedDocument,
): Promise<{ documentId: string; version: number }> {
  const opened = await openSigningLink(token);
  if (!opened) throw signingErrors.linkNotFound(token.slice(0, 21));
  const documentId = nanoid();
  const { signedAt } = signature;

  return db.transaction(async (tx) => {
    // The lock order: the reservation, then its rows (the link among them).
    const reservation = await lockReservation(tx, opened.storeId, opened.reservationId);
    if (!reservation) throw signingErrors.linkNotFound(opened.id);
    const [link] = await tx
      .select(LINK_STATE_COLUMNS)
      .from(signingLinks)
      .where(eq(signingLinks.id, opened.id))
      .for("update");
    if (!link) throw signingErrors.linkNotFound(opened.id);
    const status = signingLinkStatus(link, signedAt);
    if (status !== "active") throw signingErrors.linkClosed(link.id, status);

    const stale = () => signingErrors.documentStale(reservation.id);
    let current: string;
    if (isInspectionDocument(link.documentType)) {
      const [inspection] = link.inspectionId
        ? await tx
            .select({ status: inspections.status })
            .from(inspections)
            .where(eq(inspections.id, link.inspectionId))
            .for("update")
        : [];
      if (!inspection || inspection.status !== "completed") {
        throw signingErrors.inspectionNotSignable(
          link.inspectionId ?? reservation.id,
          inspection?.status === "draft" ? "draft" : inspection ? "signed" : "missing",
        );
      }
      current = (await readSigningLinkContentHash(link, tx)) ?? "";
    } else {
      if (!isContractSignable(reservation.status)) {
        throw signingErrors.contractNotSignable(reservation.id);
      }
      const state = await readContractState(reservation.id, tx);
      if (!state) throw reservationErrors.notFound(reservation.id);
      if (state.status === "signed") throw signingErrors.contractAlreadySigned(reservation.id);
      if (state.version !== link.documentVersion) throw stale();
      current = state.contentHash;
    }
    if (current !== signature.openedHash || rendered.contentHash !== signature.openedHash) {
      throw stale();
    }

    const values: SignedDocumentValues = {
      id: documentId,
      reservationId: reservation.id,
      type: link.documentType,
      inspectionId: link.inspectionId,
      version: link.documentVersion,
      number: rendered.number,
      fileName: rendered.fileName,
      fileUrl: rendered.fileUrl,
      contentHash: current,
      locale: rendered.locale,
      signedAt,
      signerName: signature.signerName,
      signatureMethod: "signing_link",
      signatureIp: signature.ip,
      signingLinkId: link.id,
      initiatedByUserId: link.createdByUserId,
    };
    await insertSignedDocument(tx, values);

    const metadata = {
      method: "signing_link",
      signerName: signature.signerName,
      version: link.documentVersion,
      signingLinkId: link.id,
    };
    if (link.inspectionId) {
      await tx
        .update(inspections)
        .set({
          status: "signed",
          customerSignature: signature.image,
          signedAt,
          signatureIp: signature.ip,
          updatedAt: signedAt,
        })
        .where(eq(inspections.id, link.inspectionId));
      await tx.insert(reservationActivity).values({
        reservationId: reservation.id,
        userId: link.createdByUserId,
        activityType: "inspection_signed",
        metadata: { ...metadata, documentType: link.documentType },
        createdAt: signedAt,
      });
    } else {
      await tx
        .update(reservations)
        .set({
          signedAt,
          signatureIp: signature.ip,
          signatureMethod: "signing_link",
          signedTermsHash: current,
          updatedAt: signedAt,
        })
        .where(eq(reservations.id, reservation.id));
      // The drawn signature of the current version; an earlier version's
      // stays in its own PDF.
      const drawn = {
        signerName: signature.signerName,
        image: signature.image,
        createdAt: signedAt,
      };
      await tx
        .insert(reservationContractSignatures)
        .values({ reservationId: reservation.id, ...drawn })
        .onDuplicateKeyUpdate({ set: drawn });
      await tx.insert(reservationActivity).values({
        reservationId: reservation.id,
        userId: link.createdByUserId,
        activityType: "contract_signed",
        metadata,
        createdAt: signedAt,
      });
    }

    await tx
      .update(signingLinks)
      .set({ usedAt: signedAt, documentId })
      .where(eq(signingLinks.id, link.id));
    await tx
      .update(signingLinks)
      .set({ revokedAt: signedAt })
      .where(
        and(openLinks(reservation.id, link.documentType, signedAt), ne(signingLinks.id, link.id)),
      );
    return { documentId, version: link.documentVersion };
  });
}
