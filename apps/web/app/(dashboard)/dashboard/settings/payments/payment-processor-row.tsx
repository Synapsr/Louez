"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toastManager,
} from "@louez/ui";
import { ExternalLinkIcon, KeyIcon, UnlinkIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsRow } from "@/components/dashboard/settings-section";
import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import { DisconnectProcessorDialog } from "./disconnect-processor-dialog";
import type { OfferedProcessor } from "./util.payment-processors";

interface PaymentProcessorRowProps {
  processor: OfferedProcessor;
  currency: string;
  /** It opens the store's payments now. */
  inUse: boolean;
  canConnect: boolean;
  onConnect: () => void;
}

/** One processor: what it is, or the store's account there and what can be done with it. */
export const PaymentProcessorRow = ({
  processor,
  currency,
  inUse,
  canConnect,
  onConnect,
}: PaymentProcessorRowProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);
  const { key, name, connection, chargesCurrency } = processor;

  const choose = useMutation({
    ...paymentProcessorsMutations.choose(),
    onSuccess: () => {
      toastManager.add({ title: t("toasts.chosen", { name }), type: "success" });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  const label = (
    <span className="flex flex-wrap items-center gap-m">
      <span
        aria-hidden="true"
        className="bg-muted flex size-8 shrink-0 items-center justify-center corner-m text-body-s font-heavy"
      >
        {name.charAt(0)}
      </span>
      {name}
      {inUse && <Badge variant="progress">{t("inUse")}</Badge>}
      {connection?.mode === "test" && <Badge variant="expired">{t("testMode")}</Badge>}
    </span>
  );

  if (!connection) {
    return (
      <SettingsRow
        label={label}
        description={t(`about.${key}`)}
        control={
          <Button
            variant="outline"
            className="w-full"
            disabled={!canConnect}
            aria-label={t("connectName", { name })}
            onClick={onConnect}
          >
            {t("connect")}
          </Button>
        }
      />
    );
  }

  const warning = connection.refused
    ? t("refused", { name })
    : !chargesCurrency
      ? t("currency", { name, currency })
      : connection.mode === "test" && inUse
        ? t("testModeWarning")
        : null;

  return (
    <>
      <SettingsRow
        label={label}
        description={
          <span data-openreplay-obscured>
            {connection.accountName
              ? t("accountNamed", { account: connection.accountName, key: connection.keyHint })
              : t("account", { key: connection.keyHint })}
          </span>
        }
        control={
          <div className="flex items-center gap-m @md/section:justify-end">
            {!inUse && (
              <Button
                variant="outline"
                disabled={!chargesCurrency}
                isPending={choose.isPending}
                onClick={() => choose.mutate({ processor: key })}
              >
                {t("use")}
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="icon" aria-label={tCommon("actions")} />}
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  render={
                    <a
                      href={PROCESSOR_MANIFESTS[key].paymentsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  }
                >
                  <ExternalLinkIcon />
                  {t("openPayments", { name })}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={onConnect}>
                  <KeyIcon />
                  {t("replaceKey")}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={() => setIsDisconnectOpen(true)}>
                  <UnlinkIcon />
                  {t("disconnect")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      >
        {warning && (
          <Alert variant="warning">
            <WarningIcon />
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        )}
      </SettingsRow>
      <DisconnectProcessorDialog
        processor={processor}
        open={isDisconnectOpen}
        onOpenChange={setIsDisconnectOpen}
      />
    </>
  );
};
