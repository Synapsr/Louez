"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Download, FileText, RefreshCw } from "lucide-react";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { generateInvoiceForReservation, recheckInvoiceTransmission } from "@/lib/invoicing/actions";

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

interface InvoiceDocumentsCardProps {
  readOnly?: boolean;
  reservationId: string;
  invoices: ReservationInvoiceDocument[];
  canGenerate: boolean;
}

export const InvoiceDocumentsCard = ({
  reservationId,
  invoices,
  canGenerate,
  readOnly = false,
}: InvoiceDocumentsCardProps) => {
  const t = useTranslations("dashboard.reservations.invoiceDocuments");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<"success" | "error" | null>(null);
  const [recheckingId, setRecheckingId] = useState<string | null>(null);

  const handleGenerate = () => {
    setFeedback(null);
    startTransition(async () => {
      const result = await generateInvoiceForReservation(reservationId);
      if (result.status === "error") {
        setFeedback("error");
        return;
      }
      setFeedback("success");
      router.refresh();
    });
  };

  const handleRecheck = (invoiceId: string) => {
    setFeedback(null);
    setRecheckingId(invoiceId);
    startTransition(async () => {
      try {
        const result = await recheckInvoiceTransmission(invoiceId);
        if (result.status === "error") setFeedback("error");
        else router.refresh();
      } finally {
        setRecheckingId(null);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-l">
          <CardTitle className="flex items-center gap-m text-body-l">
            <FileText className="h-4 w-4" />
            {t("title")}
          </CardTitle>
          {canGenerate && (
            <Button disabled={readOnly} size="sm" onClick={handleGenerate} isPending={isPending}>
              {t("generate")}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-l">
        {feedback && (
          <p
            className={
              feedback === "success"
                ? "text-reservation-confirmed-text text-body-m"
                : "text-destructive text-body-m"
            }
          >
            {t(feedback === "success" ? "generationSuccess" : "generationError")}
          </p>
        )}

        {invoices.length === 0 ? (
          <p className="text-body-m text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="space-y-l">
            {invoices.map((invoice) => (
              <div key={invoice.id} className="group space-y-m corner-l bg-muted p-l">
                <div className="flex items-start justify-between gap-l">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{invoice.number}</p>
                    <p className="text-body-s text-muted-foreground">
                      {t(`types.${invoice.type}`)}
                      {" • "}
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                        timeZone: "UTC",
                      }).format(new Date(`${invoice.issueDate}T12:00:00Z`))}
                    </p>
                  </div>
                  <p className="shrink-0 font-medium">
                    {formatCurrency(Number(invoice.totalInclTax), invoice.currency)}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-m">
                  <div className="flex items-center gap-xs">
                    <Badge variant={TRANSMISSION_BADGE_VARIANTS[invoice.transmissionStatus]}>
                      {t(`transmission.${invoice.transmissionStatus}`)}
                    </Badge>
                    {invoice.transmissionStatus !== "not_applicable" && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={t("recheck")}
                        title={t("recheck")}
                        disabled={readOnly || recheckingId !== null}
                        onClick={() => handleRecheck(invoice.id)}
                        className={cn(
                          "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
                          recheckingId === invoice.id && "opacity-100",
                        )}
                      >
                        <RefreshCw
                          data-slot="icon"
                          className={cn(recheckingId === invoice.id && "animate-spin")}
                        />
                      </Button>
                    )}
                  </div>
                  <Button
                    disabled={readOnly}
                    size="sm"
                    variant="outline"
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
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
