"use client";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Button,
  toastManager,
} from "@louez/ui";
import { UnlinkIcon } from "@louez/ui/icons";

import { apiErrorText } from "@/lib/orpc/errors";
import { paymentProcessorsMutations } from "@/lib/queries/payment-processors.queries";

import type { ProcessorUse, StoreProcessor } from "../../util.payment-processors";

interface DisconnectProcessorDialogProps {
  processor: StoreProcessor;
  use: ProcessorUse;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const DisconnectProcessorDialog = ({
  processor: { key, name },
  use,
  open,
  onOpenChange,
}: DisconnectProcessorDialogProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const disconnect = useMutation({
    ...paymentProcessorsMutations.disconnect(),
    onSuccess: () => {
      toastManager.add({ title: t("toasts.disconnected", { name }), type: "success" });
      router.refresh();
    },
    onError: (error) => toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
  });

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogIcon tone="destructive">
            <UnlinkIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("disconnectTitle", { name })}</AlertDialogTitle>
          <AlertDialogDescription>
            {use === "deposits"
              ? t("deposits.disconnectDescription")
              : t("disconnectDescription", { name })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {tCommon("cancel")}
          </AlertDialogClose>
          <AlertDialogClose
            render={<Button variant="destructive" size="xl" />}
            onClick={() => disconnect.mutate({ processor: key })}
          >
            {t("disconnect")}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
