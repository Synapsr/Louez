import { after } from "next/server";

import {
  dispatchEffects,
  pruneEffects,
  retryDueEffects,
  type ApiEffectSenders,
} from "@louez/api/platform/effects";
import { pruneRateLimits } from "@louez/api/platform/rate-limit";

import { createContentReportEffectSenders } from "@/lib/ai/content-report-effects";
import { createPlanOfferEffectSenders } from "@/lib/billing/plan-offer-effects";
import { reportServerError } from "@/lib/error-tracking";
import { log } from "@/lib/evlog";
import { createRefundCreditNoteEffectSenders } from "@/lib/invoicing/refund-credit-note-effects";
import { createDepositHoldEffectSenders } from "@/lib/reservations/deposit-hold-effects";
import { withDemoStorePolicy } from "@/lib/demo/outbox-policy";
import { createReservationMessageEffectSenders } from "@/lib/reservations/reservation-message-effects";
import { createRentalSessionEffectSenders } from "@/lib/reservations/rental-session-effects";
import { createReservationEffectSenders } from "@/lib/reservations/status-change-effects";
import { createPartnerNotificationEffectSenders } from "@/lib/partners/partner-notification-effects";
import { createStripeRefundEffectSenders } from "@/lib/reservations/stripe-refund";
import { createSmsEffectSenders } from "@/lib/sms/sms-effects";
import { createStoreCreationEffectSenders } from "@/lib/stores/store-creation-effects";
import { createStoreLaunchEffectSenders } from "@/lib/stores/store-launch-effects";
import { createStoreLifecycleEffectSenders } from "@/lib/stores/store-lifecycle-effects";
import { createStoreSetupEffectSenders } from "@/lib/stores/store-setup-effects";
import { createStripeAccountMigrationEffectSenders } from "@/lib/stores/stripe-account-migration-effects";
import { createTeamInvitationEffectSenders } from "@/lib/team/team-invitation-effects";
import { createTestReservationEffectSenders } from "@/lib/test-reservations/lifecycle-effects";
import { withTestReservationMessagePolicy } from "@/lib/test-reservations/message-policy";

/**
 * The app's senders of the outbox rows (packages/api platform/effects.ts), by
 * effect type. A domain that adds an effect type adds its sender here. A test
 * reservation's rows follow its message policy (lib/test-reservations); a demo
 * store's rows are never sent (lib/demo).
 */
export const apiEffectSenders: ApiEffectSenders = withDemoStorePolicy(
  withTestReservationMessagePolicy({
    ...createContentReportEffectSenders(),
    ...createPlanOfferEffectSenders(),
    ...createDepositHoldEffectSenders(),
    ...createRefundCreditNoteEffectSenders(),
    ...createReservationEffectSenders(),
    ...createRentalSessionEffectSenders(),
    ...createStripeRefundEffectSenders(),
    ...createReservationMessageEffectSenders(),
    ...createPartnerNotificationEffectSenders(),
    ...createSmsEffectSenders(),
    ...createStoreCreationEffectSenders(),
    ...createStoreLaunchEffectSenders(),
    ...createStoreLifecycleEffectSenders(),
    ...createStoreSetupEffectSenders(),
    ...createStripeAccountMigrationEffectSenders(),
    ...createTeamInvitationEffectSenders(),
    ...createTestReservationEffectSenders(),
  }),
);

/**
 * `ApiPorts.dispatchEffects`: sends a committed write's rows once the answer
 * is sent. A row that fails stays for the cron (`retryDueApiEffects`). Never
 * throws.
 */
export function dispatchApiEffects(ids: readonly string[]): void {
  if (ids.length === 0) return;
  const run = () =>
    dispatchEffects(ids, apiEffectSenders, { report: reportServerError }).catch(
      (error: unknown) => {
        log.error({ apiEffects: { event: "dispatch_failed", ids, error: String(error) } });
        reportServerError(error, { source: "effects" });
      },
    );
  try {
    after(run);
  } catch {
    // Outside a request (a script): run it now, without waiting.
    void run();
  }
}

/**
 * The cron's pass over the outbox: due retries, rows never taken, expired
 * claims, each claimed at the time it is taken; then the done rows past
 * their 30 days, which hold personal data, and the rate limits' counters
 * whose window is long over.
 */
export async function runApiEffectsCron() {
  const retried = await retryDueEffects(apiEffectSenders, { report: reportServerError });
  const pruned = await pruneEffects();
  // The rate limits' old counters too: a key can name a member.
  const prunedRateLimits = await pruneRateLimits();
  return { ...retried, pruned, prunedRateLimits };
}
