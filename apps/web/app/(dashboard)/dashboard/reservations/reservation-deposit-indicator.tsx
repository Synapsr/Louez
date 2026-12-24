"use client";

import { useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { ArrowDownLeftSolidIcon, CreditCardSolidIcon, SuccessSolidIcon } from "@louez/ui/icons";

import type { ReservationDepositBadge } from "@/lib/reservations/util.payment-status";

import { useReservationMoney } from "./[id]/use-reservation-money";

/** Something to do reads as an alert, a deposit given back as a fact, as the badges read them. */
const DEPOSIT_INDICATOR = {
  depositToCollect: { icon: CreditCardSolidIcon, variant: "warning" },
  depositToReturn: { icon: ArrowDownLeftSolidIcon, variant: "warning" },
  depositReturned: { icon: SuccessSolidIcon, variant: "tertiary" },
} as const satisfies Record<
  ReservationDepositBadge,
  { icon: typeof SuccessSolidIcon; variant: "warning" | "tertiary" }
>;

interface ReservationDepositIndicatorProps {
  badge: ReservationDepositBadge;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  depositStillToReturn: number;
  currency: string;
}

/**
 * Where a reservation's deposit stands, in a row short of room: its icon
 * alone, its words on hover and for screen readers, with collected out of
 * due and what goes back.
 */
export const ReservationDepositIndicator = ({
  badge,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
  currency,
}: ReservationDepositIndicatorProps) => {
  const t = useTranslations("dashboard.reservations");
  const money = useReservationMoney(currency);
  const { icon: Icon, variant } = DEPOSIT_INDICATOR[badge];
  const label = t(`paymentBadge.${badge}`);

  return (
    <Tooltip>
      <TooltipTrigger render={<Badge variant={variant} size="sm" className="cursor-default" />}>
        <Icon className="h-3 w-3" />
        <span className="sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-xs">
        <div className="space-y-s text-body-s">
          <p className="font-medium">{label}</p>
          <div className="flex items-center justify-between gap-xl">
            <span>{t("payment.deposit")}</span>
            <span className="tabular-nums">
              {money(depositCollected)} / {money(depositAmount)}
            </span>
          </div>
          {badge === "depositToReturn" && (
            <div className="flex items-center justify-between gap-xl">
              <span>{t("payment.amountToReturn")}</span>
              <span className="tabular-nums">{money(depositStillToReturn)}</span>
            </div>
          )}
          {badge === "depositReturned" && (
            <div className="flex items-center justify-between gap-xl">
              <span>{t("payment.types.depositReturn")}</span>
              <span className="tabular-nums">-{money(depositReturned)}</span>
            </div>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
};
