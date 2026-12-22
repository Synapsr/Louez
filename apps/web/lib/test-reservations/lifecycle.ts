import "server-only";

import { purgeExpiredTestReservations } from "@louez/api/services/test-reservations";

import { dispatchApiEffects } from "@/lib/api/effects";

/**
 * The cron's daily cleanup of the test reservations past their lifetime
 * (packages/api services/test-reservations.ts).
 */
export async function runTestReservationsPurge() {
  const result = await purgeExpiredTestReservations();
  dispatchApiEffects(result.effectIds);
  return { deleted: result.deleted, failed: result.failed };
}
