"use client";

import { AlertCircle, ArrowDownLeft, CheckCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import type { LateFeeRequestInput } from "@louez/api/contracts/late-fees";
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

import { ReturnLateFeeRow } from "./return-late-fee-row";
import { useReservationMoney } from "./use-reservation-money";
import { useReturnLateFee, type ReturnLateFeeSource } from "./use-return-late-fee";

interface ReturnConfirmContentProps {
  /** Null while nothing is being returned (the dialog closing). */
  lateFee: ReturnLateFeeSource | null;
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  hasActiveAuthorization: boolean;
  currency: string;
  /** With what the store decided of the late fee, when the reservation keeps a rule. */
  onConfirm: (lateFee: LateFeeRequestInput | undefined) => void;
  /** Damage, the return, then the deposit back: chained by the caller. */
  onDeclareDamage?: (lateFee: LateFeeRequestInput | undefined) => void;
  /** Where the damage dialog is not at hand (the list), the reservation's page. */
  damageHref?: string;
  isPending?: boolean;
  readOnly?: boolean;
}

interface ReturnConfirmDialogProps extends ReturnConfirmContentProps {
  open: boolean;
  /** Changed, the dialog starts over with a new reading of the late fee. */
  reading?: number;
  onOpenChange: (open: boolean) => void;
}

/**
 * "Confirmer le retour": the money summary, with what the lateness costs, then
 * the counter's answer: back in good condition, or damaged.
 */
export const ReturnConfirmDialog = ({
  open,
  reading = 0,
  onOpenChange,
  ...content
}: ReturnConfirmDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogPopup className="max-w-md">
      <ReturnConfirmContent key={reading} {...content} />
    </DialogPopup>
  </Dialog>
);

/** Mounted for one opening: the late fee is read then, and stays as shown. */
const ReturnConfirmContent = ({
  lateFee,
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
}: ReturnConfirmContentProps) => {
  const t = useTranslations("dashboard.reservations");
  const money = useReservationMoney(currency);
  const lateFeeField = useReturnLateFee(
    lateFee ?? { reservationId: "", endDate: new Date(), hasRule: false },
  );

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
    <div className="flex items-center justify-between gap-l text-body-m">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-s font-medium tabular-nums">
        {value}
        {settled ? (
          <SuccessSolidIcon className="size-4 text-success" aria-hidden />
        ) : (
          <TriangleAlert className="size-4 text-warning-ink" aria-hidden />
        )}
      </span>
    </div>
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("smartActions.returnConfirmTitle")}</DialogTitle>
        <DialogDescription>{t("smartActions.returnConfirmDescription")}</DialogDescription>
      </DialogHeader>

      <DialogPanel>
        <div className="space-y-xxl">
          {/* Where the money stands, then what goes back once confirmed. */}
          <div className="space-y-l corner-l bg-muted p-xl">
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
            <ReturnLateFeeRow field={lateFeeField} currency={currency} disabled={isPending} />
            {depositToReturn > 0 && (
              <div className="-mx-xs flex items-center justify-between gap-l corner-m bg-background px-l py-m text-body-m shadow-card">
                <span className="flex items-center gap-m font-medium">
                  <ArrowDownLeft className="size-4 text-primary" aria-hidden />
                  {t("smartActions.toReturnToCustomer")}
                </span>
                <span className="font-heavy tabular-nums text-primary">
                  {money(depositToReturn)}
                </span>
              </div>
            )}
          </div>

          {/* The counter's answer: the expected one first and filled, the
              other right under it. */}
          <div className="space-y-l">
            <p className="text-body-m font-medium">{t("smartActions.returnQuestion")}</p>
            <Button
              disabled={readOnly || !lateFeeField.canConfirm}
              onClick={() => onConfirm(lateFeeField.request)}
              isPending={isPending}
              touch
              className="w-full"
            >
              <CheckCircle data-slot="icon" />
              {t("smartActions.confirmReturn")}
            </Button>
            {damageHref ? (
              <Button
                variant="destructive-ghost"
                touch
                className="w-full"
                disabled={readOnly}
                render={<Link href={damageHref} />}
              >
                {damageLabel}
              </Button>
            ) : (
              onDeclareDamage && (
                <Button
                  variant="destructive-ghost"
                  touch
                  className="w-full"
                  disabled={readOnly || isPending || !lateFeeField.canConfirm}
                  onClick={() => onDeclareDamage(lateFeeField.request)}
                >
                  {damageLabel}
                </Button>
              )
            )}
          </div>
        </div>
      </DialogPanel>
    </>
  );
};
