"use client";

import { useState } from "react";

import { CircleX } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Textarea,
} from "@louez/ui";

const REFUSAL_REASON_MAX_LENGTH = 500;

type PurchaseInvoiceRefuseDialogProps = {
  invoiceNumber: string;
  isPending: boolean;
  onConfirm: (reason: string) => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
};

/**
 * Refusing posts `fr:210` with an optional reason that travels to the supplier
 * through the PDP network — hence a real dialog rather than a bare confirm.
 */
export const PurchaseInvoiceRefuseDialog = ({
  invoiceNumber,
  isPending,
  onConfirm,
  onOpenChange,
  open,
}: PurchaseInvoiceRefuseDialogProps) => {
  const t = useTranslations("dashboard.purchaseInvoices.refuse");
  const tCommon = useTranslations("common");
  const [reason, setReason] = useState("");

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) setReason("");
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogIcon tone="destructive">
            <CircleX />
          </DialogIcon>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description", { number: invoiceNumber })}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="space-y-m">
            <Label htmlFor="purchase-invoice-refusal-reason">
              {t("reasonLabel")}{" "}
              <span className="text-muted-foreground font-regular">({tCommon("optional")})</span>
            </Label>
            <Textarea
              id="purchase-invoice-refusal-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={REFUSAL_REASON_MAX_LENGTH}
              placeholder={t("reasonPlaceholder")}
              rows={3}
            />
            <p className="text-muted-foreground text-body-m">{t("reasonHelp")}</p>
          </div>
        </DialogPanel>

        <DialogFooter variant="stacked">
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="xl"
            onClick={() => onConfirm(reason.trim())}
            disabled={isPending}
            isPending={isPending}
          >
            {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
