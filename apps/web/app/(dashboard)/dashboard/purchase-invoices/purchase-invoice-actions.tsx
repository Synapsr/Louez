"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { Download, MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  toastManager,
} from "@louez/ui";

import { apiErrorText } from "@/lib/orpc/errors";
import { purchaseInvoicesMutations } from "@/lib/queries/purchase-invoices.queries";

import { PurchaseInvoiceAcceptDialog } from "./purchase-invoice-accept-dialog";
import { PurchaseInvoiceRefuseDialog } from "./purchase-invoice-refuse-dialog";
import {
  getReceivedInvoiceActionAvailability,
  type ReceivedInvoiceAction,
} from "./util.purchase-invoices";

type PurchaseInvoiceActionsProps = {
  invoiceNumber: string;
  ourAction: ReceivedInvoiceAction;
  receivedInvoiceId: string;
};

/** Download plus the three lifecycle statements available on one inbox row. */
export const PurchaseInvoiceActions = ({
  invoiceNumber,
  ourAction,
  receivedInvoiceId,
}: PurchaseInvoiceActionsProps) => {
  const t = useTranslations("dashboard.purchaseInvoices.actions");
  const tErrors = useTranslations("errors");
  const tOurActions = useTranslations("dashboard.purchaseInvoices.ourActions");
  const router = useRouter();
  const acknowledge = useMutation(purchaseInvoicesMutations.acknowledge());
  const accept = useMutation(purchaseInvoicesMutations.accept());
  const refuse = useMutation(purchaseInvoicesMutations.refuse());
  const [isRefreshing, startRefresh] = useTransition();
  const isPending = acknowledge.isPending || accept.isPending || refuse.isPending || isRefreshing;
  const [openDialog, setOpenDialog] = useState<"accept" | "refuse" | null>(null);

  const availability = getReceivedInvoiceActionAvailability(ourAction);
  // A greyed entry says why: the answer already sent (« Réception confirmée »,
  // « Acceptée », « Refusée ») is what closed it.
  const closedBy =
    ourAction === "none" ? null : (
      <span className="text-muted-foreground ms-auto ps-xl text-body-s">
        {tOurActions(ourAction)}
      </span>
    );

  const answered = (successKey: "acceptSuccess" | "acknowledgeSuccess" | "refuseSuccess") => ({
    onSuccess: () => {
      setOpenDialog(null);
      toastManager.add({ title: t(successKey), type: "success" });
      startRefresh(() => router.refresh());
    },
    onError: (error: unknown) =>
      toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  return (
    <div className="flex items-center justify-end gap-xs">
      {/* A quiet icon like the ⋯ beside it: one outlined button per row made
          the column the loudest thing on the page. */}
      <Button
        size="icon-sm"
        variant="ghost"
        render={
          <a
            href={`/api/purchase-invoices/${receivedInvoiceId}`}
            aria-label={t("downloadNamed", { number: invoiceNumber })}
            title={t("download")}
          />
        }
      >
        <Download data-slot="icon" />
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isPending}
              aria-label={t("menuLabel", { number: invoiceNumber })}
            />
          }
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!availability.canAcknowledge || isPending}
            onClick={() =>
              acknowledge.mutate({ receivedInvoiceId }, answered("acknowledgeSuccess"))
            }
          >
            {t("acknowledge")}
            {!availability.canAcknowledge && closedBy}
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!availability.canAccept || isPending}
            onClick={() => setOpenDialog("accept")}
          >
            {t("accept")}
            {!availability.canAccept && closedBy}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={!availability.canRefuse || isPending}
            onClick={() => setOpenDialog("refuse")}
          >
            {t("refuse")}
            {!availability.canRefuse && closedBy}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <PurchaseInvoiceAcceptDialog
        invoiceNumber={invoiceNumber}
        isPending={isPending}
        onConfirm={() => accept.mutate({ receivedInvoiceId }, answered("acceptSuccess"))}
        onOpenChange={(open) => setOpenDialog(open ? "accept" : null)}
        open={openDialog === "accept"}
      />
      <PurchaseInvoiceRefuseDialog
        invoiceNumber={invoiceNumber}
        isPending={isPending}
        onConfirm={(reason) =>
          refuse.mutate(
            { receivedInvoiceId, reason: reason || undefined },
            answered("refuseSuccess"),
          )
        }
        onOpenChange={(open) => setOpenDialog(open ? "refuse" : null)}
        open={openDialog === "refuse"}
      />
    </div>
  );
};
