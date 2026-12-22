"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { RefreshCw } from "lucide-react";

import { Button, toastManager } from "@louez/ui";
import { cn } from "@louez/utils";

import { purchaseInvoicesMutations } from "@/lib/queries/purchase-invoices.queries";

/**
 * Pulls the latest received invoices and statuses from the PDP on demand —
 * the cron does the same every minute, this is for the impatient click.
 */
export const SyncPurchaseInvoicesButton = () => {
  const t = useTranslations("dashboard.purchaseInvoices");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const sync = useMutation(purchaseInvoicesMutations.sync());
  const isPending = sync.isPending || isRefreshing;

  const handleSync = () =>
    sync.mutate(undefined, {
      onSuccess: () => {
        startRefresh(() => router.refresh());
        toastManager.add({ title: t("syncSuccess"), type: "success" });
      },
      onError: () => toastManager.add({ title: tErrors("generic"), type: "error" }),
    });

  return (
    <Button type="button" variant="outline" disabled={isPending} onClick={handleSync}>
      <RefreshCw data-slot="icon" className={cn(isPending && "animate-spin")} />
      {t("sync")}
    </Button>
  );
};
