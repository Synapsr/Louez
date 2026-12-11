"use client";

import { XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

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

interface RejectRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The reason, when one was given: it goes into the e-mail to the customer. */
  onConfirm: (reason: string | undefined) => Promise<void> | void;
  isPending?: boolean;
  readOnly?: boolean;
}

/**
 * "Refuser la demande", with its optional reason: the same dialog, and so the
 * same e-mail, from the reservation's page and from the list.
 */
export const RejectRequestDialog = ({
  open,
  onOpenChange,
  onConfirm,
  isPending = false,
  readOnly = false,
}: RejectRequestDialogProps) => {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const [reason, setReason] = useState("");

  const handleOpenChange = (next: boolean) => {
    if (!next) setReason("");
    onOpenChange(next);
  };

  const handleConfirm = async () => {
    await onConfirm(reason.trim() || undefined);
    setReason("");
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup>
        <DialogHeader>
          <DialogIcon tone="destructive">
            <XCircle />
          </DialogIcon>
          <DialogTitle>{t("rejectDialog.title")}</DialogTitle>
          <DialogDescription>{t("rejectDialog.description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-m">
            <Label htmlFor="rejection-reason">{t("rejectDialog.reasonLabel")}</Label>
            <Textarea
              id="rejection-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("rejectDialog.reasonPlaceholder")}
              rows={3}
            />
            <p className="text-body-s text-muted-foreground">{t("rejectDialog.reasonHint")}</p>
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button
            disabled={readOnly}
            variant="ghost"
            size="lg"
            onClick={() => handleOpenChange(false)}
          >
            {tCommon("cancel")}
          </Button>
          <Button
            disabled={readOnly}
            variant="destructive"
            size="xl"
            onClick={() => void handleConfirm()}
            isPending={isPending}
          >
            {t("rejectRequest")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
