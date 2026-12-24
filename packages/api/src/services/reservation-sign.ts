import {
  db,
  lockCustomerRow,
  reservationActivity,
  reservations,
  type ContractSignatureMethod,
} from "@louez/db";
import { isSupportedLocale } from "@louez/types";
import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { SignedDocumentsPort } from "../platform/ports/signed-documents";
import { ApiServiceError } from "./errors";
import {
  insertSignedDocument,
  readContractState,
  signatureDate,
  unkeptSignatureFacts,
} from "./signed-documents";

export function getClientIp(headers: Headers): string {
  const cfConnectingIp = headers.get("cf-connecting-ip");
  if (cfConnectingIp) return cfConnectingIp.trim();

  const trueClientIp = headers.get("true-client-ip");
  if (trueClientIp) return trueClientIp.trim();

  const realIp = headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }

  return "unknown";
}

export interface ReservationSigningContext {
  id: string;
  storeId: string;
  customerId: string;
  signedAt: Date | null;
}

export async function getReservationSigningContext(
  reservationId: string,
): Promise<ReservationSigningContext> {
  const reservation = await db.query.reservations.findFirst({
    where: eq(reservations.id, reservationId),
    columns: {
      id: true,
      storeId: true,
      customerId: true,
      signedAt: true,
    },
  });

  if (!reservation) {
    throw new ApiServiceError("NOT_FOUND", "errors.reservationNotFound");
  }

  return reservation;
}

interface SignReservationByCustomerParams {
  reservationId: string;
  storeId: string;
  customerId: string;
  headers: Headers;
  documents: SignedDocumentsPort;
}

/** A contract is signed while the rental is ahead or under way, never once it is closed. */
export const CONTRACT_SIGNABLE_STATUSES = ["pending", "confirmed", "ongoing"] as const;

type AcceptContractResult =
  | { ok: true; signedAt: Date }
  | { ok: false; reason: "already_signed" | "not_signable" | "stale" };

const isContractSignable = (status: string) =>
  CONTRACT_SIGNABLE_STATUSES.some((signable) => signable === status);

/**
 * Records the customer's acceptance of the contract's current terms (date, IP address,
 * where it happened, the terms' fingerprint) with the PDF it prints as the contract's
 * next version, in one transaction. The PDF is rendered first, then the contract read
 * again under the locks of the reservation and its customer, whose changes wait for
 * the signature: changed meanwhile (`stale`), nothing is recorded.
 * Refused when the customer already signed these terms or the reservation is closed.
 * Terms changed since an earlier signature are signed again, as the next version.
 */
export async function acceptReservationContract(params: {
  reservationId: string;
  storeId: string;
  ip: string | null;
  method: Exclude<ContractSignatureMethod, "signing_link" | "in_store">;
  documents: SignedDocumentsPort;
}): Promise<AcceptContractResult> {
  const { reservationId, storeId, ip, method, documents } = params;
  const target = { type: "contract", reservationId } as const;
  const [reservation] = await db
    .select({ status: reservations.status, locale: reservations.locale })
    .from(reservations)
    .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
    .limit(1);
  const before = reservation ? await readContractState(reservationId) : null;
  if (!reservation || !before || !isContractSignable(reservation.status)) {
    return { ok: false, reason: "not_signable" };
  }
  if (before.status === "signed") return { ok: false, reason: "already_signed" };

  const signedAt = signatureDate();
  const rendered = await documents.render(target, {
    locale: isSupportedLocale(reservation.locale) ? reservation.locale : "fr",
    signature: { signedAt, method, ip, drawn: null },
  });
  if (!rendered) return { ok: false, reason: "not_signable" };

  return db.transaction(async (tx): Promise<AcceptContractResult> => {
    const [locked] = await tx
      .select({
        status: reservations.status,
        customerId: reservations.customerId,
        signedAt: reservations.signedAt,
        signatureMethod: reservations.signatureMethod,
        signatureIp: reservations.signatureIp,
      })
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
      .for("update");
    // Before anything is read: the customer's details as committed, unchanged until the end.
    if (locked) await lockCustomerRow(tx, locked.customerId);
    const state = locked ? await readContractState(reservationId, tx) : null;
    if (!locked || !state || !isContractSignable(locked.status)) {
      return { ok: false, reason: "not_signable" };
    }
    if (state.status === "signed") return { ok: false, reason: "already_signed" };
    if ((await documents.fingerprint(tx, target)) !== rendered.contentHash) {
      return { ok: false, reason: "stale" };
    }

    await insertSignedDocument(tx, {
      id: nanoid(),
      reservationId,
      type: "contract",
      inspectionId: null,
      version: state.version,
      ...rendered,
      signedAt,
      signerName: null,
      signatureMethod: method,
      signatureIp: ip,
      signingLinkId: null,
      initiatedByUserId: null,
    });
    await tx
      .update(reservations)
      .set({
        signedAt,
        signatureIp: ip,
        signatureMethod: method,
        signedTermsHash: state.termsHash,
        legacySignedTerms: null,
        updatedAt: signedAt,
      })
      .where(eq(reservations.id, reservationId));
    await tx.insert(reservationActivity).values({
      reservationId,
      userId: null,
      activityType: "contract_signed",
      metadata: { method, version: state.version, ...unkeptSignatureFacts(state, locked) },
      createdAt: signedAt,
    });
    return { ok: true, signedAt };
  });
}

const REFUSALS = {
  already_signed: "errors.contractAlreadySigned",
  not_signable: "errors.contractNotSignable",
  stale: "errors.documentStale",
} as const;

/** The customer signs the contract's current terms from their account or the marketplace. */
export async function signReservationAsCustomer(params: SignReservationByCustomerParams) {
  const { reservationId, storeId, customerId, headers, documents } = params;

  const reservation = await getReservationSigningContext(reservationId);
  if (reservation.storeId !== storeId || reservation.customerId !== customerId) {
    throw new ApiServiceError("FORBIDDEN", "errors.unauthorized");
  }

  const accepted = await acceptReservationContract({
    reservationId,
    storeId: reservation.storeId,
    ip: getClientIp(headers),
    method: "account",
    documents,
  }).catch(() => {
    throw new ApiServiceError("INTERNAL_SERVER_ERROR", "errors.contractGenerationFailed");
  });
  if (!accepted.ok) {
    throw new ApiServiceError("BAD_REQUEST", REFUSALS[accepted.reason]);
  }

  return {
    success: true as const,
    signedBy: "customer" as const,
    signedAt: accepted.signedAt.toISOString(),
  };
}
