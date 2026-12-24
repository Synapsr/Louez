"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { LATE_FEE_WAIVE_REASONS, type LateFeeRequestInput } from "@louez/api/contracts/late-fees";
import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import {
  RadioCard,
  RadioCardContent,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { getCurrencySymbol } from "@louez/utils";

import { DecimalInput } from "@/components/dashboard/decimal-input";

import { useReservationMoney } from "./use-reservation-money";
import {
  lateFeeWaiveReasonOf,
  type LateFeeStanding,
  type LateFeeWaiveReason,
} from "./util.return-late-fee";

interface LateFeeDialogProps {
  /** Correct the amount, or cancel the fees with a reason. */
  mode: "edit" | "waive";
  standing: LateFeeStanding;
  /** The most they may reach, by the rule the reservation keeps; null for none. */
  cap: number | null;
  currency: string;
  isPending: boolean;
  onSubmit: (lateFee: LateFeeRequestInput) => void;
  onClose: () => void;
}

/**
 * What a reservation owes for its late returns, changed after them. Never
 * above the cap the customer was told, nor below what they already paid: that
 * payment is refunded first. Mounted for one opening.
 */
export const LateFeeDialog = ({
  mode,
  standing,
  cap,
  currency,
  isPending,
  onSubmit,
  onClose,
}: LateFeeDialogProps) => {
  const t = useTranslations("dashboard.reservations.lateFee");
  const tCommon = useTranslations("common");
  const money = useReservationMoney(currency);
  const [amount, setAmount] = useState(standing.applied || standing.suggested);
  const [reason, setReason] = useState<LateFeeWaiveReason | "other">(LATE_FEE_WAIVE_REASONS[0]);
  const [ownWords, setOwnWords] = useState("");

  const waives = mode === "waive";
  const error =
    standing.paid > (waives ? 0 : amount)
      ? t("belowPaid", { amount: money(standing.paid) })
      : !waives && cap !== null && amount > cap
        ? t("aboveCap", { amount: money(cap) })
        : !waives && amount <= 0
          ? t("zeroNeedsReason")
          : null;
  const said = reason === "other" ? ownWords.trim() : reason;
  const canSubmit = error === null && (!waives || said !== "");

  return (
    <Dialog open onOpenChange={(open) => !open && !isPending && onClose()}>
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{t(waives ? "waiveTitle" : "editTitle")}</DialogTitle>
          <DialogDescription>
            {t(waives ? "waiveDescription" : "editDescription")}
          </DialogDescription>
        </DialogHeader>
        <form
          id="late-fee-form"
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit || isPending) return;
            onSubmit(waives ? { waive: true, reason: said } : { amount: amount.toFixed(2) });
          }}
        >
          <DialogPanel>
            <div className="space-y-m">
              {waives ? (
                <>
                  <RadioCardGroup
                    aria-label={t("reason")}
                    density="row"
                    value={reason}
                    onValueChange={(value) =>
                      setReason(lateFeeWaiveReasonOf(String(value)) ?? "other")
                    }
                  >
                    {[...LATE_FEE_WAIVE_REASONS, "other" as const].map((option) => (
                      <RadioCard key={option} value={option}>
                        <RadioCardContent>
                          <RadioCardTitle>{t(`waiveReasons.${option}`)}</RadioCardTitle>
                        </RadioCardContent>
                      </RadioCard>
                    ))}
                  </RadioCardGroup>
                  {reason === "other" ? (
                    <Input
                      autoFocus
                      autoComplete="off"
                      maxLength={255}
                      aria-label={t("reason")}
                      placeholder={t("reasonPlaceholder")}
                      value={ownWords}
                      onChange={(event) => setOwnWords(event.target.value)}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <Label htmlFor="late-fee-amount">{t("amount")}</Label>
                  <DecimalInput
                    id="late-fee-amount"
                    value={amount}
                    onChange={(value) => setAmount(value ?? 0)}
                    invalid={error !== null}
                    suffix={getCurrencySymbol(currency)}
                  />
                </>
              )}
              {error ? (
                <FieldError className="text-body-s">{error}</FieldError>
              ) : !waives && standing.paid > 0 ? (
                <p className="text-body-s text-muted-foreground">
                  {t("atLeastPaid", { amount: money(standing.paid) })}
                </p>
              ) : null}
            </div>
          </DialogPanel>
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" data-dismiss disabled={isPending} onClick={onClose}>
            {tCommon("close")}
          </Button>
          <Button
            type="submit"
            form="late-fee-form"
            variant={waives ? "destructive" : "default"}
            disabled={!canSubmit}
            isPending={isPending}
          >
            {waives ? t("waive") : tCommon("save")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
