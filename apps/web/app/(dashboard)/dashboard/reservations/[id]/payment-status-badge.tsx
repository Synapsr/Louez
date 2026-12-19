"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import {
  ArrowDownLeftSolidIcon,
  CreditCardSolidIcon,
  ReviewSolidIcon,
  SuccessSolidIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import {
  getReservationMoneyBadge,
  type ReservationMoneyBadge,
} from "@/lib/reservations/util.payment-status";

import { useReservationMoney } from "./use-reservation-money";

interface PaymentStatusBadgeProps {
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /**
   * The deposit held, less the damages declared (`getDepositStillToReturn`).
   * Without it, the deposit collected less the deposit returned.
   */
  depositStillToReturn?: number;
  /** A deposit hold the customer's card carries: it stands for the deposit. */
  depositAuthorized?: boolean;
  /** The reservation's status: a request, a quote or a cancelled reservation asks for no money. */
  status?: string;
  className?: string;
  currency?: string;
}

const BADGE_CONFIG = {
  paid: { label: "paymentBadge.paid", icon: SuccessSolidIcon, variant: "success" },
  partial: { label: "paymentBadge.partial", icon: ReviewSolidIcon, variant: "pending" },
  unpaid: { label: "paymentBadge.unpaid", icon: XCircleSolidIcon, variant: "failed" },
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
 * The one money badge of a reservation (`getReservationMoneyBadge`), the same
 * in its header and on its payments card. Its tooltip holds the detail: rental
 * and deposit, collected out of due.
 */
export function PaymentStatusBadge({
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn = Math.max(0, depositCollected - depositReturned),
  depositAuthorized = false,
  status,
  className,
  currency = "EUR",
}: PaymentStatusBadgeProps) {
  const t = useTranslations("dashboard.reservations");
  const money = useReservationMoney(currency);

  const badge = getReservationMoneyBadge({
    status,
    rentalAmount,
    rentalPaid,
    depositAmount,
    depositCollected,
    depositReturned,
    depositStillToReturn,
    depositAuthorized,
  });
  if (!badge) return null;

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
}
