"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { LoginErrorAlert } from "./login-error-alert";
import { type OtpStepFlow, useOtpStep } from "./use-otp-step";

interface LoginOtpStepProps {
  email: string;
  /** Signs in by default; the forgot-password flow reuses the same screen. */
  flow?: OtpStepFlow;
  onUseDifferentEmail: () => void;
}

const SIGN_IN_FLOW: OtpStepFlow = { purpose: "sign-in" };

export const LoginOtpStep = ({
  email,
  flow = SIGN_IN_FLOW,
  onUseDifferentEmail,
}: LoginOtpStepProps) => {
  const t = useTranslations("auth");
  const { form, isPending, isRequestingNewCode, requestNewCode, rootError } = useOtpStep({
    email,
    flow,
  });

  return (
    <div className="space-y-[calc(var(--space-xxl)*4/3)]">
      <div className="space-y-xl text-center">
        <div className="space-y-m">
          <h1 className="text-body-xxl font-heavy">{t("verifyEmailTitle")}</h1>
          <p className="text-muted-foreground mx-auto max-w-sm text-body-m text-balance">
            {t.rich(
              flow.purpose === "sign-in" ? "codeSentDescription" : "resetCodeSentDescription",
              {
                email,
                strong: (chunks) => (
                  <strong className="text-foreground font-heavy">{chunks}</strong>
                ),
              },
            )}
          </p>
        </div>
      </div>

      <div className="space-y-xl">
        <div className="space-y-m">
          <form.AppForm>
            <form.Form
              className="space-y-xxl"
              formName={flow.purpose === "sign-in" ? "auth.login.otp" : "auth.login.reset-code"}
            >
              <form.AppField name="otp">
                {(field) => (
                  <>
                    <field.Otp
                      autoFocus
                      ariaLabel={t("code")}
                      disabled={isPending}
                      separatorAt={3}
                      // Under 360 px the six 40 px boxes overflowed by 24 px (reflow at 320).
                      slotClassName="w-9 min-[360px]:w-10"
                      containerClassName="justify-center gap-2 min-[360px]:gap-3"
                      onComplete={() => {
                        void form.handleSubmit();
                      }}
                    />
                    <form.SubscribeButton
                      size="xl"
                      className="w-full"
                      disabled={field.state.value.length !== 6}
                    >
                      {t("verify")}
                    </form.SubscribeButton>
                  </>
                )}
              </form.AppField>
            </form.Form>
          </form.AppForm>

          <Button
            variant="ghost"
            size="xl"
            onClick={() => void requestNewCode()}
            className="w-full"
            disabled={isPending && !isRequestingNewCode}
            isPending={isRequestingNewCode}
          >
            {t("requestNewCode")}
          </Button>
          <Button
            variant="ghost"
            size="xl"
            onClick={onUseDifferentEmail}
            className="w-full"
            disabled={isPending}
          >
            {t("tryDifferentEmail")}
          </Button>
        </div>

        <LoginErrorAlert message={rootError} />
      </div>
    </div>
  );
};
