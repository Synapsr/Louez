"use client";

import {
  ContractSignatureBadge,
  showsContractSignature,
} from "@/components/dashboard/contract-signature-badge";

import { MoneyBadge } from "./[id]/money-badge";
import { ReservationDepositIndicator } from "./reservation-deposit-indicator";
import type { Reservation } from "./reservations-types";
import { getDepositReading, getPaymentStatus } from "./reservations-utils";

/**
 * The payment column of a row, on one line: where the rental's payment
 * stands, deposits left out (`getPaymentStatus`, the column's sort), or, once
 * it is paid, the late fees still owed; then the deposit and the contract as
 * their icons alone, their words on hover.
 */
export const ReservationTablePayment = ({ reservation }: { reservation: Reservation }) => {
  const payment = getPaymentStatus(reservation);
  const deposit = getDepositReading(reservation);
  const lateFeeDue = Number(reservation.lateFeeDue ?? 0);

  return (
    <div className="flex items-center gap-xs">
      {payment.status && (
        <MoneyBadge
          badge={payment.status === "paid" && lateFeeDue > 0 ? "lateFeeToCollect" : payment.status}
          rentalAmount={payment.totalDue}
          rentalPaid={payment.rentalPaid}
          depositAmount={deposit.depositAmount}
          depositCollected={deposit.depositCollected}
          depositReturned={deposit.depositReturned}
          depositStillToReturn={deposit.depositStillToReturn}
          depositAuthorized={deposit.depositAuthorized}
          lateFeeDue={lateFeeDue}
          currency={reservation.currency}
          className="text-body-s"
        />
      )}
      {deposit.badge && (
        <ReservationDepositIndicator
          badge={deposit.badge}
          depositAmount={deposit.depositAmount}
          depositCollected={deposit.depositCollected}
          depositReturned={deposit.depositReturned}
          depositStillToReturn={deposit.depositStillToReturn}
          currency={reservation.currency}
        />
      )}
      {showsContractSignature(reservation.status ?? "pending", reservation.signedAt) && (
        <ContractSignatureBadge
          iconOnly
          signedAt={reservation.signedAt}
          signatureMethod={reservation.signatureMethod}
        />
      )}
    </div>
  );
};
