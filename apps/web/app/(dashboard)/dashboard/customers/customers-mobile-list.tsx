"use client";

import Link from "next/link";

import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Card } from "@louez/ui";

import { useFormatMoney } from "@/hooks/use-format-money";
import { formatPhoneForDisplay } from "@/lib/sms/phone";

import { CustomerRowMenu, type CustomerLinkProps } from "./customer-row-menu";
import type { Customer } from "./customers-table";
import { getCustomerListName } from "./util.customer-list";

interface CustomersMobileListProps {
  customers: Customer[];
  readOnly: boolean;
  getLinkProps: (customer: Customer) => CustomerLinkProps;
  onDelete: (customer: Customer) => void;
}

/**
 * The list on a phone: one card per customer with what is used on the go
 * (who, where, how to reach them, how much they rent). The whole card opens
 * the record; custom columns and the last reservation stay on larger screens
 * and on the record.
 */
export const CustomersMobileList = ({
  customers,
  readOnly,
  getLinkProps,
  onDelete,
}: CustomersMobileListProps) => {
  const t = useTranslations("dashboard.customers");
  const formatMoney = useFormatMoney();

  return (
    <Card render={<ul />} className="divide-y overflow-hidden">
      {customers.map((customer) => {
        const isBusiness = customer.customerType === "business" && Boolean(customer.companyName);
        const details = [
          isBusiness ? `${customer.firstName} ${customer.lastName}`.trim() : null,
          customer.city,
          customer.phone ? formatPhoneForDisplay(customer.phone) : null,
        ].filter(Boolean);

        return (
          <li
            key={customer.id}
            className="has-[a:focus-visible]:bg-well active:bg-well relative flex items-center gap-2 py-2 ps-4 pe-1 transition-colors"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <Link
                {...getLinkProps(customer)}
                data-customer-link={customer.id}
                className="flex min-w-0 items-center gap-1.5 font-medium outline-none before:absolute before:inset-0"
              >
                {isBusiness && <Building2 className="text-muted-foreground size-3.5 shrink-0" />}
                <span className="truncate">{getCustomerListName(customer)}</span>
              </Link>
              <p className="text-muted-foreground truncate text-sm">
                {details.length > 0 ? details.join(" · ") : customer.email}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge variant="expired">
                <span className="sr-only">{t("totalReservations")} : </span>
                {customer.reservationCount}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">
                <span className="sr-only">{t("totalSpent")} : </span>
                {formatMoney(Number.parseFloat(customer.totalSpent))}
              </span>
            </div>
            <CustomerRowMenu
              customerId={customer.id}
              reservationCount={customer.reservationCount}
              linkProps={getLinkProps(customer)}
              readOnly={readOnly}
              onDelete={() => onDelete(customer)}
              triggerClassName="relative size-11 shrink-0"
            />
          </li>
        );
      })}
    </Card>
  );
};
