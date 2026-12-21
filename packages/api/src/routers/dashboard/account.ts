import { getProfileInput, getProfileOutput } from "../../contracts/account";
import { setAiDataConsentInput, setAiDataConsentOutput } from "../../contracts/ai-data-consent";
import { getAppBadgeInput, getAppBadgeOutput } from "../../contracts/app-badge";
import { dismissNoticeInput, dismissNoticeOutput } from "../../contracts/dismissed-notices";
import { accountProcedure } from "../../platform/procedures";
import { getAccountProfile } from "../../services/account-profile";
import { setAiDataConsent as recordAiDataConsent } from "../../services/ai-data-consent";
import { pendingRequestCount } from "../../services/app-badge";
import { dismissNotice as closeNotice } from "../../services/dismissed-notices";

/**
 * Who the connection acts for. ChatGPT reads it as the account's profile to
 * tell the user's accounts apart; every connection may call it.
 */
const getProfile = accountProcedure
  .meta({
    capability: "account.getProfile",
    account: true,
    mcp: {
      name: "account_get_profile",
      title: "Get Account Profile",
      description:
        "The Louez account this connection acts for: its stable id and the user's name. Takes no argument.",
      bundle: "daily",
      annotations: { idempotentHint: true },
      profile: true,
    },
  })
  .route({
    method: "GET",
    path: "/account/profile",
    description:
      "Returns the Louez account the API key acts for, its owner's: its `id`, stable and never reused, and its `name`, left out when the account has none. Takes no parameter.",
  })
  .input(getProfileInput)
  .output(getProfileOutput)
  .handler(({ context }) => getAccountProfile(context.actor.credential.userId));

/**
 * The signed-in user's own interface preferences: they belong to the account,
 * not to a store, and only the user's dashboard session sets them.
 */
const preferences = accountProcedure.meta({
  account: true,
  actors: ["session"],
  mcp: { exclude: "interface preferences of the dashboard user, no business effect" },
});

/** Closes an informational notice of the dashboard for good, on every device. */
const dismissNotice = preferences
  .meta({ capability: "ui.dismissNotice" })
  .input(dismissNoticeInput)
  .output(dismissNoticeOutput)
  .handler(async ({ context, input }) => ({
    dismissedNoticeIds: await closeNotice({
      userId: context.actor.credential.userId,
      noticeId: input.noticeId,
    }),
  }));

/**
 * Records, or withdraws, the user's consent to send a feature's data to an AI
 * provider: the Louez app asks for it before the feature's first use.
 */
const setAiDataConsent = preferences
  .meta({ capability: "ui.setAiDataConsent" })
  .input(setAiDataConsentInput)
  .output(setAiDataConsentOutput)
  .handler(async ({ context, input }) => ({
    consents: await recordAiDataConsent({ userId: context.actor.credential.userId, ...input }),
  }));

/**
 * The Louez app's icon badge: the signed-in user's pending requests over every
 * store they belong to, as a push counts them. Read by the app's dashboard
 * session after each poll of the store shown, when the user has several stores.
 */
const getAppBadge = accountProcedure
  .meta({
    capability: "ui.getAppBadge",
    account: true,
    actors: ["session"],
    mcp: { exclude: "the Louez app's icon badge, read by its own dashboard session" },
  })
  .input(getAppBadgeInput)
  .output(getAppBadgeOutput)
  .handler(async ({ context }) => ({
    pendingReservations: await pendingRequestCount(context.actor.credential.userId),
  }));

export const dashboardAccountRouter = {
  getProfile,
  dismissNotice,
  setAiDataConsent,
  getAppBadge,
};
