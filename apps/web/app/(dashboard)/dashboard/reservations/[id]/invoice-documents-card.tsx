"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Download, RefreshCw } from "lucide-react";

import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger, toastManager } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { recheckInvoiceTransmission } from "@/lib/invoicing/actions";

import { IN_CARD_BUTTON } from "./split-action";

type TransmissionStatus =
  | "not_applicable"
  | "pending"
  | "sent"
  | "validated"
  | "rejected"
  | "failed";

export interface ReservationInvoiceDocument {
  id: string;
  number: string;
  type: "invoice" | "credit_note";
  issueDate: string;
  totalInclTax: string;
  currency: string;
  transmissionStatus: TransmissionStatus;
}

const TRANSMISSION_BADGE_VARIANTS = {
  not_applicable: "expired",
  pending: "pending",
  sent: "progress",
  validated: "success",
  rejected: "failed",
  failed: "failed",
} satisfies Record<TransmissionStatus, "expired" | "pending" | "progress" | "success" | "failed">;

/**
 * One invoice or credit note of the reservation, in its Documents row: its
 * number, type and date, its amount, where its e-invoicing transmission
 * stands (refreshed on demand), and its PDF.
 */
export const InvoiceDocumentRow = ({
  reservationId,
  invoice,
  readOnly = false,
  canRecheck = true,
}: {
  reservationId: string;
  invoice: ReservationInvoiceDocument;
  /** A landing demo: nothing to download. */
  readOnly?: boolean;
  /** The member may ask the transmission again (`write`). */
  canRecheck?: boolean;
}) => {
  const t = useTranslations("dashboard.reservations.invoiceDocuments");
  const locale = useLocale();
  const router = useRouter();
  const [isRechecking, startRecheck] = useTransition();

  const recheck = () =>
    startRecheck(async () => {
      const result = await recheckInvoiceTransmission(invoice.id);
      if (result.status === "error")
        toastManager.add({ title: t("generationError"), type: "error" });
      else router.refresh();
    });

  return (
    <li className="flex flex-wrap items-center gap-x-m gap-y-xs edge-t-s border-border py-m first:edge-t-none first:pt-zero">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body-m">
          {invoice.number}
          <span className="text-muted-foreground"> · {t(`types.${invoice.type}`)}</span>
        </span>
        <span className="text-body-s text-muted-foreground">
          {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(
            new Date(`${invoice.issueDate}T12:00:00Z`),
          )}
          {" · "}
          <span className="tabular-nums">
            {formatCurrency(Number(invoice.totalInclTax), invoice.currency, locale)}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-xs">
        <Badge variant={TRANSMISSION_BADGE_VARIANTS[invoice.transmissionStatus]}>
          {t(`transmission.${invoice.transmissionStatus}`)}
        </Badge>
        {invoice.transmissionStatus !== "not_applicable" ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t("recheck")}
                  data-attr="reservation-detail.invoice-recheck"
                  disabled={readOnly || !canRecheck || isRechecking}
                  onClick={recheck}
                />
              }
            >
              <RefreshCw className={cn(isRechecking && "animate-spin")} />
            </TooltipTrigger>
            <TooltipContent>{t("recheck")}</TooltipContent>
          </Tooltip>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          className={IN_CARD_BUTTON}
          data-attr="reservation-detail.invoice-download"
          disabled={readOnly}
          render={
            readOnly ? undefined : (
              <a
                href={`/api/reservations/${reservationId}/invoices/${invoice.id}`}
                aria-label={t("downloadNamed", { number: invoice.number })}
              />
            )
          }
        >
          <Download data-slot="icon" />
          {t("download")}
        </Button>
      </span>
    </li>
  );
};
