"use client";

import { AlertCircle, ArrowDownRight, CheckCircle } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { cn } from "@louez/utils";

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
  const tCommon = useTranslations("common");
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowDownRight className="h-5 w-5 text-blue-500" />
            {t("smartActions.returnConfirmTitle")}
          </DialogTitle>
          <DialogDescription>{t("smartActions.returnConfirmDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-4">
            <div className="space-y-2 rounded-xl bg-muted/50 p-4">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{t("payment.rental")}</span>
                <span
                  className={cn(
                    "font-medium",
                    isRentalFullyPaid ? "text-emerald-600" : "text-amber-600",
                  )}
                >
                  {isRentalFullyPaid
                    ? t("smartActions.fullyPaid")
                    : t("smartActions.partiallyPaid", {
                        paid: money(rentalPaid),
                        total: money(rentalAmount),
                      })}
                </span>
              </div>

              {depositAmount > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t("payment.deposit")}</span>
                  <span
                    className={cn(
                      "font-medium",
                      isDepositCovered ? "text-emerald-600" : "text-amber-600",
                    )}
                  >
                    {isDepositFullyCollected
                      ? `${money(depositCollected)} ${t("smartActions.collected")}`
                      : hasActiveAuthorization
                        ? t("smartActions.authorized")
                        : t("smartActions.notCollected")}
                  </span>
                </div>
              )}

              {depositToReturn > 0 && (
                <div className="flex items-center justify-between border-t pt-2 text-sm">
                  <span className="text-muted-foreground">
                    {t("smartActions.toReturnToCustomer")}
                  </span>
                  <span className="font-medium text-blue-600">{money(depositToReturn)}</span>
                </div>
              )}
            </div>

            <p className="text-sm text-muted-foreground">{t("smartActions.returnQuestion")}</p>
          </div>
        </DialogPanel>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row">
            {damageHref ? (
              <Button
                variant="destructive"
                className="sm:flex-1"
                disabled={readOnly}
                render={<Link href={damageHref} />}
              >
                {damageLabel}
              </Button>
            ) : (
              onDeclareDamage && (
                <Button
                  variant="destructive"
                  className="sm:flex-1"
                  disabled={readOnly || isPending}
                  onClick={onDeclareDamage}
                >
                  {damageLabel}
                </Button>
              )
            )}
            <Button disabled={readOnly} onClick={onConfirm} isPending={isPending} className="sm:flex-1">
              <CheckCircle data-slot="icon" />
              {t("smartActions.confirmReturn")}
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={readOnly}
            onClick={() => onOpenChange(false)}
          >
            {tCommon("cancel")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
