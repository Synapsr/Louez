import {
  db,
  reservationActivity,
  reservations,
  type ContractSignatureMethod,
} from '@louez/db'
import { and, eq } from 'drizzle-orm'
import { ApiServiceError } from './errors'
import { readContractState, signatureDate } from './signed-documents'

export function getClientIp(headers: Headers): string {
  const cfConnectingIp = headers.get('cf-connecting-ip')
  if (cfConnectingIp) return cfConnectingIp.trim()

  const trueClientIp = headers.get('true-client-ip')
  if (trueClientIp) return trueClientIp.trim()

  const realIp = headers.get('x-real-ip')
  if (realIp) return realIp.trim()

  const forwardedFor = headers.get('x-forwarded-for')
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim()
    if (firstIp) return firstIp
  }

  return 'unknown'
}

export interface ReservationSigningContext {
  id: string
  storeId: string
  customerId: string
  signedAt: Date | null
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
  })

  if (!reservation) {
    throw new ApiServiceError('NOT_FOUND', 'errors.reservationNotFound')
  }

  return reservation
}

interface SignReservationByCustomerParams {
  reservationId: string
  storeId: string
  customerId: string
  headers: Headers
  freezeSignedContract?: (reservationId: string) => Promise<void>
}

/** A contract is signed while the rental is ahead or under way, never once it is closed. */
export const CONTRACT_SIGNABLE_STATUSES = ['pending', 'confirmed', 'ongoing'] as const

type AcceptContractResult =
  | { ok: true; signedAt: Date }
  | { ok: false; reason: 'already_signed' | 'not_signable' }

/**
 * Records the customer's acceptance of the contract's current terms: date, IP address,
 * where it happened, and the terms' fingerprint. Refused when the customer already signed
 * these terms or the reservation is closed, even if it changed after the caller read it.
 * Terms changed since an earlier signature are signed again, as the contract's next version.
 */
export async function acceptReservationContract(params: {
  reservationId: string
  storeId: string
  headers: Headers
  method: Exclude<ContractSignatureMethod, 'signing_link' | 'in_store'>
}): Promise<AcceptContractResult> {
  const { reservationId, storeId, method } = params
  const signedAt = signatureDate()
  return db.transaction(async (tx) => {
    const [reservation] = await tx
      .select({ status: reservations.status })
      .from(reservations)
      .where(and(eq(reservations.id, reservationId), eq(reservations.storeId, storeId)))
      .for('update')
    const state = reservation ? await readContractState(reservationId, tx) : null
    if (!reservation || !state) return { ok: false, reason: 'not_signable' }
    if (state.status === 'signed') return { ok: false, reason: 'already_signed' }
    if (!CONTRACT_SIGNABLE_STATUSES.some((status) => status === reservation.status)) {
      return { ok: false, reason: 'not_signable' }
    }

    await tx
      .update(reservations)
      .set({
        signedAt,
        signatureIp: getClientIp(params.headers),
        signatureMethod: method,
        signedTermsHash: state.contentHash,
        updatedAt: signedAt,
      })
      .where(eq(reservations.id, reservationId))
    await tx.insert(reservationActivity).values({
      reservationId,
      userId: null,
      activityType: 'contract_signed',
      metadata: { method, version: state.version },
      createdAt: signedAt,
    })
    return { ok: true, signedAt }
  })
}

/**
 * The customer signs the contract's current terms from their account or the marketplace;
 * the signed PDF is then frozen as the contract's new version.
 */
export async function signReservationAsCustomer(params: SignReservationByCustomerParams) {
  const { reservationId, storeId, customerId, headers, freezeSignedContract } = params

  const reservation = await getReservationSigningContext(reservationId)
  if (reservation.storeId !== storeId || reservation.customerId !== customerId) {
    throw new ApiServiceError('FORBIDDEN', 'errors.unauthorized')
  }

  const accepted = await acceptReservationContract({
    reservationId,
    storeId: reservation.storeId,
    headers,
    method: 'account',
  })
  if (!accepted.ok) {
    throw new ApiServiceError(
      'BAD_REQUEST',
      accepted.reason === 'already_signed'
        ? 'errors.contractAlreadySigned'
        : 'errors.contractNotSignable',
    )
  }

  if (freezeSignedContract) {
    try {
      await freezeSignedContract(reservationId)
    } catch {
      throw new ApiServiceError('INTERNAL_SERVER_ERROR', 'errors.contractGenerationFailed')
    }
  }

  return {
    success: true as const,
    signedBy: 'customer' as const,
    signedAt: accepted.signedAt.toISOString(),
  }
}
