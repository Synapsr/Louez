"use client";

import Link from "next/link";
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

import { Button, Collapsible, CollapsiblePanel } from "@louez/ui";
import { Kbd } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

import { AdvisorConversationSheet } from "@/components/dashboard/advisor-conversation-sheet";
import { ReservationPartnerCard } from "@/components/dashboard/partners/reservation-partner-card";
import { orpc } from "@/lib/orpc/react";

import {
  InvoiceDocumentRow,
  type ReservationInvoiceDocument,
} from "./invoice-documents-card";
import { useReservationPage } from "./reservation-page-context";
import { IconAction, ReadingSection } from "./reservation-reading-sections";
import { IN_CARD_BUTTON, SplitAction, type SplitActionChoice } from "./split-action";

interface InspectionSummary {
  id: string;
  status: "draft" | "completed" | "signed";
  hasDamage: boolean;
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
  const status: string = reservation.status;
  const writes = canWrite && !readOnly;
  const id: string = reservation.id;

  // Landing demos read no session: no conversation to look for.
  const { data: conversation } = useQuery({
    ...orpc.dashboard.aiAdvisor.getByReservation.queryOptions({ input: { reservationId: id } }),
    enabled: !readOnly,
  });

  const signedAt = reservation.signedAt ? new Date(reservation.signedAt) : null;
  const signatureMethod =
    typeof reservation.signatureMethod === "string" &&
    t.has(`contract.methods.${reservation.signatureMethod}`)
      ? t(`contract.methods.${reservation.signatureMethod}`)
      : null;

  const inspectionWords = (kind: "departure" | "return") => {
    const inspection = kind === "departure" ? departureInspection : returnInspection;
    if (inspection) {
      return inspection.status === "draft"
        ? t("counter.documents.inspectionStarted")
        : inspection.hasDamage
          ? t("counter.documents.inspectionDamage")
          : t("counter.documents.inspectionDone");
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
  // A finished inspection's PDF report, under the row's chevron.
  const reportChoices: SplitActionChoice[] = (
    [
      ["departure", departureInspection, tInspection("wizard.departureInspection")],
      ["return", returnInspection, tInspection("wizard.returnInspection")],
    ] as const
  ).flatMap(([kind, inspection, name]) =>
    inspection && inspection.status !== "draft"
      ? [
          {
            id: `inspection-report-${kind}`,
            label: t("counter.documents.inspectionReport", { inspection: name }),
            onSelect: () => window.open(`/api/inspections/${inspection.id}/report`, "_blank"),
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
            signedAt
              ? signatureMethod
                ? t("counter.documents.signedWith", {
                    date: format.dateTime(signedAt),
                    method: signatureMethod,
                  })
                : t("counter.documents.signed", { date: format.dateTime(signedAt) })
              : t("contract.unsignedBadge")
          }
          action={
            <Button
              {...rowButton("documents-download-contract")}
              aria-label={t("actions.downloadContract")}
              onClick={onDownloadContract}
            >
              {t("contract.download")}
              <Kbd className="pointer-coarse:hidden">{shortcuts.contract}</Kbd>
            </Button>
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
            canGenerateInvoice && !generateInCounter ? (
              <Button
                {...rowButton("invoice-generate")}
                disabled={!writes}
                isPending={isGeneratingInvoice}
                onClick={onGenerateInvoice}
              >
                {t("counter.action.generate")}
              </Button>
            ) : invoices.length > 0 ? (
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
            label={t("counter.documents.inspection")}
            detail={t("counter.documents.inspectionDetail", {
              departure: inspectionWords("departure"),
              return: inspectionWords("return"),
            })}
            action={
              inspectionToStart && writes ? (
                <Button
                  {...rowButton("inspection-start")}
                  render={<Link href={inspectionHref(inspectionToStart)} />}
                >
                  {t("counter.action.start")}
                </Button>
              ) : departureInspection || returnInspection ? (
                // Compare (both done) or view; the reports under the chevron.
                <SplitAction
                  dataAttr={
                    departureInspection && returnInspection
                      ? "inspection-compare"
                      : "inspection-view"
                  }
                  variant="outline"
                  size="sm"
                  onMain={() =>
                    router.push(
                      inspectionHref(
                        departureInspection && returnInspection
                          ? "compare"
                          : returnInspection
                            ? "return"
                            : "departure",
                      ),
                    )
                  }
                  more={readOnly ? [] : reportChoices}
                  moreLabel={t("counter.primary.moreFor", {
                    action:
                      departureInspection && returnInspection
                        ? t("counter.documents.compare")
                        : t("counter.action.view"),
                  })}
                >
                  {departureInspection && returnInspection
                    ? t("counter.documents.compare")
                    : t("counter.action.view")}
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
              <Button {...rowButton("advisor-conversation")} onClick={() => setConversationOpen(true)}>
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
