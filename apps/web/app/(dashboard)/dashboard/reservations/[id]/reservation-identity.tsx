"use client";
import { useTranslations } from "next-intl";
import { Phone } from "lucide-react";
import { Badge } from "@louez/ui";
import { PageHeaderTitle } from "@louez/ui/components/page-header";
import type { ComponentProps } from "react";
import {
  ContractSignatureBadge,
  showsContractSignature,
} from "@/components/dashboard/contract-signature-badge";
import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";
import { PaymentStatusBadge } from "./payment-status-badge";
import { STATUS_CONFIG } from "../reservations-utils";

export interface ReservationIdentityProps extends Omit<
  ComponentProps<typeof PaymentStatusBadge>,
  "className" | "status"
> {
  reservationId: string;
  reservationNumber: string;
  /** "phone" when the voice agent took the reservation. */
  reservationSource?: string | null;
  status: keyof typeof STATUS_CONFIG;
  contractSignature?: ComponentProps<typeof ContractSignatureBadge>;
}

export const ReservationIdentity = ({
  reservationId,
  reservationNumber,
  reservationSource,
  status,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
  depositAuthorized,
  currency,
  contractSignature,
}: ReservationIdentityProps) => {
  const t = useTranslations("dashboard.reservations");
  return (
    <div className="min-w-0 space-y-xs">
      {/* Reservation number + Status badges */}
      <div className="flex items-center gap-m flex-wrap">
        <PageHeaderTitle className="wrap-anywhere">#{reservationNumber}</PageHeaderTitle>
        <ReservationStatusBadge status={status} className="font-medium" />
        <TestBadge reservationId={reservationId} />
        <PaymentStatusBadge
          rentalAmount={rentalAmount}
          rentalPaid={rentalPaid}
          depositAmount={depositAmount}
          depositCollected={depositCollected}
          depositReturned={depositReturned}
          depositStillToReturn={depositStillToReturn}
          depositAuthorized={depositAuthorized}
          status={status}
          currency={currency}
        />
        {contractSignature && showsContractSignature(status, contractSignature.signedAt) && (
          <ContractSignatureBadge {...contractSignature} />
        )}
        {reservationSource === "phone" && (
          <Badge variant="submitted">
            <Phone />
            {t("sourcePhone")}
          </Badge>
        )}
      </div>
    </div>
  );
};
