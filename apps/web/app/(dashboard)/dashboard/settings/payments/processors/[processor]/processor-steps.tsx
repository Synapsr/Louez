"use client";

import { useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Button, toastManager } from "@louez/ui";
import {
  StepList,
  StepListItem,
  StepListItemContent,
  StepListItemDescription,
  StepListItemTitle,
} from "@louez/ui/components/step-marker";
import { ExternalLinkIcon } from "@louez/ui/icons";

import { RootError } from "@/components/form/root-error";
import { CopyButton } from "@/components/ui/copy-button";
import { useAppForm } from "@/hooks/form/form";
import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import type { ProcessorUse, StoreProcessor } from "../../util.payment-processors";

interface ProcessorStepsProps {
  processor: StoreProcessor;
  use: ProcessorUse;
  storeUrl: string;
  disabled: boolean;
  /** The key is saved: the page around decides what comes next. */
  onDone: () => void;
}

/**
 * What the store does in order: open an account there if it has none, declare its shop to the processor when it must (Mollie makes
 * no key before), create the key on the processor's own page, opened where it is made and
 * prefilled when the processor allows it, then paste it here.
 */
export const ProcessorSteps = ({
  processor: { key, name, connection },
  use,
  storeUrl,
  disabled,
  onDone,
}: ProcessorStepsProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const tErrors = useTranslations("errors");
  const [rootError, setRootError] = useState<string | null>(null);
  const manifest = PROCESSOR_MANIFESTS[key];
  const connect = useMutation(paymentProcessorsMutations.connect());

  const form = useAppForm({
    defaultValues: {
      credentials: Object.fromEntries(manifest.credentials.map((field) => [field.name, ""])),
    },
    validators: {
      onSubmit: z.object({
        credentials: z.object(
          Object.fromEntries(
            manifest.credentials.map((field) => [
              field.name,
              z.string().trim().regex(field.pattern, t("setup.fieldInvalid", { name })),
            ]),
          ),
        ),
      }),
    },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        const { status } = await connect.mutateAsync({
          processor: key,
          credentials: value.credentials,
          use,
        });
        toastManager.add({
          title:
            status === "ready" && use === "deposits"
              ? t("deposits.ready", { name })
              : t(`toasts.${status}`, { name }),
          type: status === "ready" ? "success" : "warning",
        });
        onDone();
      } catch (error) {
        setRootError(apiErrorText(error, tErrors));
      }
    },
  });

  const steps = [
    ...(connection
      ? []
      : [
          {
            title: t("setup.account", { name }),
            description: t("setup.accountDescription"),
            content: (
              <Button
                variant="outline"
                render={<a href={manifest.signUpUrl} target="_blank" rel="noopener noreferrer" />}
              >
                <ExternalLinkIcon data-slot="icon" />
                {t("setup.createAccount", { name })}
              </Button>
            ),
          },
        ]),
    ...(manifest.checksWebsite
      ? [
          {
            title: t("setup.website", { name }),
            description: t("setup.websiteDescription", { name }),
            content: (
              <div className="bg-muted flex max-w-md items-center justify-between gap-m corner-m py-xs pr-xs pl-m">
                <span className="min-w-0 truncate text-body-m">{storeUrl}</span>
                <CopyButton value={storeUrl} />
              </div>
            ),
          },
        ]
      : []),
    {
      title: t("setup.createKey", { name }),
      description:
        key === "stripe" ? t("setup.prefilled") : t("setup.findKey", { path: manifest.keyPath }),
      content: (
        <Button
          variant="outline"
          render={<a href={manifest.keyUrl("Louez")} target="_blank" rel="noopener noreferrer" />}
        >
          <ExternalLinkIcon data-slot="icon" />
          {t("setup.openKeyPage", { name })}
        </Button>
      ),
    },
    {
      title: t("setup.pasteKey"),
      description: t("setup.safe"),
      content: (
        <div className="max-w-md space-y-l">
          <RootError error={rootError} />
          {manifest.credentials.map((field) => (
            <form.AppField key={field.name} name={`credentials.${field.name}`}>
              {(formField) => (
                <formField.Input
                  label={field.label}
                  placeholder={field.placeholder}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={disabled}
                  // A key opens the store's account: session replay never sees it.
                  data-openreplay-obscured
                />
              )}
            </form.AppField>
          ))}
          <form.SubscribeButton disabled={disabled}>
            {connection ? t("replaceKey") : t("connectName", { name })}
          </form.SubscribeButton>
        </div>
      ),
    },
  ];

  return (
    <form.AppForm>
      <form.Form formName="connect-payment-processor">
        <StepList className="gap-xl">
          {steps.map(({ title, description, content }, index) => (
            <StepListItem key={title} state="upcoming" step={index + 1}>
              <StepListItemContent className="space-y-m">
                <div className="space-y-xxs">
                  <StepListItemTitle>{title}</StepListItemTitle>
                  <StepListItemDescription className="max-w-prose">
                    {description}
                  </StepListItemDescription>
                </div>
                {content}
              </StepListItemContent>
            </StepListItem>
          ))}
        </StepList>
      </form.Form>
    </form.AppForm>
  );
};
