"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Building2, ExternalLink, MapPin, Pencil, Store, Truck, Shield, User } from "lucide-react";

import type { ReservationItemDetailsView } from "@louez/api/services/customer-fields-online";
import { DEFAULT_CONTRACT_SIGNATURE_MODE, type ContractSignatureMode } from "@louez/types";
import { Button } from "@louez/ui";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import {
  cn,
  formatCurrency,
  formatNumber,
  isBusinessBilling,
  resolveReservationBilling,
} from "@louez/utils";

import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { reservationsQueries } from "@/lib/queries/reservations.queries";
import { captureReservationViewed } from "@/lib/product-analytics/reservation-analytics-client";

import { ActivityTimelineV2 } from "./activity-timeline-v2";
import { AdvisorConversationCard } from "./advisor-conversation-card";
import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";
import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { ReservationItemsCard } from "./reservation-items-card";
import { ReservationItemDetailsCard } from "./reservation-item-details-card";
import { ReservationHeader } from "./reservation-header";
import { ReservationBillingDialog } from "./reservation-billing-dialog";
import { ReservationCustomerNotes, ReservationNotes } from "./reservation-notes";
import { ReservationPartnerCard } from "@/components/dashboard/partners/reservation-partner-card";
import { RESERVATION_ACTION_CARD_ID, SmartReservationActions } from "./smart-reservation-actions";
import { UnifiedPaymentSection, type PaymentMethod } from "./unified-payment-section";
import { hasMobileReservationQuickActions } from "./util.mobile-reservation-quick-actions";
import {
  getDamageFees,
  getDepositStillToReturn,
  getDepositTotals,
  getRentalPaid,
} from "@/lib/reservations/util.payment-status";
import { UnitAssignmentSelector } from "@/components/dashboard/unit-assignment-selector";
import { describeLineAttributes } from "@/lib/reservations/util.line-attributes";
import { InspectionStatusCard } from "@/components/dashboard/inspection-status-card";
import { ReservationStoreLegsSummary } from "@/components/dashboard/reservation-store-legs-summary";
import { storeLegLocationFromSnapshot } from "@/components/dashboard/util.reservation-store-legs";
import {
  getRentalRemaining,
  getReservationRentalAmount,
} from "@/lib/reservations/util.rental-amount";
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
  /** The dashboard's store: shows the reservation's partner card (Liens partenaires). */
  storeId?: string;
  onBack?: () => void;
  onPreviewEmail?: () => void;
}

const NO_STRIPE_ACCESS = { canRefund: false, canOpenStripe: false, dashboardKind: null } as const;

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
  storeId,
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
    (p: any) => p.method === "stripe" && p.type === "rental" && p.status === "pending",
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
  const hasActiveDepositAuthorization =
    reservation.depositStatus === "authorized" &&
    (!depositAuthorizationExpiresAt || depositAuthorizationExpiresAt > new Date());
  const rentalRemaining = getRentalRemaining(reservation, rentalPaid, currency);
  const showMobileQuickActions = hasMobileReservationQuickActions({
    status,
    rentalRemaining,
    hasOnlinePaymentPending,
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
      inspectionEnabled={inspectionSettings.enabled}
      inspectionMode={inspectionSettings.mode}
      hasDepartureInspection={!!departureInspection}
      hasReturnInspection={!!returnInspection}
      contractSigned={!!reservation.signedAt}
      contractSignatureMode={contractSignatureMode}
      customerName={`${reservation.customer.firstName} ${reservation.customer.lastName}`.trim()}
      customerNote={customerNote}
      createdAt={toDate(reservation.createdAt) || new Date()}
      damageFees={getDamageFees(reservation.payments || [])}
      depositHeld={depositHeld}
      depositStillToReturn={getDepositStillToReturn(reservation.payments || [])}
      invoiceCount={invoices.length}
      canGenerateInvoice={canGenerateInvoice}
      onPaymentAction={requestPaymentAction}
    />
  );

  return (
    // A container: the two columns follow the room the page gets, not the
    // window. At 1024 with the sidebar open the right column was ~210px and
    // its buttons (« Envoyer pour signature », « Demander un paiement ») ran
    // out of their cards; under 52rem the columns stack, as on a tablet.
    <div className={cn("@container/detail space-y-4 sm:space-y-6", showMobileQuickActions && "pb-36 md:pb-0")}>
      <ReservationHeader
        readOnly={readOnly}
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

      {/* The action card comes first: right under the header on a phone, at the
          top of the right column on a wide screen (rows: the card, then the
          rest of the column, the left column spanning both). */}
      <div className="grid gap-4 sm:gap-6 @min-[52rem]/detail:grid-cols-3 @min-[52rem]/detail:grid-rows-[auto_1fr] @min-[52rem]/detail:gap-y-4">
        <div
          id={RESERVATION_ACTION_CARD_ID}
          className="min-w-0 scroll-mt-4 space-y-4 @min-[52rem]/detail:col-start-3 @min-[52rem]/detail:row-start-1"
        >
          {actionCard}
          {/* A pending request is decided next to what the AI agreed with the
              customer (on a phone: right after the items, see below). */}
          {showAdvisorCardFirst && (
            <AdvisorConversationCard reservationId={reservation.id} className="@max-[52rem]/detail:hidden" />
          )}
        </div>

        <div className="@min-[52rem]/detail:col-span-2 @min-[52rem]/detail:col-start-1 @min-[52rem]/detail:row-span-2 @min-[52rem]/detail:row-start-1 space-y-4 sm:space-y-6 min-w-0">
          <Card>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                  {isBusinessBilling(billing) ? (
                    <Building2 className="h-5 w-5 text-foreground" />
                  ) : (
                    <User className="h-5 w-5 text-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  {/* Name(s) */}
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {isBusinessBilling(billing) ? (
                      <>
                        <span className="font-medium truncate">{billing.companyName}</span>
                        <span className="text-sm text-muted-foreground truncate">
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
                    <p className="text-xs text-muted-foreground truncate">
                      {[billing.companyNumber, billing.vatNumber].filter(Boolean).join(" · ")}
                    </p>
                  )}

                  {/* Contact (email + phone) */}
                  <div className="flex items-center gap-x-3 gap-y-1 flex-wrap min-w-0 text-sm text-muted-foreground">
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
                    <p className="text-xs text-muted-foreground truncate flex items-start gap-1">
                      <MapPin className="h-3 w-3 mt-0.5 shrink-0" />
                      <span className="truncate">
                        {reservation.customer.address}
                        {reservation.customer.city && `, ${reservation.customer.city}`}
                        {reservation.customer.postalCode && ` ${reservation.customer.postalCode}`}
                      </span>
                    </p>
                  )}

                  <CustomerNotePreview note={customerNote} className="mt-2" />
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
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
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
                <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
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
              activities={reservation.activity}
              payments={reservation.payments}
              refunds={reservation.refunds}
              reservationCreatedAt={reservation.createdAt}
              reservationSource={reservation.source}
              currency={currency}
              initialVisibleCount={3}
            />
          </div>
        </div>

        <div className="space-y-4 min-w-0 @min-[52rem]/detail:col-start-3 @min-[52rem]/detail:row-start-2">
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
            inspectionEnabled={inspectionSettings.enabled}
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
                <CardTitle className="text-base flex items-center gap-2">
                  <Shield className="h-4 w-4" />
                  {t("tulipContractCardTitle")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-muted-foreground">{t("tulipContractCardDescription")}</p>
                <p className="text-xs font-mono text-muted-foreground break-all">
                  {tulipContractId}
                </p>
                <Button
                  variant="outline"
                  className="w-full"
                  render={<a href={tulipContractUrl} target="_blank" rel="noopener noreferrer" />}
                >
                  {t("actions.viewContract")}
                  <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                </Button>
              </CardContent>
            </Card>
          )}

          {deliveryDisplayMode === "compact" && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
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
                <CardTitle className="text-base flex items-center gap-2">
                  <Truck className="h-4 w-4" />
                  {t("deliveryAndReturn")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Outbound leg */}
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("outboundLegLabel")}
                  </p>
                  {reservation.outboundMethod === "address" ||
                  (!reservation.outboundMethod && reservation.deliveryAddress) ? (
                    <>
                      <div className="flex items-start gap-2">
                        <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                        <p className="text-sm">
                          {reservation.deliveryAddress}
                          {reservation.deliveryCity && `, ${reservation.deliveryCity}`}
                          {reservation.deliveryPostalCode && ` ${reservation.deliveryPostalCode}`}
                        </p>
                      </div>
                      {reservation.deliveryDistanceKm && (
                        <p className="text-xs text-muted-foreground ml-5.5">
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
                    <div className="flex items-start gap-2">
                      <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-sm">
                          {reservation.pickupLocationSnapshot?.name ?? t("storePickup")}
                        </p>
                        {reservation.pickupLocationSnapshot?.address && (
                          <p className="text-muted-foreground text-xs">
                            {reservation.pickupLocationSnapshot.address}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Return leg */}
                <div className="space-y-1.5 border-t pt-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                    {t("returnLegLabel")}
                  </p>
                  {reservation.returnMethod === "address" ||
                  (!reservation.returnMethod && reservation.returnAddress) ? (
                    <>
                      <div className="flex items-start gap-2">
                        <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                        <p className="text-sm">
                          {reservation.returnAddress}
                          {reservation.returnCity && `, ${reservation.returnCity}`}
                          {reservation.returnPostalCode && ` ${reservation.returnPostalCode}`}
                        </p>
                      </div>
                      {reservation.returnDistanceKm && (
                        <p className="text-xs text-muted-foreground ml-5.5">
                          {formatNumber(parseFloat(reservation.returnDistanceKm), 1, formatLocale)}{" "}
                          km
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-start gap-2">
                      <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="text-sm">
                          {reservation.returnLocationSnapshot?.name ??
                            reservation.pickupLocationSnapshot?.name ??
                            t("storeReturn")}
                        </p>
                        {(reservation.returnLocationSnapshot?.address ||
                          reservation.pickupLocationSnapshot?.address) && (
                          <p className="text-muted-foreground text-xs">
                            {reservation.returnLocationSnapshot?.address ??
                              reservation.pickupLocationSnapshot?.address}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {reservation.deliveryFee && parseFloat(reservation.deliveryFee) > 0 && (
                  <div className="flex justify-between items-center border-t pt-3 text-sm">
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
