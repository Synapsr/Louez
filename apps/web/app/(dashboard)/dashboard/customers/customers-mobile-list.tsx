"use client";

import Link from "next/link";

import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldDefinition } from "@louez/types";
import { Card } from "@louez/ui";
import {
  List,
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemTitle,
  ListItemTrailing,
} from "@louez/ui/components/list";

import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { formatPhoneForDisplay } from "@/lib/sms/phone";
import { formatStoreDate } from "@/lib/utils/store-date";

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
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();

  return (
    <Card className="overflow-hidden">
      <List variant="divided" className="@container/cards">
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
            ? `${t("lastReservation")} ${formatStoreDate(customer.lastReservation, timezone, "SHORT_DATE", formatLocale)}`
            : null;

          return (
            // The whole row opens the record: its link stretches over it. Edge to
            // edge in the card, so square, and pressed rather than hovered (touch).
            <ListItem
              key={customer.id}
              interactive
              density="none"
              className="has-[a:focus-visible]:bg-muted active:bg-muted relative gap-m corner-zero py-m ps-xl pe-xs hover:bg-transparent"
            >
              <ListItemContent>
                <ListItemTitle
                  render={<Link {...getLinkProps(customer)} data-customer-link={customer.id} />}
                  className="gap-s font-medium outline-none before:absolute before:inset-0"
                >
                  {isBusiness && <Building2 className="text-muted-foreground size-3.5 shrink-0" />}
                  <span className="truncate">{getCustomerListName(customer)}</span>
                </ListItemTitle>
                <ListItemDescription render={<p />}>
                  <span className="truncate">
                    {details.length > 0
                      ? details.join(" · ")
                      : hasEmail
                        ? customer.email
                        : tReservations("emailNotProvided")}
                  </span>
                </ListItemDescription>
                {(wideEmail || lastReservation) && (
                  <ListItemDescription
                    render={<p />}
                    className="hidden gap-xs whitespace-nowrap @[26rem]/cards:flex"
                  >
                    {wideEmail && <span className="truncate">{wideEmail}</span>}
                    {wideEmail && lastReservation && <span aria-hidden>·</span>}
                    {lastReservation && <span className="shrink-0">{lastReservation}</span>}
                  </ListItemDescription>
                )}
                {listFields.length > 0 && (
                  <CustomerListFieldsLine
                    fields={listFields}
                    values={customer.customFields}
                    className="hidden @[26rem]/cards:flex"
                  />
                )}
              </ListItemContent>
              <ListItemTrailing className="flex flex-col items-end gap-xs">
                <span className="text-muted-foreground text-body-s tabular-nums">
                  <span className="sr-only">{t("totalReservations")} : </span>
                  {customer.reservationCount}
                </span>
                <span className="text-body-m font-heavy tabular-nums">
                  <span className="sr-only">{t("totalSpent")} : </span>
                  {formatMoney(Number.parseFloat(customer.totalSpent))}
                </span>
              </ListItemTrailing>
              <CustomerRowMenu
                customerId={customer.id}
                reservationCount={customer.reservationCount}
                linkProps={getLinkProps(customer)}
                readOnly={readOnly}
                onDelete={() => onDelete(customer)}
                triggerClassName="relative size-11 shrink-0"
              />
            </ListItem>
          );
        })}
      </List>
    </Card>
  );
};
