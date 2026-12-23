"use client";

import { useTranslations } from "next-intl";

import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "@louez/ui";

import { ConnectProcessorForm } from "./connect-processor-form";
import type { OfferedProcessor } from "./util.payment-processors";

interface ConnectProcessorDialogProps {
  /** Null while closed. */
  processor: OfferedProcessor | null;
  storeUrl: string;
  billed: boolean;
  onClose: () => void;
}

/** Connects a processor with the store's own key, or replaces that key. */
export const ConnectProcessorDialog = ({
  processor,
  storeUrl,
  billed,
  onClose,
}: ConnectProcessorDialogProps) => {
  const t = useTranslations("dashboard.settings.payments.processors.dialog");

  return (
    <Dialog open={processor !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogPopup className="sm:max-w-lg">
        {processor && (
          <>
            <DialogHeader>
              <DialogTitle>
                {t(processor.connection ? "replaceTitle" : "title", { name: processor.name })}
              </DialogTitle>
              <DialogDescription>{t("description", { name: processor.name })}</DialogDescription>
            </DialogHeader>
            {/* Mounted with each opening: a key typed and given up is not kept. */}
            <ConnectProcessorForm
              processor={processor}
              storeUrl={storeUrl}
              billed={billed}
              onDone={onClose}
            />
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
};
