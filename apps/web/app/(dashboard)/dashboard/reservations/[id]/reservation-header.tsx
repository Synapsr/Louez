"use client";

import { useContext, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Mail,
  FileText,
  MoreHorizontal,
  Printer,
  Copy,
  ExternalLink,
  Check,
  Pencil,
  Loader2,
} from "lucide-react";
import { isReservationEditable } from "@louez/api/services/reservation-editable";
import { toastManager } from "@louez/ui";
import { useRouter } from "next/navigation";

import { Button } from "@louez/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@louez/ui";

import { ReservationIdentity, type ReservationIdentityProps } from "./reservation-identity";
import { ContractDownloadContext } from "@/lib/document-previews/contract-download-context";
import { SendEmailModal } from "./send-email-modal";
import { generateAccessUrl } from "@/app/(dashboard)/dashboard/reservations/actions";
import { ReservationBackButton } from "./reservation-back-button";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
  captureReservationActionSucceeded,
} from "@/lib/product-analytics/reservation-analytics-client";

type ReservationStatus =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "quote"
  | "declined";

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
}

interface ReservationHeaderProps {
  reservationId: string;
  reservationNumber: string;
  /** "phone" when the voice agent took the reservation. */
  reservationSource?: string | null;
  status: ReservationStatus;
  createdAt: Date;
  startDate: Date;
  endDate: Date;
  customer: Customer;
  storeSlug: string;
  // Payment data
  rentalAmount: number;
  rentalPaid: number;
  depositAmount: number;
  depositCollected: number;
  depositReturned: number;
  /** `getDepositStillToReturn`: the deposit held, less the damages declared. */
  depositStillToReturn?: number;
  totalAmount: number;
  contractSignature?: ReservationIdentityProps["contractSignature"];
  // Optional
  sentEmails?: string[];
  currency?: string;
  readOnly?: boolean;
  onBack?: () => void;
  onDownloadContract?: () => void;
  /** Opens the caller's own email window, which a read-only file cannot send from. */
  onPreviewEmail?: () => void;
}

export function ReservationHeader({
  reservationId,
  reservationNumber,
  reservationSource,
  status,
  createdAt: _createdAt,
  startDate: _startDate,
  endDate: _endDate,
  customer,
  storeSlug: _storeSlug,
  rentalAmount,
  rentalPaid,
  depositAmount,
  depositCollected,
  depositReturned,
  depositStillToReturn,
  totalAmount: _totalAmount,
  contractSignature,
  sentEmails = [],
  currency = "EUR",
  readOnly = false,
  onBack,
  onDownloadContract,
  onPreviewEmail,
}: ReservationHeaderProps) {
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const inheritedDownloadContract = useContext(ContractDownloadContext);
  const downloadContract = onDownloadContract ?? inheritedDownloadContract;

  const router = useRouter();

  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);

  const isFullyPaid =
    rentalPaid >= rentalAmount && (depositAmount === 0 || depositCollected >= depositAmount);
  const canEdit = isReservationEditable(status);

  const handleGenerateAccessUrl = async (
    action:
      | typeof reservationAnalyticsActions.copyAccessLink
      | typeof reservationAnalyticsActions.viewAsCustomer,
  ) => {
    setIsGeneratingLink(true);
    try {
      const result = await generateAccessUrl(reservationId);
      if ("error" in result) {
        captureReservationActionFailed({
          reservationId,
          reservationStatus: status,
          action,
          properties: { error_code: "access_url_failed" },
        });
        toastManager.add({ title: t("accessLink.sendError"), type: "error" });
        return null;
      }
      return result.url;
    } catch {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action,
        properties: { error_code: "access_url_failed" },
      });
      toastManager.add({ title: t("accessLink.sendError"), type: "error" });
      return null;
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const handleViewAsCustomer = async () => {
    const action = reservationAnalyticsActions.viewAsCustomer;
    captureReservationActionStarted({ reservationId, reservationStatus: status, action });
    const url = await handleGenerateAccessUrl(action);
    if (!url) return;

    const openedWindow = window.open(url, "_blank");
    if (openedWindow) {
      captureReservationActionSucceeded({ reservationId, reservationStatus: status, action });
    } else {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action,
        properties: { error_code: "popup_blocked" },
      });
    }
  };

  const handleCopyLink = async () => {
    const action = reservationAnalyticsActions.copyAccessLink;
    captureReservationActionStarted({ reservationId, reservationStatus: status, action });
    const url = await handleGenerateAccessUrl(action);
    if (!url) return;

    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      toastManager.add({ title: t("linkCopied"), type: "success" });
      setTimeout(() => setCopiedLink(false), 2000);
      captureReservationActionSucceeded({ reservationId, reservationStatus: status, action });
    } catch {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action,
        properties: { error_code: "clipboard_failed" },
      });
      // The payment request's own wording for the same failure.
      toastManager.add({ title: t("requestPaymentModal.copyFailed"), type: "error" });
    }
  };

  const handleDownloadContract = () => {
    if (downloadContract) {
      downloadContract();
      return;
    }
    if (readOnly) return;
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.downloadContract,
    });
    window.open(`/api/reservations/${reservationId}/contract`, "_blank");
  };

  const handleEdit = () => {
    captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action: reservationAnalyticsActions.editReservation,
    });
    router.push(`/dashboard/reservations/${reservationId}/edit`);
  };

  const handlePrint = () => {
    const action = reservationAnalyticsActions.printReservation;
    captureReservationActionStarted({ reservationId, reservationStatus: status, action });
    window.print();
    captureReservationActionSucceeded({ reservationId, reservationStatus: status, action });
  };

  return (
    <>
      <div className="flex flex-col gap-4">
        {/* Top row: Back button + Title + Badges. The buttons drop to their
            own line, at the end, when the row has no room for them (a tablet
            with the sidebar open): they used to run out of the page. */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          {/* Wraps on its narrowest form (the number, the badges stacked),
              not its widest, so the buttons only drop when truly short. */}
          <div className="flex min-w-min flex-1 basis-0 items-start gap-3">
            <ReservationBackButton onBack={onBack} readOnly={readOnly} />

            <ReservationIdentity
              reservationId={reservationId}
              reservationNumber={reservationNumber}
              reservationSource={reservationSource}
              status={status}
              rentalAmount={rentalAmount}
              rentalPaid={rentalPaid}
              depositAmount={depositAmount}
              depositCollected={depositCollected}
              depositReturned={depositReturned}
              depositStillToReturn={depositStillToReturn}
              currency={currency}
              contractSignature={contractSignature}
            />
          </div>

          {/* Action buttons */}
          <div className="ms-auto flex items-center gap-2 shrink-0">
            {/* Email button */}
            <Button
              variant="outline"
              data-demo-target="reservation-preview-email"
              disabled={readOnly && !onPreviewEmail}
              onClick={() => (onPreviewEmail ? onPreviewEmail() : setEmailModalOpen(true))}
              className="hidden sm:flex"
            >
              <Mail className="h-4 w-4 mr-2" />
              {t("actions.sendEmail")}
            </Button>

            {/* Contract download button - always visible */}
            <Button
              data-demo-target="download-contract"
              disabled={readOnly && !downloadContract}
              variant="outline"
              onClick={handleDownloadContract}
              className="hidden sm:flex"
              // The visible "Télécharger" does not say what: the name does (and still starts with it).
              aria-label={t("actions.downloadContract")}
            >
              <FileText className="h-4 w-4 mr-2" />
              {t("contract.download")}
            </Button>

            {/* More actions dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={readOnly}
                render={<Button variant="outline" size="icon" className="h-9 w-9" />}
              >
                <MoreHorizontal className="h-4 w-4" />
                <span className="sr-only">{tCommon("actions")}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {/* Mobile-only items */}
                <DropdownMenuItem onClick={() => setEmailModalOpen(true)} className="sm:hidden">
                  <Mail className="h-4 w-4 mr-2" />
                  {t("actions.sendEmail")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleDownloadContract} className="sm:hidden">
                  <FileText className="h-4 w-4 mr-2" />
                  {t("contract.download")}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="sm:hidden" />

                {/* Edit reservation */}
                {canEdit && (
                  <DropdownMenuItem onClick={handleEdit}>
                    <Pencil className="h-4 w-4 mr-2" />
                    {t("edit.button")}
                  </DropdownMenuItem>
                )}
                {canEdit && <DropdownMenuSeparator />}

                {/* Common items */}
                <DropdownMenuItem onClick={handlePrint}>
                  <Printer className="h-4 w-4 mr-2" />
                  {t("actions.print")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleCopyLink}>
                  {copiedLink ? (
                    <Check className="h-4 w-4 mr-2 text-success" />
                  ) : (
                    <Copy className="h-4 w-4 mr-2" />
                  )}
                  {t("actions.copyLink")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleViewAsCustomer} disabled={isGeneratingLink}>
                  {isGeneratingLink ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <ExternalLink className="h-4 w-4 mr-2" />
                  )}
                  {t("actions.viewAsCustomer")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Email Modal */}
      {!readOnly && (
        <SendEmailModal
          open={emailModalOpen}
          onOpenChange={setEmailModalOpen}
          reservationId={reservationId}
          reservationNumber={reservationNumber}
          customer={customer}
          status={status}
          isFullyPaid={isFullyPaid}
          sentEmails={sentEmails}
        />
      )}
    </>
  );
}
