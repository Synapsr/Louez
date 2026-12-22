import {
  purchaseInvoiceInput,
  purchaseInvoiceWriteOutput,
  refusePurchaseInvoiceInput,
} from "../../contracts/invoices";
import { requirePort, sessionStoreProcedure } from "./session-procedures";

/**
 * The invoices the store receives, answered from its inbox. The app posts each
 * answer to the invoicing platform (`ports.purchaseInvoices`); accepting and
 * refusing are legally binding.
 */

const WRITE = { domain: "payments", level: "write" } as const;

const acknowledge = sessionStoreProcedure("purchase_invoices.acknowledge", WRITE)
  .input(purchaseInvoiceInput)
  .output(purchaseInvoiceWriteOutput)
  .handler(async ({ context, input }) => {
    const { storeId } = context.actor;
    await requirePort(context.ports.purchaseInvoices).acknowledge({ storeId, ...input });
    return { ok: true as const };
  });

const accept = sessionStoreProcedure("purchase_invoices.accept", WRITE)
  .input(purchaseInvoiceInput)
  .output(purchaseInvoiceWriteOutput)
  .handler(async ({ context, input }) => {
    const { storeId } = context.actor;
    await requirePort(context.ports.purchaseInvoices).accept({ storeId, ...input });
    return { ok: true as const };
  });

const refuse = sessionStoreProcedure("purchase_invoices.refuse", WRITE)
  .input(refusePurchaseInvoiceInput)
  .output(purchaseInvoiceWriteOutput)
  .handler(async ({ context, input }) => {
    const { storeId } = context.actor;
    await requirePort(context.ports.purchaseInvoices).refuse({
      storeId,
      receivedInvoiceId: input.receivedInvoiceId,
      reason: input.reason || undefined,
    });
    return { ok: true as const };
  });

const sync = sessionStoreProcedure("purchase_invoices.sync", WRITE)
  .output(purchaseInvoiceWriteOutput)
  .handler(async ({ context }) => {
    await requirePort(context.ports.purchaseInvoices).sync();
    return { ok: true as const };
  });

export const dashboardPurchaseInvoicesRouter = { acknowledge, accept, refuse, sync };
