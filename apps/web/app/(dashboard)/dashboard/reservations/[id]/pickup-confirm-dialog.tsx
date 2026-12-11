"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardCheck,
  CreditCard,
  FileClock,
  PenLine,
  Shield,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  Button,
  Checkbox,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";

import { ActionChecklist, ActionChecklistItem } from "./action-checklist";
import { useReservationMoney } from "./use-reservation-money";
import type { PickupChecklist } from "./util.pickup-checklist";

type RecordKind = "rental" | "deposit";

interface PickupConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  checklist: PickupChecklist;
  rentalAmount: number;
  rentalPaid: number;
  currency: string;
  customerNote?: string | null;
  acknowledged: boolean;
  onAcknowledgedChange: (acknowledged: boolean) => void;
  onSignInStore: () => void;
  /** Opens the payments card's own dialog, its amount prefilled. */
  onRecord?: (kind: RecordKind, amount: number) => void;
  /**
   * Where the payment dialogs are not at hand (the list), the reservation's
   * page, which opens them on arrival.
   */
  recordHref?: (kind: RecordKind) => string;
  onConfirm: () => void;
  isPending?: boolean;
  readOnly?: boolean;
}

/**
 * "Confirmer le retrait": what the pickup still lacks, one block per point,
 * always in the same order (contract, payment, deposit, preparation), each with
 * the button that settles it. A settled block turns green and stays; a point the
 * reservation does not need (no deposit, no signature asked) is left out.
 */
export const PickupConfirmDialog = ({
  open,
  onOpenChange,
  checklist,
  rentalAmount,
  rentalPaid,
  currency,
  customerNote,
  acknowledged,
  onAcknowledgedChange,
  onSignInStore,
  onRecord,
  recordHref,
  onConfirm,
  isPending = false,
  readOnly = false,
}: PickupConfirmDialogProps) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const money = useReservationMoney(currency);
  const { contract, rental, deposit, preparation, hasWarnings, needsAcknowledgement } = checklist;

  const recordButton = (kind: RecordKind, amount: number) => {
    const label = `${t("payment.record")} ${money(amount)}`;
    const href = recordHref?.(kind);
    return href ? (
      <Button
        size="sm"
        variant="outline"
        touch
        disabled={readOnly}
        render={<Link href={href} />}
      >
        {label}
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        touch
        disabled={readOnly || !onRecord}
        onClick={() => onRecord?.(kind, amount)}
      >
        {label}
      </Button>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader
          sky="lagon"
          layout="hero"
          heroKey={hasWarnings ? <AlertTriangle /> : <ArrowUpRight />}
        >
          <DialogTitle>{t("smartActions.pickupConfirmTitle")}</DialogTitle>
          <DialogDescription>{t("smartActions.pickupConfirmDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-xl">
            <CustomerNotePreview note={customerNote} />

            <ActionChecklist variant="blocks">
              {contract.shown && (
                <ActionChecklistItem
                  done={contract.done}
                  icon={FileClock}
                  label={
                    contract.done
                      ? t("contract.signedBadge")
                      : t("smartActions.warningContractTitle")
                  }
                  detail={
                    contract.done
                      ? undefined
                      : contract.blocking
                        ? t("smartActions.warningContractRequiredDescription")
                        : t("smartActions.warningContractDescription")
                  }
                  actionBelow
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      touch
                      disabled={readOnly}
                      onClick={onSignInStore}
                    >
                      <PenLine data-slot="icon" />
                      {t("contract.signInStore")}
                    </Button>
                  }
                />
              )}

              {rental.shown && (
                <ActionChecklistItem
                  done={rental.done}
                  icon={CreditCard}
                  label={
                    rental.done
                      ? `${t("payment.rental")} · ${t("smartActions.fullyPaid")}`
                      : t("smartActions.warningPaymentTitle")
                  }
                  detail={
                    rental.done
                      ? undefined
                      : t("smartActions.warningPaymentDescription", {
                          paid: money(rentalPaid),
                          total: money(rentalAmount),
                          remaining: money(rental.remaining),
                        })
                  }
                  actionBelow
                  action={recordButton("rental", rental.remaining)}
                />
              )}

              {deposit.shown && (
                <ActionChecklistItem
                  done={deposit.done}
                  icon={Shield}
                  label={
                    deposit.done
                      ? deposit.authorized
                        ? `${t("payment.deposit")} · ${t("smartActions.authorized")}`
                        : t("payment.depositCollected")
                      : t("smartActions.warningDepositTitle")
                  }
                  detail={
                    deposit.done
                      ? undefined
                      : t("smartActions.warningDepositDescription", {
                          amount: money(deposit.remaining),
                        })
                  }
                  actionBelow
                  action={recordButton("deposit", deposit.remaining)}
                />
              )}

              {preparation.warned && (
                <ActionChecklistItem
                  done={false}
                  icon={ClipboardCheck}
                  label={t("smartActions.warningPreparationTitle")}
                  detail={t("smartActions.warningPreparationDescription")}
                />
              )}
            </ActionChecklist>

            {needsAcknowledgement && (
              <div className="flex items-start space-x-l">
                <Checkbox
                  id="acknowledge-pickup"
                  checked={acknowledged}
                  onCheckedChange={(checked) => onAcknowledgedChange(checked === true)}
                />
                <label
                  htmlFor="acknowledge-pickup"
                  className="cursor-pointer text-body-m text-muted-foreground"
                >
                  {contract.warned && !contract.blocking
                    ? t("smartActions.acknowledgePickupWithoutSignature")
                    : t("smartActions.acknowledgePickupWarnings")}
                </label>
              </div>
            )}
          </div>
        </DialogPanel>

        <DialogFooter variant="stacked">
          <Button
            disabled={readOnly}
            variant="ghost"
            size="lg"
            onClick={() => onOpenChange(false)}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            size="xl"
            onClick={onConfirm}
            isPending={isPending}
            disabled={
              readOnly || contract.blocking || (needsAcknowledgement && !acknowledged)
            }
            // Confirming past an acknowledged warning: the action takes the
            // warning colour, so the owner sees they go ahead despite it.
            className={cn(
              needsAcknowledgement &&
                acknowledged &&
                !contract.blocking &&
                "bg-warning text-warning-foreground hover:bg-warning/90 in-[.theme-lagon]:bg-warning in-[.theme-lagon]:text-warning-foreground in-[.theme-lagon]:hover:bg-warning/90",
            )}
          >
            <ArrowUpRight data-slot="icon" />
            {t("smartActions.confirmPickup")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
