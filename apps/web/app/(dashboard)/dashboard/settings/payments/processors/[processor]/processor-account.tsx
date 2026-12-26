"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Badge, Button, toastManager } from "@louez/ui";
import { ExternalLinkIcon, KeyIcon, UnlinkIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import { ProcessorWarning } from "../../processor-warning";
import type { ProcessorUse, StoreProcessor } from "../../util.payment-processors";
import { DisconnectProcessorDialog } from "./disconnect-processor-dialog";

interface ProcessorAccountProps {
  processor: StoreProcessor;
  connection: NonNullable<StoreProcessor["connection"]>;
  use: ProcessorUse;
  /** It takes what it is connected for now. */
  inUse: boolean;
  currency: string;
  onReplaceKey: () => void;
}

/** The store's account at a processor, and what it can do with it. */
export const ProcessorAccount = ({
  processor,
  connection,
  use,
  inUse,
  currency,
  onReplaceKey,
}: ProcessorAccountProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);
  const { key, name, chargesCurrency } = processor;
  const forDeposits = use === "deposits";

  const choose = useMutation({
    ...paymentProcessorsMutations.choose(),
    onSuccess: () => {
      toastManager.add({ title: t("toasts.chosen", { name }), type: "success" });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  const chooseForDeposits = useMutation({
    ...paymentProcessorsMutations.chooseForDeposits(),
    onSuccess: () => {
      toastManager.add({ title: t("deposits.chosen"), type: "success" });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  return (
    <SettingsSection>
      <SettingsRow
        layout="stack"
        label={
          <span className="flex flex-wrap items-center gap-m" data-openreplay-obscured>
            {connection.accountName ?? t("account", { key: connection.keyHint })}
            <Badge variant={inUse ? "progress" : "secondary"}>
              {!inUse ? t("connected") : forDeposits ? t("deposits.inUse") : t("inUse")}
            </Badge>
            {connection.mode === "test" && <Badge variant="expired">{t("testMode")}</Badge>}
          </span>
        }
        description={
          connection.accountName && (
            <span data-openreplay-obscured>{t("account", { key: connection.keyHint })}</span>
          )
        }
        control={
          <div className="flex flex-wrap items-center gap-m">
            {!inUse && (
              <Button
                disabled={!chargesCurrency}
                isPending={choose.isPending || chooseForDeposits.isPending}
                onClick={() =>
                  (forDeposits ? chooseForDeposits : choose).mutate({ processor: key })
                }
              >
                {t(forDeposits ? "deposits.use" : "use")}
              </Button>
            )}
            <Button
              variant="outline"
              render={
                <a
                  href={PROCESSOR_MANIFESTS[key].paymentsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              <ExternalLinkIcon data-slot="icon" />
              {t(PROCESSOR_MANIFESTS[key].depositOnly ? "deposits.open" : "openPayments", { name })}
            </Button>
            <Button variant="outline" onClick={onReplaceKey}>
              <KeyIcon data-slot="icon" />
              {t("replaceKey")}
            </Button>
            <Button variant="ghost" onClick={() => setIsDisconnectOpen(true)}>
              <UnlinkIcon data-slot="icon" />
              {t("disconnect")}
            </Button>
          </div>
        }
      >
        <ProcessorWarning processor={processor} currency={currency} use={use} inUse={inUse} />
      </SettingsRow>
      <DisconnectProcessorDialog
        processor={processor}
        use={use}
        open={isDisconnectOpen}
        onOpenChange={setIsDisconnectOpen}
      />
    </SettingsSection>
  );
};
