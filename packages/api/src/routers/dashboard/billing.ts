import {
  billingStatusSchema,
  dismissPlanOfferInput,
  dismissPlanOfferOutput,
  getBillingStatusInput,
  getPlanOfferInput,
  getPlanOfferOutput,
  openCardSetupInput,
  openCardSetupOutput,
  planOfferErrors,
  recordPlanOfferShownInput,
  recordPlanOfferShownOutput,
  saveBillingDetailsInput,
  saveBillingDetailsOutput,
  startCardSetupInput,
  startCardSetupOutput,
  startPlanOfferInput,
  startPlanOfferOutput,
} from "../../contracts/billing";
import type { ProcedureScope } from "../../platform/permissions";
import { storeProcedure } from "../../platform/procedures";
import { assertCardSetupAllowed, getBillingStatus } from "../../services/billing";
import { upgradeStoredLink } from "../../services/handoffs";
import {
  dismissPlanOffer,
  getPlanOffer,
  recordPlanOfferShown,
  startPlanOffer,
} from "../../services/plan-offer";
import { HANDOFF_HELP, REST_HANDOFF_HELP, startHandoff } from "./handoffs";
import type { ProductContext } from "./product-context";
import { requirePort, sessionStoreProcedure } from "./session-procedures";

/**
 * What Louez bills the store, on every transport: `billing_get_status` and
 * `billing_start_card_setup` on MCP (billing bundle), `/api/v1/billing` on
 * OpenAPI. Plan changes and cancellation stay in the dashboard (./subscriptions.ts).
 */

/** The dashboard's plan and billing actions ask for `manage_settings`. */
const READ: ProcedureScope = { domain: "billing", level: "read", role: "manage_settings" };
const WRITE: ProcedureScope = { domain: "billing", level: "write", role: "manage_settings" };

const getStatus = storeProcedure
  .meta({
    capability: "billing.getStatus",
    scope: READ,
    mcp: {
      name: "billing_get_status",
      title: "Get Louez Billing Status",
      description:
        "What Louez bills the store, as its billing pages show it: who bills it (none, legacy, service), the plan in force or pay-as-you-go, the offer and the billing service's notice in its own words, Louez's pay-as-you-go fees and this month's figures, the card on file, the month-end invoices, the unpaid balance, whether Louez billing lets the store take new bookings (gate) and why not, and whether billing_start_card_setup can run now (cardSetup). Amounts are decimal strings with their currency. Read-only: changing or cancelling a plan is done by the user in Louez, at the page in `links`, the URL to give the user.",
      bundle: "billing",
      reach: "provider",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/billing",
    description:
      "Returns what Louez bills the store, as its billing pages in the dashboard show it: who bills it (`billing`: `none`, `legacy` or `service`), the plan in force or pay-as-you-go (`mode`, `plan`), the offer and the billing service's notice in its own words, the pay-as-you-go fees and this month's figures, the card on file, the month-end invoices (newest first), the unpaid balance, whether Louez billing lets the store take new bookings (`gate`) and why not, and whether a billing card can be added now (`cardSetup.available`; `cardSetup.reason` says why not: `not_billed_by_service` when Louez's billing service does not bill the store, `off` or `in_louez` when that service does not open a card setup now). `cardSetup` reports the store's billing, not the key's rights: `POST /billing/card-setup` also needs a key that can change billing. Amounts are decimal strings with their currency. It only reads: a plan is changed or cancelled in the Louez dashboard, at `links.dashboard`. Needs a key of the store's owner that can read billing; another key answers `PERMISSION_DENIED`.",
  })
  .input(getBillingStatusInput)
  .output(billingStatusSchema)
  .handler(({ context }) =>
    getBillingStatus({
      storeId: context.actor.storeId,
      role: context.actor.role,
      store: context.store,
      ports: context.ports,
      locale: "en",
    }),
  );

const startCardSetup = storeProcedure
  .meta({
    capability: "billing.startCardSetup",
    scope: WRITE,
    // Its answers stored before views carried `decision` replay with it.
    upgradeReplay: upgradeStoredLink,
    mcp: {
      name: "billing_start_card_setup",
      title: "Add Billing Card",
      description: `Have the store's owner add or replace the card Louez charges its fees on, on Stripe's page: only they can type it. For when Louez billing stops new bookings until a card is added, or the card expired (billing_get_status, inbox_list say so). ${HANDOFF_HELP} Once completed, billing_get_status shows the card and whether new bookings are accepted again. Only for the owner of a store Louez's billing service bills (billing_get_status: cardSetup.available); otherwise CARD_SETUP_UNAVAILABLE says why.`,
      bundle: "billing",
      effect: "overwrite",
      reach: "provider",
    },
  })
  .route({
    method: "POST",
    path: "/billing/card-setup",
    description: `Starts adding or replacing the card Louez charges the store's fees on, on Stripe's page: only the person can type it. It serves when Louez billing stops new bookings until a card is added, or the card expired, as \`GET /billing\` and \`GET /inbox\` show. ${REST_HANDOFF_HELP} When the person comes back before Stripe confirmed the card, the step answers \`confirming: true\` and \`POST /handoffs/{id}/refresh\` asks Stripe again. Once completed, \`GET /billing\` shows the card and whether new bookings are accepted again. Needs a key of the store's owner that can change billing; another key answers \`PERMISSION_DENIED\`. On a store Louez's billing service does not bill, it answers \`CARD_SETUP_UNAVAILABLE\` with \`details.reason\` \`not_billed_by_service\`; \`cardSetup\` in \`GET /billing\` says beforehand whether a card can be added.`,
  })
  .input(startCardSetupInput)
  .output(startCardSetupOutput)
  .handler(async ({ context }) => {
    await assertCardSetupAllowed({
      storeId: context.actor.storeId,
      role: context.actor.role,
      ports: context.ports,
    });
    return startHandoff(context, "billing_card_setup");
  });

/**
 * The billing settings' two changes, for the owner of a store the billing service bills:
 * every member reaches them, and the port refuses anyone else, platform staff included
 * (apps/web `getBillingAccess`).
 */
const BILLING_SETTINGS: ProcedureScope = { domain: "billing", level: "write" };

const billingSettingsOf = (context: ProductContext) => {
  const { storeId, role, isPlatformAdmin, credential } = context.actor;
  return {
    port: requirePort(context.ports.billingSettings),
    viewer: { store: { id: storeId, role }, isPlatformAdmin, userId: credential.userId },
  };
};

const saveDetails = sessionStoreProcedure("billing.saveDetails", BILLING_SETTINGS)
  .input(saveBillingDetailsInput)
  .output(saveBillingDetailsOutput)
  .handler(async ({ context, input }) => {
    const { port, viewer } = billingSettingsOf(context);
    await port.saveDetails(viewer, input);
    return { ok: true as const };
  });

/** Stripe's card page at once, back to the billing settings: `startCardSetup` hands an agent a link. */
const openCardSetup = sessionStoreProcedure("billing.startCardSetup", BILLING_SETTINGS)
  .meta({ secretOutput: true })
  .input(openCardSetupInput)
  .output(openCardSetupOutput)
  .handler(({ context }) => {
    const { port, viewer } = billingSettingsOf(context);
    return port.openCardSetup(viewer);
  });

/**
 * The dashboard's offer of a Louez plan that would have cost the store less
 * (services/plan-offer.ts): a card on the home, for the store's owner only, as the
 * billing pages are (a platform admin reads them, never buys). An agent reads what the
 * store pays with billing_get_status; the card's figures and its Checkout stay in the
 * dashboard.
 */
const planOfferCard = storeProcedure.meta({
  actors: ["session"],
  mcp: {
    exclude: "a card of the dashboard's home: the plan is bought on Stripe's page, by the user",
  },
});

/** The owner's, as the billing pages are: anyone else is refused before anything runs. */
const assertOwner = (role: string) => {
  if (role !== "owner") throw planOfferErrors.ownerOnly();
};

const getPlanOfferCard = planOfferCard
  .meta({ capability: "billing.getPlanOffer", scope: READ })
  .input(getPlanOfferInput)
  .output(getPlanOfferOutput)
  .handler(async ({ context }) => {
    // Anyone but the owner is offered nothing, without an error to show.
    if (context.actor.role !== "owner") return { offer: null };
    return { offer: await getPlanOffer({ storeId: context.actor.storeId, ports: context.ports }) };
  });

const recordPlanOfferShownCard = planOfferCard
  .meta({ capability: "billing.recordPlanOfferShown", scope: READ })
  .input(recordPlanOfferShownInput)
  .output(recordPlanOfferShownOutput)
  .handler(async ({ context, input }) => {
    assertOwner(context.actor.role);
    await recordPlanOfferShown({
      storeId: context.actor.storeId,
      userId: context.actor.credential.userId,
      offer: input.offer,
      ports: context.ports,
    });
    return { recorded: true as const };
  });

const dismissPlanOfferCard = planOfferCard
  .meta({ capability: "billing.dismissPlanOffer", scope: WRITE })
  .input(dismissPlanOfferInput)
  .output(dismissPlanOfferOutput)
  .handler(async ({ context }) => {
    assertOwner(context.actor.role);
    await dismissPlanOffer({
      storeId: context.actor.storeId,
      userId: context.actor.credential.userId,
      ports: context.ports,
    });
    return { dismissed: true as const };
  });

const startPlanOfferCard = planOfferCard
  .meta({ capability: "billing.startPlanOffer", scope: WRITE })
  .input(startPlanOfferInput)
  .output(startPlanOfferOutput)
  .handler(({ context, input }) => {
    assertOwner(context.actor.role);
    return startPlanOffer({
      storeId: context.actor.storeId,
      userId: context.actor.credential.userId,
      affiliateReferral: input.affiliateReferral ?? null,
      ports: context.ports,
    });
  });

export const dashboardBillingRouter = {
  getStatus,
  startCardSetup,
  saveDetails,
  openCardSetup,
  getPlanOffer: getPlanOfferCard,
  recordPlanOfferShown: recordPlanOfferShownCard,
  dismissPlanOffer: dismissPlanOfferCard,
  startPlanOffer: startPlanOfferCard,
};
