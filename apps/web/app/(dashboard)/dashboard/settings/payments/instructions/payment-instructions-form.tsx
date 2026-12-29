"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import type { PaymentInstructions } from "@louez/types";
import { toastManager } from "@louez/ui";
import {
  PAYMENT_INSTRUCTIONS_MAX,
  paymentInstructionsTextSchema,
  paymentLinkSchema,
} from "@louez/validations";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";

interface PaymentInstructionsFormProps {
  instructions: PaymentInstructions | null;
}

/**
 * How customers pay the store outside online payment: a text and a link of its own, shown
 * on their booking and in their e-mails while something is left to pay.
 */
export const PaymentInstructionsForm = ({ instructions }: PaymentInstructionsFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.settings.payments.instructions");
  const tSettings = useTranslations("dashboard.settings");
  const tErrors = useTranslations("errors");
  const update = useMutation(orpc.dashboard.settings.updatePaymentInstructions.mutationOptions());
  const [rootError, setRootError] = useState<string | null>(null);

  const form = useAppForm({
    defaultValues: { text: instructions?.text ?? "", link: instructions?.link ?? "" },
    validators: {
      onSubmit: z.object({
        text: paymentInstructionsTextSchema,
        link: z
          .string()
          .refine(
            (value) => value.trim() === "" || paymentLinkSchema.safeParse(value).success,
            t("linkInvalid"),
          ),
      }),
    },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await update.mutateAsync({
          text: value.text.trim() || null,
          link: value.link.trim() || null,
        });
      } catch (error) {
        const key = apiErrorKey(error);
        setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
        return;
      }
      toastManager.add({ title: tSettings("settingsSaved"), type: "success" });
      form.reset();
      router.refresh();
    },
  });
  const { isDirty, changeCount } = useUnsavedChanges(form);

  return (
    <form.AppForm>
      <form.Form>
        <SettingsSection>
          <div className="space-y-xl">
            <RootError error={rootError} />
            <form.AppField name="text">
              {(field) => (
                <field.Textarea
                  label={t("text")}
                  description={t("textDescription")}
                  placeholder={t("textPlaceholder")}
                  rows={4}
                  maxLength={PAYMENT_INSTRUCTIONS_MAX}
                />
              )}
            </form.AppField>
            <form.AppField name="link">
              {(field) => (
                <field.Input
                  label={t("link")}
                  description={t("linkDescription")}
                  placeholder="https://paypal.me/…"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                />
              )}
            </form.AppField>
          </div>
        </SettingsSection>
        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={update.isPending}
          onReset={() => form.reset()}
          reserveSpace={false}
        />
      </form.Form>
    </form.AppForm>
  );
};
