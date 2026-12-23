"use client";

import { CreditCardSolidIcon } from "@louez/ui/icons";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { cn, formatCurrency, isPaymentReceipt } from "@louez/utils";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle,
  ChevronRight,
  Phone,
  RotateCcw,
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
import { ReservationStatusBadge } from "@/components/dashboard/reservation-status-badge";
import { ReservationStatusTile } from "@/components/dashboard/reservation-status-tile";
import { getPaymentStatus, getTodayOperation } from "./reservations-utils";
import { PaymentStatusBadge } from "./[id]/payment-status-badge";
import { ProductPile } from "@/components/dashboard/home/product-pile";
import { ReservationCardDates } from "./reservation-card-dates";
import { ReservationCustomerPreview } from "./reservation-customer-preview";
import { ReservationItemsTooltipList } from "./reservation-items-tooltip-list";
import {
  getDepositStillToReturn,
  getDepositTotals,
  hasLiveDepositAuthorization,
} from "@/lib/reservations/util.payment-status";
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";
import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";
import { useDashboardRouter } from "@/components/dashboard/dashboard-local-navigation";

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
  const storeTimezone = resolveStoreTimezone(timezone);
  const now = new Date();
  const { intl: formatLocale } = useFormatLocale();
  const router = useDashboardRouter();
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get("source");
  const reservationSource = isReservationAnalyticsSource(sourceParam)
    ? sourceParam
    : "reservations_list";

  return (
    <TooltipProvider>
      <div className="@container/list space-y-l">
        {reservations.map((reservation) => {
          const status = (reservation.status ?? "pending") as ReservationStatus;
          const isPending = status === "pending";
          const isConfirmed = status === "confirmed";
          const isOngoing = status === "ongoing";
          const isQuote = status === "quote";
          // A rental that is over, or never happened: book that customer again.
          const isClosed = ["completed", "cancelled", "rejected", "declined"].includes(status);
          const rebookCustomerId = isClosed ? reservation.customer?.id : undefined;
          const itemsText =
            reservation.items.length === 1
              ? reservation.items[0].productSnapshot.name
              : t("itemsCount", { count: reservation.items.length });

          const isLoading = loadingAction?.startsWith(reservation.id);

          const paymentInfo = getPaymentStatus(reservation);
          const depositTotals = getDepositTotals(reservation.payments);
          // As in prod: every booking that is on (a request included) shows where its
          // money stands, « Non payé » too; a quote or a booking called off shows none.
          const showPaymentStatus = !["cancelled", "rejected", "declined", "quote"].includes(
            status,
          );
          // A request reads its money as a booking would: what is still owed shows.
          const paymentBadgeStatus = status === "pending" ? "confirmed" : status;

          const hasPendingOnlinePayment = reservation.payments.some(
            (p) =>
              p.method === "stripe" &&
              p.status === "pending" &&
              p.type === "rental" &&
              isPaymentReceipt(p),
          );
          const todayOperation = showTodayOperation
            ? getTodayOperation(reservation, now, storeTimezone)
            : null;

          const paymentFacts = (
            <>
              {showPaymentStatus && (
                <PaymentStatusBadge
                  rentalAmount={paymentInfo.totalDue}
                  rentalPaid={paymentInfo.rentalPaid}
                  depositAmount={Number(reservation.depositAmount)}
                  depositCollected={depositTotals.collected}
                  depositReturned={depositTotals.returned}
                  depositStillToReturn={getDepositStillToReturn(reservation.payments)}
                  depositAuthorized={hasLiveDepositAuthorization(reservation)}
                  lateFeeDue={Number(reservation.lateFeeDue ?? 0)}
                  status={paymentBadgeStatus}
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
            </>
          );

          return (
            <Link
              key={reservation.id}
              href={getReservationDetailHref(reservation.id, reservationSource, returnTo)}
              className="group block"
            >
              {/* Hovered, the whole card takes a light ink veil and its
                  photos fan out: no lift, no shadow. Lighter than the rows'
                  `--accent` (5 % / 8 % at night), which reads too strong over
                  a whole card: the ink at 3 %, 5 % at night. A layer under
                  the content rather than a background, which the dev editor
                  pins on every card. A 12px corner, the one the editor gives
                  a card, held in production too. */}
              <Card className="isolate corner-l before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:bg-[color-mix(in_srgb,var(--foreground)_3%,transparent)] dark:before:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] before:opacity-0 before:transition-opacity before:duration-150 group-hover:before:opacity-100">
                {/* The status, set into the card: its ciel and glyph the
                    card's full height, 2px inside its edge, the corner
                    concentric with the card's (12px less the 2px inset; the
                    card's edge is a shadow, not a border, so nothing else to
                    take off). The text keeps its own 12px padding beside it,
                    so the tile reads a step deeper. The badge says the
                    status in words. On a phone, where the card grows tall,
                    the badge alone. */}
                <ReservationStatusTile
                  status={status}
                  fill
                  className="absolute inset-y-[2px] start-[2px] w-14 rounded-[calc(var(--radius-l)-2px)] max-sm:hidden"
                />
                <CardContent className="p-l sm:ps-[4.375rem]">
                  {/* The details, the photos, then the amount. The row's
                      buttons sit under the amount; on a phone, across the
                      card's foot, labelled, rather than squeezed beside the
                      text. From a medium width the dates join the name's line
                      and the photos stand beside the amount and buttons, so
                      the card loses a line; on a wide list the dates and the
                      payment take columns of their own, the same width on
                      every card, read down the list. Every card has the
                      amount over one row of buttons, so the cards share one
                      height, and the rest is centred on it. At a medium
                      width a long name sends the dates to a third line: every
                      card keeps room for it, so none stands taller. */}
                  <div className="grid @3xl/list:min-h-[4.625rem] @5xl/list:min-h-0 grid-cols-[minmax(0,1fr)_auto] gap-x-l gap-y-l sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-y-m @3xl/list:gap-y-xs @5xl/list:grid-cols-[minmax(0,1fr)_16.5rem_10rem_auto_auto]">
                    {/* Left: Main Info */}
                    <div className="min-w-0 space-y-xs sm:row-span-2 sm:self-center">
                      {/* Header Row: the number, then the status, always
                          second, then where it came from, so every card
                          reads in the same order. */}
                      <div className="flex min-h-6 flex-wrap items-center gap-m">
                        <span className="font-data text-body-m font-heavy">
                          #{reservation.number}
                        </span>
                        <ReservationStatusBadge status={status} />
                        {reservation.source === "marketplace" && (
                          <Badge variant="tertiary" size="xs">
                            {t("sourceMarketplace")}
                          </Badge>
                        )}
                        {reservation.source === "phone" && (
                          <Tooltip>
                            {/* A round chip of the status badge's height:
                                its line, padding and edge, without the words
                                (the back office's badge floor and side
                                padding, unlayered, would widen it). */}
                            <TooltipTrigger
                              render={
                                <Badge
                                  variant="tertiary"
                                  className="box-content size-[1lh] min-h-0! min-w-0 px-xxs! sm:min-w-0"
                                  aria-label={t("sourcePhoneTooltip")}
                                />
                              }
                            >
                              <Phone />
                            </TooltipTrigger>
                            <TooltipContent>{t("sourcePhoneTooltip")}</TooltipContent>
                          </Tooltip>
                        )}
                        <TestBadge reservationId={reservation.id} />
                        {/* Payment and contract: here until the list is wide
                            enough to give them a column */}
                        <span className="contents @5xl/list:hidden">{paymentFacts}</span>
                      </div>

                      {/* Who, what, then when: one line from a medium width */}
                      <div className="flex flex-col gap-xs text-body-m @3xl/list:flex-row @3xl/list:flex-wrap @3xl/list:items-center @3xl/list:gap-x-xl">
                        {/* Customer & Items */}
                        <div className="flex min-w-0 flex-col gap-xs sm:flex-row sm:items-center sm:gap-l @3xl/list:max-w-full @3xl/list:shrink-0">
                          {reservation.customer && (
                            <ReservationCustomerPreview
                              customer={reservation.customer}
                              currency={currency}
                              timezone={storeTimezone}
                            />
                          )}
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="cursor-help truncate text-muted-foreground" />
                              }
                            >
                              {itemsText}
                            </TooltipTrigger>
                            <TooltipContent side="bottom" className="max-w-[300px]">
                              <ReservationItemsTooltipList items={reservation.items} />
                            </TooltipContent>
                          </Tooltip>
                        </div>

                        {/* Dates, beside who and what until they get a column */}
                        <ReservationCardDates
                          layout="inline"
                          startDate={reservation.startDate}
                          endDate={reservation.endDate}
                          timezone={storeTimezone}
                          locale={formatLocale}
                          now={now}
                          todayOperation={todayOperation}
                          className="@5xl/list:hidden"
                        />
                      </div>
                    </div>

                    {/* Wide list: when, as its own column */}
                    <ReservationCardDates
                      layout="column"
                      startDate={reservation.startDate}
                      endDate={reservation.endDate}
                      timezone={storeTimezone}
                      locale={formatLocale}
                      now={now}
                      todayOperation={todayOperation}
                      className="hidden row-span-2 self-center text-body-m @5xl/list:grid"
                    />

                    {/* Wide list: the money and the contract, as facts */}
                    <div className="hidden row-span-2 min-w-0 flex-col items-start gap-xs self-center @5xl/list:flex">
                      {paymentFacts}
                    </div>

                    {/* What it takes, recognised at a glance; the tooltip
                        lists each item and its quantity. On a phone a pile of
                        photos left the details too narrow: the items line
                        under the name says what it takes. From a medium width
                        it stands beside the amount and the buttons. Room on
                        both sides for the tilted photos, which fan out as the
                        card is hovered. */}
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span className="mx-m flex cursor-help self-start py-xs max-sm:hidden @3xl/list:row-span-2 @3xl/list:self-center" />
                        }
                      >
                        <ProductPile
                          size="lg"
                          products={reservation.items.map((item) => ({
                            key: item.product?.id ?? item.id,
                            src: item.product?.images?.[0],
                          }))}
                        />
                      </TooltipTrigger>
                      <TooltipContent side="bottom" className="max-w-[300px]">
                        <ReservationItemsTooltipList items={reservation.items} />
                      </TooltipContent>
                    </Tooltip>

                    {/* The amount */}
                    <div className="flex items-center gap-l self-start justify-self-end @3xl/list:min-w-52 @3xl/list:justify-end">
                      <span className="font-heavy text-body-l">
                        {formatCurrency(
                          parseFloat(reservation.totalAmount),
                          reservation.currency || currency,
                          formatLocale,
                        )}
                      </span>
                      <ChevronRight className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>

                    {/* Actions: under the amount; across the foot on a phone.
                        One row of buttons whatever the status, its height
                        kept when a status has none, so every card matches. */}
                    <div
                      className={cn(
                        "col-span-2 flex items-center gap-m *:flex-1 sm:col-start-2 sm:min-h-9 sm:justify-end sm:self-end sm:*:flex-none @3xl/list:col-span-1 @3xl/list:col-start-3 @5xl/list:col-start-5",
                        !(isPending || isQuote || isConfirmed || isOngoing || rebookCustomerId) &&
                          "max-sm:hidden",
                      )}
                    >
                      {/* A request: refuse, or accept, the decision the list asks for */}
                      {isPending && !hasPendingOnlinePayment && (
                        <>
                          <Button
                            variant="outline"
                            className="gap-s"
                            touch
                            onClick={(e) => openRejectDialog(e, reservation)}
                            disabled={isLoading}
                          >
                            <XCircle className="h-3.5 w-3.5 text-muted-foreground" />
                            {t("actions.reject")}
                          </Button>
                          <Button
                            variant="default"
                            className="gap-s"
                            touch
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

                      {/* A quote: confirm it without waiting for the customer */}
                      {isQuote && (
                        <Button
                          variant="outline"
                          className="gap-s"
                          touch
                          onClick={(e) => handleStatusChange(e, reservation, "confirmed")}
                          disabled={isLoading}
                          isPending={loadingAction === `${reservation.id}-confirmed`}
                        >
                          <CheckCircle data-slot="icon" className="h-3.5 w-3.5" />
                          {t("quoteCard.confirm")}
                        </Button>
                      )}

                      {isConfirmed && (
                        <Button
                          variant="outline"
                          className="gap-s"
                          touch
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
                          touch
                          onClick={(e) => handleStatusChange(e, reservation, "completed")}
                          disabled={isLoading}
                          isPending={loadingAction === `${reservation.id}-completed`}
                        >
                          <ArrowDownRight data-slot="icon" className="h-3.5 w-3.5" />
                          {t("actions.markReturned")}
                        </Button>
                      )}

                      {/* Over, or never happened: a new reservation for the
                          same customer, as from their page */}
                      {rebookCustomerId && (
                        <Button
                          variant="outline"
                          className="gap-s"
                          touch
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            router.push(
                              `/dashboard/reservations/new?customerId=${rebookCustomerId}&source=reservations_page`,
                            );
                          }}
                        >
                          <RotateCcw data-slot="icon" className="h-3.5 w-3.5" />
                          {t("actions.rebook")}
                        </Button>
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
