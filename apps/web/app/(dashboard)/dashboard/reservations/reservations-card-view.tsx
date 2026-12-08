"use client";

import {
  CreditCardSolidIcon,
  FailedSolidIcon,
  PendingSolidIcon,
  ProductSolidIcon,
  SubmittedSolidIcon,
  SuccessSolidIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { formatStoreDateRange } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { cn, formatCurrency } from "@louez/utils";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle,
  CircleAlert,
  ChevronRight,
  Loader2,
  Phone,
  User,
  XCircle,
} from "lucide-react";

import {
  Badge,
  Button,
  Card,
  CardContent,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";

import type { StoreTargetStatus } from "@louez/api/contracts/reservations";

import type { Reservation, ReservationStatus } from "./reservations-types";
import {
  ContractSignatureBadge,
  showsContractSignature,
} from "@/components/dashboard/contract-signature-badge";
import {
  PAYMENT_STATUS_VARIANTS,
  STATUS_CONFIG,
  getPaymentStatus,
  getTodayOperation,
} from "./reservations-utils";
import { ProductThumbs } from "@/components/dashboard/home/product-thumbs";
import { isMoneyCollectedInStatus } from "@/lib/reservations/util.payment-status";
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";

const STATUS_ICON_MAP: Record<ReservationStatus, typeof PendingSolidIcon> = {
  pending: PendingSolidIcon,
  confirmed: SuccessSolidIcon,
  ongoing: ProductSolidIcon,
  completed: SuccessSolidIcon,
  cancelled: FailedSolidIcon,
  rejected: XCircleSolidIcon,
  quote: SubmittedSolidIcon,
  declined: FailedSolidIcon,
};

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
      <div className="space-y-3">
        {reservations.map((reservation) => {
          const status = (reservation.status ?? "pending") as ReservationStatus;
          const statusConfig = STATUS_CONFIG[status];
          const StatusIcon = STATUS_ICON_MAP[status];
          const isPending = status === "pending";
          const isConfirmed = status === "confirmed";
          const isOngoing = status === "ongoing";
          const itemsText =
            reservation.items.length === 1
              ? reservation.items[0].productSnapshot.name
              : t("itemsCount", { count: reservation.items.length });

          const isLoading = loadingAction?.startsWith(reservation.id);

          const paymentInfo = getPaymentStatus(reservation);
          // A request owes nothing yet: it shows a payment only once money came in.
          const showPaymentStatus =
            !["cancelled", "rejected", "declined", "quote"].includes(status) &&
            (isMoneyCollectedInStatus(status) || paymentInfo.status !== "unpaid");

          const hasPendingOnlinePayment = reservation.payments.some(
            (p) => p.method === "stripe" && p.status === "pending" && p.type === "rental",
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
                  "transition-all duration-200 hover:border-primary/20 border-l-4",
                  " hover:bg-muted/50",
                  statusConfig.borderClass,
                  isPending && "overflow-hidden",
                )}
              >
                {/* A request is told at a glance by a thin edge in its status
                    colour, the badge's and the tab's, rather than a frame. */}
                {isPending && (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 w-[3px] bg-badge-pending-foreground"
                  />
                )}
                <CardContent className="p-4">
                  {/* The details on the left, the amount on the right. The row's
                      buttons sit under the amount; on a phone, across the card's
                      foot, labelled, rather than squeezed beside the text. */}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 sm:gap-y-2">
                    {/* Left: Main Info */}
                    <div className={cn("min-w-0 space-y-2", hasActions && "sm:row-span-2")}>
                      {/* Header Row */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-mono text-sm font-semibold">
                          #{reservation.number}
                        </span>
                        {reservation.source === "marketplace" && (
                          <Badge variant="tertiary" className="text-[10px]">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Badge variant="tertiary" className="text-[10px]">
                            <Phone />
                            {t("sourcePhone")}
                          </Badge>
                        )}
                        <Badge variant={statusConfig.badgeVariant} className="gap-1.5">
                          <StatusIcon className="h-4 w-4" />
                          {t(`status.${status}`)}
                        </Badge>
                        <TestBadge reservationId={reservation.id} />
                        {/* Payment Status Badge */}
                        {showPaymentStatus && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Badge
                                  variant={PAYMENT_STATUS_VARIANTS[paymentInfo.status]}
                                  className="gap-1 text-xs"
                                />
                              }
                            >
                              {paymentInfo.status === "paid" ? (
                                <CheckCircle className="h-3 w-3" />
                              ) : (
                                <CircleAlert className="h-3 w-3" />
                              )}
                              {t(`paymentStatus.${paymentInfo.status}`)}
                            </TooltipTrigger>
                            <TooltipContent>
                              <div className="text-xs">
                                <p>
                                  {formatCurrency(paymentInfo.totalPaid, currency)} /{" "}
                                  {formatCurrency(paymentInfo.totalDue, currency)}
                                </p>
                                {paymentInfo.status !== "paid" && (
                                  <p className="text-red-400">
                                    {t("payment.unpaidWarning", {
                                      formattedAmount: formatCurrency(
                                        paymentInfo.totalDue - paymentInfo.totalPaid,
                                        currency,
                                      ),
                                    })}
                                  </p>
                                )}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {showsContractSignature(status, reservation.signedAt) && (
                          <ContractSignatureBadge
                            signedAt={reservation.signedAt}
                            signatureMethod={reservation.signatureMethod}
                          />
                        )}
                      </div>

                      {/* Customer & Items */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-sm">
                        <span className="flex items-center gap-1.5 text-foreground">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          {reservation.customer?.firstName} {reservation.customer?.lastName}
                        </span>
                        <span className="text-muted-foreground truncate">{itemsText}</span>
                      </div>

                      {/* Dates, after what the day holds for it on the "today" list */}
                      <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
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
                    <div className="flex items-center gap-2 self-start justify-self-end">
                      {/* On a phone a stack of three photos left the details
                          ~100px, narrower than a « Contrat non signé » badge:
                          the items line under the name says what it takes. */}
                      <ProductThumbs
                        items={reservation.items}
                        size="lg"
                        className="me-2 max-sm:hidden"
                      />
                      <span className="font-semibold text-lg">
                        {formatCurrency(parseFloat(reservation.totalAmount), currency)}
                      </span>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>

                    {/* Actions: under the amount; across the foot on a phone */}
                    {hasActions && (
                      <div className="col-span-2 flex items-center gap-2 *:flex-1 sm:col-span-1 sm:col-start-2 sm:justify-end sm:self-end sm:*:flex-none">
                        {/* A request: refuse, or accept, the decision the list asks for */}
                        {isPending && !hasPendingOnlinePayment && (
                          <>
                            <Button
                              variant="outline"
                              className="gap-1.5"
                              onClick={(e) => openRejectDialog(e, reservation)}
                              disabled={isLoading}
                            >
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                              {t("actions.reject")}
                            </Button>
                            <Button
                              variant="default"
                              className="gap-1.5"
                              onClick={(e) => handleStatusChange(e, reservation, "confirmed")}
                              disabled={isLoading}
                            >
                              {loadingAction === `${reservation.id}-confirmed` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle className="h-3.5 w-3.5" />
                              )}
                              {t("actions.accept")}
                            </Button>
                          </>
                        )}

                        {/* Pending online payment indicator */}
                        {isPending && hasPendingOnlinePayment && (
                          <Badge variant="progress" className="gap-1.5 justify-center">
                            <CreditCardSolidIcon className="h-3.5 w-3.5" />
                            {t("paymentInProgress")}
                          </Badge>
                        )}

                        {isConfirmed && (
                          <Button
                            variant="outline"
                            className="gap-1.5"
                            onClick={(e) => handleStatusChange(e, reservation, "ongoing")}
                            disabled={isLoading}
                          >
                            {loadingAction === `${reservation.id}-ongoing` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                            {t("actions.markPickedUp")}
                          </Button>
                        )}

                        {isOngoing && (
                          <Button
                            variant="outline"
                            className="gap-1.5"
                            onClick={(e) => handleStatusChange(e, reservation, "completed")}
                            disabled={isLoading}
                          >
                            {loadingAction === `${reservation.id}-completed` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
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
