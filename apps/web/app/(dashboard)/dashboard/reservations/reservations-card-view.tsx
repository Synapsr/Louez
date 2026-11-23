"use client";

import {
  CreditCardSolidIcon,
  FailedSolidIcon,
  PendingSolidIcon,
  ProductSolidIcon,
  ReviewSolidIcon,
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
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";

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
          const showPaymentStatus = !["cancelled", "rejected", "declined", "quote"].includes(
            status,
          );

          const hasPendingOnlinePayment = reservation.payments.some(
            (p) => p.method === "stripe" && p.status === "pending" && p.type === "rental",
          );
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
                  isPending && "ring-1 ring-amber-200 dark:ring-amber-800/50",
                )}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    {/* Left: Main Info */}
                    <div className="flex-1 min-w-0 space-y-2">
                      {/* Header Row */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-mono text-sm font-semibold">
                          #{reservation.number}
                        </span>
                        {reservation.source === "marketplace" && (
                          <Badge variant="submitted" className="text-[10px]">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Badge variant="submitted" className="text-[10px]">
                            <Phone />
                            {t("sourcePhone")}
                          </Badge>
                        )}
                        <Badge
                          variant={statusConfig.badgeVariant}
                          className={`gap-1.5 ${isPending ? "animate-pulse" : ""}`}
                        >
                          <StatusIcon className="h-4 w-4" />
                          {t(`status.${status}`)}
                        </Badge>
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
                                <SuccessSolidIcon className="h-3 w-3" />
                              ) : (
                                <ReviewSolidIcon className="h-3 w-3" />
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

                    {/* Right: Amount & Actions */}
                    <div className="flex flex-col items-end gap-2 flex-shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-lg">
                          {formatCurrency(parseFloat(reservation.totalAmount), currency)}
                        </span>
                        <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                      </div>

                      {/* Quick Actions for Pending */}
                      {isPending && !hasPendingOnlinePayment && (
                        <div className="flex items-center gap-1.5">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  variant="default"
                                  className="h-8 gap-1.5"
                                  onClick={(e) => handleStatusChange(e, reservation, "confirmed")}
                                  disabled={isLoading}
                                />
                              }
                            >
                              {loadingAction === `${reservation.id}-confirmed` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <CheckCircle className="h-3.5 w-3.5" />
                              )}
                              <span className="hidden sm:inline">{t("actions.accept")}</span>
                            </TooltipTrigger>
                            <TooltipContent>{t("actions.accept")}</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  variant="destructive"
                                  className="h-8 gap-1.5"
                                  onClick={(e) => openRejectDialog(e, reservation)}
                                  disabled={isLoading}
                                />
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{t("actions.reject")}</span>
                            </TooltipTrigger>
                            <TooltipContent>{t("actions.reject")}</TooltipContent>
                          </Tooltip>
                        </div>
                      )}

                      {/* Pending online payment indicator */}
                      {isPending && hasPendingOnlinePayment && (
                        <div className="flex items-center gap-1.5">
                          <Badge variant="progress" className="gap-1.5 animate-pulse">
                            <CreditCardSolidIcon className="h-3.5 w-3.5" />
                            {t("paymentInProgress")}
                          </Badge>
                        </div>
                      )}

                      {/* Quick Actions for Confirmed */}
                      {isConfirmed && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                variant="outline"
                                className="h-8 gap-1.5"
                                onClick={(e) => handleStatusChange(e, reservation, "ongoing")}
                                disabled={isLoading}
                              />
                            }
                          >
                            {loadingAction === `${reservation.id}-ongoing` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden sm:inline">{t("actions.markPickedUp")}</span>
                          </TooltipTrigger>
                          <TooltipContent>{t("actions.markPickedUp")}</TooltipContent>
                        </Tooltip>
                      )}

                      {/* Quick Actions for Ongoing */}
                      {isOngoing && (
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                variant="outline"
                                className="h-8 gap-1.5"
                                onClick={(e) => handleStatusChange(e, reservation, "completed")}
                                disabled={isLoading}
                              />
                            }
                          >
                            {loadingAction === `${reservation.id}-completed` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
                            <span className="hidden sm:inline">{t("actions.markReturned")}</span>
                          </TooltipTrigger>
                          <TooltipContent>{t("actions.markReturned")}</TooltipContent>
                        </Tooltip>
                      )}

                      {/* Cancel is available from the detail page */}
                    </div>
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
