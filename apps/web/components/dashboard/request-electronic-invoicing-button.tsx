"use client";

import { useState, useTransition } from "react";

import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { CheckIcon } from "@louez/ui/icons";

import { requestIntegration } from "@/app/(dashboard)/dashboard/settings/integrations/request-integration-action";

/**
 * Asks the Louez team to open electronic invoicing for the store, the way an
 * integration is asked for: an email to the support and a line in the team's
 * Discord. Once sent, the button says so and stays off.
 */
export const RequestElectronicInvoicingButton = () => {
  const t = useTranslations("dashboard.electronicInvoicingUnavailable");
  const tErrors = useTranslations("errors");
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  const request = () =>
    startTransition(async () => {
      const result = await requestIntegration({ tool: "Facturation électronique" });
      if ("error" in result && result.error) {
        const key = result.error.replace("errors.", "");
        toastManager.add({
          title: tErrors.has(key) ? tErrors(key) : tErrors("generic"),
          type: "error",
        });
        return;
      }
      setSent(true);
      toastManager.add({ title: t("requested"), type: "success" });
    });

  return (
    <Button disabled={sent} isPending={isPending} onClick={request} touch>
      {sent && <CheckIcon />}
      {sent ? t("requested") : t("requestAccess")}
    </Button>
  );
};
