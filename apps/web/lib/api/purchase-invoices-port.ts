import { revalidatePath } from "next/cache";

import { purchaseInvoiceErrors } from "@louez/api/contracts/invoices";
import type { PurchaseInvoicesPort } from "@louez/api/platform/ports/invoices";

import { log } from "@/lib/evlog";
import { pollSuperPdpInvoiceEvents } from "@/lib/invoicing/superpdp-events";
import {
  acceptReceivedInvoice,
  acknowledgeReceivedInvoice,
  refuseReceivedInvoice,
} from "@/lib/invoicing/superpdp-received";

const PURCHASE_INVOICES_PATH = "/dashboard/purchase-invoices";

/** Posts one answer to a received invoice: a failure is logged, and said without its cause. */
async function answer(
  action: "accept" | "acknowledge" | "refuse",
  storeId: string,
  post: () => Promise<void>,
): Promise<void> {
  try {
    await post();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    log.error("superpdp", `Received invoice ${action} failed for store ${storeId}: ${message}`);
    throw purchaseInvoiceErrors.failed();
  }
  revalidatePath(PURCHASE_INVOICES_PATH);
}

/** The store's answers to the invoices it receives (`ApiPorts.purchaseInvoices`). */
export const purchaseInvoicesPort: PurchaseInvoicesPort = {
  acknowledge: (invoice) =>
    answer("acknowledge", invoice.storeId, () => acknowledgeReceivedInvoice(invoice)),
  accept: (invoice) => answer("accept", invoice.storeId, () => acceptReceivedInvoice(invoice)),
  refuse: (invoice) => answer("refuse", invoice.storeId, () => refuseReceivedInvoice(invoice)),
  sync: async () => {
    try {
      await pollSuperPdpInvoiceEvents();
    } catch (error) {
      log.error(
        "superpdp",
        `manual inbox sync failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw purchaseInvoiceErrors.syncFailed();
    }
    revalidatePath(PURCHASE_INVOICES_PATH);
    revalidatePath("/dashboard/settings/invoicing");
  },
};
