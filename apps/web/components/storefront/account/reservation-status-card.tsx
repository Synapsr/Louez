"use client";

import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileTextIcon,
  PackageIcon,
  XCircleIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";

import { useFormatMoney } from "@/hooks/use-format-money";
import {
  RESERVATION_STATUS_BADGE_VARIANT,
  type ReservationStatus,
  type ReservationStatusBadgeVariant,
} from "@/components/storefront/account/reservation-status.constants";
import type { CheckoutFailure } from "@/lib/reservations/util.checkout-failure";

interface ReservationStatusCardProps {
  status: ReservationStatus;
  cancelledRequest?: boolean;
  /** What settles the rental so far (`getRentalBalance`). */
  rentalPaid: number;
  /** What remains to pay for the rental (`getRentalBalance`): settled at zero. */
  rentalDue: number;
  /** The reservation's currency, the balance's. */
  currency: string;
  /** Payment is the next step (confirmed, a balance due, Stripe active). */
  paymentRequired: boolean;
  /** Where the store's answer will land. Named in the pending copy. */
  customerEmail: string;
  checkoutFailure?: CheckoutFailure | null;
}

const STATUS_ICON: Record<ReservationStatus, typeof ClockIcon> = {
  pending: ClockIcon,
  confirmed: CheckCircle2Icon,
  ongoing: PackageIcon,
  completed: CheckCircle2Icon,
  cancelled: XCircleIcon,
  rejected: XCircleIcon,
  quote: FileTextIcon,
  declined: XCircleIcon,
};

/** The status tile takes the tone of the status badge beside it. */
const TILE_TONE: Record<ReservationStatusBadgeVariant, IconTileProps["tone"]> = {
  pending: "pending",
  success: "success",
  progress: "progress",
  tertiary: "muted",
  failed: "error",
  submitted: "submitted",
  expired: "muted",
};

/**
 * Status tile, one title, one line: where the reservation stands and what
 * happens next. Sits in the page's status bar, so it brings no card of its own.
 * A confirmed reservation reads its balance: all set once nothing remains, a
 * balance due with its amount once part of it is paid.
 */
export const ReservationStatusCard = ({
  status,
  cancelledRequest = false,
  rentalPaid,
  rentalDue,
  currency,
  paymentRequired,
  customerEmail,
  checkoutFailure,
}: ReservationStatusCardProps) => {
  const t = useTranslations("storefront.account");
  const formatMoney = useFormatMoney();
  const allSet = status === "confirmed" && rentalDue === 0;
  const balanceDue = status === "confirmed" && rentalPaid > 0 && rentalDue > 0;

  const Icon = paymentRequired ? AlertCircleIcon : STATUS_ICON[status];
  const tileTone: IconTileProps["tone"] = paymentRequired
    ? "warning"
    : allSet
      ? "success"
      : TILE_TONE[RESERVATION_STATUS_BADGE_VARIANT[status]];

  const title = checkoutFailure
    ? t("status.checkoutFailed")
    : balanceDue
      ? t("status.balanceDue")
      : paymentRequired
        ? t("paymentRequired")
        : allSet
          ? t("status.allSet")
          : status === "pending"
            ? t("status.pendingFull")
            : cancelledRequest
              ? t("cancellation.cancelled")
              : t(`status.${status}`);

  const description = checkoutFailure
    ? checkoutFailure.reason === "amount_too_small" &&
      checkoutFailure.minimumAmount &&
      checkoutFailure.currency
      ? t("status.checkoutAmountTooSmall", {
          minimumAmount: checkoutFailure.minimumAmount,
          currency: checkoutFailure.currency,
        })
      : t("status.checkoutFailedDescription")
    : balanceDue
      ? t("status.balanceDueDescription", { amount: formatMoney(rentalDue, { currency }) })
      : paymentRequired
        ? t("confirmedAwaitingPayment")
        : allSet
          ? t("status.allSetDescription")
          : cancelledRequest
            ? t("cancellation.done")
            : t(`status.${status}Description`);

  // Waiting on the store is the one state where the customer has nothing to do
  // and no date to look at, so the card leads with where the answer will land
  // and leaves the fallback — cancelling — to the line under it.
  const nextStep =
    status === "pending" && !paymentRequired
      ? t("status.pendingNextStep", { email: customerEmail })
      : null;

  return (
    <div className="flex min-w-0 items-center gap-l">
      <IconTile size="lg" shape="round" tone={tileTone}>
        <Icon />
      </IconTile>
      <div className="min-w-0">
        <p className="font-heavy">{title}</p>
        {nextStep ? (
          <p className="text-pretty text-body-m text-muted-foreground">{nextStep}</p>
        ) : null}
        <p className="text-pretty text-body-m text-muted-foreground">{description}</p>
      </div>
    </div>
  );
};
