"use client";

import { useMutation } from "@tanstack/react-query";
import { AlertCircleIcon, ArrowRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { Alert, AlertDescription, Button } from "@louez/ui";

import { useAppForm } from "@/hooks/form/form";
import type { LoginErrorCode } from "@/lib/customer-auth/util.account-redirect";

import { requestLoginCode, type SendCodeError } from "../actions";

interface LoginEmailStepProps {
  storeSlug: string;
  requestCode?: typeof requestLoginCode;
  errorCode: LoginErrorCode | null;
  defaultEmail?: string;
  onCodeSent: (email: string) => void;
}

/** One field, one button. Errors from the action show inline, not in a toast. */
export const LoginEmailStep = ({
  storeSlug,
  errorCode,
  defaultEmail = "",
  onCodeSent,
  requestCode = requestLoginCode,
}: LoginEmailStepProps) => {
  const t = useTranslations("storefront.account");
  const tErrors = useTranslations("errors");
  const tValidation = useTranslations("validation");
  // Built here so zod's English default ("Invalid email address") never reaches the page.
  const emailFormSchema = z.object({ email: z.email(tValidation("email")) });

  const sendCode = useMutation({
    mutationFn: async (email: string) => {
      const result = await requestCode({ storeSlug, email });
      if (!result.ok) throw new SendCodeFailure(result.error);
      return email;
    },
    onSuccess: onCodeSent,
  });

  const form = useAppForm({
    defaultValues: { email: defaultEmail },
    validators: { onSubmit: emailFormSchema },
    onSubmit: async ({ value }) => {
      await sendCode.mutateAsync(value.email).catch(() => undefined);
    },
  });

  const inlineError = sendCode.error
    ? sendCode.error instanceof SendCodeFailure
      ? tErrors(sendCode.error.code)
      : tErrors("generic")
    : errorCode
      ? t(`loginErrors.${errorCode}`)
      : null;

  return (
    <form.AppForm>
      <form.Form data-demo-target="portal-email" className="flex flex-col gap-xl">
        {inlineError ? (
          <Alert variant="error">
            <AlertCircleIcon />
            <AlertDescription>{inlineError}</AlertDescription>
          </Alert>
        ) : null}

        <form.AppField name="email">
          {(field) => (
            <field.Input
              label={t("emailAddress")}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
              className="h-12 items-center text-body-l [&_input]:h-full [&_input]:leading-normal"
            />
          )}
        </form.AppField>

        <Button
          data-demo-target="portal-send-code"
          type="submit"
          size="xl"
          className="h-12 w-full"
          isPending={sendCode.isPending}
          pendingContent={t("sending")}
        >
          {t("sendCode")}
          <ArrowRightIcon data-slot="icon" />
        </Button>
      </form.Form>
    </form.AppForm>
  );
};

class SendCodeFailure extends Error {
  code: SendCodeError;

  constructor(code: SendCodeError) {
    super(code);
    this.code = code;
  }
}
