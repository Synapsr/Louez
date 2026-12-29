"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useSearchParams } from "next/navigation";

import { useStore, type DeepKeys } from "@tanstack/react-form";
import { getCheckoutReturnHref } from "@/lib/utils/util.checkout-return";
import { AlertCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { Alert, AlertDescription, AlertTitle, Button } from "@louez/ui";
import { STORE_NOT_ACCEPTING_RESERVATIONS_ERROR } from "@louez/types";
import type { CheckoutFieldIssue } from "@louez/validations";

import { CartDeliveryPolicyAlert } from "@/components/storefront/cart/cart-delivery-policy-alert";
import { DatePickerModal } from "@/components/storefront/date-picker-modal";
import { useCustomerFieldIssueMessage } from "@/components/storefront/customer-fields/use-customer-field-issue-message";
import { EMPTY_CUSTOMER_PROFILE_FORM_VALUES } from "@/components/storefront/customer-fields/util.customer-profile-fields";
import { useAnalytics } from "@/contexts/analytics-context";
import { useCart } from "@/contexts/cart-context";
import { useAppForm } from "@/hooks/form/form";
import { useDurationLabel } from "@/hooks/use-duration-label";
import { defaultLocale } from "@/i18n/config";
import { createDemoAddressSource, straightLineDistanceKm } from "@/lib/demo/demo-addresses";
import { isLocale } from "@/lib/i18n/format-locale";
import { toCartDeliveryProducts } from "@/lib/utils/util.cart-lines";
import { withDurationLabel } from "@/lib/utils/util.duration-label";
import {
  checkoutAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { CheckoutStorePausedDialog } from "./components/checkout-store-paused-dialog";
import { CheckoutFormView } from "./checkout-form-view";

import type {
  CheckoutBlockedReason,
  CheckoutFormProps,
  CheckoutFormValues,
  CheckoutInitialCustomer,
  CheckoutTestMode,
  StepId,
} from "./checkout.types";
import { CheckoutConfirmStep } from "./components/checkout-confirm-step";
import { CheckoutContactStep } from "./components/checkout-contact-step";
import { CheckoutDeliveryStep } from "./components/checkout-delivery-step";
import { CheckoutDetailsStep } from "./components/checkout-details-step";
import { CheckoutEmptyCartState } from "./components/checkout-empty-cart-state";
import { CheckoutSkeleton } from "./components/checkout-skeleton";
import { useCheckoutAdvanceNotice } from "./hooks/use-checkout-advance-notice";
import { useCheckoutAdvisorGate } from "./hooks/use-checkout-advisor-gate";
import { useCheckoutCustomFields } from "./hooks/use-checkout-custom-fields";
import { useCheckoutDelivery } from "./hooks/use-checkout-delivery";
import { useCheckoutLineResolutions } from "./hooks/use-checkout-line-resolutions";
import { useCheckoutPartner } from "./hooks/use-checkout-partner";
import { useCheckoutPromo } from "./hooks/use-checkout-promo";
import { useCheckoutStepFlow } from "./hooks/use-checkout-step-flow";
import { useCheckoutSubmit } from "./hooks/use-checkout-submit";
import { useCheckoutTulipQuote } from "./hooks/use-checkout-tulip-quote";
import {
  getCheckoutFieldIssueName,
  getCheckoutFieldNamesForStep,
  hasCheckoutDetailsStep,
} from "./util.checkout-custom-fields";
import { calculateCheckoutTotals, getCheckoutSubmitLabel } from "./util.checkout-totals";
import { type CustomerAddressPick, getDeliveryPrefill } from "./util.customer-address";
import {
  checkoutFormOptions,
  createCheckoutValidator,
  getCheckoutDefaultValues,
} from "./validator.checkout";

const NO_SAVED_VALUES: Record<string, string> = {};

type CheckoutFieldName = DeepKeys<CheckoutFormValues>;

/** A test checkout's events say so (lib/test-reservations). */
const TEST_CHECKOUT_ANALYTICS_PROPERTIES = {
  ...checkoutAnalyticsBaseProperties,
  is_test: true,
} as const;

const toTestModeCustomer = (testMode: CheckoutTestMode): CheckoutInitialCustomer => ({
  email: testMode.email,
  firstName: testMode.firstName,
  lastName: testMode.lastName,
  phone: "",
  isBusinessCustomer: false,
  companyName: "",
  companyNumber: "",
  vatNumber: "",
  address: "",
  city: "",
  postalCode: "",
});

const CONTACT_FIELDS: CheckoutFieldName[] = ["email", "firstName", "lastName", "phone"];
const ADDRESS_FIELDS: CheckoutFieldName[] = ["address", "city", "postalCode"];
const COMPANY_FIELDS: CheckoutFieldName[] = ["companyName", "companyNumber", "vatNumber"];

export const CheckoutForm = ({
  storeSlug,
  storeId,
  pricingMode,
  reservationMode,
  requireCustomerAddress,
  taxSettings,
  cancellationPolicy,
  googleRating,
  depositPercentage = 100,
  deliverySettings,
  storeAddress,
  storeLatitude,
  storeLongitude,
  storeName,
  storeEmail,
  storePhone,
  storeCountry,
  locations,
  tulipInsurance,
  hasActivePromoCodes = false,
  linkPartner = null,
  acceptsPartnerCode = false,
  advisorMode,
  businessHours,
  advanceNoticeMinutes,
  minRentalMinutes,
  timezone,
  initialCustomer,
  initialCustomerFieldValues,
  initialCustomerProfileValues,
  testMode = null,
  demoAddresses = null,
}: CheckoutFormProps) => {
  const t = useTranslations("storefront.checkout");
  const tErrors = useTranslations("errors");
  const durationLabel = useDurationLabel();
  const analyticsBaseProperties = testMode
    ? TEST_CHECKOUT_ANALYTICS_PROPERTIES
    : checkoutAnalyticsBaseProperties;
  const activeLocale = useLocale();
  const locale = isLocale(activeLocale) ? activeLocale : defaultLocale;
  const posthog = usePostHog();
  const { trackEvent } = useAnalytics();
  const {
    items,
    isHydrated,
    resolutionStatus,
    isResolving,
    getSubtotal,
    getTotalDeposit,
    globalStartDate,
    globalEndDate,
    getDisplayableSavings,
    deliveryPolicy: cartDeliveryPolicy,
  } = useCart();
  const searchParams = useSearchParams();
  const returnHref = getCheckoutReturnHref(searchParams.get("returnTo"));

  const subtotal = getSubtotal();
  const totalDeposit = getTotalDeposit();
  const { savings: totalSavings, originalSubtotal } = getDisplayableSavings();

  const [sessionCustomer, setSessionCustomer] = useState<CheckoutInitialCustomer | null>(
    initialCustomer,
  );
  // Values on file only prefill while the verified customer is the one checking out.
  const savedCustomerFieldValues = sessionCustomer ? initialCustomerFieldValues : NO_SAVED_VALUES;
  const savedCustomerProfileValues = sessionCustomer
    ? initialCustomerProfileValues
    : EMPTY_CUSTOMER_PROFILE_FORM_VALUES;
  const [customerAddressPick, setCustomerAddressPick] = useState<CustomerAddressPick | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const stepRef = useRef<HTMLDivElement>(null);
  const submitRef = useRef<(values: CheckoutFormValues) => Promise<void>>(async () => undefined);

  const advisorGate = useCheckoutAdvisorGate(advisorMode ?? null);
  const promo = useCheckoutPromo({ items, subtotal });
  const demoAddressSource = useMemo(
    () => (demoAddresses ? createDemoAddressSource(demoAddresses) : undefined),
    [demoAddresses],
  );
  const partner = useCheckoutPartner({
    storeId,
    linkPartner,
    promo,
    cartReady: isHydrated && items.length > 0,
  });
  const deliveryProducts = useMemo(() => toCartDeliveryProducts(items), [items]);
  const delivery = useCheckoutDelivery({
    resolveDistance: demoAddresses ? straightLineDistanceKm : undefined,
    deliverySettings,
    storeLatitude,
    storeLongitude,
    products: deliveryProducts,
    subtotal,
    deliveryEligibilitySubtotal: subtotal - promo.discountAmount,
    locations,
  });
  const { lineResolutions, itemsWithResolved, hasInvalidLines, hasUnresolvedLines } =
    useCheckoutLineResolutions({
      items,
    });
  const customFields = useCheckoutCustomFields({ items: itemsWithResolved });
  const customFieldIssueMessage = useCustomerFieldIssueMessage();

  const validator = useMemo(
    () =>
      createCheckoutValidator((key, params) => t(key, params), {
        requireAddress: requireCustomerAddress,
        country: storeCountry,
        checkoutFields: customFields.plans,
        customFieldIssueMessage,
      }),
    [customFieldIssueMessage, customFields.plans, requireCustomerAddress, storeCountry, t],
  );

  const form = useAppForm({
    ...checkoutFormOptions,
    defaultValues: getCheckoutDefaultValues(
      sessionCustomer ?? (testMode ? toTestModeCustomer(testMode) : null),
      savedCustomerFieldValues,
      savedCustomerProfileValues,
    ),
    validators: { onSubmit: validator },
    onSubmit: async ({ value }) => submitRef.current(value),
  });

  const values = useStore(form.store, (state) => state.values);
  const showAddressInContact = requireCustomerAddress;
  const checkoutFields = values.isBusinessCustomer
    ? customFields.plans.business
    : customFields.plans.individual;
  const hasDetailsStep = hasCheckoutDetailsStep(checkoutFields);

  const validateCurrentStep = useCallback(
    async (step: StepId): Promise<boolean> => {
      if (step === "confirm") return true;

      const fields: CheckoutFieldName[] = [
        ...(step === "contact" ? CONTACT_FIELDS : []),
        ...(step === "contact" && showAddressInContact ? ADDRESS_FIELDS : []),
        ...(step === "contact" && form.getFieldValue("isBusinessCustomer") ? COMPANY_FIELDS : []),
        ...(step === "contact" ? getCheckoutFieldNamesForStep(checkoutFields, "contact") : []),
        ...(step === "details" ? getCheckoutFieldNamesForStep(checkoutFields, "details") : []),
      ];

      await Promise.all(fields.map((field) => form.validateField(field, "submit")));
      const failedFields = fields.filter(
        (field) => (form.getFieldMeta(field)?.errors?.length ?? 0) > 0,
      );

      if (failedFields.length > 0) {
        posthog.capture(productAnalyticsEvents.checkoutStepValidationFailed, {
          ...analyticsBaseProperties,
          store_id: storeId,
          step,
          failed_fields: failedFields,
        });
        // The first refused input can sit below the fold (the second bike's
        // card on a phone): bring it into view. Inputs carry their field name as id.
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document
          .getElementById(failedFields[0] ?? "")
          ?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
        return false;
      }
      return true;
    },
    [analyticsBaseProperties, checkoutFields, form, posthog, showAddressInContact, storeId],
  );

  const stepFlow = useCheckoutStepFlow({
    isDeliveryEnabled: delivery.isDeliveryEnabled,
    hasDetailsStep,
    validateCurrentStep,
    isDeliveryReady: delivery.canContinue,
    scrollTargetRef: stepRef,
  });

  const tulipQuote = useCheckoutTulipQuote({
    storeId,
    tulipInsurance,
    isActive: !isResolving && !hasUnresolvedLines && !hasInvalidLines,
    items: itemsWithResolved,
    startDate: globalStartDate,
    endDate: globalEndDate,
    values,
    requireCustomerAddress,
  });

  const advanceNotice = useCheckoutAdvanceNotice({
    startDate: globalStartDate,
    advanceNoticeMinutes,
    timezone,
  });

  const totals = useMemo(
    () =>
      calculateCheckoutTotals({
        subtotal,
        discountAmount: promo.discountAmount,
        deliveryFee: delivery.totalFee,
        insuranceAmount: tulipQuote.appliedAmount,
        depositPercentage,
        reservationMode,
      }),
    [
      delivery.totalFee,
      depositPercentage,
      promo.discountAmount,
      reservationMode,
      subtotal,
      tulipQuote.appliedAmount,
    ],
  );
  const submitLabel = getCheckoutSubmitLabel(totals, reservationMode);
  // What the products' modes refuse, once the cart knows each of them (`useCart`).
  const deliveryRefusal = cartDeliveryPolicy ? delivery.deliveryPolicy.kind : null;

  const blockedReason: CheckoutBlockedReason | null = hasInvalidLines
    ? "lineNeedsUpdate"
    : hasUnresolvedLines || isResolving
      ? "resolving"
      : deliveryRefusal === "conflict"
        ? "deliveryConflict"
        : deliveryRefusal === "delivery_unavailable"
          ? "deliveryUnavailable"
          : tulipQuote.isLoading
            ? "quoteLoading"
            : tulipQuote.isRequiredAndFailed
              ? "insuranceRequiredFailed"
              : advisorGate.isRequired && !advisorGate.isValidated
                ? "advisorRequired"
                : advanceNotice.issue
                  ? "advanceNotice"
                  : null;

  const { submit, isSubmitting, serverError, clearServerError } = useCheckoutSubmit({
    storeId,
    storeSlug,
    reservationMode,
    isTestMode: testMode !== null,
    locale,
    items: itemsWithResolved,
    subtotal,
    totals,
    totalDeposit,
    delivery,
    isDeliveryEnabled: delivery.isDeliveryEnabled,
    tulipInsuranceMode: tulipQuote.mode,
    promoCode: promo.promo?.source === "code" ? promo.promo.code : undefined,
    partnerCode: partner.typed?.code,
    partnerPerk: promo.promo?.source === "partner",
    advisorConversationId: advisorGate.conversationId ?? undefined,
    blockedReason,
    checkoutFields,
    hasDetailsStep,
    onAdvanceNoticeRejected: advanceNotice.reportServerIssue,
    onPartnerPerkUnavailable: promo.removePartnerPerk,
    onCheckoutFieldIssues: (issues: CheckoutFieldIssue[]) => {
      // The store may have changed what it asks since the page loaded.
      customFields.refresh();
      for (const issue of issues) {
        const name = getCheckoutFieldIssueName(issue, checkoutFields);
        if (!name) continue;
        const message = customFieldIssueMessage(issue.code);
        form.setFieldMeta(name, (prev) => {
          // No meta yet for a field that never rendered (the folded summary).
          const errorMap = prev === undefined ? {} : prev.errorMap;
          return { ...prev, isTouched: true, errorMap: { ...errorMap, onServer: message } };
        });
      }
    },
  });

  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  const checkoutStartedRef = useRef(false);
  useEffect(() => {
    // A test checkout (lib/test-reservations) counts in no store statistic.
    if (items.length === 0 || checkoutStartedRef.current || testMode !== null) return;
    checkoutStartedRef.current = true;
    trackEvent({ eventType: "checkout_started", metadata: { itemCount: items.length, subtotal } });
  }, [items.length, subtotal, trackEvent, testMode]);

  useEffect(() => {
    if (items.length === 0) return;
    posthog.capture(productAnalyticsEvents.checkoutStepViewed, {
      ...analyticsBaseProperties,
      store_id: storeId,
      step: stepFlow.currentStep,
      step_index: stepFlow.currentStepIndex,
      steps_total: stepFlow.steps.length,
      direction: stepFlow.stepDirection,
    });
    // Only re-fire when the visible step actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepFlow.currentStep, posthog, storeId]);

  const handleSessionCustomer = (customer: CheckoutInitialCustomer | null) => {
    setSessionCustomer(customer);
    setCustomerAddressPick(null);
    form.reset(
      customer
        ? getCheckoutDefaultValues(
            customer,
            initialCustomerFieldValues,
            initialCustomerProfileValues,
          )
        : getCheckoutDefaultValues(null),
    );
  };

  const handleUseCustomerAddress = (leg: "outbound" | "return") => {
    const legAddress = leg === "outbound" ? delivery.outboundAddress : delivery.returnAddress;
    const prefill = getDeliveryPrefill(customerAddressPick, values);
    if (legAddress.address || !prefill) return;
    const change =
      leg === "outbound"
        ? delivery.handleOutboundAddressChange
        : delivery.handleReturnAddressChange;
    change(prefill.address, prefill.latitude, prefill.longitude);
  };

  if (!isHydrated || resolutionStatus === "loading") {
    return <CheckoutSkeleton />;
  }

  if (items.length === 0) {
    return <CheckoutEmptyCartState />;
  }

  const selectedPickupLocation =
    delivery.locations.find((location) => location.id === delivery.pickupLocationId) ??
    delivery.locations[0] ??
    null;
  const selectedReturnLocation =
    delivery.locations.find((location) => location.id === delivery.returnLocationId) ??
    selectedPickupLocation;
  const pickupLabel =
    delivery.outboundMethod === "address"
      ? t("deliveryCompact")
      : (selectedPickupLocation?.name ?? t("storeLocationFallback"));
  const returnLabel =
    delivery.returnMethod === "address"
      ? t("collectionCompact")
      : (selectedReturnLocation?.name ?? pickupLabel);
  const logisticsLabel =
    pickupLabel === returnLabel ? pickupLabel : `${pickupLabel} → ${returnLabel}`;

  const serverErrorMessage = serverError
    ? serverError.message.startsWith("errors.")
      ? tErrors(
          serverError.message.slice("errors.".length),
          withDurationLabel(serverError.params, durationLabel),
        )
      : serverError.message === "emptyCart"
        ? t("emptyCart")
        : serverError.message === "lineNeedsUpdate"
          ? t("lineNeedsUpdate")
          : tErrors("generic")
    : null;

  const summaryProps = {
    items: itemsWithResolved,
    reservationMode,
    taxSettings,
    cancellationPolicy,
    googleRating,
    globalStartDate,
    globalEndDate,
    subtotal,
    originalSubtotal,
    totalSavings,
    totalDeposit,
    totals,
    hasDeliveryLegs: delivery.outboundMethod === "address" || delivery.returnMethod === "address",
    deliveryFee: delivery.totalFee,
    deliveryFeeReady: delivery.isFeeKnown,
    tulipInsurance,
    tulipQuote,
    tulipInsuranceOptIn: values.tulipInsuranceOptIn,
    lineResolutions,
    promo: promo.promo,
    discountAmount: promo.discountAmount,
    onEditDates: () => setIsDatePickerOpen(true),
  };

  return (
    <CheckoutFormView
      returnHref={returnHref}
      steps={stepFlow.steps}
      currentStep={stepFlow.currentStep}
      summaryProps={summaryProps}
      stepRef={stepRef}
      error={
        <>
          {/* Not while a line's mode is still unknown (`useCart`). */}
          {deliveryRefusal ? (
            <CartDeliveryPolicyAlert policy={delivery.deliveryPolicy} className="mb-xl" />
          ) : null}
          {serverError &&
            serverErrorMessage &&
            serverError.message !== STORE_NOT_ACCEPTING_RESERVATIONS_ERROR && (
              <Alert variant="error" className="mb-xl">
                <AlertCircle />
                <AlertTitle>{t("submitError.title")}</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-m">
                  <span>{serverErrorMessage}</span>
                  {serverError.step !== stepFlow.currentStep && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        stepFlow.goToStep(serverError.step);
                        clearServerError();
                      }}
                    >
                      {t("submitError.goToStep")}
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
        </>
      }
      footer={
        <>
          <DatePickerModal
            storeSlug={storeSlug}
            pricingMode={pricingMode}
            businessHours={businessHours}
            advanceNotice={advanceNotice.issue?.advanceNoticeMinutes ?? advanceNoticeMinutes}
            minRentalMinutes={minRentalMinutes}
            timezone={timezone}
            isOpen={isDatePickerOpen}
            onClose={() => setIsDatePickerOpen(false)}
            initialStartDate={globalStartDate ?? undefined}
            initialEndDate={globalEndDate ?? undefined}
            redirectOnSubmit={false}
          />
          {/* The card gate's refusal: nothing for the renter to fix, so no inline error. */}
          <CheckoutStorePausedDialog
            open={serverError?.message === STORE_NOT_ACCEPTING_RESERVATIONS_ERROR}
            onClose={clearServerError}
            storeName={storeName}
            storeEmail={storeEmail}
            storePhone={storePhone}
          />
        </>
      }
    >
      <form.AppForm>
        <form.Form formName="checkout" onKeyDown={stepFlow.handleFormKeyDown}>
          {stepFlow.currentStep === "contact" && (
            <CheckoutContactStep
              form={form}
              storeId={storeId}
              storeCountry={storeCountry}
              showAddressFields={showAddressInContact}
              sessionCustomer={sessionCustomer}
              onSessionCustomer={handleSessionCustomer}
              testModeEmail={testMode?.email ?? null}
              addressPick={customerAddressPick}
              onAddressPickChange={setCustomerAddressPick}
              addressSource={demoAddressSource}
              profileFields={checkoutFields.profileFields}
              customerFields={checkoutFields.customerFields}
              customerLayout={checkoutFields.customerLayout}
              savedCustomerFieldValues={savedCustomerFieldValues}
              savedCustomerProfileValues={savedCustomerProfileValues}
              isCustomFieldsLoading={customFields.isLoading}
              onContinue={stepFlow.goToNextStep}
              stepDirection={stepFlow.stepDirection}
            />
          )}

          {stepFlow.currentStep === "details" && (
            <CheckoutDetailsStep
              form={form}
              lines={checkoutFields.lines}
              storeName={storeName ?? ""}
              onBack={stepFlow.goToPreviousStep}
              onContinue={stepFlow.goToNextStep}
              stepDirection={stepFlow.stepDirection}
            />
          )}

          {stepFlow.currentStep === "delivery" && deliverySettings && (
            <CheckoutDeliveryStep
              form={form}
              deliverySettings={deliverySettings}
              delivery={delivery}
              storeAddress={storeAddress}
              storeName={storeName}
              storeLatitude={storeLatitude}
              storeLongitude={storeLongitude}
              addressSource={demoAddressSource}
              onUseCustomerAddress={handleUseCustomerAddress}
              onBack={stepFlow.goToPreviousStep}
              onContinue={stepFlow.goToNextStep}
              stepDirection={stepFlow.stepDirection}
            />
          )}

          {stepFlow.currentStep === "confirm" && (
            <CheckoutConfirmStep
              form={form}
              reservationMode={reservationMode}
              logisticsLabel={logisticsLabel}
              tulipInsurance={tulipInsurance}
              tulipQuote={tulipQuote}
              advisorGate={advisorGate}
              promo={promo}
              hasActivePromoCodes={hasActivePromoCodes}
              // A visitor a partner's link brought is already credited to it.
              partner={acceptsPartnerCode && !linkPartner ? partner : null}
              totalDeposit={totalDeposit}
              submitLabel={submitLabel}
              blockedReason={blockedReason}
              advanceNoticeIssue={advanceNotice.issue}
              isSubmitting={isSubmitting}
              onBack={stepFlow.goToPreviousStep}
              onEditContact={() => stepFlow.goToStep("contact")}
              onEditDates={() => setIsDatePickerOpen(true)}
              detailsLines={hasDetailsStep ? checkoutFields.lines : undefined}
              onEditDetails={() => stepFlow.goToStep("details")}
              stepDirection={stepFlow.stepDirection}
            />
          )}
        </form.Form>
      </form.AppForm>
    </CheckoutFormView>
  );
};
