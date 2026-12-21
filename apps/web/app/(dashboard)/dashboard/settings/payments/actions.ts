"use server";

import { refuseOnDemoStore } from "@/lib/demo/refuse-on-demo-store";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { isApiError } from "@louez/api/platform/errors";
import { logProviderError } from "@louez/api/platform/sanitize-error";
import { createAccountDashboardUrl, createDashboardUrl } from "@louez/api/adapters/stripe-connect";
import {
  type ConnectMigrationCancellation,
  cancelConnectAccountMigration,
  dismissStripeMigrationBanner as dismissMigrationBanner,
  getStoreStripeMigrationState,
  requireConnectClient,
  startConnectAccountMigration,
  startConnectOnboarding,
  writeConnectColumns,
} from "@louez/api/services/stripe-connect";

import { apiPorts } from "@/lib/api/ports";
import { auth } from "@/lib/auth";
import {
  STRIPE_ACCOUNT_MIGRATION_SURFACES,
  type StripeAccountMigrationSurface,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { captureStripeAccountMigrationEvent } from "@/lib/product-analytics/stripe-account-migration";
import { getCurrentStore, hasPermission, type StoreWithFullData } from "@/lib/store-context";
import { getStripeAccountAccess, signedInConnectViewer } from "@/lib/stripe/account-migration";
import { stripeKeyMode } from "@/lib/stripe/client";
import { env } from "@/env";
import {
  sanitizeStripeNextPath,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "./stripe-return";
import { isNativeAppRequest } from "@/lib/native/app-context.server";

// The dashboard's own Stripe Connect flows: they send the browser to Stripe
// directly. An agent gets the same steps as handoff links
// (packages/api routers/dashboard/payments.ts); both go through
// services/stripe-connect.ts.

/** The dashboard's translation key of an API error, or `fallback`. */
const errorKey = (error: unknown, fallback: string) =>
  isApiError(error) && error.data.i18nKey ? error.data.i18nKey : fallback;

/**
 * Start Stripe Connect onboarding
 * Creates a new Standard account if needed and returns the onboarding URL.
 * `options.next` (allowlisted) sends the user there after the Stripe return
 * instead of the settings callback screen — used by the onboarding flow.
 */
export async function startStripeOnboarding(options?: { next?: string }): Promise<{
  url?: string;
  error?: string;
}> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore();

  if (!store) {
    return { error: "errors.unauthorized" };
  }

  if (!hasPermission(store.role, "manage_settings")) {
    return { error: "errors.permissionDenied" };
  }

  try {
    const { returnUrl, refreshUrl } = stripeReturnUrls(sanitizeStripeNextPath(options?.next), {
      nativeApp: await isNativeAppRequest(),
    });
    const { url } = await startConnectOnboarding({
      client: requireConnectClient(apiPorts),
      store,
      urls: apiPorts.urls,
      viewer: await signedInConnectViewer(),
      returnUrl,
      refreshUrl,
    });
    revalidatePath("/dashboard/settings/payments");
    return { url };
  } catch (error) {
    return { error: errorKey(error, "errors.stripe.onboardingFailed") };
  }
}

/**
 * Get Stripe dashboard link (Express login link, or the hosted dashboard for Standard)
 */
export async function getStripeDashboardUrl(): Promise<{
  url?: string;
  error?: string;
}> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore();

  if (!store || !store.stripeAccountId) {
    return { error: "errors.noStripeAccount" };
  }

  if (!hasPermission(store.role, "manage_settings")) {
    return { error: "errors.permissionDenied" };
  }

  // The account's dashboard is the whole account's: only for a member who manages every
  // other store it belongs to.
  if ((await getStripeAccountAccess(store.id, store.stripeAccountId)) !== "full") {
    return { error: "errors.permissionDenied" };
  }

  try {
    const url = await createDashboardUrl(requireConnectClient(apiPorts), store.stripeAccountId);
    return url ? { url } : { error: "errors.stripe.dashboardLinkFailed" };
  } catch (error) {
    logProviderError("Stripe dashboard link error", error);
    return { error: "errors.stripe.dashboardLinkFailed" };
  }
}

/**
 * Disconnect Stripe account
 */
export async function disconnectStripe(): Promise<{
  success?: boolean;
  error?: string;
}> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore();

  if (!store) {
    return { error: "errors.unauthorized" };
  }

  if (!hasPermission(store.role, "manage_settings")) {
    return { error: "errors.permissionDenied" };
  }

  // Note: We don't delete the Stripe account, just unlink it
  await writeConnectColumns(store.id, {
    stripeAccountId: null,
    stripeChargesEnabled: false,
    stripeOnboardingComplete: false,
  });

  revalidatePath("/dashboard/settings/payments");
  revalidatePath("/dashboard/settings");

  return { success: true };
}

// --- Moving to the store's own Stripe account ----------------------------------------
// A store on an account the platform manages (Express, Custom) onboards a Standard
// account of its own while its active one keeps taking payments (packages/api
// services/stripe-connect.ts). Each step is a member's who manages the settings, never
// a demo store's.

/** The store the member may move to its own Stripe account, or the refusal. */
async function migrationStore(): Promise<
  { store: StoreWithFullData; error?: undefined } | { store?: undefined; error: string }
> {
  // A demo store (lib/demo) never reaches a provider from here.
  const demoRefusal = await refuseOnDemoStore();
  if (demoRefusal) return demoRefusal;
  const store = await getCurrentStore();
  if (!store) return { error: "errors.unauthorized" };
  if (!hasPermission(store.role, "manage_settings")) return { error: "errors.permissionDenied" };
  return { store };
}

/** Counts one of the move's steps on the member, once the answer is sent. */
async function countMigrationStep(
  storeId: string,
  event: Parameters<typeof captureStripeAccountMigrationEvent>[0]["event"],
  properties?: Record<string, string>,
) {
  const session = await auth();
  after(() =>
    captureStripeAccountMigrationEvent({
      distinctId: session?.user?.id,
      storeId,
      event,
      properties,
    }),
  );
}

/** Where the member was offered the move; an unknown value counts as the settings. */
const surfaceSchema = z.enum(STRIPE_ACCOUNT_MIGRATION_SURFACES).catch("settings");

/** A Stripe account id, as the browser sends it back. */
const accountIdSchema = z.string().trim().min(1).max(255);

/**
 * Starts, or resumes, the store's move to a Standard Stripe account of its own and
 * returns the hosted onboarding link, which comes back to the payment settings in
 * migration mode. `storeId` is the store the page showed: when the dashboard has another
 * open since (another tab switched it), nothing is asked of Stripe and the member is told
 * to reload. `surface` is where the member was offered it, for analytics.
 */
export async function startStripeAccountMigration(options: {
  storeId: string;
  surface: StripeAccountMigrationSurface;
}): Promise<{ url?: string; error?: string }> {
  const { store, error } = await migrationStore();
  if (!store) return { error };
  if (options.storeId !== store.id) return { error: "errors.activeStoreChanged" };
  try {
    const nativeApp = await isNativeAppRequest();
    const started = await startConnectAccountMigration({
      client: requireConnectClient(apiPorts),
      store,
      urls: apiPorts.urls,
      returnUrls: (accountId) =>
        stripeMigrationReturnUrls({ storeId: store.id, accountId }, { nativeApp }),
    });
    await countMigrationStep(
      store.id,
      started.resumed
        ? productAnalyticsEvents.stripeAccountMigrationResumed
        : productAnalyticsEvents.stripeAccountMigrationStarted,
      { surface: surfaceSchema.parse(options.surface) },
    );
    revalidatePath("/dashboard/settings/payments");
    return { url: started.url };
  } catch (error) {
    return { error: errorKey(error, "errors.stripe.onboardingFailed") };
  }
}

/**
 * Gives up the store's move to `accountId`, the onboarding the page showed: that account
 * is canceled, and the store's active account keeps taking payments as before. Answers
 * what it found (`ConnectMigrationCancellation`): when Stripe enabled the account and the
 * store switched to it first, or the onboarding was given up or replaced already, nothing
 * is canceled, and the member is told so.
 */
export async function cancelStripeAccountMigration(accountId: string): Promise<{
  outcome?: ConnectMigrationCancellation;
  error?: string;
}> {
  const { store, error } = await migrationStore();
  if (!store) return { error };
  const requested = accountIdSchema.safeParse(accountId);
  const outcome = requested.success
    ? await cancelConnectAccountMigration({ storeId: store.id, accountId: requested.data })
    : "gone";
  if (outcome === "canceled") {
    await countMigrationStep(store.id, productAnalyticsEvents.stripeAccountMigrationCanceled);
  }
  revalidatePath("/dashboard/settings/payments");
  revalidatePath("/dashboard");
  return { outcome };
}

/**
 * Closes the home's banner for 30 days, for `storeId`, the store the page showed: when the
 * dashboard has another open since, nothing is closed. The payment settings keep offering
 * the move.
 */
export async function dismissStripeMigrationBanner(storeId: string): Promise<{
  success?: boolean;
  error?: string;
}> {
  const { store, error } = await migrationStore();
  if (!store) return { error };
  if (storeId !== store.id) return { error: "errors.activeStoreChanged" };
  await dismissMigrationBanner({ storeId: store.id });
  await countMigrationStep(store.id, productAnalyticsEvents.stripeAccountMigrationPromptDismissed, {
    surface: "dashboard_banner",
  });
  revalidatePath("/dashboard");
  return { success: true };
}

/**
 * The Stripe space of an account the store left, for its refunds and balance: an Express
 * login link, or the account's own pages in its full dashboard. Only an account the store
 * left, and only when the member manages every other store it belongs to
 * (`getStripeAccountAccess`): its dashboard shows the whole account, other stores'
 * money included. An account Stripe gives no dashboard has none to open.
 */
export async function getLegacyStripeDashboardUrl(accountId: string): Promise<{
  url?: string;
  error?: string;
}> {
  const { store, error } = await migrationStore();
  if (!store) return { error };
  const requested = accountIdSchema.safeParse(accountId);
  const { legacyAccounts } = await getStoreStripeMigrationState({ storeId: store.id });
  if (
    !requested.success ||
    !legacyAccounts.some((account) => account.accountId === requested.data)
  ) {
    return { error: "errors.noStripeAccount" };
  }
  if ((await getStripeAccountAccess(store.id, requested.data)) !== "full") {
    return { error: "errors.permissionDenied" };
  }
  try {
    const url = await createAccountDashboardUrl(requireConnectClient(apiPorts), requested.data, {
      livemode: stripeKeyMode(env.STRIPE_SECRET_KEY ?? "") === "live",
    });
    return url ? { url } : { error: "errors.stripe.dashboardLinkFailed" };
  } catch (error) {
    logProviderError("Legacy Stripe dashboard link error", error);
    return { error: "errors.stripe.dashboardLinkFailed" };
  }
}
