import { PageHeaderSkeleton } from "@louez/ui/components/page-header";

import { PurchaseInvoicesTableSkeleton } from "./purchase-invoices-table-skeleton";

const PurchaseInvoicesLoading = () => (
  <div className="mx-auto max-w-6xl space-y-xxl">
    <PageHeaderSkeleton actions={1} />
    <PurchaseInvoicesTableSkeleton />
  </div>
);

export default PurchaseInvoicesLoading;
