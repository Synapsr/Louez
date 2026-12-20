"use client";

import { useState } from "react";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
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
  Skeleton,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { EyeIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import type { CustomerNoticePreview } from "@/lib/email/util.customer-notice-preview";
import { orpc } from "@/lib/orpc/react";

// The templates and the react-email renderer: their own chunk, loaded once opened.
const CustomerEmailPreviewRenderer = dynamic(() => import("./customer-email-preview-renderer"), {
  ssr: false,
  loading: () => <Skeleton className="h-24 w-full corner-m" />,
});

interface CustomerEmailPreviewProps {
  reservationId: string;
  customerName: string;
  /** What the action would send, with what it has on screen; null while it has nothing to send. */
  preview: CustomerNoticePreview | null;
  disabled?: boolean;
  className?: string;
}

/**
 * "See the e-mail": what the customer will get once the action is confirmed,
 * rendered with the very composition its send uses and the store's and the
 * customer's data. Nothing is sent.
 */
export function CustomerEmailPreview({
  reservationId,
  customerName,
  preview,
  disabled = false,
  className,
}: CustomerEmailPreviewProps) {
  const t = useTranslations("dashboard.reservations.emailModal");
  const tCommon = useTranslations("common");
  const [open, setOpen] = useState(false);

  const contextQuery = useQuery({
    ...orpc.dashboard.reservations.getEmailRenderContext.queryOptions({
      input: { reservationId },
    }),
    enabled: open,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn("shrink-0", className)}
        disabled={disabled || !preview}
        onClick={() => setOpen(true)}
      >
        <EyeIcon data-slot="icon" />
        {t("preview")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("previewTitle")}</DialogTitle>
            <DialogDescription>{t("previewDescription", { name: customerName })}</DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-l">
            {contextQuery.data && preview ? (
              <CustomerEmailPreviewRenderer
                context={contextQuery.data}
                preview={preview}
                frameClassName="h-[60vh]"
              />
            ) : contextQuery.isError ? (
              <div className="flex h-[60vh] items-center justify-center corner-m edge-s border-dashed p-xxl text-center">
                <FieldError className="text-body-s">{t("previewError")}</FieldError>
              </div>
            ) : (
              <Skeleton className="h-[60vh] w-full corner-m" />
            )}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tCommon("close")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </>
  );
}
