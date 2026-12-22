import { orpc } from "@/lib/orpc/react";

/** The store's answers to the invoices it receives, and its inbox read again on demand. */
export const purchaseInvoicesMutations = {
  acknowledge: () => orpc.dashboard.purchaseInvoices.acknowledge.mutationOptions(),
  accept: () => orpc.dashboard.purchaseInvoices.accept.mutationOptions(),
  refuse: () => orpc.dashboard.purchaseInvoices.refuse.mutationOptions(),
  sync: () => orpc.dashboard.purchaseInvoices.sync.mutationOptions(),
};
