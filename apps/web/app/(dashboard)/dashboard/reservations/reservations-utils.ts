import { storeDayKey } from '@/lib/dashboard/util.store-day';
import { getRentalRemaining, getReservationRentalAmount } from '@louez/utils';

import type {
  PaymentStatusType,
  Reservation,
  ReservationStatus,
} from './reservations-types';

export const STATUS_CONFIG: Record<
  ReservationStatus,
  {
    badgeVariant: "pending" | "progress" | "submitted" | "success" | "failed" | "expired";
  }
> = {
  pending: { badgeVariant: 'pending' },
  confirmed: { badgeVariant: 'success' },
  ongoing: { badgeVariant: 'progress' },
  completed: { badgeVariant: 'success' },
  cancelled: { badgeVariant: 'failed' },
  rejected: { badgeVariant: 'failed' },
  quote: { badgeVariant: 'submitted' },
  declined: { badgeVariant: 'expired' },
};

/** Each status's colours: its text and its soft background. */
export const STATUS_CLASSES: Record<
  ReservationStatus,
  { text: string; background: string }
> = {
  pending: {
    text: 'text-reservation-pending-text',
    background: 'bg-reservation-pending-soft',
  },
  confirmed: {
    text: 'text-reservation-confirmed-text',
    background: 'bg-reservation-confirmed-soft',
  },
  ongoing: {
    text: 'text-reservation-ongoing-text',
    background: 'bg-reservation-ongoing-soft',
  },
  completed: {
    text: 'text-reservation-completed-text',
    background: 'bg-reservation-completed-soft',
  },
  cancelled: {
    text: 'text-reservation-cancelled-text',
    background: 'bg-reservation-cancelled-soft',
  },
  rejected: {
    text: 'text-reservation-rejected-text',
    background: 'bg-reservation-rejected-soft',
  },
  quote: {
    text: 'text-reservation-quote-text',
    background: 'bg-reservation-quote-soft',
  },
  declined: {
    text: 'text-reservation-declined-text',
    background: 'bg-reservation-declined-soft',
  },
};

export function getPaymentStatus(reservation: Reservation): {
  status: PaymentStatusType;
  rentalPaid: number;
  depositCollected: number;
  totalDue: number;
  totalPaid: number;
} {
  // The rental costs its stored total, which never contains the deposit.
  const totalDue = getReservationRentalAmount(reservation);
  // The server's reading: the list's payments carry no currency.
  const rentalPaid = Number(reservation.rentalPaid);

  const depositCollected = reservation.payments
    .filter((p) => p.type === 'deposit' && p.status === 'completed')
    .reduce((sum, p) => sum + parseFloat(p.amount), 0);

  const totalPaid = rentalPaid;

  let status: PaymentStatusType = 'unpaid';
  if (getRentalRemaining(reservation, rentalPaid, reservation.currency) === 0) {
    status = 'paid';
  } else if (totalPaid > 0) {
    status = 'partial';
  }

  return { status, rentalPaid, depositCollected, totalDue, totalPaid };
}

export type TodayOperation = 'departure' | 'return';

/** Statuses with a hand-over or a return to do, or done. */
const OPERATION_STATUSES: readonly ReservationStatus[] = ['pending', 'confirmed', 'ongoing', 'completed'];

/**
 * What brings a reservation into the "today" list, on the store's clock: it
 * leaves or comes back today. Out and back the same day, the return once it
 * is out. Neither date today, it was picked up or returned today, late or
 * early: its status tells which.
 */
export function getTodayOperation(
  reservation: Pick<Reservation, 'status' | 'startDate' | 'endDate'>,
  now: Date,
  timezone: string,
): TodayOperation | null {
  const status = reservation.status ?? 'pending';
  if (!OPERATION_STATUSES.includes(status)) return null;
  const today = storeDayKey(now, timezone);
  const departsToday = storeDayKey(reservation.startDate, timezone) === today;
  const returnsToday = storeDayKey(reservation.endDate, timezone) === today;
  const isOut = status === 'ongoing' || status === 'completed';
  if (returnsToday && (isOut || !departsToday)) return 'return';
  if (departsToday) return 'departure';
  if (status === 'completed') return 'return';
  if (status === 'ongoing') return 'departure';
  return null;
}
