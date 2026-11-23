"use client";

import Link from "next/link";

import { format } from "date-fns";
import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldDefinition } from "@louez/types";
import { Badge, Card } from "@louez/ui";

import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { useFormatMoney } from "@/hooks/use-format-money";
import { formatPhoneForDisplay } from "@/lib/sms/phone";

import { CustomerListFieldsLine } from "./customer-list-fields-line";
import { CustomerRowMenu, type CustomerLinkProps } from "./customer-row-menu";
import type { Customer } from "./customers-table";
import { getCustomerListName } from "./util.customer-list";

interface CustomersMobileListProps {
  customers: Customer[];
  listFields?: CustomerFieldDefinition[];
  readOnly: boolean;
  getLinkProps: (customer: Customer) => CustomerLinkProps;
  onDelete: (customer: Customer) => void;
}

/**
 * The list where the table has no room: one card per customer with what is
 * used on the go (who, where, how to reach them, how much they rent). The
 * whole card opens the record. A phone keeps to that; wider (a tablet, a
 * narrow window) the card also shows the e-mail, the last reservation and the
 * custom columns, so nothing of the table is lost.
 */
export const CustomersMobileList = ({
  customers,
  listFields = [],
  readOnly,
  getLinkProps,
  onDelete,
}: CustomersMobileListProps) => {
  const tReservations = useTranslations("dashboard.reservations");
  const t = useTranslations("dashboard.customers");
  const formatMoney = useFormatMoney();
  const { dateFns: dateLocale } = useFormatLocale();

  return (
    <Card render={<ul />} className="@container/cards divide-y overflow-hidden">
      {customers.map((customer) => {
        const isBusiness = customer.customerType === "business" && Boolean(customer.companyName);
        const details = [
          isBusiness ? `${customer.firstName} ${customer.lastName}`.trim() : null,
          customer.city,
          customer.phone ? formatPhoneForDisplay(customer.phone) : null,
        ].filter(Boolean);
        // Shown wider than a phone: the e-mail gives way, the date stays whole.
        const hasEmail = !isPlaceholderCustomerEmail(customer.email);
        const wideEmail = details.length > 0 && hasEmail ? customer.email : null;
        const lastReservation = customer.lastReservation
          ? `${t("lastReservation")} ${format(new Date(customer.lastReservation), "dd MMM yyyy", { locale: dateLocale })}`
          : null;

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
                {details.length > 0
                  ? details.join(" · ")
                  : hasEmail
                    ? customer.email
                    : tReservations("emailNotProvided")}
              </p>
              {(wideEmail || lastReservation) && (
                <p className="text-muted-foreground hidden min-w-0 gap-1 text-sm whitespace-nowrap @[26rem]/cards:flex">
                  {wideEmail && <span className="truncate">{wideEmail}</span>}
                  {wideEmail && lastReservation && <span aria-hidden>·</span>}
                  {lastReservation && <span className="shrink-0">{lastReservation}</span>}
                </p>
              )}
              {listFields.length > 0 && (
                <CustomerListFieldsLine
                  fields={listFields}
                  values={customer.customFields}
                  className="hidden @[26rem]/cards:flex"
                />
              )}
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
