import { Pagination } from "@/components/ui/pagination";

import { PURCHASE_INVOICES_PAGE_SIZE } from "./queries";

type PurchaseInvoicesPaginationProps = {
  page: number;
  pageCount: number;
  totalCount: number;
};

/**
 * The inbox has no filters, so the page number is the whole query string —
 * plain links keep this a server component and keep the pages linkable.
 */
export const PurchaseInvoicesPagination = ({
  page,
  pageCount,
  totalCount,
}: PurchaseInvoicesPaginationProps) => {
  if (pageCount <= 1) return null;

  return (
    <Pagination
      page={page}
      pageSize={PURCHASE_INVOICES_PAGE_SIZE}
      totalCount={totalCount}
      pageHref={{ pathname: "/dashboard/purchase-invoices" }}
    />
  );
};
