"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Button, DialogFooter, DialogPanel, toastManager } from "@louez/ui";
import { ExternalLinkIcon } from "@louez/ui/icons";

import { RootError } from "@/components/form/root-error";
import { CopyButton } from "@/components/ui/copy-button";
import { useAppForm } from "@/hooks/form/form";
import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import type { OfferedProcessor } from "./util.payment-processors";

/** The credential fields of every processor, by the name their manifest gives them. */
const FIELD_LABELS = {
  apiKey: "fields.apiKey",
  keyId: "fields.keyId",
  keySecret: "fields.keySecret",
} as const;

const isKnownField = (name: string): name is keyof typeof FIELD_LABELS => name in FIELD_LABELS;

interface ConnectProcessorFormProps {
  processor: OfferedProcessor;
  storeUrl: string;
  billed: boolean;
  onDone: () => void;
}

/**
 * Two steps the store does in order: create the key on the processor's own page, opened
 * where it is made and prefilled when the processor allows it, then paste it here. What
 * the store gives up beside Stripe Connect is said before, not after.
 */
export const ConnectProcessorForm = ({
  processor: { key, name },
  storeUrl,
  billed,
  onDone,
}: ConnectProcessorFormProps) => {
  const t = useTranslations("dashboard.settings.payments.processors.dialog");
  const tToasts = useTranslations("dashboard.settings.payments.processors.toasts");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [rootError, setRootError] = useState<string | null>(null);
  const manifest = PROCESSOR_MANIFESTS[key];
  const connect = useMutation(paymentProcessorsMutations.connect());
  /** A field this processor asks for has its shape; another one stays empty. */
  const credential = (field: keyof typeof FIELD_LABELS) => {
    const pattern = manifest.credentials.find((asked) => asked.name === field)?.pattern;
    return pattern ? z.string().trim().regex(pattern, t("fieldInvalid", { name })) : z.string();
  };

  const form = useAppForm({
    defaultValues: { apiKey: "", keyId: "", keySecret: "" },
    validators: {
      onSubmit: z.object({
        apiKey: credential("apiKey"),
        keyId: credential("keyId"),
        keySecret: credential("keySecret"),
      }),
    },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      setRootError(null);
      const credentials = Object.fromEntries(
        manifest.credentials.flatMap(({ name: field }) =>
          isKnownField(field) ? [[field, value[field].trim()]] : [],
        ),
      );
      try {
        const { status } = await connect.mutateAsync({ processor: key, credentials });
        toastManager.add({
          title: tToasts(status, { name }),
          type: status === "ready" ? "success" : "warning",
        });
        onDone();
        router.refresh();
      } catch (error) {
        setRootError(apiErrorText(error, tErrors));
      }
    },
  });

  const changes = [
    t("changes.refunds", { name }),
    t("changes.deposits"),
    ...(billed ? [t("changes.commission")] : []),
  ];

  return (
    <form.AppForm>
      <form.Form formName="connect-payment-processor" className="contents">
        <DialogPanel className="space-y-xl">
          <RootError error={rootError} />

          <ol className="space-y-xl">
            <li className="space-y-m">
              <p className="text-body-m font-medium">{t("createKey", { name })}</p>
              <p className="text-muted-foreground text-body-m">{t(`help.${key}`)}</p>
              <Button
                variant="outline"
                render={
                  <a href={manifest.keyUrl("Louez")} target="_blank" rel="noopener noreferrer" />
                }
              >
                <ExternalLinkIcon data-slot="icon" />
                {t("openKeyPage", { name })}
              </Button>
            </li>

            {manifest.checksWebsite && (
              <li className="space-y-m">
                <p className="text-body-m font-medium">{t("website", { name })}</p>
                <p className="text-muted-foreground text-body-m">
                  {t("websiteDescription", { name })}
                </p>
                <div className="bg-muted flex items-center justify-between gap-m corner-m py-xs pr-xs pl-m">
                  <span className="min-w-0 truncate text-body-m">{storeUrl}</span>
                  <CopyButton value={storeUrl} />
                </div>
              </li>
            )}

            <li className="space-y-m">
              <p className="text-body-m font-medium">{t("pasteKey")}</p>
              {manifest.credentials.map(({ name: field, placeholder }) =>
                isKnownField(field) ? (
                  <form.AppField key={field} name={field}>
                    {(formField) => (
                      <formField.Input
                        label={t(FIELD_LABELS[field])}
                        placeholder={placeholder}
                        autoComplete="off"
                        spellCheck={false}
                        // A key opens the store's account: session replay never sees it.
                        data-openreplay-obscured
                      />
                    )}
                  </form.AppField>
                ) : null,
              )}
              <p className="text-muted-foreground text-body-s">{t("safe")}</p>
            </li>
          </ol>

          <div className="border-border space-y-s border-t pt-l">
            <p className="text-body-m font-medium">{t("changes.title", { name })}</p>
            <ul className="text-muted-foreground list-disc space-y-xs pl-l text-body-m">
              {changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button type="button" data-dismiss variant="ghost" onClick={onDone}>
            {tCommon("cancel")}
          </Button>
          <form.SubscribeButton>{t("submit")}</form.SubscribeButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
};
