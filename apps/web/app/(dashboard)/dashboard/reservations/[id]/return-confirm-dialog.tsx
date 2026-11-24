"use client";

import { AlertCircle, ArrowDownLeft, ArrowDownRight, CheckCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { SuccessSolidIcon } from "@louez/ui/icons";

import { useReservationMoney } from "./use-reservation-money";

interface ReturnConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  hasActiveAuthorization: boolean;
  currency: string;
  onConfirm: () => void;
  /** Damage, the return, then the deposit back: chained by the caller. */
  onDeclareDamage?: () => void;
  /** Where the damage dialog is not at hand (the list), the reservation's page. */
  damageHref?: string;
  isPending?: boolean;
  readOnly?: boolean;
}

/**
 * "Confirmer le retour": the money summary, then the counter's answer: back in
 * good condition, or damaged.
 */
export const ReturnConfirmDialog = ({
  open,
  onOpenChange,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  hasActiveAuthorization,
  currency,
  onConfirm,
  onDeclareDamage,
  damageHref,
  isPending = false,
  readOnly = false,
}: ReturnConfirmDialogProps) => {
  const t = useTranslations("dashboard.reservations");
  const money = useReservationMoney(currency);

  const isRentalFullyPaid = rentalPaid >= rentalAmount;
  const isDepositFullyCollected = depositCollected >= depositAmount;
  const isDepositCovered = depositAmount === 0 || isDepositFullyCollected || hasActiveAuthorization;
  const depositToReturn = depositCollected - depositReturned;

  const damageLabel = (
    <>
      <AlertCircle data-slot="icon" />
      {t("payment.recordDamage")}
    </>
  );
  const damageClass =
    "w-full border-destructive/30 text-destructive hover:bg-destructive/5 hover:text-destructive max-sm:h-11";

  // One summary line: its name, its figure, and a filled tick once settled.
  const SummaryRow = ({
    label,
    value,
    settled,
  }: {
    label: string;
    value: string;
    settled: boolean;
  }) => (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1.5 font-medium tabular-nums">
        {value}
        {settled ? (
          <SuccessSolidIcon className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
        ) : (
          <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
        )}
      </span>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
              <ArrowDownRight className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <DialogTitle>{t("smartActions.returnConfirmTitle")}</DialogTitle>
              <DialogDescription>{t("smartActions.returnConfirmDescription")}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-5">
            {/* Where the money stands, then what goes back once confirmed. */}
            <div className="space-y-2.5 rounded-xl bg-muted/50 p-3.5">
              <SummaryRow
                label={t("payment.rental")}
                value={
                  isRentalFullyPaid
                    ? t("smartActions.fullyPaid")
                    : t("smartActions.partiallyPaid", {
                        paid: money(rentalPaid),
                        total: money(rentalAmount),
                      })
                }
                settled={isRentalFullyPaid}
              />
              {depositAmount > 0 && (
                <SummaryRow
                  label={t("payment.deposit")}
                  value={
                    isDepositFullyCollected
                      ? `${money(depositCollected)} ${t("smartActions.collected")}`
                      : hasActiveAuthorization
                        ? t("smartActions.authorized")
                        : t("smartActions.notCollected")
                  }
                  settled={isDepositCovered}
                />
              )}
              {depositToReturn > 0 && (
                <div className="-mx-1 flex items-center justify-between gap-3 rounded-lg bg-background px-2.5 py-2 text-sm shadow-xs ring-1 ring-black/5 dark:ring-white/10">
                  <span className="flex items-center gap-2 font-medium">
                    <ArrowDownLeft className="size-4 text-primary" aria-hidden />
                    {t("smartActions.toReturnToCustomer")}
                  </span>
                  <span className="font-semibold tabular-nums text-primary">
                    {money(depositToReturn)}
                  </span>
                </div>
              )}
            </div>

            {/* The counter's answer: the expected one first and filled, the
                other right under it. */}
            <div className="space-y-2.5">
              <p className="text-sm font-medium">{t("smartActions.returnQuestion")}</p>
              <Button
                disabled={readOnly}
                onClick={onConfirm}
                isPending={isPending}
                className="w-full max-sm:h-11"
              >
                <CheckCircle data-slot="icon" />
                {t("smartActions.confirmReturn")}
              </Button>
              {damageHref ? (
                <Button
                  variant="outline"
                  className={damageClass}
                  disabled={readOnly}
                  render={<Link href={damageHref} />}
                >
                  {damageLabel}
                </Button>
              ) : (
                onDeclareDamage && (
                  <Button
                    variant="outline"
                    className={damageClass}
                    disabled={readOnly || isPending}
                    onClick={onDeclareDamage}
                  >
                    {damageLabel}
                  </Button>
                )
              )}
            </div>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
};
