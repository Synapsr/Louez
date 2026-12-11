"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import {
  Building2,
  ExternalLink,
  MapPin,
  PackageMinus,
  Pencil,
  Store,
  Truck,
  Shield,
  User,
} from "lucide-react";

import { isArchivableReservationStatus } from "@louez/api/contracts/reservation-archive";
import type { ReservationItemDetailsView } from "@louez/api/services/customer-fields-online";
import {
  DEFAULT_CONTRACT_SIGNATURE_MODE,
  isRecordedInspection,
  type ContractSignatureMode,
} from "@louez/types";
import { Button } from "@louez/ui";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import {
  cn,
  describeLineAttributes,
  formatCurrency,
  formatNumber,
  isBusinessBilling,
  resolveReservationBilling,
  getRentalRemaining,
  getReservationRentalAmount,
  isPaymentReceipt,
} from "@louez/utils";

import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { reservationsQueries } from "@/lib/queries/reservations.queries";
import { captureReservationViewed } from "@/lib/product-analytics/reservation-analytics-client";

import type { ReservationReturn } from "@louez/api/contracts/reservations";

import { ActivityTimelineV2 } from "./activity-timeline-v2";
import { CancelReturnDialog } from "./cancel-return-dialog";
import { PartialReturnDialog } from "./partial-return-dialog";
import { ReservationLineReturns } from "./reservation-line-returns";
import { canReturnInPart, lineName } from "./util.partial-returns";
import { AdvisorConversationCard } from "./advisor-conversation-card";
import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";
import { DepositReturnFollowUpCard } from "./deposit-return-follow-up-card";
import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { ReservationItemsCard } from "./reservation-items-card";
import { ReservationItemDetailsCard } from "./reservation-item-details-card";
import { ReservationArchivedBanner } from "./reservation-archived-banner";
import { ReservationHeader } from "./reservation-header";
import { ReservationBillingDialog } from "./reservation-billing-dialog";
import { ReservationCustomerNotes, ReservationNotes } from "./reservation-notes";
import { ReservationPartnerCard } from "@/components/dashboard/partners/reservation-partner-card";
import { RESERVATION_ACTION_CARD_ID, SmartReservationActions } from "./smart-reservation-actions";
import { hasInspectableLines } from "./util.inspectable-lines";
import { visibleActivity } from "./util.preparation-activity";
import { UnifiedPaymentSection, type PaymentMethod } from "./unified-payment-section";
import { hasMobileReservationQuickActions } from "./util.mobile-reservation-quick-actions";
import {
  getDamageFees,
  getDepositStillToReturn,
  getDepositTotals,
  getRentalPaid,
  hasLiveDepositAuthorization,
} from "@/lib/reservations/util.payment-status";
import { UnitAssignmentSelector } from "@/components/dashboard/unit-assignment-selector";
import { InspectionStatusCard } from "@/components/dashboard/inspection-status-card";
import { ReservationStoreLegsSummary } from "@/components/dashboard/reservation-store-legs-summary";
import { storeLegLocationFromSnapshot } from "@/components/dashboard/util.reservation-store-legs";
import { InvoiceDocumentsCard, type ReservationInvoiceDocument } from "./invoice-documents-card";
import { getReservationDeliveryDisplayMode } from "./util.reservation-delivery-display";
import {
  paymentActionRequest,
  type PaymentActionKind,
  type PaymentActionOutcome,
  type PaymentActionRequest,
} from "./util.payment-action";

type ReservationStatus =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected";

type DepositStatus =
  | "none"
  | "pending"
  | "card_saved"
  | "authorized"
  | "captured"
  | "released"
  | "failed";

type InspectionMode = "optional" | "recommended" | "required";

type ReservationLike = any;

interface InspectionData {
  id: string;
  type: "departure" | "return";
  status: "draft" | "completed" | "signed";
  hasDamage: boolean;
  itemCount: number;
  photoCount: number;
  createdAt: Date | string;
  signedAt?: Date | string | null;
}

interface InspectionSettingsLike {
  enabled: boolean;
  mode: InspectionMode;
}

interface ReservationDetailClientProps {
  reservationId: string;
  initialReservation: ReservationLike;
  storeSlug: string;
  currency: string;
  storeTimezone?: string;
  smsConfigured: boolean;
  stripeConfigured: boolean;
  inspectionSettings: InspectionSettingsLike;
  contractSignatureMode?: ContractSignatureMode;
  /** The store marks confirmed reservations prepared (`reservationPreparationEnabled`). */
  preparationEnabled?: boolean;
  showStoreLocations: boolean;
  departureInspection: InspectionData | null;
  returnInspection: InspectionData | null;
  defaultPaymentMethod?: PaymentMethod;
  invoices: ReservationInvoiceDocument[];
  canGenerateInvoice: boolean;
  /** "Détails de la location", read with the page. */
  initialItemDetails?: ReservationItemDetailsView[];
  /** The customer's own note (their page's "Notes"), read with the page. */
  customerNote?: string | null;
  /** What the member may do with a payment taken online; nothing when not given. */
  stripeAccess?: ComponentProps<typeof UnifiedPaymentSection>["stripeAccess"];
  readOnly?: boolean;
  /** The member may write: the archive's actions show. */
  canWrite?: boolean;
  /** The dashboard's store: shows the reservation's partner card (Liens partenaires). */
  storeId?: string;
  /** The store's partial return e-mail is on (Settings > Notifications). */
  partialReturnEmailEnabled?: boolean;
  /** Whether a unit coming back damaged may go into maintenance from the partial return. */
  partialReturnMaintenanceAllowed?: boolean;
  onBack?: () => void;
  onPreviewEmail?: () => void;
}

const NO_STRIPE_ACCESS = {
  canRefund: false,
  canOpenStripe: false,
  activeStripeAccountId: null,
  dashboardKindByAccount: {},
  sharedAccountIds: [],
} as const;

function toDate(value: Date | string | null | undefined) {
  if (!value) return null;
  return value instanceof Date ? value : new Date(value);
}

export function ReservationDetailClient({
  reservationId,
  initialReservation,
  storeSlug,
  currency,
  storeTimezone,
  smsConfigured: _smsConfigured,
  stripeConfigured,
  inspectionSettings,
  contractSignatureMode = DEFAULT_CONTRACT_SIGNATURE_MODE,
  preparationEnabled = false,
  showStoreLocations,
  departureInspection,
  returnInspection,
  defaultPaymentMethod,
  invoices,
  canGenerateInvoice,
  initialItemDetails,
  customerNote,
  stripeAccess = NO_STRIPE_ACCESS,
  readOnly = false,
  canWrite = false,
  storeId,
  partialReturnEmailEnabled = false,
  partialReturnMaintenanceAllowed = false,
  onBack,
  onPreviewEmail,
}: ReservationDetailClientProps) {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();
  const hasCapturedReservationView = useRef(false);
  const [isBillingDialogOpen, setIsBillingDialogOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  // A payments-card dialog asked for from elsewhere on the page (the action
  // card, its dialogs, the mobile bar), and who to tell when it closes.
  const [paymentAction, setPaymentAction] = useState<PaymentActionRequest | null>(null);
  const paymentActionClosed = useRef<((outcome: PaymentActionOutcome) => void) | null>(null);

  const requestPaymentAction = (
    kind: PaymentActionKind,
    amount?: number,
    onClosed?: (outcome: PaymentActionOutcome) => void,
  ) => {
    paymentActionClosed.current = onClosed ?? null;
    setPaymentAction(paymentActionRequest(kind, amount));
  };

  const handlePaymentActionClosed = (outcome: PaymentActionOutcome) => {
    const onClosed = paymentActionClosed.current;
    paymentActionClosed.current = null;
    setPaymentAction(null);
    onClosed?.(outcome);
  };
  const [partialReturnOpen, setPartialReturnOpen] = useState(false);
  // The partial return the store is undoing, with its line's name.
  const [returnToCancel, setReturnToCancel] = useState<{
    entry: ReservationReturn;
    productName: string;
  } | null>(null);

  const reservationQuery = useQuery({
    ...reservationsQueries.detail(reservationId),
    enabled: !readOnly,
    initialData: initialReservation,
    placeholderData: (prev) => prev,
  });

  const reservation = readOnly ? initialReservation : reservationQuery.data;

  useEffect(() => {
    if (readOnly || hasCapturedReservationView.current) return;
    hasCapturedReservationView.current = true;

    captureReservationViewed({
      reservationId,
      reservationStatus:
        typeof initialReservation?.status === "string" ? initialReservation.status : null,
      properties: {
        has_deposit: Number.parseFloat(initialReservation?.depositAmount || "0") > 0,
        inspection_enabled: inspectionSettings.enabled,
        inspection_mode: inspectionSettings.mode,
      },
    });
  }, [
    readOnly,
    initialReservation,
    inspectionSettings.enabled,
    inspectionSettings.mode,
    reservationId,
  ]);

  // A reload that failed: the page keeps the last loaded reservation and
  // says it may be out of date, with « Réessayer » (no data at all: the
  // error alone).
  const loadFailed = !readOnly && reservationQuery.isError;
  const retryLoad = () => void reservationQuery.refetch();

  if (!reservation) {
    return loadFailed ? (
      <QueryErrorState onRetry={retryLoad} isRetrying={reservationQuery.isFetching} />
    ) : null;
  }

  const status = (reservation.status || "pending") as ReservationStatus;
  // Who this reservation is billed to: the booking snapshot, or the profile for older rows.
  const billing = resolveReservationBilling(reservation, reservation.customer);

  const startDate = toDate(reservation.startDate) || new Date();
  const endDate = toDate(reservation.endDate) || new Date();
  // Precise duration in days and hours
  const diffMs = endDate.getTime() - startDate.getTime();
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const durationDays = Math.floor(totalHours / 24);
  const durationHours = totalHours % 24;

  // Inspections cover lines of the catalog only: none to ask for without one.
  const inspectable = inspectionSettings.enabled && hasInspectableLines(reservation.items ?? []);

  const rental = getReservationRentalAmount(reservation);
  const deposit = parseFloat(reservation.depositAmount || "0");
  const deliveryDisplayMode = getReservationDeliveryDisplayMode({
    reservation,
    showStoreLocations,
  });

  const rentalPaid = getRentalPaid(reservation.payments || [], currency);

  // The deposit by the shared refund rule, as the payment section reads it.
  const {
    collected: depositCollected,
    returned: depositReturned,
    held: depositHeld,
  } = getDepositTotals(reservation.payments || []);

  const hasOnlinePaymentPending = (reservation.payments || []).some(
    (p: any) =>
      p.method === "stripe" && p.type === "rental" && p.status === "pending" && isPaymentReceipt(p),
  );

  const insuredProductIds = new Set<string>(
    Array.isArray(reservation.insuredProductIds)
      ? reservation.insuredProductIds.filter(
          (productId: unknown): productId is string =>
            typeof productId === "string" && productId.trim().length > 0,
        )
      : [],
  );
  const tulipContractId =
    typeof reservation.tulipContractId === "string" && reservation.tulipContractId.trim().length > 0
      ? reservation.tulipContractId.trim()
      : null;
  const tulipContractUrl = tulipContractId
    ? `https://app.mycolibri.io/fr/contrat/${encodeURIComponent(tulipContractId)}`
    : null;

  const formattedDepartureInspection = departureInspection
    ? {
        ...departureInspection,
        createdAt: toDate(departureInspection.createdAt) || new Date(),
        signedAt: toDate(departureInspection.signedAt),
      }
    : null;

  const formattedReturnInspection = returnInspection
    ? {
        ...returnInspection,
        createdAt: toDate(returnInspection.createdAt) || new Date(),
        signedAt: toDate(returnInspection.signedAt),
      }
    : null;
  const depositAuthorizationExpiresAt = toDate(reservation.depositAuthorizationExpiresAt);
  const hasActiveDepositAuthorization = hasLiveDepositAuthorization(reservation);
  const rentalRemaining = getRentalRemaining(reservation, rentalPaid, currency);
  const items = Array.isArray(reservation.items) ? reservation.items : [];
  const openPartialReturn =
    !readOnly && canReturnInPart(status, items) ? () => setPartialReturnOpen(true) : undefined;
  const showMobileQuickActions = hasMobileReservationQuickActions({
    status,
    rentalRemaining,
    hasOnlinePaymentPending,
    canReturnInPart: openPartialReturn !== undefined,
  });

  // Landing demos (read-only) have no session to read the conversation with.
  const showAdvisorCardFirst = !readOnly && status === "pending";

  const actionCard = (
    <SmartReservationActions
      readOnly={readOnly}
      reservationId={reservation.id}
      status={status}
      startDate={startDate}
      endDate={endDate}
      rentalAmount={rental}
      rentalPaid={rentalPaid}
      depositAmount={deposit}
      depositCollected={depositCollected}
      depositReturned={depositReturned}
      hasOnlinePaymentPending={hasOnlinePaymentPending}
      hasActiveAuthorization={hasActiveDepositAuthorization}
      currency={currency}
      inspectionEnabled={inspectable}
      inspectionMode={inspectionSettings.mode}
      hasDepartureInspection={isRecordedInspection(departureInspection?.status)}
      hasReturnInspection={isRecordedInspection(returnInspection?.status)}
      contractSigned={!!reservation.signedAt}
      contractSignatureMode={contractSignatureMode}
      preparation={
        preparationEnabled
          ? {
              preparedAt: toDate(reservation.preparedAt),
              preparedByName: reservation.preparedBy?.name ?? null,
              token: reservation.preparationToken,
            }
          : null
      }
      customerName={`${reservation.customer.firstName} ${reservation.customer.lastName}`.trim()}
      customerNote={customerNote}
      createdAt={toDate(reservation.createdAt) || new Date()}
      damageFees={getDamageFees(reservation.payments || [])}
      depositHeld={depositHeld}
      depositStillToReturn={getDepositStillToReturn(reservation.payments || [])}
      invoiceCount={invoices.length}
      canGenerateInvoice={canGenerateInvoice}
      onPaymentAction={requestPaymentAction}
      onPartialReturn={openPartialReturn}
    />
  );

  return (
    // A container: the two columns follow the room the page gets, not the
    // window. At 1024 with the sidebar open the right column was ~210px and
    // its buttons (« Envoyer pour signature », « Demander un paiement ») ran
    // out of their cards; under 52rem the columns stack, as on a tablet.
    <div
      className={cn(
        "@container/detail space-y-xl sm:space-y-xxl",
        // Room under the page for the phone's quick-actions bar.
        showMobileQuickActions &&
          "[--quick-actions-clearance:calc(var(--space-xxl)*6)] pb-(--quick-actions-clearance) md:pb-zero",
      )}
    >
      <ReservationHeader
        readOnly={readOnly}
        archiveBlockers={
          !readOnly && canWrite && !reservation.archivedAt && isArchivableReservationStatus(status)
            ? (reservation.archiveBlockers ?? [])
            : undefined
        }
        onBack={onBack}
        onPreviewEmail={onPreviewEmail}
        reservationId={reservation.id}
        reservationNumber={reservation.number}
        reservationSource={reservation.source}
        status={status}
        createdAt={toDate(reservation.createdAt) || new Date()}
        startDate={startDate}
        endDate={endDate}
        customer={{
          id: reservation.customer.id,
          firstName: reservation.customer.firstName,
          lastName: reservation.customer.lastName,
          email: reservation.customer.email,
        }}
        storeSlug={storeSlug}
        rentalAmount={rental}
        rentalPaid={rentalPaid}
        depositAmount={deposit}
        depositCollected={depositCollected}
        depositReturned={depositReturned}
        depositStillToReturn={getDepositStillToReturn(reservation.payments || [])}
        depositAuthorized={hasActiveDepositAuthorization}
        totalAmount={parseFloat(reservation.totalAmount)}
        contractSignature={{
          signedAt: reservation.signedAt,
          signatureMethod: reservation.signatureMethod,
        }}
        currency={currency}
        sentEmails={reservation.sentEmails || []}
      />

      {loadFailed ? (
        <QueryErrorState
          variant="inline"
          onRetry={retryLoad}
          isRetrying={reservationQuery.isFetching}
        />
      ) : null}

      {reservation.archivedAt && (
        <ReservationArchivedBanner
          reservationId={reservation.id}
          archivedAt={reservation.archivedAt}
          storeTimezone={storeTimezone}
          canRestore={canWrite && !readOnly}
        />
      )}

      {/* The action card comes first: right under the header on a phone, at the
          top of the right column on a wide screen (rows: the card, then the
          rest of the column, the left column spanning both). */}
      <div className="grid gap-xl sm:gap-xxl @min-[52rem]/detail:grid-cols-3 @min-[52rem]/detail:grid-rows-[auto_1fr] @min-[52rem]/detail:gap-y-xl">
        <div
          id={RESERVATION_ACTION_CARD_ID}
          className="min-w-0 scroll-mt-4 space-y-xl @min-[52rem]/detail:col-start-3 @min-[52rem]/detail:row-start-1"
        >
          {actionCard}
          {reservation.depositReturn && (
            <DepositReturnFollowUpCard
              followUp={reservation.depositReturn}
              timezone={storeTimezone}
            />
          )}
          {/* A pending request is decided next to what the AI agreed with the
              customer (on a phone: right after the items, see below). */}
          {showAdvisorCardFirst && (
            <AdvisorConversationCard reservationId={reservation.id} className="@max-[52rem]/detail:hidden" />
          )}
        </div>

        <div className="@min-[52rem]/detail:col-span-2 @min-[52rem]/detail:col-start-1 @min-[52rem]/detail:row-span-2 @min-[52rem]/detail:row-start-1 space-y-xl sm:space-y-xxl min-w-0">
          <Card>
            <CardContent className="flex flex-col gap-l sm:flex-row sm:items-start sm:justify-between sm:gap-m">
              <div className="flex items-start gap-l min-w-0 flex-1">
                <div className={cn(
                  "w-10 h-10 flex items-center justify-center shrink-0",
                  "corner-full",
                  "bg-muted",
                )}>
                  {isBusinessBilling(billing) ? (
                    <Building2 className="h-5 w-5 text-foreground" />
                  ) : (
                    <User className="h-5 w-5 text-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-xs">
                  {/* Name(s) */}
                  <div className="flex items-center gap-m flex-wrap min-w-0">
                    {isBusinessBilling(billing) ? (
                      <>
                        <span className="font-medium truncate">{billing.companyName}</span>
                        <span className="text-body-m text-muted-foreground truncate">
                          {reservation.customer.firstName} {reservation.customer.lastName}
                        </span>
                      </>
                    ) : (
                      <span className="font-medium truncate">
                        {reservation.customer.firstName} {reservation.customer.lastName}
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground"
                      title={t("billing.edit")}
                      aria-label={t("billing.edit")}
                      disabled={readOnly}
                      onClick={() => setIsBillingDialogOpen(true)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  {isBusinessBilling(billing) && (billing.companyNumber || billing.vatNumber) && (
                    <p className="text-body-s text-muted-foreground truncate">
                      {[billing.companyNumber, billing.vatNumber].filter(Boolean).join(" · ")}
                    </p>
                  )}

                  {/* Contact (email + phone) */}
                  <div className={cn(
                    "flex items-center gap-x-l gap-y-xs flex-wrap min-w-0",
                    "text-body-m",
                    "text-muted-foreground",
                  )}>
                    {isPlaceholderCustomerEmail(reservation.customer.email) ? (
                      // The voice agent's placeholder address is not the customer's.
                      <span>{t("emailNotProvided")}</span>
                    ) : (
                      <EmailContactPopover
                        disabled={readOnly}
                        email={reservation.customer.email}
                        className="min-w-0 truncate max-sm:min-h-6"
                      />
                    )}
                    {reservation.customer.phone && (
                      <PhoneContactPopover
                        disabled={readOnly}
                        phone={reservation.customer.phone}
                        className="max-sm:min-h-6"
                      />
                    )}
                  </div>

                  {reservation.customer.address && (
                    <p className="text-body-s text-muted-foreground truncate flex items-start gap-xs">
                      <MapPin className="h-3 w-3 mt-xxs shrink-0" />
                      <span className="truncate">
                        {reservation.customer.address}
                        {reservation.customer.city && `, ${reservation.customer.city}`}
                        {reservation.customer.postalCode && ` ${reservation.customer.postalCode}`}
                      </span>
                    </p>
                  )}

                  <CustomerNotePreview note={customerNote} className="mt-m" />
                </div>
              </div>
              <Button
                variant="outline"
                className="h-11 w-full sm:hidden"
                disabled={readOnly}
                render={
                  readOnly ? undefined : (
                    <Link href={`/dashboard/customers/${reservation.customer.id}`} />
                  )
                }
              >
                {t("viewCustomer")}
                <ExternalLink className="ml-s h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                className="shrink-0 hidden sm:inline-flex"
                disabled={readOnly}
                render={
                  readOnly ? undefined : (
                    <Link href={`/dashboard/customers/${reservation.customer.id}`} />
                  )
                }
              >
                {t("viewCustomer")}
                <ExternalLink className="ml-s h-3.5 w-3.5" />
              </Button>
            </CardContent>
          </Card>
          {isBillingDialogOpen && (
            <ReservationBillingDialog
              reservationId={reservation.id}
              billing={billing}
              onClose={() => setIsBillingDialogOpen(false)}
            />
          )}

          <ReservationItemsCard
            reservation={reservation}
            startDate={startDate}
            endDate={endDate}
            storeTimezone={storeTimezone}
            durationDays={durationDays}
            durationHours={durationHours}
            currency={currency}
            rental={rental}
            insuredProductIds={insuredProductIds}
            headerAction={
              openPartialReturn && (
                <Button variant="outline" size="sm" onClick={openPartialReturn}>
                  <PackageMinus data-slot="icon" />
                  {t("partialReturn.action")}
                </Button>
              )
            }
            renderLineReturns={(item) => (
              <ReservationLineReturns
                returns={item.returns ?? []}
                storeTimezone={storeTimezone}
                onCancel={
                  !readOnly && status === "ongoing"
                    ? (entry) => setReturnToCancel({ entry, productName: lineName(item) })
                    : undefined
                }
              />
            )}
            renderUnitAssignment={(item) =>
              !readOnly && item.product?.trackUnits ? (
                <UnitAssignmentSelector
                  reservationId={reservation.id}
                  reservationItemId={item.id}
                  productName={item.productSnapshot?.name || item.product?.name || ""}
                  quantity={item.quantity}
                  trackUnits={item.product.trackUnits}
                  initialAssignedUnitIds={
                    item.assignedUnits?.map((unit) => unit.productUnitId) || []
                  }
                  lineAttributes={describeLineAttributes({
                    selectedAttributes:
                      item.selectedAttributes || item.productSnapshot?.selectedAttributes,
                    combinationKey: item.combinationKey,
                    axes: item.product.bookingAttributeAxes,
                    trackUnits: item.product.trackUnits,
                  })}
                />
              ) : null
            }
          />

          {partialReturnOpen && (
            <PartialReturnDialog
              reservationId={reservation.id}
              endDate={endDate}
              items={items}
              emailEnabled={partialReturnEmailEnabled}
              maintenanceAllowed={partialReturnMaintenanceAllowed}
              customerEmail={reservation.customer?.email ?? null}
              onClose={() => setPartialReturnOpen(false)}
            />
          )}
          {returnToCancel && (
            <CancelReturnDialog
              reservationId={reservation.id}
              entry={returnToCancel.entry}
              productName={returnToCancel.productName}
              endDate={endDate}
              onClose={() => setReturnToCancel(null)}
            />
          )}

          {showAdvisorCardFirst && (
            <AdvisorConversationCard reservationId={reservation.id} className="@min-[52rem]/detail:hidden" />
          )}

          {/* Landing demos render this page without a session to read the details with. */}
          {!readOnly && (
            <ReservationItemDetailsCard
              reservationId={reservation.id}
              initialItems={initialItemDetails}
            />
          )}

          <div data-reservation-history>
            <ActivityTimelineV2
              activities={visibleActivity(reservation.activity, preparationEnabled)}
              payments={reservation.payments}
              refunds={reservation.refunds}
              reservationCreatedAt={reservation.createdAt}
              reservationSource={reservation.source}
              currency={currency}
              initialVisibleCount={3}
            />
          </div>
        </div>

        <div className="space-y-xl min-w-0 @min-[52rem]/detail:col-start-3 @min-[52rem]/detail:row-start-2">
          <UnifiedPaymentSection
            readOnly={readOnly}
            reservationId={reservation.id}
            reservationNumber={reservation.number}
            depositAmount={reservation.depositAmount}
            totalAmount={reservation.totalAmount}
            payments={reservation.payments}
            refunds={reservation.refunds}
            disputes={reservation.disputes}
            stripeAccess={stripeAccess}
            status={status}
            currency={currency}
            depositStatus={reservation.depositStatus as DepositStatus | null}
            depositAuthorizationExpiresAt={depositAuthorizationExpiresAt}
            stripePaymentMethodId={reservation.stripePaymentMethodId}
            customer={{
              firstName: reservation.customer.firstName,
              lastName: reservation.customer.lastName,
              email: reservation.customer.email,
              phone: reservation.customer.phone,
            }}
            stripeConfigured={stripeConfigured}
            defaultPaymentMethod={defaultPaymentMethod}
            paymentModalOpen={paymentModalOpen}
            onPaymentModalOpenChange={setPaymentModalOpen}
            paymentAction={paymentAction}
            onPaymentActionClosed={handlePaymentActionClosed}
          />

          <InspectionStatusCard
            reservationId={reservation.id}
            reservationStatus={status}
            departureInspection={formattedDepartureInspection}
            returnInspection={formattedReturnInspection}
            inspectionEnabled={inspectable}
            inspectionMode={inspectionSettings.mode}
          />

          <InvoiceDocumentsCard
            readOnly={readOnly}
            reservationId={reservation.id}
            invoices={invoices}
            canGenerate={canGenerateInvoice}
          />

          {tulipContractUrl && (
            <Card>
              <CardHeader>
                <CardTitle className="text-body-l flex items-center gap-m">
                  <Shield className="h-4 w-4" />
                  {t("tulipContractCardTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-l">
                <p className="text-body-m text-muted-foreground">{t("tulipContractCardDescription")}</p>
                <p className="text-body-s font-data text-muted-foreground break-all">
                  {tulipContractId}
                </p>
                <Button
                  variant="outline"
                  className="w-full"
                  render={<a href={tulipContractUrl} target="_blank" rel="noopener noreferrer" />}
                >
                  {t("actions.viewContract")}
                  <ExternalLink className="ml-s h-3.5 w-3.5" />
                </Button>
              </CardContent>
            </Card>
          )}

          {deliveryDisplayMode === "compact" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-body-l flex items-center gap-m">
                  <Store className="h-4 w-4" />
                  {t("pickupAndReturn")}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ReservationStoreLegsSummary
                  pickupLocation={storeLegLocationFromSnapshot(
                    reservation.pickupLocationSnapshot ?? reservation.returnLocationSnapshot,
                  )}
                  returnLocation={storeLegLocationFromSnapshot(
                    reservation.returnLocationSnapshot ?? reservation.pickupLocationSnapshot,
                  )}
                />
              </CardContent>
            </Card>
          )}

          {/* Delivery & Return card */}
          {deliveryDisplayMode === "full" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-body-l flex items-center gap-m">
                  <Truck className="h-4 w-4" />
                  {t("deliveryAndReturn")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-l">
                {/* Outbound leg */}
                <div className="space-y-s">
                  <p className="text-body-s font-medium text-muted-foreground uppercase">
                    {t("outboundLegLabel")}
                  </p>
                  {reservation.outboundMethod === "address" ||
                  (!reservation.outboundMethod && reservation.deliveryAddress) ? (
                    <>
                      <div className="flex items-start gap-m">
                        <MapPin className="h-3.5 w-3.5 mt-xxs shrink-0 text-muted-foreground" />
                        <p className="text-body-m">
                          {reservation.deliveryAddress}
                          {reservation.deliveryCity && `, ${reservation.deliveryCity}`}
                          {reservation.deliveryPostalCode && ` ${reservation.deliveryPostalCode}`}
                        </p>
                      </div>
                      {reservation.deliveryDistanceKm && (
                        <p className="text-body-s text-muted-foreground ml-xxl">
                          {formatNumber(
                            parseFloat(reservation.deliveryDistanceKm),
                            1,
                            formatLocale,
                          )}{" "}
                          km
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-start gap-m">
                      <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-body-m">
                          {reservation.pickupLocationSnapshot?.name ?? t("storePickup")}
                        </p>
                        {reservation.pickupLocationSnapshot?.address && (
                          <p className="text-muted-foreground text-body-s">
                            {reservation.pickupLocationSnapshot.address}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Return leg */}
                <div className="space-y-s edge-t-s pt-l">
                  <p className="text-body-s font-medium text-muted-foreground uppercase">
                    {t("returnLegLabel")}
                  </p>
                  {reservation.returnMethod === "address" ||
                  (!reservation.returnMethod && reservation.returnAddress) ? (
                    <>
                      <div className="flex items-start gap-m">
                        <MapPin className="h-3.5 w-3.5 mt-xxs shrink-0 text-muted-foreground" />
                        <p className="text-body-m">
                          {reservation.returnAddress}
                          {reservation.returnCity && `, ${reservation.returnCity}`}
                          {reservation.returnPostalCode && ` ${reservation.returnPostalCode}`}
                        </p>
                      </div>
                      {reservation.returnDistanceKm && (
                        <p className="text-body-s text-muted-foreground ml-xxl">
                          {formatNumber(parseFloat(reservation.returnDistanceKm), 1, formatLocale)}{" "}
                          km
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-start gap-m">
                      <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-body-m">
                          {reservation.returnLocationSnapshot?.name ??
                            reservation.pickupLocationSnapshot?.name ??
                            t("storeReturn")}
                        </p>
                        {(reservation.returnLocationSnapshot?.address ||
                          reservation.pickupLocationSnapshot?.address) && (
                          <p className="text-muted-foreground text-body-s">
                            {reservation.returnLocationSnapshot?.address ??
                              reservation.pickupLocationSnapshot?.address}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {reservation.deliveryFee && parseFloat(reservation.deliveryFee) > 0 && (
                  <div className="flex justify-between items-center edge-t-s pt-l text-body-m">
                    <span className="text-muted-foreground">{t("deliveryFeeLabel")}</span>
                    <span className="font-medium">
                      {formatCurrency(parseFloat(reservation.deliveryFee), currency, formatLocale)}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <ReservationCustomerNotes notes={reservation.customerNotes || ""} />

          {!readOnly && !showAdvisorCardFirst && (
            <AdvisorConversationCard reservationId={reservation.id} />
          )}

          {!readOnly && storeId && (
            <ReservationPartnerCard storeId={storeId} reservationId={reservation.id} />
          )}

          <ReservationNotes
            readOnly={readOnly}
            reservationId={reservation.id}
            initialNotes={reservation.internalNotes || ""}
          />
        </div>
      </div>
    </div>
  );
}
