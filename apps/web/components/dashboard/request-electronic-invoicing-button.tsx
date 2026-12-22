"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button, toastManager } from "@louez/ui";
import { CheckIcon } from "@louez/ui/icons";

import { apiErrorText } from "@/lib/orpc/errors";
import { integrationsMutations } from "@/lib/queries/integrations.queries";

/**
 * Asks the Louez team to open electronic invoicing for the store, the way an
 * integration is asked for: an email to the support and a line in the team's
 * Discord. Once sent, the button says so and stays off.
 */
export const RequestElectronicInvoicingButton = () => {
  const t = useTranslations("dashboard.electronicInvoicingUnavailable");
  const tErrors = useTranslations("errors");
  const [sent, setSent] = useState(false);
  const { mutate, isPending } = useMutation(integrationsMutations.request());

  const request = () =>
    mutate(
      { tool: "Facturation électronique" },
      {
        onSuccess: () => {
          setSent(true);
          toastManager.add({ title: t("requested"), type: "success" });
        },
        onError: (error) =>
          toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
      },
    );

  return (
    <Button disabled={sent} isPending={isPending} onClick={request} touch>
      {sent && <CheckIcon />}
      {sent ? t("requested") : t("requestAccess")}
    </Button>
  );
};
