"use client";

import { useEffect, useState } from "react";

import { render } from "@react-email/render";
import { useTranslations } from "next-intl";

import { Skeleton } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { createInertEmailDocument } from "@/lib/document-previews/util.inert-email-document";
import type { ManualEmailRenderContext } from "@/lib/email/manual-reservation-email-core";
import {
  composeCustomerNoticePreview,
  type CustomerNoticePreview,
} from "@/lib/email/util.customer-notice-preview";

export interface CustomerEmailPreviewRendererProps {
  context: ManualEmailRenderContext;
  preview: CustomerNoticePreview;
  frameClassName?: string;
}

/**
 * The notice rendered in the browser: its subject, then the e-mail in an inert
 * frame. Its own chunk, loaded once a preview opens.
 */
export default function CustomerEmailPreviewRenderer({
  context,
  preview,
  frameClassName,
}: CustomerEmailPreviewRendererProps) {
  const t = useTranslations("dashboard.reservations.emailModal");
  const [rendered, setRendered] = useState<{ subject: string; html: string } | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let current = true;
    let composed: ReturnType<typeof composeCustomerNoticePreview>;
    try {
      composed = composeCustomerNoticePreview(context, preview);
    } catch {
      setHasError(true);
      return;
    }
    render(composed.element)
      .then((html) => {
        if (!current) return;
        setHasError(false);
        setRendered({ subject: composed.subject, html });
      })
      .catch(() => {
        if (current) setHasError(true);
      });
    return () => {
      current = false;
    };
  }, [context, preview]);

  if (hasError) {
    return (
      <div
        className={cn(
          "flex items-center justify-center corner-m edge-s border-dashed p-xxl text-center",
          frameClassName,
        )}
      >
        <FieldError className="text-body-s">{t("previewError")}</FieldError>
      </div>
    );
  }

  if (!rendered) {
    return (
      <>
        <Skeleton className="h-12 w-full corner-m" />
        <Skeleton className={cn("w-full corner-m", frameClassName)} />
      </>
    );
  }

  return (
    <>
      <div className="corner-m edge-s bg-muted px-l py-m">
        <p className="text-body-s text-muted-foreground">{t("previewSubject")}</p>
        <p className="truncate text-body-m font-medium">{rendered.subject}</p>
      </div>
      {/* Sandboxed and inert: the e-mail is untrusted markup here, its links go nowhere. */}
      <iframe
        className={cn("w-full corner-m edge-s bg-white", frameClassName)}
        sandbox=""
        srcDoc={createInertEmailDocument(rendered.html)}
        title={t("previewTitle")}
      />
    </>
  );
}
