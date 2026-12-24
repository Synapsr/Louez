"use client";

import { createColumnHelper, useTable, type SortingState } from "@tanstack/react-table";
import { useFormatter, useTranslations } from "next-intl";
import { parseAsBoolean, parseAsInteger, parseAsStringLiteral, useQueryStates } from "nuqs";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { DataTableSortHead, sortableTableFeatures } from "@/components/dashboard/shared/data-table";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { ReceivedInvoiceListItem } from "./queries";
import { PurchaseInvoiceActionBadge } from "./purchase-invoice-action-badge";
import { PurchaseInvoiceActions } from "./purchase-invoice-actions";
import { PurchaseInvoiceStatusBadge } from "./purchase-invoice-status-badge";
import {
  PURCHASE_INVOICE_SORTS,
  parseReceivedInvoiceIssueDate,
  type PurchaseInvoiceSort,
} from "./util.purchase-invoices";

const column = createColumnHelper<typeof sortableTableFeatures, ReceivedInvoiceListItem>();

/**
 * The sortable columns. The server sorts, across every page (`manualSorting`):
 * TanStack only drives the heads; the cells stay hand-written below.
 */
const columns = column.columns([
  column.accessor((invoice) => invoice.sellerName, { id: "seller", sortFn: "words" }),
  column.accessor((invoice) => invoice.number, { id: "number", sortFn: "words" }),
  column.accessor((invoice) => invoice.issueDate, {
    id: "issueDate",
    sortFn: "basic",
    sortDescFirst: true,
  }),
  column.accessor((invoice) => Number(invoice.totalInclTax), {
    id: "total",
    sortFn: "basic",
    sortDescFirst: true,
  }),
  column.accessor((invoice) => invoice.latestStatus ?? "", { id: "status", sortFn: "words" }),
  column.accessor((invoice) => invoice.ourAction, { id: "response", sortFn: "words" }),
]);

type PurchaseInvoicesTableProps = {
  invoices: ReceivedInvoiceListItem[];
};

/**
 * The inbox itself, in the dashboard's list frame: one row per supplier
 * invoice received through Super PDP. Each head but the actions sorts, in
 * the URL (`?sort=&desc=`), and the server reads the page in that order.
 */
export const PurchaseInvoicesTable = ({ invoices }: PurchaseInvoicesTableProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.purchaseInvoices.columns");
  const format = useFormatter();
  // Not shallow: the server reads the sorted page.
  const [{ sort, desc }, setSorting] = useQueryStates(
    {
      sort: parseAsStringLiteral(PURCHASE_INVOICE_SORTS),
      desc: parseAsBoolean,
      page: parseAsInteger,
    },
    { shallow: false },
  );
  // Newest first, as the server sends them, until a head is clicked.
  const sorting: SortingState = sort ? [{ id: sort, desc: desc ?? true }] : [];
  const table = useTable({
    features: sortableTableFeatures,
    columns,
    data: invoices,
    getRowId: (invoice) => invoice.id,
    state: { sorting },
    manualSorting: true,
    onSortingChange: (updater) => {
      const [next] = typeof updater === "function" ? updater(sorting) : updater;
      void setSorting({
        sort: (next?.id as PurchaseInvoiceSort | undefined) ?? null,
        desc: next ? next.desc : null,
        // Another order, the list starts over.
        page: null,
      });
    },
  });
  const head = (id: PurchaseInvoiceSort) => table.getColumn(id)!;

  return (
    <div className={LIST_TABLE_FRAME}>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <DataTableSortHead column={head("seller")}>{t("seller")}</DataTableSortHead>
              <DataTableSortHead column={head("number")}>{t("number")}</DataTableSortHead>
              <DataTableSortHead column={head("issueDate")}>{t("issueDate")}</DataTableSortHead>
              <DataTableSortHead column={head("total")} align="end">
                {t("totalInclTax")}
              </DataTableSortHead>
              <DataTableSortHead column={head("status")}>{t("status")}</DataTableSortHead>
              <DataTableSortHead column={head("response")}>{t("ourAction")}</DataTableSortHead>
              <TableHead className="text-right">{t("actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map(({ original: invoice }) => (
              <TableRow key={invoice.id}>
                <TableCell>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{invoice.sellerName}</div>
                    <div className="text-muted-foreground truncate text-body-m">
                      {invoice.sellerIdentifier}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="font-medium">{invoice.number}</TableCell>
                <TableCell className="text-muted-foreground whitespace-nowrap">
                  {format.dateTime(parseReceivedInvoiceIssueDate(invoice.issueDate), {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </TableCell>
                <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                  {formatCurrency(Number(invoice.totalInclTax), invoice.currency, formatLocale)}
                </TableCell>
                <TableCell>
                  <PurchaseInvoiceStatusBadge latestStatus={invoice.latestStatus} />
                </TableCell>
                <TableCell>
                  <PurchaseInvoiceActionBadge ourAction={invoice.ourAction} />
                </TableCell>
                <TableCell>
                  <PurchaseInvoiceActions
                    invoiceNumber={invoice.number}
                    ourAction={invoice.ourAction}
                    receivedInvoiceId={invoice.id}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
