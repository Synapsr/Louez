import { reconcileRentalExtensions } from "@/lib/reservations/extension-service";
import { NextResponse } from "next/server";

import { runMarketplaceDefaultPublication } from "@louez/api/services";

import { aggregateDailyAnalytics, cleanupOldAnalyticsData } from "@/lib/analytics/aggregation";
import { purgeExpiredLegalRetentionRecords } from "@/lib/account-deletion/retention-cleanup";
import { reportServerError } from "@/lib/error-tracking";
import { createError, log, useLogger, withEvlog } from "@/lib/evlog";
import { cleanExpiredCache, refreshAllStoresCache } from "@/lib/google-places/cache";
import {
  googleAdsConversionsConfig,
  uploadDueGoogleAdsConversions,
} from "@/lib/acquisition/google-ads-conversion-record";
import { reconcileVoiceSessions } from "@/lib/ai/phone/live-reconciliation";
import { processVoiceNumberRenewals } from "@/lib/ai/phone/number-renewals";
import { processCalendarSyncQueue } from "@/lib/integrations/calendar/sync";
import { collectNativePushReceipts } from "@/lib/push/expo";
import { pollSuperPdpInvoiceEvents } from "@/lib/invoicing/superpdp-events";
import { processInvoiceTransmissionQueue } from "@/lib/invoicing/superpdp-transmission";
import { runMonthlyBillingCatchUp } from "@/lib/pay-as-you-go/legacy-run";
import { reportLegacyFees } from "@/lib/pay-as-you-go/legacy-fee-repair";
import { isLegacyFeeReportTick } from "@/lib/pay-as-you-go/legacy-fee-repair-core";
import { checkBillableAt } from "@/lib/billing/billable-at-check";
import { isBillingEnabled } from "@/lib/billing/mode";
import { isPlanOfferEmailTick, queuePlanOfferEmails } from "@/lib/billing/plan-offer-email";
import { isBillingSyncEnabled } from "@/lib/billing-sync/config";
import { processReminders } from "@/lib/reminders/automation";
import { processReviewRequests } from "@/lib/review-booster/automation";
import { runTestReservationsPurge } from "@/lib/test-reservations/lifecycle";
import { purgeExpiredDemoStores } from "@/lib/demo/cleanup";

import { env } from "@/env";

import { apiTasks } from "./api-tasks";
import { billingSyncTasks } from "./billing-sync-tasks";
import { runIsolatedTasks } from "./isolated-tasks";

/**
 * Unified cron endpoint - called every minute
 *
 * Tasks and their frequencies:
 * - Review requests: every minute (checks for eligible reservations)
 * - Automatic reminders: every minute (checks for upcoming pickups/returns)
 * - Calendar sync: every minute (pushes reservation updates to calendar providers)
 * - Deposit release debts: every minute, before the API effects. A release of a second
 *   deposit authorization Louez still owes (payments.release_owed_at) whose outbox row
 *   was abandoned or deleted gets a new one, a day at most after the last
 *   (lib/reservations/deposit-hold-debts.ts)
 * - API effects: every minute, alongside the other tasks so none of them holds it back
 *   (retries the outbox rows of committed writes: customer messages, notifications,
 *   analytics events; deletes done rows after 30 days; packages/api platform/effects.ts)
 * - Abandoned checkouts: every minute, after the API effects and the agent-ready
 *   API's tasks (api-tasks.ts). An online checkout still pending with an unsettled
 *   session past its lifetime and under 48 hours old: each such session is read at
 *   Stripe (5 seconds at most, no retry), one over marked, a paid one recorded, and
 *   the checkout cancelled when nothing of it can still be paid; at most 20 a run,
 *   drawn at random, and none taken after 20 seconds (lib/reservations/abandoned-checkouts.ts)
 * - Processor sessions: every minute, before the abandoned checkouts. The payment pages
 *   opened on the stores' own processors (Mollie, PayPal...), some of which never tell
 *   Louez what became of one: each unsettled one is read there, and closed once past its
 *   lifetime; at most 25 a run and 15 seconds (lib/payments/settle-processor-sessions.ts)
 * - Processor deposits: every minute, after them. The deposits left there: a page never
 *   come back from, a hold past its date or owed back, a refund whose answer was lost; at
 *   most 30 a run and 15 seconds (lib/payments/settle-processor-deposits.ts)
 * - Agent-ready API: every minute, with the API effects (api-tasks.ts). The background
 *   jobs the first dispatch left, such as AI photos, run in the background, never in
 *   this request. Retention, each bounded per run: inbox acknowledgements, handoffs and
 *   jobs after 90 days, write records after 12 months, OAuth tokens 7 days after they
 *   expire or are revoked; hourly at :40, the API's image uploads left in staging a
 *   day after they were sent
 * - Marketplace default publication: daily at 1:00 AM UTC when explicitly enabled
 * - Google Ads "account created" conversions: hourly at :20, only when
 *   GOOGLE_ADS_CONVERSIONS_ENABLED is "true". Uploads those whose ad click is 6 hours old
 *   through Google's Data Manager API; expires clicks past 90 days, retries failures,
 *   deletes finished rows after 30 days (lib/acquisition/google-ads-conversion-record.ts)
 * - Native push receipts: every five minutes, at :03, :08…; reads Expo's receipts of
 *   the app's pushes 15 minutes after they went out and removes a phone whose receipt
 *   says it is no longer registered (lib/push/expo.ts)
 * - Invoice transmission: every minute (converts, validates, and sends due invoices)
 * - Super PDP lifecycle polling: every minute (outgoing statuses and received invoices)
 * - Analytics aggregation: hourly, at ten past (rolls up the days over at each store
 *   that no run has yet, once their last visits are written)
 * - Google Places cache refresh: daily at 3:00 AM
 * - Analytics cleanup: daily at 3:30 AM UTC (removes raw data older than 90 days)
 * - Cache cleanup: daily at 4:00 AM UTC
 * - Demo stores (lib/demo) past their 24 hours, with their owner accounts: every ten
 *   minutes, through the account deletion
 * - Test reservations past their 7 days: daily at 4:15 AM UTC, through the same
 *   deletion as the dashboard's (packages/api services/test-reservations.ts)
 * - Expired legal archive cleanup: daily at 4:30 AM UTC
 * - Legacy fee report and billable_at check: daily at 4:45 AM UTC, billing only
 *   (lists fee effects that may have been lost; writes nothing)
 * - Pay-as-you-go billing, billing only: every minute. From 5:00 AM UTC on the 1st it
 *   bills the previous month's stores that were due at 5:00 and that no run has reached
 *   yet, so the first call after a missed or failed run catches it up
 *   (lib/pay-as-you-go/legacy-run.ts)
 * - Billing service sync, only with LOUEZ_BILLING=cloud and BILLING_SERVICE_URL: the
 *   relay, the heartbeat, the manifests and the sweep, every minute. The manifests
 *   decide themselves when to send; the sweep runs once a day, retried from 2:00 AM
 *   UTC until one finishes
 *
 * vercel.json:
 *   "crons": [{ "path": "/api/cron", "schedule": "* * * * *" }]
 *
 * Environment variables:
 * - CRON_SECRET: Required secret to authenticate cron requests
 * - GOOGLE_PLACES_CACHE_TTL_HOURS: Cache TTL in hours (default: 24)
 */
async function handleCron(request: Request) {
  const logger = useLogger();

  // Verify cron secret. Fail closed when unset — otherwise the template
  // literal would accept a literal "Bearer undefined" header.
  const authHeader = request.headers.get("authorization");

  if (!env.CRON_SECRET || authHeader !== `Bearer ${env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const minute = now.getMinutes();
  const hour = now.getHours();
  const day = now.getDate();

  const tasks: string[] = [];
  const results: Record<string, unknown> = {
    timestamp: now.toISOString(),
  };

  logger.set({
    cron: {
      minute,
      hour,
      day,
    },
  });

  const taskLogs = {
    request: logger,
    event: log,
    report: (error: Error, task: string) => reportServerError(error, { source: "cron", task }),
  };

  // Pay-as-you-go billing, on an instance that bills its stores (LOUEZ_BILLING=cloud),
  // and the billing service sync: started first and awaited last, so a long run never
  // delays the other tasks and a failing task never stops them.
  const payAsYouGoBilling = isBillingEnabled()
    ? runIsolatedTasks(
        [
          {
            task: "pay-as-you-go-billing",
            key: "payAsYouGoBilling",
            run: () => runMonthlyBillingCatchUp(now),
          },
        ],
        taskLogs,
      )
    : null;
  const billingSync = isBillingSyncEnabled()
    ? runIsolatedTasks(billingSyncTasks(now), taskLogs)
    : null;
  // The agent-ready API's outbox: started with the billing tasks and awaited
  // last, so a task that keeps failing before it never holds back the
  // customer messages, notifications and analytics events it retries. The
  // background jobs and the purges past their retention go with it, each on
  // its own (api-tasks.ts).
  const apiEffects = runIsolatedTasks(apiTasks(now), taskLogs);

  try {
    // Legacy fee report and billable_at check: daily at 4:45 AM UTC, only on an
    // instance that bills its stores. They run first, each on its own, so neither
    // stops the other tasks. The results hold counts only; ids go to the log.
    if (isBillingEnabled() && isLegacyFeeReportTick(now)) {
      const nightly = await runIsolatedTasks(
        [
          { task: "legacy-fee-report", key: "legacyFeeReport", run: () => reportLegacyFees(now) },
          { task: "billable-at-check", key: "billableAtCheck", run: () => checkBillableAt() },
        ],
        taskLogs,
      );
      tasks.push(...nightly.tasks);
      Object.assign(results, nightly.results);
    }

    // The plan offer's e-mail: daily at 08:15 UTC, only on an instance that bills its
    // stores. Each store's owner gets it once, ever (lib/billing/plan-offer-email.ts).
    if (isBillingEnabled() && isPlanOfferEmailTick(now)) {
      const daily = await runIsolatedTasks(
        [
          {
            task: "plan-offer-emails",
            key: "planOfferEmails",
            run: () => queuePlanOfferEmails(now),
          },
        ],
        taskLogs,
      );
      tasks.push(...daily.tasks);
      Object.assign(results, daily.results);
    }

    // Google Ads "account created" conversions: hourly, only once the flag is on, so
    // an instance that never set it shows nothing. With the flag on and a value missing
    // or wrong, the result says which (`off`).
    const googleAds = minute === 20 ? googleAdsConversionsConfig() : null;
    if (googleAds && (googleAds.enabled || googleAds.reason !== "not_enabled")) {
      const hourly = await runIsolatedTasks(
        [
          {
            task: "google-ads-conversions",
            key: "googleAdsConversions",
            run: () => uploadDueGoogleAdsConversions({ config: googleAds }),
          },
        ],
        taskLogs,
      );
      tasks.push(...hourly.tasks);
      Object.assign(results, hourly.results);
    }

    // The Louez app's push receipts: every five minutes, 15 minutes after the
    // pushes, up to 10,000 a run, oldest first; a phone Expo says is gone is
    // removed, a ticket past Expo's day dropped (lib/push/expo.ts).
    if (minute % 5 === 3) {
      const receipts = await runIsolatedTasks(
        [
          {
            task: "native-push-receipts",
            key: "nativePushReceipts",
            run: () => collectNativePushReceipts(),
          },
        ],
        taskLogs,
      );
      tasks.push(...receipts.tasks);
      Object.assign(results, receipts.results);
    }

    tasks.push("voice-sessions");
    results.voiceSessions = await reconcileVoiceSessions(now);

    tasks.push("rental-extensions");
    results.rentalExtensions = await reconcileRentalExtensions();

    // Review requests: every minute
    tasks.push("review-requests");
    results.reviewRequests = await processReviewRequests();

    // Automatic reminders: every minute
    tasks.push("reminders");
    results.reminders = await processReminders();

    // Calendar sync: every minute
    tasks.push("calendar-sync");
    results.calendarSync = await processCalendarSyncQueue();

    // Default publication is legally gated by the updated-CGV notice period and
    // remains entirely inert until production explicitly opts in.
    if (
      env.MARKETPLACE_DEFAULT_PUBLICATION_ENABLED &&
      now.getUTCHours() === 1 &&
      now.getUTCMinutes() === 0
    ) {
      tasks.push("marketplace-default-publication");
      const publicationResult = await runMarketplaceDefaultPublication({
        enabled: env.MARKETPLACE_DEFAULT_PUBLICATION_ENABLED,
        launchCohortSize: env.REEENT_LAUNCH_COHORT_SIZE,
      });
      results.marketplaceDefaultPublication = publicationResult;
      logger.set({
        marketplaceDefaultPublication: {
          candidates: publicationResult.candidates,
          published: publicationResult.published,
          errors: publicationResult.errors.length,
        },
      });
      if (publicationResult.errors.length > 0) {
        logger.error(new Error("Marketplace default publication completed with errors"), {
          errors: publicationResult.errors,
        });
      }
    }

    // Electronic invoice transmission and Super PDP event polling: every minute.
    // Both functions start with indexed/connection-scoped queries and no-op cheaply
    // when no due invoice or connected store exists.
    tasks.push("invoice-transmission");
    results.invoiceTransmission = await processInvoiceTransmissionQueue();

    tasks.push("superpdp-invoice-events");
    results.superPdpInvoiceEvents = await pollSuperPdpInvoiceEvents();

    // Analytics aggregation: hourly, for the days over at each store
    if (minute === 10) {
      tasks.push("analytics-aggregation");
      results.analyticsAggregation = await aggregateDailyAnalytics(now);
    }

    // Google Places cache refresh: daily at 3:00 AM
    if (hour === 3 && minute === 0) {
      tasks.push("google-places-refresh");
      results.googlePlacesRefresh = await refreshAllStoresCache();
    }

    // Analytics cleanup: daily at 3:30 AM (removes raw data older than 90 days)
    if (hour === 3 && minute === 30) {
      tasks.push("analytics-cleanup");
      results.analyticsCleanup = await cleanupOldAnalyticsData();
    }

    // Cache cleanup: daily at 4:00 AM
    if (hour === 4 && minute === 0) {
      tasks.push("cache-cleanup");
      const cleaned = await cleanExpiredCache();
      results.cacheCleanup = { cleaned };
    }

    // Demo stores past their lifetime, with their owners: every ten minutes (lib/demo).
    if (minute % 10 === 5) {
      tasks.push("demo-stores-purge");
      results.demoStoresPurge = await purgeExpiredDemoStores(now);
    }

    // Test reservations past their lifetime: daily at 4:15 AM UTC (lib/test-reservations).
    if (now.getUTCHours() === 4 && now.getUTCMinutes() === 15) {
      tasks.push("test-reservations-purge");
      results.testReservationsPurge = await runTestReservationsPurge();
    }

    if (now.getUTCHours() === 4 && now.getUTCMinutes() === 30) {
      tasks.push("legal-retention-cleanup");
      const deleted = await purgeExpiredLegalRetentionRecords(now);
      results.legalRetentionCleanup = { deleted };
    }

    // Voice-number rental renewals: daily at 8:00 AM (warn → debit → grace →
    // release; the debit retries every day during grace, so a recharge heals
    // the cycle automatically).
    if (hour === 8 && minute === 0) {
      tasks.push("voice-number-renewals");
      results.voiceNumberRenewals = await processVoiceNumberRenewals(now);
    }

    for (const background of [payAsYouGoBilling, billingSync, apiEffects]) {
      if (!background) continue;
      const finished = await background;
      tasks.push(...finished.tasks);
      Object.assign(results, finished.results);
    }

    logger.set({
      cron: {
        tasks,
        success: true,
      },
    });

    return NextResponse.json({
      success: true,
      tasks,
      ...results,
    });
  } catch (error) {
    // runIsolatedTasks never throws; let the billing, the sync and the outbox finish
    // before the response.
    await Promise.all([payAsYouGoBilling, billingSync, apiEffects]);
    const cronError = error instanceof Error ? error : new Error("Unknown cron error");

    logger.error(cronError, { tasks });
    reportServerError(cronError, { source: "cron" });
    logger.set({
      cron: {
        tasks,
        success: false,
      },
    });

    throw createError({
      status: 500,
      message: "Cron execution failed",
      why: cronError.message,
      fix: "Check the Evlog request event for the failed cron task list and stack trace.",
      internal: {
        tasks,
        results,
      },
    });
  }
}

export const GET = withEvlog(handleCron);
