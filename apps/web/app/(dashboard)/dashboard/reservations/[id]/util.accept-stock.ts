import type { ConfirmationStockPreview } from "@louez/api/services/reservation-inventory";

import type { StatusStockRefusal } from "@/lib/reservations/status-stock-refusal";

/**
 * What « Accept » does once the stock is read again: accept plainly (nothing
 * short any more, or no reading and the server's own check answers), or ask in
 * the overbooking dialog. Booking over the stock or past a turnover buffer is
 * always confirmed there, never in one click or by a shortcut (prod). The
 * server refuses on the buffer first, then on the stock: the dialog asks in
 * that order.
 */
export const acceptStockDecision = (
  fresh:
    | Pick<
        ConfirmationStockPreview,
        "unitConflicts" | "capacityShortfalls" | "bufferOnlyShortfalls"
      >
    | null
    | undefined,
): { kind: "accept" } | { kind: "review"; refusal: StatusStockRefusal } => {
  if (!fresh || fresh.unitConflicts.length > 0) return { kind: "accept" };
  if (fresh.bufferOnlyShortfalls.length > 0) {
    return { kind: "review", refusal: { kind: "buffer", shortfalls: fresh.bufferOnlyShortfalls } };
  }
  if (fresh.capacityShortfalls.length > 0) {
    return {
      kind: "review",
      refusal: { kind: "capacity", shortfalls: fresh.capacityShortfalls },
    };
  }
  return { kind: "accept" };
};
