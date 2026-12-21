import {
  setSessionHook,
  setUserCreatedHook,
  setUserDeleteHook,
  setUserDeleteRequestHook,
} from "@louez/auth";
import { db } from "@louez/db";

import { deleteAccountData } from "@/lib/account-deletion/account-deletion";
import { readCookie } from "@/lib/acquisition/attribution-values";
import { firstTouchEventProperties, readFirstTouch } from "@/lib/acquisition/first-touch";
import { DEMO_SIGNUP_COOKIE, demoSignupProperties } from "@/lib/demo/browser-attribution";
import { persistFirstTouch } from "@/lib/acquisition/first-touch-record";
import {
  readSiteRefCookie,
  siteRefEventProperties,
  siteRefPersonProperties,
} from "@/lib/acquisition/site-ref";
import { queueGoogleAdsConversion } from "@/lib/acquisition/google-ads-conversion-record";
import { accountDeletionRepository } from "@/lib/account-deletion/database-repository";
import {
  accountDeletionExternalServices,
  assertAccountDeletionExternalConfiguration,
} from "@/lib/account-deletion/external-services";
import { env } from "@/env";
import { notifyUserSignedIn } from "@/lib/discord/platform-notifications";
import { log } from "@/lib/evlog";
import { nativeAppContextFromHeaders } from "@/lib/native/app-context";
import { captureProductServerEvent } from "@/lib/product-analytics/analytics";
import {
  authenticationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { inferSignInMethod } from "@/lib/utils/util.sign-in-method";

// Re-export auth() and authInstance from the package
// All 17+ consumer files import { auth } from '@/lib/auth' — zero changes needed
export { auth, authInstance, passwordChangeSession } from "@louez/auth";

setUserCreatedHook(async ({ userId, headers, path }) => {
  // The first touch the louez.io site left in its cookie, on the sign-up's own request.
  // An account created without a request (a script) has no attribution at all.
  const touch = headers ? readFirstTouch(headers) : null;
  // The site page and button of the last click towards the app, kept by the proxy.
  const siteRef = headers ? readSiteRefCookie(headers) : null;
  if (headers) {
    await persistFirstTouch(userId, touch, siteRef);
    // From an ad click: the "account created" conversion Google Ads is owed, sent later
    // by the cron (lib/acquisition/google-ads-conversion-record.ts). Never for an account
    // created inside the Louez app, whose store declarations say it tracks nobody.
    await queueGoogleAdsConversion(userId, touch, {
      fromNativeApp: nativeAppContextFromHeaders(headers).isNativeApp,
    });
  }
  const { $set_once: touchOnce, ...touchProperties } = headers
    ? firstTouchEventProperties(touch)
    : { $set_once: {} };
  const setOnce = { ...touchOnce, ...siteRefPersonProperties(siteRef) };
  await captureProductServerEvent({
    distinctId: userId,
    event: productAnalyticsEvents.accountCreated,
    properties: {
      ...authenticationAnalyticsBaseProperties,
      source: "auth_database_hook",
      // How the account was created: whether a Google sign-up keeps the site's identity.
      ...(path ? { signup_method: inferSignInMethod({ path, hasGoogleAccount: false }) } : {}),
      ...touchProperties,
      ...siteRefEventProperties(siteRef),
      ...(Object.keys(setOnce).length > 0 ? { $set_once: setOnce } : {}),
      ...demoSignupProperties(readCookie(headers?.get("cookie"), DEMO_SIGNUP_COOKIE)),
    },
  });
});

setUserDeleteRequestHook(async ({ userId }) => {
  try {
    const context = await accountDeletionRepository.getContext(userId);
    if (!context) {
      throw new Error("Account not found");
    }
    assertAccountDeletionExternalConfiguration(context);
    if (
      context.stores.some((store) => store.legalRecordCount > 0) &&
      !env.LEGAL_ARCHIVE_ENCRYPTION_KEY
    ) {
      throw new Error("Legal archive encryption is not configured");
    }
  } catch (error) {
    // The user only sees "temporarily unavailable": the cause goes to the logs.
    log.warn(
      "account-deletion",
      `request refused for user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
    );
    throw error;
  }
});

setUserDeleteHook(async ({ userId, reason }) => {
  const result = await deleteAccountData({
    userId,
    ...(reason ? { reason } : {}),
    repository: accountDeletionRepository,
    externalServices: accountDeletionExternalServices,
  });

  if (result.status === "blocked") {
    return { status: "blocked", reason: result.reason };
  }

  log.info({
    accountDeletion: {
      storesDeleted: result.storesDeleted,
      legalRecordsRetained: result.legalRecordsRetained,
    },
  });
  return { status: "deleted" };
});

// Wire Discord notifications for session creation
setSessionHook(async (session) => {
  const user = await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.id, session.userId),
  });
  if (user) {
    const account = await db.query.accounts.findFirst({
      where: (accounts, { eq, and }) =>
        and(eq(accounts.userId, session.userId), eq(accounts.providerId, "google")),
    });
    const method = inferSignInMethod({
      path: session.path,
      hasGoogleAccount: Boolean(account),
    });
    if (method) {
      notifyUserSignedIn(session.userId, user.email, method).catch(() => {});
    }
  }
});
