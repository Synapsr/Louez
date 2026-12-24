"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileSignature,
  MessagesSquare,
  NotebookPen,
  Pencil,
  Phone,
  Printer,
  ReceiptText,
  Shield,
} from "lucide-react";

import type { SignedDocumentView } from "@louez/api/contracts/signing";
import { Badge, Button, Collapsible, CollapsiblePanel } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

import { AdvisorConversationSheet } from "@/components/dashboard/advisor-conversation-sheet";
import { ReservationPartnerCard } from "@/components/dashboard/partners/reservation-partner-card";
import { SigningLinkDialog } from "@/components/dashboard/signing-link-dialog";
import { orpc } from "@/lib/orpc/react";

import { InvoiceDocumentRow, type ReservationInvoiceDocument } from "./invoice-documents-card";
import { useReservationPage } from "./reservation-page-context";
import { IconAction, ReadingSection } from "./reservation-reading-sections";
import { IN_CARD_BUTTON, SplitAction, type SplitActionChoice } from "./split-action";

interface InspectionSummary {
  id: string;
  status: "draft" | "completed" | "signed";
  hasDamage: boolean;
  /** The photos taken, shown beside its state (prod's inspection card). */
  photoCount?: number;
}

/**
 * One document of the reservation: its icon, what it is, where it stands, one
 * action. Where the list has room, where it stands follows its name on the same
 * line ("Contract · Not signed") and the icon centres on it; narrower, it goes
 * beneath and the icon stays on the name. Every row is a button's height, with
 * an action or without.
 */
const DocRow = ({
  icon,
  label,
  detail,
  action,
  children,
}: {
  icon: ReactNode;
  label: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) => (
  <li className="edge-t-s border-border py-m first:edge-t-none first:pt-zero">
    <div className="flex min-h-8 items-center gap-m">
      <span
        aria-hidden
        className="mt-[2px] flex size-4 shrink-0 self-start text-muted-foreground @min-[30rem]/docs:mt-zero @min-[30rem]/docs:self-center [&_svg]:size-4"
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col @min-[30rem]/docs:block">
        <span className="text-body-m">{label}</span>
        {detail ? (
          <span className="text-body-s text-pretty text-muted-foreground @min-[30rem]/docs:before:content-['_·_']">
            {detail}
          </span>
        ) : null}
      </span>
      {action ? <span className="shrink-0">{action}</span> : null}
    </div>
    {children}
  </li>
);

const rowButton = (dataAttr: string) => ({
  variant: "outline" as const,
  size: "sm" as const,
  className: IN_CARD_BUTTON,
  "data-attr": `reservation-detail.${dataAttr}`,
});

/**
 * The reservation's papers, one row each: the contract, the invoices and
 * credit notes (unfolded one per document), the inspections, the preparation
 * sheet, the team's note, and when they exist the insurance contract, the
 * advisor's conversation and the partner it is credited to.
 */
export const ReservationDocumentsSection = ({
  invoices,
  canGenerateInvoice,
  /** Generate lives once: on a completed booking the counter's transition offers it. */
  generateInCounter,
  isGeneratingInvoice,
  onGenerateInvoice,
  departureInspection,
  returnInspection,
  inspectable,
  inspectionMode = "optional",
  onDownloadContract,
  onOpenPreparationSheet,
  onEditNotes,
  storeId,
}: {
  invoices: ReservationInvoiceDocument[];
  canGenerateInvoice: boolean;
  generateInCounter: boolean;
  isGeneratingInvoice: boolean;
  onGenerateInvoice: () => void;
  departureInspection: InspectionSummary | null;
  returnInspection: InspectionSummary | null;
  /** Inspections are on and the reservation has lines that can be inspected. */
  inspectable: boolean;
  /** The store's setting: required or recommended reads beside the row's name. */
  inspectionMode?: "optional" | "recommended" | "required";
  onDownloadContract: () => void;
  onOpenPreparationSheet: () => void;
  onEditNotes: () => void;
  storeId?: string;
}) => {
  const t = useTranslations("dashboard.reservations");
  const tInspection = useTranslations("dashboard.settings.inspection");
  const tPages = useTranslations("dashboard.aiAssistant.pages");
  const { reservation, readOnly, canWrite, format, shortcuts, figures } = useReservationPage();
  const router = useRouter();
  const [invoicesOpen, setInvoicesOpen] = useState(false);
  const [conversationOpen, setConversationOpen] = useState(false);
  // A finished inspection's report, handed to the customer to sign; the dialog
  // keeps its report while it closes.
  const [reportSigning, setReportSigning] = useState<{
    open: boolean;
    documentType: "departure_inspection" | "return_inspection";
  }>({ open: false, documentType: "departure_inspection" });
  const status: string = reservation.status;
  const writes = canWrite && !readOnly;
  const id: string = reservation.id;

  // Landing demos read no session: no conversation to look for.
  const { data: conversation } = useQuery({
    ...orpc.dashboard.aiAdvisor.getByReservation.queryOptions({ input: { reservationId: id } }),
    enabled: !readOnly,
  });

  const signedAt = reservation.signedAt ? new Date(reservation.signedAt) : null;
  const contractOutdated = reservation.contract.status === "outdated";
  // The contract's signed versions, each as it was signed; the one the main
  // button downloads is not repeated.
  const signedDocuments: SignedDocumentView[] = reservation.signedDocuments;
  const contractVersions: SplitActionChoice[] = signedDocuments
    .filter(
      (document) =>
        document.documentType === "contract" &&
        !(
          reservation.contract.status === "signed" &&
          document.version === reservation.contract.signedDocumentVersion
        ),
    )
    .map((document) => ({
      id: `contract-version-${document.version}`,
      label: t("contract.signedVersion", {
        version: document.version,
        date: format.dateTime(new Date(document.signedAt)),
      }),
      onSelect: () =>
        window.open(`/api/reservations/${id}/signed-documents/${document.id}`, "_blank"),
    }));
  // Signed before Louez kept signed PDFs: the download is not the copy signed.
  const withSignedCopy = (signed: string) =>
    reservation.contract.signedVersionMissing
      ? t("counter.documents.signedVersionMissing", { signed })
      : signed;
  const signatureMethod =
    typeof reservation.signatureMethod === "string" &&
    t.has(`contract.methods.${reservation.signatureMethod}`)
      ? t(`contract.methods.${reservation.signatureMethod}`)
      : null;

  const inspectionWords = (kind: "departure" | "return") => {
    const inspection = kind === "departure" ? departureInspection : returnInspection;
    if (inspection) {
      const state =
        inspection.status === "draft"
          ? t("counter.documents.inspectionStarted")
          : inspection.hasDamage
            ? t("counter.documents.inspectionDamage")
            : t("counter.documents.inspectionDone");
      return inspection.photoCount
        ? `${state}, ${t("counter.documents.inspectionPhotos", { count: inspection.photoCount })}`
        : state;
    }
    if (kind === "return" && status !== "ongoing" && status !== "completed")
      return t("counter.documents.inspectionNotDue");
    return t("counter.documents.inspectionNotDone");
  };
  const inspectionToStart =
    status === "confirmed" && !departureInspection
      ? "departure"
      : status === "ongoing" && !returnInspection
        ? "return"
        : null;
  const inspectionHref = (path: string) => `/dashboard/reservations/${id}/inspection/${path}`;
  // Shown while an inspection can still happen, or once one exists: never "not done"
  // on a booking that is over or called off.
  const showsInspection =
    inspectable &&
    (Boolean(departureInspection || returnInspection) ||
      status === "confirmed" ||
      status === "ongoing");
  const latestVersionOf = (type: SignedDocumentView["documentType"]) =>
    Math.max(
      0,
      ...signedDocuments
        .filter((document) => document.documentType === type)
        .map((document) => document.version),
    );
  // A finished inspection's PDF report, under the row's chevron.
  const reportChoices: SplitActionChoice[] = (
    [
      ["departure", departureInspection, tInspection("wizard.departureInspection")],
      ["return", returnInspection, tInspection("wizard.returnInspection")],
    ] as const
  ).flatMap(([kind, inspection, name]) => [
    ...(inspection && inspection.status !== "draft"
      ? [
          {
            id: `inspection-report-${kind}`,
            label: t("counter.documents.inspectionReport", { inspection: name }),
            onSelect: () => window.open(`/api/inspections/${inspection.id}/report`, "_blank"),
          },
        ]
      : []),
    // Its earlier signed versions, each as it was signed; the current one is the report.
    ...signedDocuments
      .filter(
        (document) =>
          document.documentType === `${kind}_inspection` &&
          !(
            inspection?.status === "signed" &&
            document.version === latestVersionOf(`${kind}_inspection`)
          ),
      )
      .map((document) => ({
        id: `inspection-version-${kind}-${document.version}`,
        label: t("counter.documents.signedReport", {
          inspection: name,
          version: document.version,
          date: format.dateTime(new Date(document.signedAt)),
        }),
        onSelect: () =>
          window.open(`/api/reservations/${id}/signed-documents/${document.id}`, "_blank"),
      })),
    ...(inspection?.status === "completed" && writes
      ? [
          {
            id: `inspection-sign-${kind}`,
            label: t("counter.documents.signReport", { inspection: name }),
            onSelect: () => setReportSigning({ open: true, documentType: `${kind}_inspection` }),
          },
        ]
      : []),
  ]);

  const startsInspection = inspectionToStart !== null && writes;
  // The row's main action: a draft to resume (when the member may write), the
  // comparison once both are finished, else the one inspection there is (prod).
  const isRecorded = (inspection: InspectionSummary | null) =>
    Boolean(inspection && inspection.status !== "draft");
  const draftKind =
    writes && returnInspection?.status === "draft"
      ? ("return" as const)
      : writes && departureInspection?.status === "draft"
        ? ("departure" as const)
        : null;
  const inspectionMain =
    draftKind ??
    (isRecorded(departureInspection) && isRecorded(returnInspection)
      ? ("compare" as const)
      : returnInspection
        ? ("return" as const)
        : ("departure" as const));
  const inspectionMainIsDraft = draftKind !== null;
  const inspectionMainLabel = inspectionMainIsDraft
    ? t("counter.action.resume")
    : inspectionMain === "compare"
      ? t("counter.documents.compare")
      : t("counter.action.view");
  // Each inspection there is, to open on its own, when it is not the main action.
  const viewChoices: SplitActionChoice[] = (
    [
      ["departure", departureInspection, tInspection("wizard.departureInspection")],
      ["return", returnInspection, tInspection("wizard.returnInspection")],
    ] as const
  ).flatMap(([kind, inspection, name]) =>
    inspection && !(inspectionMain === kind && !startsInspection)
      ? [
          {
            id: `inspection-view-${kind}`,
            label: name,
            onSelect: () => router.push(inspectionHref(kind)),
          },
        ]
      : [],
  );

  const tulipContractId =
    typeof reservation.tulipContractId === "string" && reservation.tulipContractId.trim()
      ? reservation.tulipContractId.trim()
      : null;

  const internalNotes: string = reservation.internalNotes?.trim() ?? "";

  return (
    <ReadingSection id="documents" title={t("counter.documents.title")}>
      <ul className="@container/docs flex flex-col">
        <DocRow
          icon={<FileSignature />}
          label={t("contract.title")}
          detail={
            contractOutdated
              ? t("contract.outdatedBadge")
              : signedAt
                ? withSignedCopy(
                    signatureMethod
                      ? t("counter.documents.signedWith", {
                          date: format.dateTime(signedAt),
                          method: signatureMethod,
                        })
                      : t("counter.documents.signed", { date: format.dateTime(signedAt) }),
                  )
                : t("contract.unsignedBadge")
          }
          action={
            contractVersions.length > 0 ? (
              <SplitAction
                dataAttr="documents-download-contract"
                variant="outline"
                size="sm"
                onMain={onDownloadContract}
                more={contractVersions}
                moreLabel={t("counter.primary.moreFor", { action: t("contract.download") })}
              >
                {t("contract.download")}
              </SplitAction>
            ) : (
              <Button
                {...rowButton("documents-download-contract")}
                aria-label={t("actions.downloadContract")}
                onClick={onDownloadContract}
              >
                {t("contract.download")}
                <Kbd className="pointer-coarse:hidden">{shortcuts.contract}</Kbd>
              </Button>
            )
          }
        />

        <DocRow
          icon={<ReceiptText />}
          label={t("counter.documents.invoices", { count: invoices.length })}
          detail={
            invoices.length > 0
              ? invoices
                  .map(
                    (invoice) =>
                      `${invoice.number} · ${format.money(Number(invoice.totalInclTax))}`,
                  )
                  .join(" — ")
              : canGenerateInvoice
                ? t("counter.documents.paidNothingInvoiced", {
                    amount: format.money(figures.rentalPaid),
                  })
                : t("invoiceDocuments.empty")
          }
          action={
            // Generate and the existing documents side by side: generating never hides them.
            (canGenerateInvoice && !generateInCounter) || invoices.length > 0 ? (
              <span className="flex flex-wrap justify-end gap-s">
                {canGenerateInvoice && !generateInCounter ? (
                  <Button
                    {...rowButton("invoice-generate")}
                    disabled={!writes}
                    isPending={isGeneratingInvoice}
                    onClick={onGenerateInvoice}
                  >
                    {t("counter.action.generate")}
                  </Button>
                ) : null}
                {invoices.length > 0 ? (
                  <Button
                    {...rowButton("invoices-toggle")}
                    aria-expanded={invoicesOpen}
                    onClick={() => setInvoicesOpen((open) => !open)}
                  >
                    {t("counter.documents.open")}
                    <ChevronRight
                      data-slot="icon"
                      className={cn("transition-transform", invoicesOpen && "rotate-90")}
                    />
                  </Button>
                ) : null}
              </span>
            ) : null
          }
        >
          {invoices.length > 0 ? (
            <Collapsible open={invoicesOpen} onOpenChange={setInvoicesOpen}>
              <CollapsiblePanel>
                <ul className="mt-m ms-[calc(1rem+var(--space-m))] flex flex-col">
                  {invoices.map((invoice) => (
                    <InvoiceDocumentRow
                      key={invoice.id}
                      reservationId={id}
                      invoice={invoice}
                      readOnly={readOnly}
                      canRecheck={writes}
                    />
                  ))}
                </ul>
              </CollapsiblePanel>
            </Collapsible>
          ) : null}
        </DocRow>

        {showsInspection ? (
          <DocRow
            icon={<ClipboardCheck />}
            label={
              inspectionMode === "optional" ? (
                t("counter.documents.inspection")
              ) : (
                <span className="inline-flex flex-wrap items-center gap-s">
                  {t("counter.documents.inspection")}
                  <Badge variant="tertiary" size="xs">
                    {inspectionMode === "required"
                      ? tInspection("modeRequired")
                      : tInspection("modeRecommended")}
                  </Badge>
                </span>
              )
            }
            detail={t("counter.documents.inspectionDetail", {
              departure: inspectionWords("departure"),
              return: inspectionWords("return"),
            })}
            action={
              startsInspection && inspectionToStart ? (
                // Start the one due; the inspection already recorded (the departure,
                // during the rental) and its report stay under the chevron.
                <SplitAction
                  dataAttr="inspection-start"
                  variant="outline"
                  size="sm"
                  onMain={() => router.push(inspectionHref(inspectionToStart))}
                  more={readOnly ? [] : [...viewChoices, ...reportChoices]}
                  moreLabel={t("counter.primary.moreFor", { action: t("counter.action.start") })}
                >
                  {t("counter.action.start")}
                </SplitAction>
              ) : departureInspection || returnInspection ? (
                // Resume a draft, compare (both finished) or view; the others and the
                // reports under the chevron.
                <SplitAction
                  dataAttr={
                    inspectionMain === "compare"
                      ? "inspection-compare"
                      : inspectionMainIsDraft
                        ? "inspection-resume"
                        : "inspection-view"
                  }
                  variant="outline"
                  size="sm"
                  onMain={() => router.push(inspectionHref(inspectionMain))}
                  more={readOnly ? [] : [...viewChoices, ...reportChoices]}
                  moreLabel={t("counter.primary.moreFor", { action: inspectionMainLabel })}
                >
                  {inspectionMainLabel}
                </SplitAction>
              ) : null
            }
          />
        ) : null}

        <DocRow
          icon={<Printer />}
          label={t("preparationSheet.title")}
          detail={t("counter.documents.preparationSheetDetail")}
          action={
            <Button
              {...rowButton("documents-print-preparation-sheet")}
              disabled={readOnly}
              onClick={onOpenPreparationSheet}
              render={
                readOnly ? undefined : (
                  <a
                    href={`/dashboard/reservations/${id}/preparation-sheet`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                )
              }
            >
              {t("preparationSheet.print")}
            </Button>
          }
        />

        <DocRow
          icon={<NotebookPen />}
          label={t("notes.title")}
          detail={
            internalNotes ? (
              <span className="whitespace-pre-wrap">{internalNotes}</span>
            ) : (
              t("notes.description")
            )
          }
          action={
            <IconAction
              label={t("counter.documents.editNotes")}
              dataAttr="notes-edit"
              disabled={!writes}
              onClick={onEditNotes}
            >
              <Pencil />
            </IconAction>
          }
        />

        {tulipContractId ? (
          <DocRow
            icon={<Shield />}
            label={t("tulipContractCardTitle")}
            detail={<span className="font-data break-all">{tulipContractId}</span>}
            action={
              <Button
                {...rowButton("tulip-contract")}
                render={
                  <a
                    href={`https://app.mycolibri.io/fr/contrat/${encodeURIComponent(tulipContractId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
              >
                {t("counter.action.view")}
                <ExternalLink data-slot="icon" />
              </Button>
            }
          />
        ) : null}

        {conversation ? (
          <DocRow
            icon={conversation.channel === "phone" ? <Phone /> : <MessagesSquare />}
            label={
              conversation.channel === "phone" ? tPages("voice.title") : tPages("advisor.title")
            }
            detail={conversation.validatedAt ? t("advisor.validated") : undefined}
            action={
              <Button
                {...rowButton("advisor-conversation")}
                onClick={() => setConversationOpen(true)}
              >
                {t("counter.action.read")}
              </Button>
            }
          >
            <AdvisorConversationSheet
              conversationId={conversationOpen ? conversation.id : null}
              onOpenChange={setConversationOpen}
              showReservationLink={false}
            />
          </DocRow>
        ) : null}
      </ul>
      {writes ? (
        <SigningLinkDialog
          open={reportSigning.open}
          onOpenChange={(open) => setReportSigning((current) => ({ ...current, open }))}
          reservationId={id}
          documentType={reportSigning.documentType}
          onSigned={() => router.refresh()}
        />
      ) : null}
      {/* Credited to a partner: only for a store that has some. */}
      {!readOnly && storeId ? (
        <div
          className={cn(
            "mt-l empty:hidden",
            // The card it carries, laid flat on the section.
            "*:data-[slot=card]:bg-transparent! *:data-[slot=card]:shadow-none! *:data-[slot=card]:corner-zero! *:data-[slot=card]:[--card-padding:0px]",
          )}
        >
          <ReservationPartnerCard storeId={storeId} reservationId={id} />
        </div>
      ) : null}
    </ReadingSection>
  );
};
