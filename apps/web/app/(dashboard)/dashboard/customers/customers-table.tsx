"use client";

import type { CustomerFieldDefinition, CustomerFieldValues } from "@louez/types";

import { CustomerFieldValue } from "@/components/dashboard/customers/customer-field-value";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";
import { Mail, Phone, MapPin, Building2 } from "lucide-react";
import { useState, type MouseEvent } from "react";

import { Button } from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { EmailContactPopover } from "@/components/dashboard/email-contact-popover";
import { PhoneContactPopover } from "@/components/dashboard/phone-contact-popover";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFormatMoney } from "@/hooks/use-format-money";
import { formatStoreDate } from "@/lib/utils/store-date";
import { cn } from "@louez/utils";
import { CustomerListFieldsLine } from "./customer-list-fields-line";
import { CustomerRowMenu, type CustomerLinkProps } from "./customer-row-menu";
import { CustomersMobileList } from "./customers-mobile-list";
import { DeleteCustomerDialog } from "./delete-customer-dialog";
import { getCustomerListName } from "./util.customer-list";

export interface Customer {
  id: string;
  customerType: "individual" | "business";
  email: string;
  firstName: string;
  lastName: string;
  companyName: string | null;
  phone: string | null;
  city: string | null;
  createdAt: Date | string;
  reservationCount: number;
  totalSpent: string;
  lastReservation: Date | string | null;
  /** Values of the custom fields shown as columns; absent in the landing demos. */
  customFields?: CustomerFieldValues;
}

// Custom columns (w-40 each) only show once Client and Contact keep about
// 200px each next to the fixed columns; until then, and from four of them on,
// their values sit in a small line under the customer's name.
const LIST_FIELDS_LAYOUT = [
  { column: "", line: "" },
  { column: "hidden @[64rem]/customers:table-cell", line: "@[64rem]/customers:hidden" },
  { column: "hidden @[74rem]/customers:table-cell", line: "@[74rem]/customers:hidden" },
  { column: "hidden @[84rem]/customers:table-cell", line: "@[84rem]/customers:hidden" },
];

interface CustomersTableProps {
  customers: Customer[];
  /** Custom fields the store chose to show as columns. */
  listFields?: CustomerFieldDefinition[];
  readOnly?: boolean;
  onOpenCustomer?: (customer: Customer) => void;
  getCustomerHref?: (customer: Customer) => string;
}

export const CustomersTable = ({
  customers,
  listFields = [],
  readOnly = false,
  onOpenCustomer,
  getCustomerHref,
}: CustomersTableProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  const timezone = useStoreTimezone();
  const { intl: formatLocale } = useFormatLocale();
  const formatMoney = useFormatMoney();
  const router = useRouter();
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // The whole row opens the record, like the reservations table; the name
  // stays a real link (new tab, keyboard), the contact and menu cells keep
  // their own clicks.
  const openCustomer = (customer: (typeof customers)[number]) => {
    if (readOnly || onOpenCustomer) onOpenCustomer?.(customer);
    else router.push(getCustomerHref?.(customer) ?? `/dashboard/customers/${customer.id}`);
  };

  const getLinkProps = (customer: Customer): CustomerLinkProps => ({
    href: getCustomerHref?.(customer) ?? (readOnly ? "#" : `/dashboard/customers/${customer.id}`),
    prefetch: readOnly || onOpenCustomer ? false : undefined,
    onClick: (event: MouseEvent<HTMLAnchorElement>) => {
      event.stopPropagation();
      if (readOnly || onOpenCustomer) {
        event.preventDefault();
        onOpenCustomer?.(customer);
      }
    },
  });

  const fieldsLayout = LIST_FIELDS_LAYOUT[listFields.length] ?? { column: "hidden", line: "" };

  const askDelete = (customer: Customer) => {
    if (readOnly) return;
    setDeleteTarget(customer);
    setDeleteOpen(true);
  };

  if (customers.length === 0) {
    return (
      <HomeEmptyState
        illustration="customers"
        title={t("emptyState.title")}
        description={t("emptyState.description")}
        action={
          <Button
            variant="outline"
            disabled={readOnly}
            render={
              readOnly ? undefined : <Link href="/dashboard/customers/new?source=customers_page" />
            }
          >
            {t("addCustomer")}
          </Button>
        }
      />
    );
  }

  return (
    <>
      {/* The layout follows the room the list gets (sidebar open or folded),
          not the window: a table when its columns fit, the cards otherwise,
          so the list never scrolls sideways. */}
      <div className="@container/customers">
        <div className={cn(LIST_TABLE_FRAME, "hidden @[50rem]/customers:block")}>
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead>{t("customer")}</TableHead>
                <TableHead>{t("contact")}</TableHead>
                {listFields.map((field) => (
                  <TableHead
                    key={field.id}
                    title={field.label}
                    className={cn("w-40 truncate", fieldsLayout.column)}
                  >
                    {field.label}
                  </TableHead>
                ))}
                <TableHead className="w-28 text-center">{t("totalReservations")}</TableHead>
                <TableHead className="w-32 text-right">{t("totalSpent")}</TableHead>
                <TableHead className="w-44">{t("lastReservation")}</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{tCommon("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((customer) => (
                <TableRow
                  key={customer.id}
                  className="cursor-pointer"
                  onClick={() => openCustomer(customer)}
                >
                  <TableCell>
                    <div className="min-w-0 space-y-xs">
                      {customer.customerType === "business" && customer.companyName ? (
                        <>
                          <Link
                            {...getLinkProps(customer)}
                            data-customer-link={customer.id}
                            title={customer.companyName}
                            className="flex min-w-0 items-center gap-s font-medium hover:underline"
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            <span className="truncate">{customer.companyName}</span>
                          </Link>
                          <div className="truncate text-body-m text-muted-foreground">
                            {customer.firstName} {customer.lastName}
                          </div>
                        </>
                      ) : (
                        <Link
                          {...getLinkProps(customer)}
                          data-customer-link={customer.id}
                          title={getCustomerListName(customer)}
                          className="block truncate font-medium hover:underline"
                        >
                          {customer.firstName} {customer.lastName}
                        </Link>
                      )}
                      {customer.city && (
                        <div className="flex min-w-0 items-center gap-xs text-body-m text-muted-foreground">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate">{customer.city}</span>
                        </div>
                      )}
                      {listFields.length > 0 && (
                        <CustomerListFieldsLine
                          fields={listFields}
                          values={customer.customFields}
                          className={fieldsLayout.line}
                        />
                      )}
                    </div>
                  </TableCell>
                  <TableCell onClick={(event) => event.stopPropagation()} className="cursor-auto">
                    <div className="min-w-0 space-y-xs">
                      <div
                        className="flex min-w-0 items-center gap-xs text-body-m"
                        title={customer.email}
                      >
                        <Mail className="h-3 w-3 shrink-0 text-muted-foreground" />
                        <EmailContactPopover
                          disabled={readOnly}
                          email={customer.email}
                          className="min-w-0 truncate text-left text-foreground"
                        />
                      </div>
                      {customer.phone && (
                        <div className="flex min-w-0 items-center gap-xs text-body-m">
                          <Phone className="h-3 w-3 shrink-0 text-muted-foreground" />
                          <PhoneContactPopover
                            disabled={readOnly}
                            phone={customer.phone}
                            className="min-w-0 truncate text-left text-foreground"
                          />
                        </div>
                      )}
                    </div>
                  </TableCell>
                  {listFields.map((field) => (
                    <TableCell key={field.id} className={cn("text-body-m", fieldsLayout.column)}>
                      <div className="flex min-w-0">
                        {customer.customFields?.[field.id] ? (
                          <CustomerFieldValue
                            definition={field}
                            value={customer.customFields[field.id] ?? ""}
                          />
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </div>
                    </TableCell>
                  ))}
                  <TableCell
                    className={cn(
                      "text-center tabular-nums",
                      customer.reservationCount === 0 && "text-muted-foreground",
                    )}
                  >
                    {customer.reservationCount}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatMoney(Number.parseFloat(customer.totalSpent))}
                  </TableCell>
                  <TableCell>
                    <span className="text-body-m text-muted-foreground">
                      {customer.lastReservation
                        ? formatStoreDate(
                            customer.lastReservation,
                            timezone,
                            "SHORT_DATE",
                            formatLocale,
                          )
                        : "-"}
                    </span>
                  </TableCell>
                  <TableCell onClick={(event) => event.stopPropagation()} className="cursor-auto">
                    <CustomerRowMenu
                      customerId={customer.id}
                      reservationCount={customer.reservationCount}
                      linkProps={getLinkProps(customer)}
                      readOnly={readOnly}
                      onDelete={() => askDelete(customer)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="@[50rem]/customers:hidden">
          <CustomersMobileList
            customers={customers}
            listFields={listFields}
            readOnly={readOnly}
            getLinkProps={getLinkProps}
            onDelete={askDelete}
          />
        </div>
      </div>

      {deleteTarget && (
        <DeleteCustomerDialog
          customer={{
            id: deleteTarget.id,
            displayName: getCustomerListName(deleteTarget),
            reservationCount: deleteTarget.reservationCount,
          }}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      )}
    </>
  );
};
