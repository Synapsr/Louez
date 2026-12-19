"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckoutFormView } from "@/app/(storefront)/[slug]/checkout/checkout-form-view";
import { CheckoutContactStep } from "@/app/(storefront)/[slug]/checkout/components/checkout-contact-step";
import { CheckoutConfirmStep } from "@/app/(storefront)/[slug]/checkout/components/checkout-confirm-step";
import {
  checkoutFormOptions,
  createCheckoutValidator,
} from "@/app/(storefront)/[slug]/checkout/validator.checkout";
import { getCheckoutStepIds } from "@/app/(storefront)/[slug]/checkout/util.checkout-steps";
import { getCheckoutSubmitLabel } from "@/app/(storefront)/[slug]/checkout/util.checkout-totals";
import { EMPTY_CUSTOMER_PROFILE_FORM_VALUES } from "@/components/storefront/customer-fields/util.customer-profile-fields";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { useAppForm } from "@/hooks/form/form";
import type { DemoCheckoutCart } from "@/lib/landing-demos/cart";
import {
  CHECKOUT_DEMO_ADDRESS_SOURCE,
  CHECKOUT_DEMO_ADVISOR,
  CHECKOUT_DEMO_PROMO,
  CHECKOUT_DEMO_QUOTE,
  getDemoCheckoutSummary,
  getDemoCheckoutValues,
} from "@/lib/landing-demos/checkout";

type Props = {
  cart: DemoCheckoutCart;
  storeName: string;
  onBack: () => void;
  onPaid: () => void;
  onConfirm: () => void;
};

export default function BrowserCheckout({ cart, storeName, onBack, onPaid, onConfirm }: Props) {
  const t = useTranslations("storefront.checkout");
  const demo = useTranslations("demo");
  const scroll = useRef<HTMLElement>(null);
  const [step, setStep] = useState<"contact" | "confirm">("contact");
  const summary = getDemoCheckoutSummary(cart);
  const form = useAppForm({
    ...checkoutFormOptions,
    defaultValues: getDemoCheckoutValues(),
    validators: {
      onSubmit: createCheckoutValidator((key, params) => t(key, params), {
        requireAddress: true,
        country: "FR",
      }),
    },
    onSubmit: () => {
      if (step === "confirm") onPaid();
    },
  });
  const changeStep = (next: typeof step) => {
    if (next === "confirm") onConfirm();
    setStep(next);
    scroll.current?.scrollTo({ top: 0 });
  };
  const contact = () => changeStep("contact");
  return (
    <main
      ref={scroll}
      className="min-h-0 flex-1 overflow-y-auto max-lg:pb-24"
      onClickCapture={(event) => {
        if (event.target instanceof Element && event.target.closest('[data-slot="back-link"]')) {
          event.preventDefault();
          onBack();
        }
      }}
    >
      <StorefrontSection spacing="tight">
        <CheckoutFormView
          returnHref="#"
          steps={getCheckoutStepIds({ isDeliveryEnabled: false })}
          currentStep={step}
          summaryProps={{ ...summary, onEditDates: onBack }}
        >
          <form.AppForm>
            <form.Form
              formName="demo-checkout"
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void form.handleSubmit();
              }}
            >
              {step === "contact" ? (
                <CheckoutContactStep
                  form={form}
                  sampleNotice={demo("banner.sample")}
                  storeId="demo-store"
                  storeCountry="FR"
                  showAddressFields
                  sessionCustomer={null}
                  onSessionCustomer={() => {}}
                  testModeEmail={null}
                  addressSource={CHECKOUT_DEMO_ADDRESS_SOURCE}
                  addressPick={null}
                  onAddressPickChange={() => {}}
                  profileFields={[]}
                  customerFields={[]}
                  customerLayout={[]}
                  savedCustomerFieldValues={{}}
                  savedCustomerProfileValues={EMPTY_CUSTOMER_PROFILE_FORM_VALUES}
                  isCustomFieldsLoading={false}
                  onContinue={() => changeStep("confirm")}
                  stepDirection="backward"
                />
              ) : (
                <CheckoutConfirmStep
                  form={form}
                  reservationMode="payment"
                  logisticsLabel={storeName}
                  tulipQuote={CHECKOUT_DEMO_QUOTE}
                  advisorGate={CHECKOUT_DEMO_ADVISOR}
                  promo={CHECKOUT_DEMO_PROMO}
                  hasActivePromoCodes={false}
                  totalDeposit={cart.summary.deposit}
                  submitLabel={getCheckoutSubmitLabel(summary.totals, "payment")}
                  simulatedPaymentLabel={demo("browser.pay")}
                  blockedReason={null}
                  advanceNoticeIssue={null}
                  isSubmitting={false}
                  onBack={contact}
                  onEditContact={contact}
                  onEditDates={onBack}
                  stepDirection="forward"
                />
              )}
            </form.Form>
          </form.AppForm>
        </CheckoutFormView>
      </StorefrontSection>
    </main>
  );
}
