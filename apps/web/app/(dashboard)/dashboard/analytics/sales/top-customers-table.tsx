"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { ParticipantsSolidIcon } from "@louez/ui/icons";
import { formatCurrency } from "@louez/utils";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface TopCustomer {
  customerId: string;
  firstName: string;
  lastName: string;
  companyName: string | null;
  customerType: "individual" | "business";
  totalRevenue: string;
  paymentCount: number;
  reservationCount: number;
}

interface TopCustomersTableProps {
  customers: TopCustomer[];
  /** The store's current currency, the one these figures are counted in. */
  currency: string;
  readOnly?: boolean;
}

/** Gold / silver / bronze for the podium, muted numbers below. */
const RANK_VARIANTS = ["review", "expired", "pending"] as const;

/** Businesses go by their company name, everyone else by their own. */
const getDisplayName = (customer: TopCustomer) =>
  customer.customerType === "business" && customer.companyName
    ? customer.companyName
    : `${customer.firstName} ${customer.lastName}`;

export const TopCustomersTable = ({
  customers,
  currency,
  readOnly = false,
}: TopCustomersTableProps) => {
  const t = useTranslations("dashboard.statistics");
  const { intl: formatLocale } = useFormatLocale();

  if (customers.length === 0) {
    return <DashboardEmptyState icon={ParticipantsSolidIcon} description={t("noRevenueData")} />;
  }

  return (
    <div className="-mx-xs overflow-x-auto px-xs">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 sm:w-12.5">#</TableHead>
            <TableHead>{t("topCustomers.customer")}</TableHead>
            <TableHead className="hidden text-center md:table-cell">
              {t("topCustomers.reservations")}
            </TableHead>
            <TableHead className="hidden text-center md:table-cell">
              {t("topCustomers.payments")}
            </TableHead>
            <TableHead className="text-right">{t("topCustomers.revenue")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {customers.map((customer, index) => (
            <TableRow key={customer.customerId}>
              <TableCell className="font-medium">
                {index < RANK_VARIANTS.length ? (
                  <Badge variant={RANK_VARIANTS[index]} className="tabular-nums">
                    {index + 1}
                  </Badge>
                ) : (
                  <span className="text-muted-foreground tabular-nums">{index + 1}</span>
                )}
              </TableCell>
              {/* Below `md` the name takes what the figures leave (`w-full max-w-0`)
                  and the reservation and payment counts move under it, so the
                  amount always fits. */}
              <TableCell className="w-full max-w-0 md:w-auto md:max-w-55">
                <Link
                  href={readOnly ? "#" : `/dashboard/customers/${customer.customerId}`}
                  prefetch={readOnly ? false : undefined}
                  onClick={readOnly ? (event) => event.preventDefault() : undefined}
                  aria-disabled={readOnly || undefined}
                  title={getDisplayName(customer)}
                  className="focus-visible:ring-ring block truncate corner-s font-medium hover:underline focus-visible:ring-2 focus-visible:outline-none"
                >
                  {getDisplayName(customer)}
                </Link>
                {/* Each count stays whole: the pair wraps between them, never inside. */}
                <span className="text-muted-foreground block text-body-s whitespace-normal tabular-nums md:hidden">
                  <span className="whitespace-nowrap">
                    {t("reservationsCount", { count: customer.reservationCount })}
                  </span>{" "}
                  ·{" "}
                  <span className="whitespace-nowrap">
                    {t("paymentsCount", { count: customer.paymentCount })}
                  </span>
                </span>
              </TableCell>
              <TableCell className="hidden text-center tabular-nums md:table-cell">
                {customer.reservationCount}
              </TableCell>
              <TableCell className="text-muted-foreground hidden text-center tabular-nums md:table-cell">
                {customer.paymentCount}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums whitespace-nowrap">
                {formatCurrency(parseFloat(customer.totalRevenue), currency, formatLocale)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};
