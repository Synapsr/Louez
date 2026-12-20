"use client";

import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";

import { CopyButton } from "@/components/ui/copy-button";

/**
 * The link a refused deposit hold made for the customer to authorize the deposit again,
 * when no email took it to them (an instance without email, a customer without one, a
 * sending that failed): the store copies it and sends it itself.
 */
export const DepositAuthorizationLinkDialog = ({
  authorizationUrl,
  onClose,
}: {
  authorizationUrl: string | null;
  onClose: () => void;
}) => {
  const t = useTranslations("dashboard.reservations.deposit.authorizationLink");
  const tCommon = useTranslations("common");

  return (
    <Dialog open={authorizationUrl !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex items-center gap-m corner-m edge-s bg-muted p-xs ps-l">
            <code className="min-w-0 flex-1 truncate font-mono text-body-s">
              {authorizationUrl}
            </code>
            <CopyButton
              value={authorizationUrl ?? ""}
              label={tCommon("copy")}
              copiedLabel={t("copied")}
              variant="ghost"
              size="sm"
              className="shrink-0"
            />
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tCommon("close")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
