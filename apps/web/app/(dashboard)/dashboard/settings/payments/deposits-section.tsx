"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { type DepositKind, isProcessorKey, PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toastManager,
} from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import { ProcessorWarning } from "./processor-warning";
import { DEPOSITS_HREF, depositProcessors, processorHref } from "./util.payment-processors";

/** The value that stands for no choice: the deposits go where the payments go. */
const AS_PAYMENTS = "as_payments";

interface DepositsSectionProps {
  view: PaymentProcessorsView;
  /** What opens the store's payments now, by name, and how a deposit is left there. */
  payments: { name: string; deposit: DepositKind } | null;
}

/** What takes the store's deposits: the same as its payments, or another service. */
export const DepositsSection = ({ view, payments }: DepositsSectionProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const choose = useMutation({
    ...paymentProcessorsMutations.chooseForDeposits(),
    onSuccess: () => {
      toastManager.add({ title: t("deposits.chosen"), type: "success" });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  const chosen = view.chosenForDeposits;
  const inUse = view.processors.find(({ key }) => key === chosen);
  const taker = chosen ? PROCESSOR_MANIFESTS[chosen] : payments;
  const options: Record<string, string> = {
    [AS_PAYMENTS]: payments
      ? t("deposits.asPayments", { name: payments.name })
      : t("deposits.atPickup"),
    ...Object.fromEntries(
      depositProcessors(view)
        .filter(({ key, connection }) => connection || key === chosen)
        .map(({ key, name }) => [key, name]),
    ),
  };

  return (
    <SettingsSection title={t("deposits.title")}>
      <SettingsRow
        label={t("deposits.label")}
        description={
          taker
            ? t(`setup.changes.deposit.${taker.deposit}`, { name: taker.name })
            : t("deposits.atPickupDescription")
        }
        control={
          <div className="flex flex-wrap items-center gap-m @md/section:justify-end">
            <Select
              value={chosen ?? AS_PAYMENTS}
              disabled={choose.isPending}
              onValueChange={(value) =>
                choose.mutate({ processor: isProcessorKey(value) ? value : null })
              }
            >
              <SelectTrigger aria-label={t("deposits.label")} className="w-full @md/section:w-56">
                <SelectValue>{options[chosen ?? AS_PAYMENTS]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(options).map(([value, label]) => (
                  <SelectItem key={value} value={value} label={label}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              render={<Link href={chosen ? processorHref(chosen, "deposits") : DEPOSITS_HREF} />}
            >
              {t(chosen ? "manage" : "deposits.other")}
            </Button>
          </div>
        }
      >
        {inUse && (
          <ProcessorWarning processor={inUse} currency={view.currency} use="deposits" inUse />
        )}
      </SettingsRow>
    </SettingsSection>
  );
};
