"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { PAYMENT_INSTRUCTIONS_MAX } from "@louez/validations";

import type { PaymentService } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";
import { InfoCallout } from "@/components/dashboard/info-callout";

import { OnboardingStepHeader } from "../_components/step-header";
import { useStripeConnectStart } from "../_lib/use-stripe-connect-start";
import { ConnectServiceView } from "./connect-service-view";
import { PaymentServicePicker } from "./payment-service-picker";
import { usePaymentStep } from "./use-payment-step";

const RADIO_AT_END = "[&>[data-slot=radio-card-indicator]]:order-last";

interface OnboardingPaymentClientPageProps {
  /** What can open the store's payments where it is; empty when nothing serves its country. */
  services: PaymentService[];
  storeUrl: string;
  /** How customers pay the store itself, as it wrote it before. */
  instructions: string;
}

/**
 * How customers book, then the one thing that choice asks: the service that takes online
 * payments, or how the store wants to be paid when it collects by itself.
 */
export const OnboardingPaymentClientPage = ({
  services,
  storeUrl,
  instructions,
}: OnboardingPaymentClientPageProps) => {
  const router = useRouter();
  const t = useTranslations("onboarding.stripe");
  const tInstructions = useTranslations("dashboard.settings.payments.instructions");
  const tCommon = useTranslations("common");
  const [isConnectingKey, setIsConnectingKey] = useState(false);
  const {
    form,
    reservationMode,
    service,
    chooseService,
    finishConnected,
    isPending,
    isNavigating,
  } = usePaymentStep({ services, instructions });
  const { startStripeConnect, isConnecting, hasPendingAccount } = useStripeConnectStart({
    fromReeent: false,
  });
  const isLeaving = isPending || isConnecting;
  const processor = service?.processor ?? null;

  if (isConnectingKey && processor) {
    return (
      <ConnectServiceView
        processor={processor}
        storeUrl={storeUrl}
        isPending={isPending}
        onBack={() => setIsConnectingKey(false)}
        onLater={() => void form.handleSubmit()}
        onConnected={finishConnected}
      />
    );
  }

  const paysOnline = reservationMode === "payment" && service !== null;
  const connected = service?.inUse ?? false;
  const openKeySteps = () => {
    setIsConnectingKey(true);
    // The steps start at the top: the button that opens them sits at the page's foot.
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <OnboardingStepHeader
        title={t(service ? "title" : "noService.title")}
        description={t(service ? "description" : "noService.description")}
      />
      <form.AppForm>
        <form.Form className="space-y-xxl">
          {service && (
            <form.Field name="reservationMode">
              {(field) => (
                <div className="space-y-m">
                  {/* The radio ends each card, centred on its height. */}
                  <RadioCardGroup
                    value={field.state.value}
                    onValueChange={(value) => field.handleChange(value)}
                  >
                    <RadioCard value="payment" className={RADIO_AT_END}>
                      <RadioCardContent>
                        <div className="flex items-center gap-m">
                          <RadioCardTitle className="font-medium">
                            {t("paymentMode")}
                          </RadioCardTitle>
                          <span className="bg-primary/10 text-primary corner-full px-m py-xxs text-body-s font-medium">
                            {t("recommended")}
                          </span>
                        </div>
                        <RadioCardDescription>{t("paymentModeDescription")}</RadioCardDescription>
                      </RadioCardContent>
                    </RadioCard>
                    <RadioCard value="request" className={RADIO_AT_END}>
                      <RadioCardContent>
                        <RadioCardTitle className="font-medium">{t("requestMode")}</RadioCardTitle>
                        <RadioCardDescription>{t("requestModeDescription")}</RadioCardDescription>
                      </RadioCardContent>
                    </RadioCard>
                  </RadioCardGroup>
                  <FieldError>
                    {field.state.meta.errors.length > 0 ? field.state.meta.errors.join(", ") : null}
                  </FieldError>
                </div>
              )}
            </form.Field>
          )}

          {paysOnline ? (
            <PaymentServicePicker services={services} service={service} onChoose={chooseService} />
          ) : (
            <form.AppField name="instructions">
              {(field) => (
                <field.Textarea
                  label={t("instructions.label")}
                  description={t("instructions.description")}
                  placeholder={tInstructions("textPlaceholder")}
                  rows={3}
                  maxLength={PAYMENT_INSTRUCTIONS_MAX}
                />
              )}
            </form.AppField>
          )}

          {/* Compact mode note — the full explainer lives in the right panel,
              which is hidden below lg */}
          {service && !connected && (
            <InfoCallout className="lg:hidden">
              {!paysOnline
                ? t("requestModeNote")
                : processor
                  ? t("service.note", { name: processor.name })
                  : t("paymentModeNote")}
            </InfoCallout>
          )}

          {/* One row of actions, worded after the choice: a service is joined now or
              later, everything else simply goes on. */}
          <div className="flex flex-wrap items-center gap-l pt-m">
            <Button
              type="button"
              touch
              variant="ghost"
              onClick={() => router.push("/onboarding/branding")}
              disabled={isLeaving}
            >
              {tCommon("back")}
            </Button>
            {paysOnline && !connected ? (
              <>
                <form.SubscribeButton
                  touch
                  variant="outline"
                  disabled={isConnecting}
                  isPending={isNavigating}
                >
                  {t("reeent.later")}
                </form.SubscribeButton>
                <Button
                  type="button"
                  touch
                  className="flex-1"
                  onClick={processor ? openKeySteps : startStripeConnect}
                  disabled={isPending}
                  isPending={isConnecting}
                >
                  {processor
                    ? t("service.continueWith", { name: processor.name })
                    : t(
                        hasPendingAccount
                          ? "panel.payment.resumeNow"
                          : "panel.payment.configureNow",
                      )}
                </Button>
              </>
            ) : (
              <form.SubscribeButton touch className="flex-1" isPending={isNavigating}>
                {tCommon("next")}
              </form.SubscribeButton>
            )}
          </div>
        </form.Form>
      </form.AppForm>
    </>
  );
};
