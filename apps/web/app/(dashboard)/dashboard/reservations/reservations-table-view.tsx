"use client";

import {
  FailedSolidIcon,
  PendingSolidIcon,
  ProductSolidIcon,
  SubmittedSolidIcon,
  SuccessSolidIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import {
  ContractSignatureBadge,
  showsContractSignature,
} from "@/components/dashboard/contract-signature-badge";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { formatStoreDateRange } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCurrency } from "@louez/utils";
import { ProductThumbs } from "@/components/dashboard/home/product-thumbs";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle,
  CircleAlert,
  Package,
  XCircle,
  MoreHorizontal,
  Loader2,
  Phone,
} from "lucide-react";
import type {
  Reservation,
  ReservationStatus,
  SortField,
  SortDirection,
} from "./reservations-types";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";
import { isMoneyCollectedInStatus } from "@/lib/reservations/util.payment-status";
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
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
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

interface ReservationsTableViewProps {
  reservations: Reservation[];
  readOnly?: boolean;
  onOpenReservation?: (reservation: Reservation) => void;
  getReservationHref?: (reservation: Reservation) => string;
  currency?: string;
  timezone?: string;
  /** Dashboard path the reservation detail page should send the user back to. */
  returnTo?: string | null;
  /** The "today" period: each row says whether it leaves or comes back today. */
  showTodayOperation?: boolean;
  currentSort?: SortField;
  currentSortDirection?: SortDirection;
  onSortChange: (field: SortField) => void;
  loadingAction: string | null;
  handleStatusChange: (
    e: React.MouseEvent,
    reservation: Reservation,
    newStatus: StoreTargetStatus,
  ) => Promise<void>;
  openRejectDialog: (e: React.MouseEvent, reservation: Reservation) => void;
}

function SortableHead({
  field,
  currentSort,
  currentSortDirection,
  onSortChange,
  children,
  className,
}: {
  field: SortField;
  currentSort?: SortField;
  currentSortDirection?: SortDirection;
  onSortChange: (field: SortField) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const isActive = currentSort === field;
  const Icon = isActive ? (currentSortDirection === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <TableHead className={className}>
      <Button variant="ghost" size="sm" className="-ml-3 h-8" onClick={() => onSortChange(field)}>
        {children}
        <Icon className="ml-2 h-3.5 w-3.5" />
      </Button>
    </TableHead>
  );
}

export function ReservationsTableView({
  reservations,
  readOnly = false,
  currency = "EUR",
  timezone,
  returnTo,
  showTodayOperation = false,
  currentSort,
  currentSortDirection,
  onSortChange,
  loadingAction,
  handleStatusChange,
  openRejectDialog,
  onOpenReservation,
  getReservationHref,
}: ReservationsTableViewProps) {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.reservations");
  const tCommon = useTranslations("common");
  const tAgenda = useTranslations("dashboard.home.today.agenda");
  const storeTimezone = resolveStoreTimezone(timezone);
  const now = new Date();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get("source");
  const reservationSource = isReservationAnalyticsSource(sourceParam)
    ? sourceParam
    : "reservations_list";

  return (
    <TooltipProvider>
      <div className={LIST_TABLE_FRAME}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[100px]">{t("number")}</TableHead>
              <TableHead>{t("customer")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("items")}</TableHead>
              <SortableHead
                field="startDate"
                currentSort={currentSort}
                currentSortDirection={currentSortDirection}
                onSortChange={onSortChange}
              >
                {t("dates")}
              </SortableHead>
              <SortableHead
                field="amount"
                currentSort={currentSort}
                currentSortDirection={currentSortDirection}
                onSortChange={onSortChange}
                className="text-right"
              >
                {t("total")}
              </SortableHead>
              <SortableHead
                field="status"
                currentSort={currentSort}
                currentSortDirection={currentSortDirection}
                onSortChange={onSortChange}
              >
                {t("paymentStatusLabel")}
              </SortableHead>
              <TableHead className="hidden lg:table-cell">{t("payments")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("contract.title")}</TableHead>
              <TableHead className="w-[50px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {reservations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="h-24 text-center text-muted-foreground">
                  {t("noReservations")}
                </TableCell>
              </TableRow>
            ) : (
              reservations.map((reservation) => {
                const status = (reservation.status ?? "pending") as ReservationStatus;
                const statusConfig = STATUS_CONFIG[status];
                const StatusIcon = STATUS_ICON_MAP[status];
                const paymentInfo = getPaymentStatus(reservation);
                // A request owes nothing yet: it shows a payment only once money came in.
                const showPaymentStatus =
                  !["cancelled", "rejected", "declined", "quote"].includes(status) &&
                  (isMoneyCollectedInStatus(status) || paymentInfo.status !== "unpaid");
                const hasPendingOnlinePayment = reservation.payments.some(
                  (p) => p.method === "stripe" && p.status === "pending" && p.type === "rental",
                );
                const isLoading = loadingAction?.startsWith(reservation.id);
                const isPending = status === "pending";
                const isConfirmed = status === "confirmed";
                const isOngoing = status === "ongoing";
                const todayOperation = showTodayOperation
                  ? getTodayOperation(reservation, now, storeTimezone)
                  : null;
                const reservationHref =
                  getReservationHref?.(reservation) ??
                  getReservationDetailHref(reservation.id, reservationSource, returnTo);
                return (
                  <TableRow
                    key={reservation.id}
                    className="cursor-pointer"
                    onClick={() =>
                      onOpenReservation
                        ? onOpenReservation(reservation)
                        : router.push(reservationHref)
                    }
                  >
                    {/* Number */}
                    <TableCell className="font-mono text-sm font-medium">
                      <div className="flex flex-col items-start gap-1">
                        <Link
                          href={reservationHref}
                          className="hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onOpenReservation) {
                              e.preventDefault();
                              onOpenReservation(reservation);
                            }
                          }}
                          prefetch={onOpenReservation ? false : undefined}
                        >
                          #{reservation.number}
                        </Link>
                        {reservation.source === "marketplace" && (
                          <Badge variant="tertiary" className="font-sans text-[10px]">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Badge variant="tertiary" className="font-sans text-[10px]">
                            <Phone />
                            {t("sourcePhone")}
                          </Badge>
                        )}
                      </div>
                    </TableCell>

                    {/* Customer */}
                    <TableCell>
                      {reservation.customer?.firstName} {reservation.customer?.lastName}
                    </TableCell>

                    {/* Items (hidden on mobile) */}
                    <TableCell className="hidden md:table-cell">
                      <Tooltip>
                        <TooltipTrigger
                          render={<span className="flex cursor-help items-center gap-2.5" />}
                        >
                          <ProductThumbs items={reservation.items} size="lg" />
                          {/* A long name ran the column to 400px and pushed the
                              status out of the table at 1440: it stops at 10rem,
                              the tooltip lists every item in full. */}
                          <span className="flex min-w-0 items-baseline text-muted-foreground">
                            <span className="max-w-40 truncate">
                              {reservation.items[0].quantity > 1 && (
                                <span className="font-medium text-foreground">
                                  {reservation.items[0].quantity}×{" "}
                                </span>
                              )}
                              {reservation.items[0].productSnapshot.name}
                            </span>
                            {reservation.items.length > 1 && (
                              <span className="ml-1 shrink-0 text-xs text-muted-foreground/85">
                                +{reservation.items.length - 1}
                              </span>
                            )}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="max-w-[300px]">
                          <ul className="space-y-2 text-xs">
                            {reservation.items.map((item) => {
                              const attrs = item.selectedAttributes;
                              const hasAttrs = attrs && Object.keys(attrs).length > 0;
                              return (
                                <li key={item.id}>
                                  <div className="flex justify-between gap-4">
                                    <span className="font-medium">{item.productSnapshot.name}</span>
                                    <span className="shrink-0 text-muted-foreground">
                                      ×{item.quantity}
                                    </span>
                                  </div>
                                  {hasAttrs && (
                                    <div className="mt-0.5 flex flex-wrap gap-1">
                                      {Object.entries(attrs).map(([key, value]) => (
                                        <span
                                          key={key}
                                          className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
                                        >
                                          {key}: {value}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>

                    {/* Dates */}
                    <TableCell className="whitespace-nowrap text-sm">
                      {todayOperation && (
                        <span className="flex items-center gap-1 font-medium">
                          {todayOperation === "departure" ? (
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5" />
                          )}
                          {tAgenda(todayOperation)}
                        </span>
                      )}
                      {formatStoreDateRange(
                        reservation.startDate,
                        reservation.endDate,
                        timezone,
                        formatLocale,
                      )}
                    </TableCell>

                    {/* Amount */}
                    <TableCell className="text-right font-medium">
                      {formatCurrency(parseFloat(reservation.totalAmount), currency)}
                    </TableCell>

                    {/* Status */}
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Badge variant={statusConfig.badgeVariant} className="gap-1">
                          <StatusIcon className="h-3 w-3" />
                          {t(`status.${status}`)}
                        </Badge>
                        <TestBadge reservationId={reservation.id} />
                      </div>
                    </TableCell>

                    {/* Payment (hidden on small screens) */}
                    <TableCell className="hidden lg:table-cell">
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
                    </TableCell>

                    {/* Contract (hidden on small screens) */}
                    <TableCell className="hidden lg:table-cell">
                      {showsContractSignature(status, reservation.signedAt) && (
                        <ContractSignatureBadge
                          signedAt={reservation.signedAt}
                          signatureMethod={reservation.signatureMethod}
                        />
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              disabled={readOnly || !!isLoading}
                              aria-label={tCommon("actions")}
                            />
                          }
                        >
                          {isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <MoreHorizontal className="h-4 w-4" />
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {/* View details — always available */}
                          <DropdownMenuItem
                            render={
                              <Link
                                href={reservationHref}
                                prefetch={onOpenReservation ? false : undefined}
                                onClick={(e) => {
                                  if (onOpenReservation) {
                                    e.preventDefault();
                                    onOpenReservation(reservation);
                                  }
                                }}
                              />
                            }
                          >
                            {t("viewDetails")}
                          </DropdownMenuItem>

                          {/* Pending actions */}
                          {isPending && !hasPendingOnlinePayment && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={(e) => handleStatusChange(e, reservation, "confirmed")}
                              >
                                <CheckCircle className="mr-2 h-4 w-4" />
                                {t("actions.accept")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={(e) => openRejectDialog(e, reservation)}
                                className="text-destructive focus:text-destructive"
                              >
                                <XCircle className="mr-2 h-4 w-4" />
                                {t("actions.reject")}
                              </DropdownMenuItem>
                            </>
                          )}

                          {isPending && hasPendingOnlinePayment && (
                            <>
                              <DropdownMenuSeparator />
                              <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                {t("paymentInProgress")}
                              </div>
                            </>
                          )}

                          {/* Confirmed actions */}
                          {isConfirmed && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={(e) => handleStatusChange(e, reservation, "ongoing")}
                              >
                                <Package className="mr-2 h-4 w-4" />
                                {t("actions.markPickedUp")}
                              </DropdownMenuItem>
                            </>
                          )}

                          {/* Ongoing actions */}
                          {isOngoing && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={(e) => handleStatusChange(e, reservation, "completed")}
                              >
                                <CheckCircle className="mr-2 h-4 w-4" />
                                {t("actions.markReturned")}
                              </DropdownMenuItem>
                            </>
                          )}

                          {/* Cancel is available from the detail page */}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
}
