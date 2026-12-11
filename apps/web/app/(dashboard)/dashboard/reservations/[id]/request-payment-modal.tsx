"use client";

import { useState, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CreditCard,
  Shield,
  Send,
  Mail,
  MessageSquare,
  Copy,
  Check,
  AlertCircle,
  Receipt,
} from "lucide-react";
import { toastManager } from "@louez/ui";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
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
import { Input } from "@louez/ui";
import { Checkbox } from "@louez/ui";
import { Field, FieldControl, FieldError, FieldLabel } from "@louez/ui/components/field";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn, currencyMinorDigits } from "@louez/utils";
import { paymentAmount } from "@louez/api/services/payment-amount";

import { orpc } from "@/lib/orpc/react";
import {
  customRequestAmount,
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
  stripeConfigured: boolean;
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
  stripeConfigured,
}: RequestPaymentModalProps) {
  const t = useTranslations("dashboard.reservations.requestPaymentModal");
  const tReservations = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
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

  const paymentTypes = useMemo(() => {
    const types: Array<{
      id: PaymentType;
      icon: React.ReactNode;
      iconBg: string;
      available: boolean;
      amount?: number;
    }> = [];

    if (canRequestRental) {
      types.push({
        id: "rental",
        icon: <Receipt className="h-4 w-4" />,
        iconBg: "bg-muted text-foreground",
        available: true,
        amount: remainingRental,
      });
    }

    if (canRequestDeposit) {
      types.push({
        id: "deposit",
        icon: <Shield className="h-4 w-4" />,
        iconBg: "bg-muted text-foreground",
        available: true,
        amount: depositAmount,
      });
    }

    types.push({
      id: "custom",
      icon: <CreditCard className="h-4 w-4" />,
      iconBg: "bg-muted text-foreground",
      available: true,
    });

    return types;
  }, [canRequestRental, canRequestDeposit, remainingRental, depositAmount]);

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
      ? tReservations("payment.amountTooPrecise", { currency, decimals: decimals ?? 0 })
      : custom.error === "errors.currencyNotSupportedForPayments"
        ? tReservations("payment.currencyNotSupported", { currency })
        : // A plain amount above zero is below the minimum; anything else (empty, as a
          // browser gives what it refused, or malformed) is no amount.
          paymentAmount(typedCustom) !== null && !typedCustom.startsWith("-")
          ? t("minAmount", { amount: money(fieldMinimum) })
          : tReservations("payment.invalidAmount");
  const hasChannel = sendEmail || sendSms;
  const canSubmit = selectedType && isValidAmount && hasChannel && stripeConfigured;

  const requestPaymentMutation = useMutation(
    orpc.dashboard.reservations.requestPayment.mutationOptions({
      onSuccess: async () => {
        await invalidateReservationAll(queryClient, reservationId);
      },
    }),
  );

  const handleSubmit = async () => {
    if (!canSubmit) return;

    captureReservationActionStarted({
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
    } catch {
      captureReservationActionFailed({
        reservationId,
        action: reservationAnalyticsActions.requestPayment,
        properties: {
          payment_type: selectedType,
          channel_email: sendEmail,
          channel_sms: sendSms,
          error_code: "payment_request_failed",
        },
      });
      toastManager.add({ title: t("error"), type: "error" });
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
          <DialogHeader
            sky="ambre"
            layout="hero"
            heroKey={nothingSent ? <AlertCircle /> : <Check />}
          >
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
                  <code className={cn(
                    "flex-1",
                    "p-m corner-s edge-s",
                    "text-body-s break-all font-data",
                    "bg-background",
                  )}>
                    {paymentUrl}
                  </code>
                  {!linkFirst && (
                    <Button
                      variant="outline"
                      onClick={handleCopyLink}
                      className="shrink-0"
                      aria-label={t("copyLink")}
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </DialogPanel>

          <DialogFooter variant="stacked">
            {linkFirst ? (
              <>
                <Button variant="ghost" size="lg" onClick={() => handleOpenChange(false)}>
                  {tCommon("close")}
                </Button>
                <Button size="xl" onClick={handleCopyLink}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {t("copyLink")}
                </Button>
              </>
            ) : (
              <Button size="xl" onClick={() => handleOpenChange(false)}>
                {tCommon("close")}
              </Button>
            )}
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader sky="ambre" layout="hero" heroKey={<CreditCard />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {t("description", {
              name: `${customer.firstName} ${customer.lastName ?? ""}`.trim(),
            })}
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          {!stripeConfigured ? (
            <div className={cn(
              "flex items-start gap-l",
              "p-xl corner-m edge-s",
              "bg-warning/10 border-warning/30",
            )}>
              <AlertCircle className="h-5 w-5 text-warning-ink shrink-0 mt-xxs" />
              <div className="text-body-m">
                <p className="font-medium text-warning-ink">
                  {t("stripeNotConfigured")}
                </p>
                <p className="text-warning-ink mt-xs">
                  {t("stripeNotConfiguredDescription")}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-xl">
              {/* Payment type selection */}
              <div className="space-y-m">
                <Label>{t("paymentType")}</Label>
                <div className="grid gap-m">
                  {paymentTypes.map((type) => {
                    const isSelected = selectedType === type.id;

                    return (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => setSelectedType(type.id)}
                        className={cn(
                          "flex items-start gap-l",
                          "p-l corner-m edge-s",
                          "text-left",
                          "transition-all",
                          "hover:border-primary/50 hover:bg-muted/50",
                          isSelected && "border-primary bg-primary/5 ring-1 ring-primary/20",
                        )}
                      >
                        <div className={cn("mt-xxs p-m corner-m shrink-0", type.iconBg)}>
                          {type.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-m">
                            <span className="font-medium text-body-m">
                              {t(`types.${type.id}.name`)}
                            </span>
                            {type.amount && (
                              <span className="text-body-m font-heavy">{money(type.amount)}</span>
                            )}
                          </div>
                          <p className="text-body-s text-muted-foreground mt-xxs">
                            {t(`types.${type.id}.description`)}
                          </p>
                        </div>
                        <div
                          className={cn(
                            "w-4 h-4 corner-full edge-m shrink-0 mt-xs transition-colors",
                            isSelected ? "border-primary bg-primary" : "border-muted-foreground/30",
                          )}
                        >
                          {isSelected && (
                            <Check className="h-full w-full p-xxs text-primary-foreground" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom amount input */}
              {selectedType === "custom" && (
                <Field
                  id="amount"
                  invalid={customTouched && Boolean(customRefusal)}
                  className="animate-in fade-in slide-in-from-top-2 duration-200"
                >
                  <FieldLabel>{t("customAmount")}</FieldLabel>
                  <div className="relative">
                    <FieldControl
                      render={
                        <Input
                          type="number"
                          step={currencyMinorDigits(currency) === 0 ? "1" : "0.01"}
                          min={fieldMinimum}
                          value={customAmount}
                          onChange={(e) => {
                            setCustomAmount(e.target.value);
                            setCustomTouched(true);
                          }}
                          placeholder="0.00"
                          className="pr-[calc(var(--space-xxl)*2)]"
                        />
                      }
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-body-m text-muted-foreground">
                      {currency}
                    </span>
                  </div>
                  <FieldError className="text-body-s">
                    {customTouched && customRefusal ? customRefusal : null}
                  </FieldError>
                </Field>
              )}

              {/* Send via channels */}
              {selectedType && (
                <div className="space-y-l animate-in fade-in slide-in-from-top-2 duration-200">
                  <Label>{t("sendVia")}</Label>
                  <div className="space-y-m">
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
                  {!hasChannel && <FieldError className="text-body-s">{t("selectChannel")}</FieldError>}
                </div>
              )}

              {/* Custom message */}
              {selectedType && (
                <div className="space-y-m animate-in fade-in slide-in-from-top-2 duration-200">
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
                <div className={cn(
                  "fade-in slide-in-from-top-2",
                  "p-l corner-m",
                  "text-body-m",
                  "bg-muted animate-in duration-200",
                )}>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{t("amountToRequest")}</span>
                    <span className="font-heavy text-body-l">{money(selectedAmount)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogPanel>

        <DialogFooter variant="stacked">
          <Button
            variant="ghost"
            size="lg"
            onClick={() => handleOpenChange(false)}
            disabled={isLoading}
          >
            {tCommon("cancel")}
          </Button>
          <Button size="xl" onClick={handleSubmit} isPending={isLoading} disabled={!canSubmit}>
            <Send data-slot="icon" />
            {t("send")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
