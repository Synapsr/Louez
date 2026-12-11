"use client";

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
import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { formatStoreDateRange } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCurrency, isPaymentReceipt } from "@louez/utils";
import { ProductThumbs } from "@/components/dashboard/home/product-thumbs";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment } from "react";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle,
  Package,
  XCircle,
  MoreHorizontal,
  Phone,
} from "lucide-react";
import type {
  Reservation,
  ReservationStatus,
  SortField,
  SortDirection,
} from "./reservations-types";
import type { StoreTargetStatus } from "@louez/api/contracts/reservations";
import {
  getDepositStillToReturn,
  getDepositTotals,
  hasLiveDepositAuthorization,
  isMoneyCollectedInStatus,
} from "@/lib/reservations/util.payment-status";
import { getPaymentStatus, getTodayOperation } from "./reservations-utils";
import { PaymentStatusBadge } from "./[id]/payment-status-badge";
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";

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
      <Button variant="ghost" size="sm" className="-ml-l h-8" onClick={() => onSortChange(field)}>
        {children}
        <Icon className="ml-m h-3.5 w-3.5" />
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
              {/* The contract goes under the payment: a column of its own ran the
                  table out of the page at 1440. */}
              <TableHead className="hidden lg:table-cell">{t("payments")}</TableHead>
              <TableHead className="w-[50px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {reservations.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                  {t("noReservations")}
                </TableCell>
              </TableRow>
            ) : (
              reservations.map((reservation) => {
                const status = (reservation.status ?? "pending") as ReservationStatus;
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
                    <TableCell className="font-data text-body-m font-medium">
                      <div className="flex flex-col items-start gap-xs">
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
                          <Badge variant="tertiary" size="xs" className="font-body">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Badge variant="tertiary" size="xs" className="font-body">
                            <Phone />
                            {t("sourcePhone")}
                          </Badge>
                        )}
                      </div>
                    </TableCell>

                    {/* Customer: a long name goes onto two lines. */}
                    <TableCell className="whitespace-normal">
                      {reservation.customer?.firstName} {reservation.customer?.lastName}
                    </TableCell>

                    {/* Items (hidden on mobile) */}
                    <TableCell className="hidden md:table-cell">
                      <Tooltip>
                        <TooltipTrigger
                          render={<span className="flex cursor-help items-center gap-l" />}
                        >
                          <ProductThumbs items={reservation.items} size="lg" />
                          {/* A long name ran the column to 400px and pushed the
                              status out of the table at 1440: it stops at 6rem
                              (10rem on a wide screen), the tooltip lists every
                              item in full. */}
                          <span className="flex min-w-0 items-baseline text-muted-foreground">
                            <span className="max-w-24 truncate 2xl:max-w-40">
                              {reservation.items[0].quantity > 1 && (
                                <span className="font-medium text-foreground">
                                  {reservation.items[0].quantity}×{" "}
                                </span>
                              )}
                              {reservation.items[0].productSnapshot.name}
                            </span>
                            {reservation.items.length > 1 && (
                              <span className="ml-xs shrink-0 text-body-s text-muted-foreground/85">
                                +{reservation.items.length - 1}
                              </span>
                            )}
                          </span>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="max-w-[300px]">
                          <ul className="space-y-m text-body-s">
                            {reservation.items.map((item) => {
                              const attrs = item.selectedAttributes;
                              const hasAttrs = attrs && Object.keys(attrs).length > 0;
                              return (
                                <li key={item.id}>
                                  <div className="flex justify-between gap-xl">
                                    <span className="font-medium">{item.productSnapshot.name}</span>
                                    <span className="shrink-0 text-muted-foreground">
                                      ×{item.quantity}
                                    </span>
                                  </div>
                                  {hasAttrs && (
                                    <div className="mt-xxs flex flex-wrap gap-xs">
                                      {Object.entries(attrs).map(([key, value]) => (
                                        <span
                                          key={key}
                                          className="inline-flex items-center corner-s bg-muted px-s py-xxs text-body-xs text-muted-foreground"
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

                    {/* Dates: short of room, the end goes under the start, never
                        a date cut in two. */}
                    <TableCell className="whitespace-normal text-body-m">
                      {todayOperation && (
                        <span className="flex items-center gap-xs font-medium">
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
                      )
                        .split(/(?<=[→•]) /)
                        .map((part, index) => (
                          <Fragment key={index}>
                            {index > 0 && " "}
                            <span className="whitespace-nowrap">{part}</span>
                          </Fragment>
                        ))}
                    </TableCell>

                    {/* Amount */}
                    <TableCell className="text-right font-medium">
                      {formatCurrency(parseFloat(reservation.totalAmount), currency)}
                    </TableCell>

                    {/* Status */}
                    <TableCell>
                      <div className="flex items-center gap-xs">
                        <ReservationStatusBadge status={status} />
                        <TestBadge reservationId={reservation.id} />
                      </div>
                    </TableCell>

                    {/* Payment, then contract (hidden on small screens) */}
                    <TableCell className="hidden lg:table-cell">
                      <div className="flex flex-col items-start gap-xs">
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
                              isPending={!!isLoading}
                              aria-label={tCommon("actions")}
                            />
                          }
                        >
                          <MoreHorizontal data-slot="icon" className="h-4 w-4" />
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
                                <CheckCircle className="mr-m h-4 w-4" />
                                {t("actions.accept")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={(e) => openRejectDialog(e, reservation)}
                                className="text-destructive focus:text-destructive"
                              >
                                <XCircle className="mr-m h-4 w-4" />
                                {t("actions.reject")}
                              </DropdownMenuItem>
                            </>
                          )}

                          {isPending && hasPendingOnlinePayment && (
                            <>
                              <DropdownMenuSeparator />
                              <div className="px-m py-s text-body-m text-muted-foreground">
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
                                <Package className="mr-m h-4 w-4" />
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
                                <CheckCircle className="mr-m h-4 w-4" />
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
