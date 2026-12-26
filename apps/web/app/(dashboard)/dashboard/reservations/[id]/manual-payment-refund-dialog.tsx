"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft } from "lucide-react";

import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toastManager,
} from "@louez/ui";

import { InfoCircleIcon } from "@louez/ui/icons";
import { refundAmount } from "@louez/api/services/payment-amount";
import { currencyMinorDigits } from "@louez/utils";

import { orpc } from "@/lib/orpc/react";
import { typedAmount } from "@/lib/reservations/util.typed-amount";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { useReservationMoney } from "./use-reservation-money";
import { formatAmountInput, parseAmountInput } from "./util.payment-amount-input";
import { isManualPaymentMethod, type ManualPaymentMethod } from "./util.payment-refunds";

interface ManualPaymentRefundDialogProps {
  reservationId: string;
  paymentId: string;
  remainingAmount: number;
  /** The payment's own currency, else its reservation's: the refund's. */
  currency: string;
  defaultMethod: ManualPaymentMethod;
  /** The store's own processor the customer paid on, which gives the money back; null otherwise. */
  processorName: string | null;
  /** Called once the refund is recorded, before `onClose`. */
  onRefunded?: () => void;
  onClose: () => void;
}

export const ManualPaymentRefundDialog = ({
  reservationId,
  paymentId,
  remainingAmount,
  currency,
  defaultMethod,
  processorName,
  onRefunded,
  onClose,
}: ManualPaymentRefundDialogProps) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const money = useReservationMoney(currency);
  const { intl: formatLocale } = useFormatLocale();
  const queryClient = useQueryClient();
  const router = useRouter();
  // As the store writes it ("119,78"), with the currency's decimals.
  const [amount, setAmount] = useState(() =>
    formatAmountInput(remainingAmount, formatLocale, currencyMinorDigits(currency)),
  );
  const [method, setMethod] = useState<ManualPaymentMethod>(defaultMethod);
  const [notes, setNotes] = useState("");

  const refundMutation = useMutation(
    orpc.dashboard.reservations.refundManualPayment.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const decimals = currencyMinorDigits(currency);

  const handleRefund = async () => {
    // As typed, judged by the writer's own function before anything is sent:
    // 19.999 is too precise in euros, never 20.00.
    const typed = typedAmount(parseAmountInput(amount)) ?? "";
    const verdict = refundAmount(typed, currency, Math.round(remainingAmount * 100));
    if (!verdict.ok) {
      const title =
        verdict.refusal === "too_precise"
          ? t("payment.amountTooPrecise", { currency, decimals })
          : t("payment.invalidRefundAmount");
      toastManager.add({ title, type: "error" });
      return;
    }

    try {
      const result = await refundMutation.mutateAsync({
        reservationId,
        payload: {
          paymentId,
          amount: typed,
          method,
          notes: notes.trim() || undefined,
        },
      });

      toastManager.add({
        title: result.creditNoteNumber
          ? t("payment.creditNoteGenerated", { number: result.creditNoteNumber })
          : t("payment.refundRecorded"),
        type: "success",
      });
      router.refresh();
      onRefunded?.();
      onClose();
    } catch (error) {
      const title =
        error instanceof Error && error.message.startsWith("errors.")
          ? tErrors(error.message.replace("errors.", ""))
          : tErrors("generic");
      toastManager.add({ title, type: "error" });
    }
  };

  const methodOptions: Array<{ value: ManualPaymentMethod; label: string }> = [
    { value: "cash", label: t("payment.methods.cash") },
    { value: "card", label: t("payment.methods.card") },
    { value: "transfer", label: t("payment.methods.transfer") },
    { value: "check", label: t("payment.methods.check") },
    { value: "other", label: t("payment.methods.other") },
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <DialogIcon tone="destructive">
            <ArrowDownLeft />
          </DialogIcon>
          <DialogTitle>{t("payment.refundTitle")}</DialogTitle>
          <DialogDescription>
            {t("payment.refundDescription", {
              amount: money(remainingAmount),
            })}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-xl">
            {processorName && (
              <Alert variant="info">
                <InfoCircleIcon />
                <AlertDescription>
                  {t("payment.refundOnProcessor", { name: processorName })}
                </AlertDescription>
              </Alert>
            )}
            <div className="space-y-m">
              <Label htmlFor="manual-refund-amount">{t("payment.amount")}</Label>
              <Input
                id="manual-refund-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-m">
              <Label>{t("payment.method")}</Label>
              <Select
                value={method}
                onValueChange={(value) => {
                  if (value && isManualPaymentMethod(value)) setMethod(value);
                }}
              >
                <SelectTrigger aria-label={t("payment.method")}>
                  <SelectValue>
                    {methodOptions.find((option) => option.value === method)?.label}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {methodOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value} label={option.label}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-m">
              <Label htmlFor="manual-refund-notes">{t("payment.refundNote")}</Label>
              <Textarea
                id="manual-refund-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={t("payment.refundNotePlaceholder")}
                rows={3}
                className="resize-none"
              />
            </div>
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button variant="ghost" size="lg" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button size="xl" onClick={handleRefund} isPending={refundMutation.isPending}>
            {t("payment.refundConfirm")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
