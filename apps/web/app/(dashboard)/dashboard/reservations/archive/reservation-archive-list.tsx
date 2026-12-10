"use client";

import Link from "next/link";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { TestBadge } from "@/components/dashboard/test-reservation/test-badge";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { createDashboardReservationHref } from "@/lib/dashboard/util.reservation-navigation";
import { formatStoreDate, formatStoreDateRange } from "@/lib/utils/store-date";

import { STATUS_CONFIG } from "../reservations-utils";
import type { ArchivedReservation } from "./reservation-archive.types";

interface ReservationArchiveListProps {
  items: ArchivedReservation[];
  timezone?: string;
  /** The archive's URL, for the reservation's page to send the user back to. */
  returnTo: string;
}

/**
 * The archived reservations of a page: a table from the small breakpoint up,
 * a card each on a phone. Each shows its own status, number, customer, rental
 * dates, total and what was paid of it, and when it was archived.
 */
export const ReservationArchiveList = ({
  items,
  timezone,
  returnTo,
}: ReservationArchiveListProps) => {
  const t = useTranslations("dashboard.reservations");
  const { intl: formatLocale } = useFormatLocale();

  const rows = items.map((item) => ({
    item,
    href: createDashboardReservationHref({ reservationId: item.id, returnTo }),
    customer: item.customer ? `${item.customer.firstName} ${item.customer.lastName}`.trim() : "—",
    dates: formatStoreDateRange(item.startDate, item.endDate, timezone, formatLocale),
    total: formatCurrency(Number(item.totalAmount), item.currency, formatLocale),
    paid: formatCurrency(Number(item.rentalPaid), item.currency, formatLocale),
    archivedOn: item.archivedAt
      ? formatStoreDate(item.archivedAt, timezone, "SHORT_DATE", formatLocale)
      : null,
    status: (
      <span className="flex items-center gap-1">
        <Badge variant={STATUS_CONFIG[item.status].badgeVariant}>
          {t(`status.${item.status}`)}
        </Badge>
        <TestBadge reservationId={item.id} />
      </span>
    ),
  }));

  return (
    <>
      <div className="hidden rounded-md border sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("number")}</TableHead>
              <TableHead>{t("customer")}</TableHead>
              <TableHead>{t("dates")}</TableHead>
              <TableHead>{t("archive.statusColumn")}</TableHead>
              <TableHead className="text-right">{t("total")}</TableHead>
              <TableHead>{t("archive.archivedOn")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ item, href, customer, dates, total, paid, archivedOn, status }) => (
              <TableRow key={item.id}>
                <TableCell className="font-mono text-sm font-medium">
                  <Link href={href} className="hover:underline">
                    #{item.number}
                  </Link>
                </TableCell>
                <TableCell>{customer}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{dates}</TableCell>
                <TableCell>{status}</TableCell>
                <TableCell className="text-right">
                  <div className="font-medium">{total}</div>
                  <div className="text-muted-foreground text-xs">
                    {t("archive.paid", { amount: paid })}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground whitespace-nowrap text-sm">
                  {archivedOn}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="space-y-3 sm:hidden">
        {rows.map(({ item, href, customer, dates, total, paid, archivedOn, status }) => (
          <li key={item.id}>
            <Link href={href} className="block">
              <Card className="hover:bg-muted/50 transition-colors">
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-medium">#{item.number}</span>
                      {status}
                    </div>
                    <p className="truncate text-sm font-medium">{customer}</p>
                    <p className="text-muted-foreground text-xs">{dates}</p>
                    <p className="text-sm">
                      <span className="font-medium">{total}</span>
                      <span className="text-muted-foreground">
                        {" · "}
                        {t("archive.paid", { amount: paid })}
                      </span>
                    </p>
                    {archivedOn && (
                      <p className="text-muted-foreground text-xs">
                        {t("archive.archivedOnDate", { date: archivedOn })}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
                </CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
};
