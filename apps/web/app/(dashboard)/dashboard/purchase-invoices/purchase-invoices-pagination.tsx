import { Pagination } from "@/components/ui/pagination";

import { PURCHASE_INVOICES_PAGE_SIZE } from "./queries";

type PurchaseInvoicesPaginationProps = {
  page: number;
  pageCount: number;
  totalCount: number;
  /** The rest of the query (the sort), kept from page to page. */
  query?: Record<string, string>;
};

/**
 * The page number, with the sort kept —
 * plain links keep this a server component and keep the pages linkable.
 */
export const PurchaseInvoicesPagination = ({
  page,
  pageCount,
  totalCount,
  query,
}: PurchaseInvoicesPaginationProps) => {
  if (pageCount <= 1) return null;

  return (
    <Pagination
      page={page}
      pageSize={PURCHASE_INVOICES_PAGE_SIZE}
      totalCount={totalCount}
      pageHref={{
        pathname: "/dashboard/purchase-invoices",
        searchParams: query,
      }}
    />
  );
};
