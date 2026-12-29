import "server-only";

import { and, eq, gt, isNotNull, lt, or, type SQL } from "drizzle-orm";

import { payments, reservations } from "@louez/db";

import { log } from "@/lib/evlog";
import { lookBefore, reachAfter } from "@/lib/reservations/abandoned-checkouts";

import { settleDepositCapture, settleDepositHold } from "./deposit-hold";
import { settleDepositPage } from "./deposit-page";
import { settleDepositRefund } from "./deposit-refund";
import {
  type DepositRow,
  liveDepositHold,
  openDepositPage,
  pendingDepositCapture,
  pendingDepositRefund,
  readDepositRows,
} from "./deposit-rows";

/**
 * What Louez asks the stores' own processors about their deposits, every minute, until it
 * knows: a page whose customer never came back, a hold past its date or owed back, a part of
 * a deposit still being charged, a refund whose answer was lost.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** A page just opened is not worth asking about yet. */
const FIRST_LOOK_AFTER_MS = 45 * SECOND;
const HOLDS_EVERY_MS = 10 * MINUTE;
/** A card charged later is charged over days. */
const CAPTURES_EVERY_MS = 60 * MINUTE;
const ROWS_PER_KIND = 10;
const RUN_BUDGET_MS = 15 * SECOND;

const before = (now: Date, ms: number) => new Date(now.getTime() - ms);

export async function settleProcessorDeposits({
  now = new Date(),
  clock = Date.now,
}: { now?: Date; clock?: () => number } = {}) {
  const deadline = clock() + RUN_BUDGET_MS;
  const counts = { settled: 0, waiting: 0, failed: 0 };
  const kinds: Array<{ due: SQL | undefined; settle: (row: DepositRow) => Promise<boolean> }> = [
    {
      due: and(
        openDepositPage,
        gt(payments.createdAt, reachAfter(now)),
        lt(payments.createdAt, before(now, FIRST_LOOK_AFTER_MS)),
      ),
      settle: async (row) =>
        (await settleDepositPage(row, { close: row.createdAt < lookBefore(now) })) !== "open",
    },
    {
      due: and(
        liveDepositHold,
        or(isNotNull(payments.releaseOwedAt), lt(payments.authorizationExpiresAt, now)),
        lt(payments.updatedAt, before(now, HOLDS_EVERY_MS)),
      ),
      settle: settleDepositHold,
    },
    {
      due: and(pendingDepositCapture, lt(payments.updatedAt, before(now, CAPTURES_EVERY_MS))),
      settle: settleDepositCapture,
    },
    {
      due: and(pendingDepositRefund, lt(payments.updatedAt, before(now, MINUTE))),
      settle: async (row) => (await settleDepositRefund(row)) !== "pending",
    },
  ];
  for (const { due, settle } of kinds) {
    for (const row of await readDepositRows(due, { limit: ROWS_PER_KIND })) {
      if (clock() >= deadline) return counts;
      try {
        counts[(await settle(row)) ? "settled" : "waiting"] += 1;
      } catch (error) {
        counts.failed += 1;
        log.error({
          payments: {
            event: "processor_deposit_unsettled",
            reservationId: row.reservationId,
            processor: row.processor,
            paymentId: row.id,
            error: error instanceof Error ? error.message : String(error),
          },
        });
      }
    }
  }
  return counts;
}

/** What a processor's event names, when it is a deposit's page; null when it is none. */
export async function settleNotifiedDeposit(
  storeId: string,
  processor: string,
  checkoutId: string,
): Promise<"settled" | "waiting" | null> {
  const [row] = await readDepositRows(
    and(
      eq(reservations.storeId, storeId),
      eq(payments.processor, processor),
      eq(payments.checkoutSessionId, checkoutId),
      or(openDepositPage, liveDepositHold),
    ),
  );
  if (!row) return null;
  const over =
    row.type === "deposit_hold"
      ? await settleDepositHold(row)
      : (await settleDepositPage(row)) !== "open";
  return over ? "settled" : "waiting";
}

/**
 * Before a store's key goes: every page a deposit may still be left on is closed. What is
 * left needs the key: a page that may still be paid, an amount a card carries or is being
 * charged, a refund on its way.
 */
export async function closeProcessorDeposits(storeId: string, processor: string): Promise<number> {
  const rows = await readDepositRows(
    and(
      eq(reservations.storeId, storeId),
      eq(payments.processor, processor),
      or(openDepositPage, liveDepositHold, pendingDepositCapture, pendingDepositRefund),
    ),
  );
  let stillOpen = 0;
  for (const row of rows) {
    const page = row.type === "deposit";
    if (!page || (await settleDepositPage(row, { close: true })) === "open") stillOpen += 1;
  }
  return stillOpen;
}
