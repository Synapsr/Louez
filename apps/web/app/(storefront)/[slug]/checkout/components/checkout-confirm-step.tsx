"use client";

import { useStore } from "@tanstack/react-form";
import { ChevronLeft, CreditCard, Send } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Checkbox,
  Label,
  StepContent,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { SectionHeader } from "@/components/storefront/ui/section-header";
import { PaymentMethodBadges } from "@/components/storefront/product/payment-method-badges";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { withForm } from "@/hooks/form/form";
import { getFieldError } from "@/hooks/form/form-context";
import { useFormatMoney } from "@/hooks/use-format-money";

import type {
  CheckoutBlockedReason,
  CheckoutFieldsLine,
  CheckoutTulipInsurance,
  ReservationMode,
} from "../checkout.types";
import type { AdvanceNoticeIssueDisplay } from "../hooks/use-checkout-advance-notice";
import type { useCheckoutAdvisorGate } from "../hooks/use-checkout-advisor-gate";
import type { useCheckoutPromo } from "../hooks/use-checkout-promo";
import type { useCheckoutTulipQuote } from "../hooks/use-checkout-tulip-quote";
import type { CheckoutSubmitLabel } from "../util.checkout-totals";
import { checkoutFormOptions, checkoutStepProps } from "../validator.checkout";
import { CheckoutAdvisorGateCard } from "./checkout-advisor-gate";
import {
  CHECKOUT_SUBMIT_ID,
  CheckoutAdvisorVerificationPanel,
} from "./checkout-advisor-verification-panel";
import { CheckoutDeposit } from "./checkout-deposit";
import { CheckoutLateFee } from "./checkout-late-fee";
import { CheckoutDetailsRecap } from "./checkout-details-recap";
import type { useCheckoutPartner } from "../hooks/use-checkout-partner";
import { CheckoutPartnerCode } from "./checkout-partner-code";
import { CheckoutPromoCode } from "./checkout-promo-code";
import { CheckoutStepActions } from "./checkout-step-actions";
import { InsuranceOptionCard } from "./insurance-option-card";

interface CheckoutConfirmStepProps {
  reservationMode: ReservationMode;
  logisticsLabel: string;
  tulipInsurance?: CheckoutTulipInsurance;
  tulipQuote: ReturnType<typeof useCheckoutTulipQuote>;
  advisorGate: ReturnType<typeof useCheckoutAdvisorGate>;
  promo: ReturnType<typeof useCheckoutPromo>;
  hasActivePromoCodes: boolean;
  /** The partner code field (Liens partenaires); null when the store has none to offer. */
  partner?: ReturnType<typeof useCheckoutPartner> | null;
  totalDeposit: number;
  submitLabel: CheckoutSubmitLabel;
  blockedReason: CheckoutBlockedReason | null;
  advanceNoticeIssue: AdvanceNoticeIssueDisplay | null;
  isSubmitting: boolean;
  onBack: () => void;
  onEditContact: () => void;
  onEditDates: () => void;
  /** Lines of the cart with what "Détails de la location" asks; absent when nothing is. */
  detailsLines?: CheckoutFieldsLine[];
  onEditDetails?: () => void;
  /** Direction the step flow moved in, for the entrance animation. */
  stepDirection: "forward" | "backward";
  termsPrefetch?: boolean;
  /** In a simulation, no real terms page or payment is opened. */
  simulatedPaymentLabel?: string;
}

export const CheckoutConfirmStep = withForm({
  ...checkoutFormOptions,
  props: checkoutStepProps<CheckoutConfirmStepProps>(),
  render: ({
    form,
    reservationMode,
    logisticsLabel,
    tulipInsurance,
    tulipQuote,
    advisorGate,
    promo,
    hasActivePromoCodes,
    partner,
    totalDeposit,
    submitLabel,
    blockedReason,
    advanceNoticeIssue,
    isSubmitting,
    onBack,
    onEditContact,
    onEditDates,
    detailsLines,
    onEditDetails,
    stepDirection,
    termsPrefetch,
    simulatedPaymentLabel,
  }) => {
    const t = useTranslations("storefront.checkout");
    const tCart = useTranslations("storefront.cart");
    const formatMoney = useFormatMoney();
    const values = useStore(form.store, (state) => state.values);
    const submissionAttempts = useStore(form.store, (state) => state.submissionAttempts);

    const insuranceMode = tulipInsurance?.enabled ? tulipInsurance.mode : "no_public";
    const buttonLabel =
      submitLabel.kind === "request"
        ? t("submitRequest")
        : submitLabel.kind === "payDeposit"
          ? t("payDeposit", { amount: formatMoney(submitLabel.amount) })
          : t("payAmount", { amount: formatMoney(submitLabel.amount) });

    const blockedMessage = (() => {
      switch (blockedReason) {
        case "resolving":
        case "quoteLoading":
          return t("blocked.resolving");
        case "lineNeedsUpdate":
          return t("lineNeedsUpdate");
        case "advisorRequired":
          return t("advisor.completeVerificationHint");
        case "insuranceRequiredFailed":
          return t("blocked.insuranceRequired");
        case "advanceNotice":
          return t("advanceNotice.title");
        case "deliveryConflict":
          return tCart("deliveryConflict");
        case "deliveryUnavailable":
          return tCart("deliveryUnavailable");
        default:
          return null;
      }
    })();

    return (
      <>
        <StepContent className="flex flex-col gap-xxl" direction={stepDirection}>
          <SectionHeader title={t("steps.confirm")} level="h2" className="mb-zero sm:mb-zero" />

          <div className="flex flex-col gap-xs corner-xl bg-muted p-xl text-body-m">
            <div className="flex items-center justify-between gap-l">
              <span className="font-medium">{t("customerInfo")}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-foreground/60"
                onClick={onEditContact}
              >
                {t("modify")}
              </Button>
            </div>
            {values.isBusinessCustomer && values.companyName && (
              <p className="font-medium">{values.companyName}</p>
            )}
            <p>
              {values.firstName} {values.lastName}
            </p>
            <p className="text-foreground/60">{values.email}</p>
            <p className="text-foreground/60">{values.phone}</p>
            {values.address && (
              <p className="text-foreground/60">
                {values.address}, {values.postalCode} {values.city}
              </p>
            )}
            {logisticsLabel && <p className="text-foreground/60">{logisticsLabel}</p>}
          </div>

          {detailsLines && onEditDetails && (
            <CheckoutDetailsRecap
              lines={detailsLines}
              itemDetails={values.itemDetails}
              onEdit={onEditDetails}
            />
          )}

          {advanceNoticeIssue && (
            <Alert variant="warning">
              <AlertTitle>{t("advanceNotice.title")}</AlertTitle>
              <AlertDescription className="flex flex-col gap-l">
                <p>
                  {t("advanceNotice.guidance", {
                    duration: advanceNoticeIssue.duration,
                    minimum: advanceNoticeIssue.minimumStart,
                  })}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-fit"
                  onClick={onEditDates}
                >
                  {t("advanceNotice.editDates")}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          <CheckoutAdvisorGateCard gate={advisorGate} />
          {advisorGate.isRequired && <CheckoutAdvisorVerificationPanel gate={advisorGate} />}

          {insuranceMode !== "no_public" && (
            <form.Field name="tulipInsuranceOptIn">
              {(field) => (
                <InsuranceOptionCard
                  mode={insuranceMode}
                  preview={tulipQuote.preview}
                  isLoading={tulipQuote.isLoading}
                  isFetched={tulipQuote.isFetched}
                  quotedAmount={tulipQuote.quotedAmount}
                  checked={insuranceMode === "required" ? true : field.state.value}
                  onCheckedChange={field.handleChange}
                  fieldId={field.name}
                />
              )}
            </form.Field>
          )}

          {/* A partner's perk shows, and can be removed, whatever the store's codes. */}
          {(hasActivePromoCodes || promo.promo) && (
            <CheckoutPromoCode
              promo={promo.promo}
              discountAmount={promo.discountAmount}
              isValidating={promo.isValidating}
              validationError={promo.validationError}
              onValidate={promo.validate}
              onRemove={promo.remove}
              onClearError={promo.clearError}
            />
          )}

          {partner && <CheckoutPartnerCode partner={partner} />}

          {/* Desktop repeats the deposit and the late fees in the sticky summary;
            on phones that summary is collapsed, so these stay the only visible
            mentions. */}
          <div className="flex flex-col gap-m empty:hidden lg:hidden">
            {totalDeposit > 0 && (
              <CheckoutDeposit amount={totalDeposit} reservationMode={reservationMode} />
            )}
            <CheckoutLateFee />
          </div>

          <form.Field name="acceptCgv">
            {(field) => {
              const showError = submissionAttempts > 0 && field.state.meta.errors.length > 0;
              return (
                <div className="flex flex-col gap-xs">
                  <div className="flex min-h-11 items-center gap-l">
                    <Checkbox
                      data-demo-target="checkout-accept-terms"
                      id={field.name}
                      checked={field.state.value}
                      onCheckedChange={(checked) => field.handleChange(Boolean(checked))}
                      aria-invalid={showError}
                      aria-describedby={showError ? `${field.name}-error` : undefined}
                    />
                    <Label htmlFor={field.name} className="text-body-m font-regular">
                      {t.rich("acceptCgvRich", {
                        terms: (chunks) =>
                          simulatedPaymentLabel ? (
                            chunks
                          ) : (
                            <StorefrontLink
                              href="/terms"
                              prefetch={termsPrefetch}
                              target="_blank"
                              className="underline underline-offset-2"
                            >
                              {chunks}
                            </StorefrontLink>
                          ),
                      })}
                    </Label>
                  </div>
                  {showError && (
                    <FieldError id={`${field.name}-error`} className="text-body-s">
                      {getFieldError(field.state.meta.errors[0])}
                    </FieldError>
                  )}
                </div>
              );
            }}
          </form.Field>
        </StepContent>

        <CheckoutStepActions>
          <Button type="button" variant="outline" size="lg" onClick={onBack} touch="lg">
            <ChevronLeft data-slot="icon" />
            {t("back")}
          </Button>
          <div className="flex min-w-0 flex-1 flex-col items-stretch gap-xs lg:flex-none lg:items-end">
            <Button
              type="submit"
              id={CHECKOUT_SUBMIT_ID}
              data-demo-target="checkout-pay"
              size="lg"
              isPending={isSubmitting}
              pendingContent={t("processing")}
              disabled={blockedReason !== null}
              touch="lg"
            >
              {submitLabel.kind === "request" ? (
                <Send data-slot="icon" />
              ) : (
                <CreditCard data-slot="icon" />
              )}
              {simulatedPaymentLabel ?? buttonLabel}
            </Button>
            {blockedMessage && (
              <p className="text-body-s text-muted-foreground">{blockedMessage}</p>
            )}
          </div>
        </CheckoutStepActions>

        {submitLabel.kind !== "request" ? (
          <PaymentMethodBadges showSecureLabel className="mt-l lg:hidden" />
        ) : null}
      </>
    );
  },
});
