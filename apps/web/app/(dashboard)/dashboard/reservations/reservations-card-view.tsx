"use client";

import { CreditCardSolidIcon } from "@louez/ui/icons";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { formatStoreDateRange } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { cn, formatCurrency, isPaymentReceipt } from "@louez/utils";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle,
  ChevronRight,
  Phone,
  User,
  XCircle,
} from "lucide-react";

import { Badge, Button, Card, CardContent, TooltipProvider } from "@louez/ui";

import type { StoreTargetStatus } from "@louez/api/contracts/reservations";

import type { Reservation, ReservationStatus } from "./reservations-types";
import {
  ContractSignatureBadge,
  showsContractSignature,
} from "@/components/dashboard/contract-signature-badge";
import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { STATUS_CLASSES, getPaymentStatus, getTodayOperation } from "./reservations-utils";
import { PaymentStatusBadge } from "./[id]/payment-status-badge";
import { ProductThumbs } from "@/components/dashboard/home/product-thumbs";
import {
  getDepositStillToReturn,
  getDepositTotals,
  hasLiveDepositAuthorization,
  isMoneyCollectedInStatus,
} from "@/lib/reservations/util.payment-status";
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";

interface ReservationsCardViewProps {
  reservations: Reservation[];
  currency?: string;
  timezone?: string;
  /** Dashboard path the reservation detail page should send the user back to. */
  returnTo?: string | null;
  /** The "today" period: each row says whether it leaves or comes back today. */
  showTodayOperation?: boolean;
  loadingAction: string | null;
  handleStatusChange: (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => Promise<void>;
  openRejectDialog: (e: React.MouseEvent, reservation: Reservation) => void;
}

export function ReservationsCardView({
  reservations,
  currency = "EUR",
  timezone,
  returnTo,
  showTodayOperation = false,
  loadingAction,
  handleStatusChange,
  openRejectDialog,
}: ReservationsCardViewProps) {
  const t = useTranslations("dashboard.reservations");
  const tAgenda = useTranslations("dashboard.home.today.agenda");
  const storeTimezone = resolveStoreTimezone(timezone);
  const now = new Date();
  const { intl: formatLocale } = useFormatLocale();
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get("source");
  const reservationSource = isReservationAnalyticsSource(sourceParam)
    ? sourceParam
    : "reservations_list";

  return (
    <TooltipProvider>
      <div className="space-y-l">
        {reservations.map((reservation) => {
          const status = (reservation.status ?? "pending") as ReservationStatus;
          const isPending = status === "pending";
          const isConfirmed = status === "confirmed";
          const isOngoing = status === "ongoing";
          const itemsText =
            reservation.items.length === 1
              ? reservation.items[0].productSnapshot.name
              : t("itemsCount", { count: reservation.items.length });

          const isLoading = loadingAction?.startsWith(reservation.id);

          const paymentInfo = getPaymentStatus(reservation);
          const depositTotals = getDepositTotals(reservation.payments);
          // A request owes nothing yet: it shows a payment only once money came in.
          const showPaymentStatus =
            !["cancelled", "rejected", "declined", "quote"].includes(status) &&
            (isMoneyCollectedInStatus(status) || paymentInfo.status !== "unpaid");

          const hasPendingOnlinePayment = reservation.payments.some(
            (p) =>
              p.method === "stripe" &&
              p.status === "pending" &&
              p.type === "rental" &&
              isPaymentReceipt(p),
          );
          const hasActions = isPending || isConfirmed || isOngoing;
          const todayOperation = showTodayOperation
            ? getTodayOperation(reservation, now, storeTimezone)
            : null;

          return (
            <Link
              key={reservation.id}
              href={getReservationDetailHref(reservation.id, reservationSource, returnTo)}
              className="block group"
            >
              <Card
                className={cn(
                  "transition-all duration-200 hover:border-primary/20 edge-l-l",
                  " hover:bg-muted/50",
                  STATUS_CLASSES[status].border,
                  isPending && "overflow-hidden",
                )}
              >
                {/* A request is told at a glance by a thin edge in its status
                    colour, the badge's and the tab's, rather than a frame. */}
                {isPending && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-[3px] bg-reservation-pending"
                  />
                )}
                <CardContent className="p-xl">
                  {/* The details on the left, the amount on the right. The row's
                      buttons sit under the amount; on a phone, across the card's
                      foot, labelled, rather than squeezed beside the text. */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-xl gap-y-l sm:gap-y-m">
                    {/* Left: Main Info */}
                    <div className={cn("min-w-0 space-y-m", hasActions && "sm:row-span-2")}>
                      {/* Header Row */}
                      <div className="flex items-center gap-l flex-wrap">
                        <span className="font-data text-body-m font-heavy">
                          #{reservation.number}
                        </span>
                        {reservation.source === "marketplace" && (
                          <Badge variant="tertiary" size="xs">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Badge variant="tertiary" size="xs">
                            <Phone />
                            {t("sourcePhone")}
                          </Badge>
                        )}
                        <ReservationStatusBadge status={status} />
                        <TestBadge reservationId={reservation.id} />
                        {/* Payment Status Badge */}
                        {showPaymentStatus && (
                          <PaymentStatusBadge
                            rentalAmount={paymentInfo.totalDue}
                            rentalPaid={paymentInfo.rentalPaid}
                            depositAmount={Number(reservation.depositAmount)}
                            depositCollected={depositTotals.collected}
                            depositReturned={depositTotals.returned}
                            depositStillToReturn={getDepositStillToReturn(reservation.payments)}
                            depositAuthorized={hasLiveDepositAuthorization(reservation)}
                            status={reservation.status ?? undefined}
                            currency={reservation.currency}
                            className="text-body-s"
                          />
                        )}
                        {showsContractSignature(status, reservation.signedAt) && (
                          <ContractSignatureBadge
                            signedAt={reservation.signedAt}
                            signatureMethod={reservation.signatureMethod}
                          />
                        )}
                      </div>

                      {/* Customer & Items */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-xs sm:gap-xl text-body-m">
                        <span className="flex items-center gap-s text-foreground">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          {reservation.customer?.firstName} {reservation.customer?.lastName}
                        </span>
                        <span className="text-muted-foreground truncate">{itemsText}</span>
                      </div>

                      {/* Dates, after what the day holds for it on the "today" list */}
                      <div className="flex items-center gap-s text-body-m text-muted-foreground">
                        {todayOperation === "departure" ? (
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-foreground" />
                        ) : todayOperation === "return" ? (
                          <ArrowDownRight className="h-3.5 w-3.5 shrink-0 text-foreground" />
                        ) : (
                          <Calendar className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>
                          {todayOperation && (
                            <span className="font-medium text-foreground">
                              {tAgenda(todayOperation)} ·{" "}
                            </span>
                          )}
                          {formatStoreDateRange(
                            reservation.startDate,
                            reservation.endDate,
                            timezone,
                            formatLocale,
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Right: what it takes, recognised at a glance, then the amount */}
                    <div className="flex items-center gap-m self-start justify-self-end">
                      {/* On a phone a stack of three photos left the details
                          ~100px, narrower than a « Contrat non signé » badge:
                          the items line under the name says what it takes. */}
                      <ProductThumbs
                        items={reservation.items}
                        size="lg"
                        className="me-m max-sm:hidden"
                      />
                      <span className="font-heavy text-body-l">
                        {formatCurrency(parseFloat(reservation.totalAmount), currency)}
                      </span>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>

                    {/* Actions: under the amount; across the foot on a phone */}
                    {hasActions && (
                      <div className="col-span-2 flex items-center gap-m *:flex-1 sm:col-span-1 sm:col-start-2 sm:justify-end sm:self-end sm:*:flex-none">
                        {/* A request: refuse, or accept, the decision the list asks for */}
                        {isPending && !hasPendingOnlinePayment && (
                          <>
                            <Button
                              variant="outline"
                              className="gap-s"
                              onClick={(e) => openRejectDialog(e, reservation)}
                              disabled={isLoading}
                            >
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                              {t("actions.reject")}
                            </Button>
                            <Button
                              variant="default"
                              className="gap-s"
                              onClick={(e) => handleStatusChange(e, reservation, "confirmed")}
                              disabled={isLoading}
                              isPending={loadingAction === `${reservation.id}-confirmed`}
                            >
                              <CheckCircle data-slot="icon" className="h-3.5 w-3.5" />
                              {t("actions.accept")}
                            </Button>
                          </>
                        )}

                        {/* Pending online payment indicator */}
                        {isPending && hasPendingOnlinePayment && (
                          <Badge variant="progress" className="gap-s justify-center">
                            <CreditCardSolidIcon className="h-3.5 w-3.5" />
                            {t("paymentInProgress")}
                          </Badge>
                        )}

                        {isConfirmed && (
                          <Button
                            variant="outline"
                            className="gap-s"
                            onClick={(e) => handleStatusChange(e, reservation, "ongoing")}
                            disabled={isLoading}
                            isPending={loadingAction === `${reservation.id}-ongoing`}
                          >
                            <ArrowUpRight data-slot="icon" className="h-3.5 w-3.5" />
                            {t("actions.markPickedUp")}
                          </Button>
                        )}

                        {isOngoing && (
                          <Button
                            variant="outline"
                            className="gap-s"
                            onClick={(e) => handleStatusChange(e, reservation, "completed")}
                            disabled={isLoading}
                            isPending={loadingAction === `${reservation.id}-completed`}
                          >
                            <ArrowDownRight data-slot="icon" className="h-3.5 w-3.5" />
                            {t("actions.markReturned")}
                          </Button>
                        )}

                        {/* Cancel is available from the detail page */}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
