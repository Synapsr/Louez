"use client";

import { useState } from "react";

import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, PackageCheck } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { testReservationQueries } from "@/lib/queries/test-reservations.queries";

import { openTestStorefront } from "./util.open-test-storefront";

interface FirstProductDialogProps {
  open: boolean;
  /** Closed, or the test tab opened: the caller moves on (the product list). */
  onClose: () => void;
  /** A test reservation already runs: the caller opens its page instead. */
  onExistingTest: (reservationId: string) => void;
}

/**
 * The store's first live product: the same words and offer as main's
 * first-product toast (use-first-product-toast), in the dashboard's dialog
 * composition. "Faire une réservation test" opens the storefront in test
 * mode in a new tab, or the test reservation still running.
 */
export const FirstProductDialog = ({ open, onClose, onExistingTest }: FirstProductDialogProps) => {
  const t = useTranslations("dashboard.testReservation");
  const tForm = useTranslations("dashboard.products.form");
  const tCommon = useTranslations("common");
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);

  const handleStart = async () => {
    setIsPending(true);
    try {
      const result = await openTestStorefront();
      if ("existing" in result) {
        onExistingTest(result.existing);
        return;
      }
      onClose();
    } catch {
      toastManager.add({ title: t("startError"), type: "error" });
    } finally {
      setIsPending(false);
      void queryClient.invalidateQueries({ queryKey: testReservationQueries.key() });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onClose();
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <DialogHeader sky="green">
          <DialogIcon tone="success">
            <PackageCheck />
          </DialogIcon>
          <DialogTitle>{tForm("productCreated")}</DialogTitle>
          <DialogDescription>{t("toast.description")}</DialogDescription>
        </DialogHeader>
        <DialogFooter variant="stacked">
          <Button variant="ghost" size="lg" onClick={onClose} disabled={isPending}>
            {tCommon("close")}
          </Button>
          <Button
            size="xl"
            isPending={isPending}
            onClick={handleStart}
            className="gap-2 active:scale-[0.96]"
          >
            {t("start")}
            <ExternalLink className="size-4" />
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
