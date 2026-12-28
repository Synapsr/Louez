"use client";

import { useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import {
  ArrowDownLeftSolidIcon,
  CreditCardSolidIcon,
  ReviewSolidIcon,
  SuccessSolidIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

import type { ReservationMoneyBadge } from "@/lib/reservations/util.payment-status";

import { useReservationMoney } from "./use-reservation-money";

interface MoneyBadgeProps {
  badge: ReservationMoneyBadge;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /** The deposit held, less the damages declared (`getDepositStillToReturn`). */
  depositStillToReturn: number;
  /** A deposit hold the customer's card carries: it stands for the deposit. */
  depositAuthorized: boolean;
  /** Still owed for late returns, apart from the rental. */
  lateFeeDue?: number;
  currency: string;
  className?: string;
}

const BADGE_CONFIG = {
  paid: { label: "paymentBadge.paid", icon: SuccessSolidIcon, variant: "success" },
  partial: { label: "paymentBadge.partial", icon: ReviewSolidIcon, variant: "pending" },
  unpaid: { label: "paymentBadge.unpaid", icon: XCircleSolidIcon, variant: "failed" },
  lateFeeToCollect: {
    label: "paymentBadge.lateFeeToCollect",
    icon: ReviewSolidIcon,
    variant: "pending",
  },
  depositToCollect: {
    label: "paymentBadge.depositToCollect",
    icon: CreditCardSolidIcon,
    variant: "pending",
  },
  depositToReturn: {
    label: "paymentBadge.depositToReturn",
    icon: ArrowDownLeftSolidIcon,
    variant: "progress",
  },
  depositReturned: {
    label: "paymentBadge.depositReturned",
    icon: SuccessSolidIcon,
    variant: "success",
  },
  toRefund: { label: "paymentBadge.toRefund", icon: ArrowDownLeftSolidIcon, variant: "progress" },
} as const satisfies Record<
  ReservationMoneyBadge,
  { label: string; icon: typeof SuccessSolidIcon; variant: string }
>;

/**
 * A money badge of a reservation, the one its caller read: the whole of its
 * money (`PaymentStatusBadge`) or its rental alone (the list's payment
 * column). Its tooltip holds the detail: rental and deposit, collected out of
 * due, and the late fees still owed.
 */
export const MoneyBadge = ({
  badge,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
  depositAuthorized,
  lateFeeDue = 0,
  currency,
  className,
}: MoneyBadgeProps) => {
  const t = useTranslations("dashboard.reservations");
  const money = useReservationMoney(currency);
  const config = BADGE_CONFIG[badge];
  const Icon = config.icon;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <Badge
              variant={config.variant}
              className={cn("cursor-default transition-colors", className)}
            />
          }
        >
          <Icon className="h-3 w-3" />
          {t(config.label)}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs">
          <div className="space-y-s text-body-s">
            <div className="flex items-center justify-between gap-xl">
              <span>{t("payment.rental")}</span>
              <span className="tabular-nums">
                {money(rentalPaid)} / {money(rentalAmount)}
              </span>
            </div>
            {/* What is still owed, in the warning's colour (prod's list rows). */}
            {(badge === "unpaid" || badge === "partial") && rentalAmount - rentalPaid > 0.005 && (
              <p className="text-destructive-ink">
                {t("payment.unpaidWarning", {
                  formattedAmount: money(rentalAmount - rentalPaid),
                })}
              </p>
            )}
            {lateFeeDue > 0 && (
              <div className="flex items-center justify-between gap-xl">
                <span>{t("lateFee.toPay")}</span>
                <span className="tabular-nums">{money(lateFeeDue)}</span>
              </div>
            )}
            {depositAmount > 0 && (
              <>
                <div className="flex items-center justify-between gap-xl">
                  <span>{t("payment.deposit")}</span>
                  <span className="tabular-nums">
                    {money(depositCollected)} / {money(depositAmount)}
                  </span>
                </div>
                {depositAuthorized && depositCollected < depositAmount && (
                  <p>{t("deposit.status.authorized")}</p>
                )}
                {depositReturned > 0 && (
                  <div className="flex items-center justify-between gap-xl">
                    <span>{t("payment.types.depositReturn")}</span>
                    <span className="tabular-nums">-{money(depositReturned)}</span>
                  </div>
                )}
                {depositStillToReturn > 0 &&
                  (badge === "depositToReturn" || badge === "toRefund") && (
                    <div className="flex items-center justify-between gap-xl">
                      <span>{t("payment.amountToReturn")}</span>
                      <span className="tabular-nums">{money(depositStillToReturn)}</span>
                    </div>
                  )}
              </>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
