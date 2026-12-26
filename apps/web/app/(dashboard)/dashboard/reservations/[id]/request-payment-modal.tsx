"use client";

import { useEffect, useState, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send, Mail, MessageSquare, Copy, Check, AlertCircle } from "lucide-react";
import { toastManager } from "@louez/ui";
import { useTranslations } from "next-intl";

import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import {
  Dialog,
  DialogPopup,
  DialogPanel,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@louez/ui";
import { Label } from "@louez/ui";
import { Textarea } from "@louez/ui";
import { InputPrice } from "@louez/ui";
import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { Checkbox } from "@louez/ui";
import { Field, FieldError, FieldLabel } from "@louez/ui/components/field";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn, currencyMinorDigits } from "@louez/utils";
import { paymentAmount } from "@louez/api/services/payment-amount";

import type { CustomerNoticePreview } from "@/lib/email/util.customer-notice-preview";
import { orpc } from "@/lib/orpc/react";
import type { OnlineDepositWay } from "@/lib/reservations/util.customer-deposit";
import {
  customRequestAmount,
  paymentRequestDescription,
  type PaymentRequestDelivery,
  paymentRequestDelivery,
} from "@/lib/reservations/util.payment-request";
import { typedAmount } from "@/lib/reservations/util.typed-amount";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
} from "@/lib/product-analytics/reservation-analytics-client";

import { CustomerEmailPreview } from "./customer-email-preview";
import { DepositRequestTiming } from "./deposit-request-timing";
import { useReservationMoney } from "./use-reservation-money";

interface RequestPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  reservationNumber: string;
  customer: {
    firstName: string;
    lastName?: string;
    email: string;
    phone?: string | null;
  };
  totalAmount: number;
  paidAmount: number;
  depositAmount: number;
  depositStatus?: string | null;
  currency: string;
  /** What the request needs is there: a processor. */
  canRequest: boolean;
  /** How the customer leaves the deposit: blocked on their card, or paid, then given back. */
  depositWay: OnlineDepositWay | null;
  startDate: Date;
  endDate: Date;
  /** What the request opens on (the deposit, asked from the counter); the store picks otherwise. */
  initialType?: PaymentType | null;
}

type PaymentType = "rental" | "deposit" | "custom";

export function RequestPaymentModal({
  open,
  onOpenChange,
  reservationId,
  reservationNumber: _reservationNumber,
  customer,
  totalAmount,
  paidAmount,
  depositAmount,
  depositStatus,
  currency,
  canRequest,
  depositWay,
  startDate,
  endDate,
  initialType = null,
}: RequestPaymentModalProps) {
  const t = useTranslations("dashboard.reservations.requestPaymentModal");
  const tReservations = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const money = useReservationMoney(currency);
  const queryClient = useQueryClient();

  const [selectedType, setSelectedType] = useState<PaymentType | null>(null);
  const [customAmount, setCustomAmount] = useState("");
  // Whether the person changed the custom amount: its refusal shows from then on.
  const [customTouched, setCustomTouched] = useState(false);
  const [sendEmail, setSendEmail] = useState(true);
  const [sendSms, setSendSms] = useState(false);
  const [customMessage, setCustomMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  // What the server sent of the request, by the channels chosen.
  const [delivery, setDelivery] = useState<PaymentRequestDelivery | null>(null);
  const { copy, copied, reset: resetCopied } = useCopyToClipboard();

  // In hundredths, as the server compares it: 0.57 due with 0.07 paid leaves 0.50, not 0.4999….
  const remainingRental = (Math.round(totalAmount * 100) - Math.round(paidAmount * 100)) / 100;
  const canRequestDeposit =
    depositAmount > 0 && depositStatus !== "held" && depositStatus !== "captured";
  const canRequestRental = remainingRental >= 0.5;
  const hasPhone = !!customer.phone;

  // Two requests, two windows: the deposit (a card authorization, its amount
  // fixed) or a payment toward the rental (the balance, or another amount).
  const depositMode = initialType === "deposit";

  // Opened with its choice made: the deposit, or the balance when some is left.
  useEffect(() => {
    if (!open) return;
    if (depositMode) {
      setSelectedType(canRequestDeposit ? "deposit" : null);
      return;
    }
    setSelectedType(canRequestRental ? "rental" : "custom");
  }, [open, depositMode, canRequestDeposit, canRequestRental]);

  // A payment toward the rental: the balance left, or another amount.
  const paymentTypes = useMemo(() => {
    const types: Array<{ id: "rental" | "custom"; amount?: number }> = [];
    if (canRequestRental) types.push({ id: "rental", amount: remainingRental });
    types.push({ id: "custom" });
    return types;
  }, [canRequestRental, remainingRental]);

  // A custom amount as typed, judged by the action's own function: the
  // reservation's currency and its decimals, never a number rounded first.
  const custom = useMemo(
    () => customRequestAmount(typedAmount(customAmount) ?? "", currency),
    [customAmount, currency],
  );
  const selectedAmount = useMemo(() => {
    if (selectedType === "rental") return remainingRental;
    if (selectedType === "deposit") return depositAmount;
    if (selectedType === "custom") return custom.ok ? custom.amount : 0;
    return 0;
  }, [selectedType, custom, remainingRental, depositAmount]);

  const isValidAmount = selectedType === "custom" ? custom.ok : selectedAmount >= 0.5;
  // The field's own minimum: one whole unit in a currency without decimals, where
  // 0.50 would make every whole amount a step mismatch; 0.50 otherwise.
  const decimals = currencyMinorDigits(currency);
  const fieldMinimum = decimals === 0 ? "1" : "0.50";
  const typedCustom = typedAmount(customAmount) ?? "";
  const customRefusal = custom.ok
    ? null
    : custom.error === "errors.amountTooPrecise"
      ? tReservations("payment.amountTooPrecise", { currency, decimals })
      : // A plain amount above zero is below the minimum; anything else (empty, as a
        // browser gives what it refused, or malformed) is no amount.
        paymentAmount(typedCustom) !== null && !typedCustom.startsWith("-")
        ? t("minAmount", { amount: money(fieldMinimum) })
        : tReservations("payment.invalidAmount");
  const hasChannel = sendEmail || sendSms;
  // The e-mail the request sends, as `requestPayment` words it (`paymentRequestTerms`).
  const trimmedMessage = customMessage || undefined;
  const emailPreview = useMemo<CustomerNoticePreview | null>(() => {
    if (!selectedType || !isValidAmount) return null;
    if (selectedType === "deposit" && depositWay !== "pay") {
      return {
        kind: "depositAuthorizationRequest",
        amount: selectedAmount,
        currency,
        imprint: depositWay === "imprint",
        customMessage: trimmedMessage,
      };
    }
    return {
      kind: "paymentRequest",
      amount: selectedAmount,
      description:
        selectedType === "deposit"
          ? tReservations("payment.deposit")
          : paymentRequestDescription(selectedType),
      currency,
      customMessage: trimmedMessage,
    };
  }, [
    selectedType,
    depositWay,
    isValidAmount,
    selectedAmount,
    currency,
    trimmedMessage,
    tReservations,
  ]);
  const canSubmit = selectedType && isValidAmount && hasChannel && canRequest;

  const requestPaymentMutation = useMutation(
    orpc.dashboard.reservations.requestPayment.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const handleSubmit = async () => {
    if (!canSubmit) return;

    const startedAt = captureReservationActionStarted({
      reservationId,
      action: reservationAnalyticsActions.requestPayment,
      properties: {
        payment_type: selectedType,
        channel_email: sendEmail,
        channel_sms: sendSms,
      },
    });

    setIsLoading(true);
    try {
      const result = await requestPaymentMutation.mutateAsync({
        reservationId,
        payload: {
          type: selectedType,
          amount: selectedType === "custom" ? (typedAmount(customAmount) ?? "") : undefined,
          channels: { email: sendEmail, sms: sendSms },
          customMessage: customMessage || undefined,
        },
      });

      const sent = paymentRequestDelivery(
        { email: sendEmail, sms: sendSms },
        result.notificationResults,
      );
      setDelivery(sent);
      // Only what went out is announced; the success screen says the rest.
      if (sent.state === "sent") toastManager.add({ title: t("success"), type: "success" });
      if (result.paymentUrl) {
        setPaymentUrl(result.paymentUrl);
      }
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        action: reservationAnalyticsActions.requestPayment,
        startedAt,
        error,
        properties: {
          payment_type: selectedType,
          channel_email: sendEmail,
          channel_sms: sendSms,
        },
      });
      // The server's refusal when it has words for it (no Stripe, a test reservation, no
      // phone…), else the generic failure.
      const message = error instanceof Error ? error.message : "";
      const key = message.startsWith("errors.") ? message.slice("errors.".length) : null;
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : t("error"),
        type: "error",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyLink = async () => {
    if (!paymentUrl) return;
    if (await copy(paymentUrl)) {
      toastManager.add({ title: t("linkCopied"), type: "success" });
    } else {
      toastManager.add({ title: t("copyFailed"), type: "error" });
    }
  };

  const resetForm = () => {
    setSelectedType(null);
    setCustomAmount("");
    setCustomTouched(false);
    setSendEmail(true);
    setSendSms(false);
    setCustomMessage("");
    setPaymentUrl(null);
    setDelivery(null);
    resetCopied();
  };

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      resetForm();
    }
    onOpenChange(newOpen);
  };

  // Success view after sending: what went out, and the link in every case.
  if (paymentUrl) {
    const nothingSent = delivery?.state === "not_sent";
    // A link the customer did not get is for the store to pass on: its copy comes first.
    const linkFirst = delivery !== null && delivery.state !== "sent";
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogPopup className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t(nothingSent ? "notSentTitle" : "successTitle")}</DialogTitle>
            {delivery && (
              <DialogDescription>
                {delivery.state === "sent"
                  ? t("sentBy", { channels: delivery.sent })
                  : delivery.state === "partly_sent"
                    ? t("partlySent", { sent: delivery.sent, failed: delivery.failed })
                    : t("notSent", { channels: delivery.failed })}
              </DialogDescription>
            )}
          </DialogHeader>

          <DialogPanel>
            <div className="space-y-xl">
              <div className="p-l corner-m bg-muted text-body-m">
                <Label className="text-body-s text-muted-foreground mb-m block">
                  {t("paymentLink")}
                </Label>
                <div className="flex items-center gap-m">
                  <code
                    className={cn(
                      "flex-1",
                      "p-m corner-s edge-s",
                      "text-body-s break-all font-data",
                      "bg-background",
                    )}
                  >
                    {paymentUrl}
                  </code>
                  {!linkFirst && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon"
                            onClick={handleCopyLink}
                            className="shrink-0"
                            aria-label={t("copyLink")}
                            data-attr="reservation-detail.request-payment-copy-link"
                          />
                        }
                      >
                        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      </TooltipTrigger>
                      <TooltipContent>{t("copyLink")}</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter>
            {linkFirst ? (
              <>
                <Button data-dismiss variant="ghost" onClick={() => handleOpenChange(false)}>
                  {tCommon("close")}
                </Button>
                <Button onClick={handleCopyLink}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {t("copyLink")}
                </Button>
              </>
            ) : (
              <Button onClick={() => handleOpenChange(false)}>{tCommon("close")}</Button>
            )}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {depositMode ? tReservations("counter.action.requestDeposit") : t("title")}
          </DialogTitle>
          <DialogDescription>
            {depositMode
              ? t(
                  depositWay === "pay"
                    ? "types.deposit.payDescription"
                    : depositWay === "imprint"
                      ? "types.deposit.imprintDescription"
                      : "types.deposit.description",
                )
              : t("description", {
                  name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
                })}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {!canRequest ? (
            <div
              className={cn(
                "flex items-start gap-l",
                "p-xl corner-m edge-s",
                "bg-warning/10 border-warning/30",
              )}
            >
              <AlertCircle className="h-5 w-5 text-warning-ink shrink-0 mt-xxs" />
              <div className="text-body-m">
                <p className="font-medium text-warning-ink">{t("stripeNotConfigured")}</p>
                <p className="text-warning-ink mt-xs">{t("stripeNotConfiguredDescription")}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-l">
              {depositMode && depositWay === "hold" && (
                <DepositRequestTiming startDate={startDate} endDate={endDate} />
              )}
              {/* What to ask for: the balance, or another amount (never the deposit). */}
              {!depositMode && (
                <div className="space-y-s">
                  <Label id="payment-type-label">{t("paymentType")}</Label>
                  <RadioCardGroup
                    aria-labelledby="payment-type-label"
                    density="row"
                    value={selectedType ?? ""}
                    onValueChange={(value) => setSelectedType(value as PaymentType)}
                  >
                    {paymentTypes.map((type) => (
                      <RadioCard key={type.id} value={type.id}>
                        <RadioCardContent>
                          <RadioCardTitle>{t(`types.${type.id}.name`)}</RadioCardTitle>
                          <RadioCardDescription>
                            {t(`types.${type.id}.description`)}
                          </RadioCardDescription>
                        </RadioCardContent>
                        {type.amount ? (
                          <RadioCardAside className="font-data tabular-nums">
                            {money(type.amount)}
                          </RadioCardAside>
                        ) : null}
                      </RadioCard>
                    ))}
                  </RadioCardGroup>
                </div>
              )}

              {/* Custom amount input */}
              {selectedType === "custom" && (
                <Field
                  id="amount"
                  invalid={customTouched && Boolean(customRefusal)}
                  className="animate-in fade-in slide-in-from-top-2 duration-200"
                >
                  <FieldLabel>{t("customAmount")}</FieldLabel>
                  <InputPrice
                    autoFocus
                    value={Number(customAmount) || 0}
                    displayEmpty={customAmount === ""}
                    onValueCommitted={(value) => {
                      setCustomAmount(String(value));
                      setCustomTouched(true);
                    }}
                    onEmptyCommitted={() => {
                      setCustomAmount("");
                      setCustomTouched(true);
                    }}
                    suffix={currency}
                    ariaLabel={t("customAmount")}
                    placeholder="0.00"
                    aria-invalid={customTouched && Boolean(customRefusal)}
                    className="w-full"
                    wrapperClassName="w-full"
                  />
                  <FieldError className="text-body-s">
                    {customTouched && customRefusal ? customRefusal : null}
                  </FieldError>
                </Field>
              )}

              {/* Send via channels */}
              {selectedType && (
                <div className="space-y-s animate-in fade-in slide-in-from-top-2 duration-200">
                  <Label>{t("sendVia")}</Label>
                  <div className="space-y-s">
                    <div className="flex items-center space-x-m">
                      <Checkbox
                        id="email"
                        checked={sendEmail}
                        onCheckedChange={(checked) => setSendEmail(!!checked)}
                      />
                      <label
                        htmlFor="email"
                        className="flex items-center gap-m text-body-m cursor-pointer"
                      >
                        <Mail className="h-4 w-4 text-muted-foreground" />
                        {t("email")}
                        <span className="text-muted-foreground">({customer.email})</span>
                      </label>
                      {sendEmail && (
                        <CustomerEmailPreview
                          reservationId={reservationId}
                          customerName={`${customer.firstName} ${customer.lastName ?? ""}`.trim()}
                          preview={emailPreview}
                          className="ms-auto -me-s"
                        />
                      )}
                    </div>
                    <div className="flex items-center space-x-m">
                      <Checkbox
                        id="sms"
                        checked={sendSms}
                        onCheckedChange={(checked) => setSendSms(!!checked)}
                        disabled={!hasPhone}
                      />
                      <label
                        htmlFor="sms"
                        className={cn(
                          "flex items-center gap-m text-body-m cursor-pointer",
                          !hasPhone && "opacity-50 cursor-not-allowed",
                        )}
                      >
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                        {t("sms")}
                        {hasPhone ? (
                          <span className="text-muted-foreground">({customer.phone})</span>
                        ) : (
                          <span className="text-muted-foreground italic">({t("noPhone")})</span>
                        )}
                      </label>
                    </div>
                  </div>
                  {!hasChannel && (
                    <FieldError className="text-body-s">{t("selectChannel")}</FieldError>
                  )}
                </div>
              )}

              {/* Custom message */}
              {selectedType && (
                <div className="space-y-s animate-in fade-in slide-in-from-top-2 duration-200">
                  <Label htmlFor="message">
                    {t("customMessage")}
                    <span className="text-muted-foreground font-regular ml-xs">
                      ({tCommon("optional")})
                    </span>
                  </Label>
                  <Textarea
                    id="message"
                    value={customMessage}
                    onChange={(e) => setCustomMessage(e.target.value)}
                    placeholder={t("customMessagePlaceholder")}
                    rows={2}
                    className="resize-none"
                  />
                </div>
              )}

              {/* Summary */}
              {selectedType && isValidAmount && (
                <div
                  className={cn(
                    "fade-in slide-in-from-top-2",
                    "p-l corner-m",
                    "text-body-m",
                    "bg-muted animate-in duration-200",
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{t("amountToRequest")}</span>
                    <span className="font-heavy text-body-l">{money(selectedAmount)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button
            data-dismiss
            variant="ghost"
            onClick={() => handleOpenChange(false)}
            disabled={isLoading}
          >
            {tCommon("cancel")}
          </Button>
          <Button onClick={handleSubmit} isPending={isLoading} disabled={!canSubmit}>
            <Send data-slot="icon" />
            {t("send")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
