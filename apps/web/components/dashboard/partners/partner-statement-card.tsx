"use client";

import { type ReactNode, useId, useState } from "react";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Download } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { PartnerBooking, PartnerStatement } from "@louez/api/contracts/partners";
import {
  Badge,
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  toastManager,
} from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { formatCurrency } from "@louez/utils";

import { useStoreHasPermission } from "@/contexts/store-context";
import { downloadFile } from "@/lib/native/capabilities";
import { apiErrorKey } from "@/lib/orpc/errors";
import { partnersMutations, partnersQueries } from "@/lib/queries/partners.queries";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { PartnerAdjustDialog } from "./partner-adjust-dialog";
import { PartnerBookingRow } from "./partner-booking-row";
import type { usePartnersAnalytics } from "./use-partners-analytics";
import { buildPartnerStatementCsv, partnerStatementFileName } from "./util.partner-csv";

interface PartnerStatementCardProps {
  statement: PartnerStatement;
  months: readonly string[];
  /** Among `months`, those that still owe the partner something (read with the statement). */
  dueMonths: readonly string[];
  onMonthChange: (month: string) => void;
  analytics: ReturnType<typeof usePartnersAnalytics>;
  /**
   * What sits between the figure and the reservations: the partner's terms
   * and link. Beside both on a wide screen, between them on a phone.
   */
  aside?: ReactNode;
}

/**
 * A month's statement, as two cards: what is left to pay (and how it adds
 * up: due, paid, upcoming, the payments marked), with marking it paid; then
 * the reservations behind it, their export and the rules. The parent lays
 * them out in its grid (`@3xl/partner:` columns), with `aside` between them.
 */
export const PartnerStatementCard = ({
  statement,
  months,
  dueMonths: dueMonthList,
  onMonthChange,
  analytics,
  aside,
}: PartnerStatementCardProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.partners.statement");
  const tPartners = useTranslations("dashboard.partners");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const queryClient = useQueryClient();
  const canManage = useStoreHasPermission("manage_settings");
  const [confirmPaid, setConfirmPaid] = useState(false);
  // One key per attempt at marking the month paid, made when its confirmation
  // opens: a retry of that attempt (a lost answer, a second click) sends it
  // again and records nothing more.
  const [paidAttempt, setPaidAttempt] = useState<string>();
  const [adjusting, setAdjusting] = useState<PartnerBooking | null>(null);
  // The month picker is named by the card's title (« Relevé »): a combobox takes no name from its value.
  const titleId = useId();
  const { totals, currency, partner } = statement;
  // Which months still owe the partner something, read with the statement in
  // one request: a forgotten month shows in the picker instead of hiding
  // behind the current one.
  const dueMonths = new Set(dueMonthList);
  const otherMonthDue = [...dueMonths].some((month) => month !== statement.month);
  const money = (amount: number) => formatCurrency(amount, currency, formatLocale);

  const monthLabel = (month: string) => {
    const [year, index] = month.split("-").map(Number);
    return format.dateTime(new Date(Date.UTC(year, index - 1, 1)), {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  };

  const onError = (error: unknown) => {
    const key = apiErrorKey(error);
    toastManager.add({
      title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
      type: "error",
    });
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: partnersQueries.key() });

  const markPaid = useMutation({
    ...partnersMutations.markMonthPaid(paidAttempt),
    onSuccess: () => {
      analytics.monthPaid(totals.bookings);
      setConfirmPaid(false);
      void refresh();
    },
    onError: (error) => {
      onError(error);
      // Another tab or member settled the month meanwhile: show it as it is.
      void refresh();
    },
  });
  const cancelPayout = useMutation({
    ...partnersMutations.cancelPayout(),
    onSuccess: () => void refresh(),
    onError,
  });
  const removeBooking = useMutation({
    ...partnersMutations.setForReservation(),
    onSuccess: () => {
      analytics.reservationChanged("removed");
      toastManager.add({ title: t("removed"), type: "success" });
      void refresh();
    },
    onError,
  });

  const exportCsv = () => {
    const csv = buildPartnerStatementCsv(statement, {
      headers: {
        number: t("csv.number"),
        startDate: t("csv.startDate"),
        endDate: t("csv.endDate"),
        base: t("csv.base"),
        rule: t("csv.rule"),
        commission: t("csv.commission"),
        state: t("csv.state"),
        note: t("csv.note"),
      },
      states: {
        upcoming: t("states.upcoming"),
        due: t("states.due"),
        cancelled: t("states.cancelled"),
      },
    });
    // A download in a browser, the phone's share sheet inside the Louez app.
    downloadFile(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      partnerStatementFileName(partner.code, statement.month),
    ).then(
      () => analytics.statementExported(),
      () => toastManager.add({ title: tErrors("generic"), type: "error" }),
    );
  };

  const paidShare = totals.due > 0 ? Math.min(1, Math.max(0, totals.paid / totals.due)) : 0;
  const settled = totals.due > 0 && totals.remaining <= 0;

  return (
    <>
      {/* What the store owes this month, first: the figure to settle, then how it adds up. */}
      <Card className="gap-zero p-xl sm:p-xxl @3xl/partner:col-start-1 @3xl/partner:row-start-1">
        <div className="flex items-center justify-between gap-l">
          <h2 id={titleId} className="font-heavy">
            {t("title")}
          </h2>
          <Select
            value={statement.month}
            items={months.map((month) => ({ value: month, label: monthLabel(month) }))}
            onValueChange={(value) => value && onMonthChange(value)}
          >
            <SelectTrigger
              size="sm"
              aria-labelledby={titleId}
              className="relative w-auto min-w-36 first-letter:uppercase"
            >
              <SelectValue />
              {/* Another month still owes: the picker says so before it opens. */}
              {otherMonthDue && (
                <span
                  aria-hidden
                  className="bg-info ring-card absolute -top-1 -right-1 size-2.5 corner-full ring-2"
                />
              )}
            </SelectTrigger>
            <SelectContent>
              {months.map((month) => (
                <SelectItem key={month} value={month}>
                  <span className="flex w-full items-center justify-between gap-l">
                    <span className="first-letter:uppercase">{monthLabel(month)}</span>
                    {dueMonths.has(month) && (
                      <Badge size="sm" variant="warning">
                        {t("states.due")}
                      </Badge>
                    )}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="mt-xl flex flex-col gap-xl sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="text-muted-foreground text-body-m">{t("remaining")}</p>
            <p className="flex items-center gap-m text-display-s font-heavy tabular-nums">
              {money(totals.remaining)}
              {settled && (
                <span
                  aria-hidden
                  className="bg-success grid size-6 place-items-center corner-full text-white"
                >
                  <Check className="size-3.5" strokeWidth={3} />
                </span>
              )}
            </p>
          </div>
          {totals.remaining > 0 && (
            <Button
              className="max-sm:w-full"
              touch
              onClick={() => {
                setPaidAttempt(crypto.randomUUID());
                setConfirmPaid(true);
              }}
              disabled={!canManage}
            >
              <Check />
              {t("markPaid")}
            </Button>
          )}
        </div>

        {totals.due > 0 && (
          <div aria-hidden className="bg-muted mt-xl h-1.5 overflow-hidden corner-full">
            <div
              className="bg-primary h-full corner-full transition-[width] duration-500"
              style={{ width: `${paidShare * 100}%` }}
            />
          </div>
        )}

        {/* Due and paid are term/value pairs; the upcoming amount and the visits are
            plain lines beside them (a <dl> only holds dt/dd groups). */}
        <div className="mt-l flex flex-wrap gap-x-xxl gap-y-xs text-body-m">
          <DescriptionList className="flex-row flex-wrap gap-x-xxl gap-y-xs">
            <DescriptionItem className="justify-start gap-s">
              <DescriptionTerm>{t("due")}</DescriptionTerm>
              <DescriptionDetails>{money(totals.due)}</DescriptionDetails>
            </DescriptionItem>
            <DescriptionItem className="justify-start gap-s">
              <DescriptionTerm>{t("paid")}</DescriptionTerm>
              <DescriptionDetails>{money(totals.paid)}</DescriptionDetails>
            </DescriptionItem>
          </DescriptionList>
          {totals.upcoming > 0 && (
            <p className="text-muted-foreground tabular-nums">
              {t("upcoming", { amount: money(totals.upcoming) })}
            </p>
          )}
          <p className="text-muted-foreground tabular-nums">
            {t("visits", { count: totals.visits })}
          </p>
        </div>

        {statement.payouts.length > 0 && (
          <ul className="bg-muted/60 mt-xl space-y-xxs corner-xl px-l py-s text-body-m">
            {statement.payouts.map((payout) => (
              <li key={payout.id} className="flex items-center justify-between gap-m">
                <span className="flex min-w-0 items-center gap-m">
                  <Check aria-hidden className="text-success size-3.5 shrink-0" strokeWidth={2.6} />
                  <span className="truncate tabular-nums">
                    {t("payout", {
                      amount: money(payout.amount),
                      date: format.dateTime(payout.paidAt, { dateStyle: "medium" }),
                    })}
                  </span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground -mr-m"
                  disabled={!canManage || cancelPayout.isPending}
                  onClick={() => cancelPayout.mutate({ payoutId: payout.id })}
                >
                  {t("cancelPayout")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {aside}

      {/* The reservations behind the figure, then the rules they follow. */}
      <Card className="gap-zero overflow-hidden p-zero @3xl/partner:col-start-1 @3xl/partner:row-start-2">
        <div className="flex items-center justify-between gap-l px-xl pt-xl pb-m sm:px-xxl">
          <h2 className="font-heavy">{tPartners("bookings", { count: totals.bookings })}</h2>
          <Button
            variant="ghost"
            size="sm"
            className="-mr-m"
            onClick={exportCsv}
            disabled={statement.bookings.length === 0}
          >
            <Download />
            {t("export")}
          </Button>
        </div>

        {statement.bookings.length === 0 ? (
          <p className="text-muted-foreground px-xl pt-xl pb-[calc(var(--space-xxl)*4/3)] text-center text-body-m sm:px-xxl">
            {t("empty")}
          </p>
        ) : (
          <ul className="divide-y">
            {statement.bookings.map((booking) => (
              <PartnerBookingRow
                key={booking.reservationId}
                booking={booking}
                currency={currency}
                canManage={canManage}
                onAdjust={() => setAdjusting(booking)}
                onRemove={() =>
                  removeBooking.mutate({ reservationId: booking.reservationId, partnerId: null })
                }
              />
            ))}
          </ul>
        )}

        <p className="text-muted-foreground bg-muted/50 px-xl py-xl text-body-s sm:px-xxl">
          {t("rules")}
        </p>
      </Card>

      <AlertDialog open={confirmPaid} onOpenChange={setConfirmPaid}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("markPaidTitle", {
                amount: money(totals.remaining),
                month: monthLabel(statement.month),
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("markPaidDescription", { partner: partner.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button type="button" variant="outline" />}>
              {t("cancel")}
            </AlertDialogClose>
            <Button
              isPending={markPaid.isPending}
              onClick={() => markPaid.mutate({ partnerId: partner.id, month: statement.month })}
            >
              {t("markPaid")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PartnerAdjustDialog
        key={adjusting?.reservationId ?? "none"}
        booking={adjusting}
        currency={currency}
        onClose={() => setAdjusting(null)}
        onAdjusted={(removed) =>
          analytics.reservationChanged(removed ? "adjustment_removed" : "adjusted")
        }
      />
    </>
  );
};
