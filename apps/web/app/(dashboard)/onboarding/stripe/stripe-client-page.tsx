"use client";

import { useRouter } from "next/navigation";

import { CreditCard, Inbox } from "lucide-react";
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

import { InfoCallout } from "@/components/dashboard/info-callout";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";

import { OnboardingStepHeader } from "../_components/step-header";
import { useStripeConnectStart } from "../_lib/use-stripe-connect-start";
import { useStripeStep } from "./use-stripe-step";

export function OnboardingStripeClientPage() {
  const router = useRouter();
  const t = useTranslations("onboarding.stripe");
  const tCommon = useTranslations("common");
  const { form, reservationMode, isPending, isNavigating } = useStripeStep();
  const { startStripeConnect, isConnecting, hasPendingAccount } = useStripeConnectStart({
    fromReeent: false,
  });
  const isLeaving = isPending || isConnecting;

  return (
    <>
      <OnboardingStepHeader title={t("title")} description={t("description")} />
      <form.AppForm>
        <form.Form className="space-y-xxl">
          {/* Reservation Mode */}
          <form.Field name="reservationMode">
            {(field) => (
              <div className="space-y-m">
                <RadioCardGroup
                  value={field.state.value}
                  onValueChange={(value) => field.handleChange(value as "request" | "payment")}
                >
                  <RadioCard value="payment">
                    <DashboardIconTile icon={CreditCard} />
                    <RadioCardContent>
                      <div className="flex items-center gap-m">
                        <RadioCardTitle className="font-medium">{t("paymentMode")}</RadioCardTitle>
                        <span className="bg-primary/10 text-primary corner-full px-m py-xxs text-body-s font-medium">
                          {t("recommended")}
                        </span>
                      </div>
                      <RadioCardDescription>{t("paymentModeDescription")}</RadioCardDescription>
                    </RadioCardContent>
                  </RadioCard>
                  <RadioCard value="request">
                    <DashboardIconTile icon={Inbox} />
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

          {/* Compact mode note — the full explainer lives in the right panel,
              which is hidden below lg */}
          <InfoCallout className="lg:hidden">
            {reservationMode === "payment" ? t("paymentModeNote") : t("requestModeNote")}
          </InfoCallout>

          {/* One row of actions, worded after the chosen mode: online payment
              offers Stripe now or later, request mode simply goes on. */}
          <div className="flex flex-wrap items-center gap-l pt-m">
            <Button
              type="button"
              variant="ghost"
              onClick={() => router.push("/onboarding/branding")}
              disabled={isLeaving}
            >
              {tCommon("back")}
            </Button>
            {reservationMode === "payment" ? (
              <>
                <form.SubscribeButton
                  variant="outline"
                  disabled={isConnecting}
                  isPending={isNavigating}
                >
                  {t("reeent.later")}
                </form.SubscribeButton>
                <Button
                  type="button"
                  className="flex-1"
                  onClick={startStripeConnect}
                  disabled={isPending}
                  isPending={isConnecting}
                >
                  {t(hasPendingAccount ? "panel.payment.resumeNow" : "panel.payment.configureNow")}
                </Button>
              </>
            ) : (
              <form.SubscribeButton className="flex-1" isPending={isNavigating}>
                {tCommon("next")}
              </form.SubscribeButton>
            )}
          </div>
        </form.Form>
      </form.AppForm>
    </>
  );
}
