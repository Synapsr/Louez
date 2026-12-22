import {
  changePlanInput,
  changePlanOutput,
  createPlanCheckoutInput,
  previewPlanChangeInput,
  previewPlanChangeOutput,
  subscriptionActionInput,
  subscriptionActionOutput,
  subscriptionPageOutput,
  switchToPayAsYouGoOutput,
} from "../../contracts/subscriptions";
import type { ProcedureScope } from "../../platform/permissions";
import type { ApiPorts } from "../../platform/ports";
import { requirePort, sessionStoreProcedure } from "./session-procedures";

/**
 * The store's Louez plan, from the dashboard's plan pages: bought, changed, ended. A demo
 * store runs none of it (platform/demo-store-policy.ts); the Louez app none that pays for
 * something (platform/native-app-policy.ts).
 */

const READ: ProcedureScope = { domain: "billing", level: "read", role: "manage_settings" };
const WRITE: ProcedureScope = { domain: "billing", level: "write", role: "manage_settings" };

const subscriptionsOf = ({ ports }: { ports: ApiPorts }) => requirePort(ports.subscriptions);

const createCheckout = sessionStoreProcedure("billing.createCheckout", WRITE)
  .meta({ secretOutput: true })
  .input(createPlanCheckoutInput)
  .output(subscriptionPageOutput)
  .handler(({ context, input: { affiliateReferral, ...choice } }) =>
    subscriptionsOf(context).openPlanCheckout(context.store, choice, affiliateReferral ?? null),
  );

const previewPlanChange = sessionStoreProcedure("billing.previewPlanChange", READ)
  .input(previewPlanChangeInput)
  .output(previewPlanChangeOutput)
  .handler(({ context, input }) =>
    subscriptionsOf(context).previewPlanChange(context.actor.storeId, input),
  );

const changePlan = sessionStoreProcedure("billing.changePlan", WRITE)
  .meta({ secretOutput: true })
  .input(changePlanInput)
  .output(changePlanOutput)
  .handler(({ context, input: { affiliateReferral, ...change } }) =>
    subscriptionsOf(context).changePlan(context.store, change, affiliateReferral ?? null),
  );

const keepCurrentPlan = sessionStoreProcedure("billing.keepCurrentPlan", WRITE)
  .input(subscriptionActionInput)
  .output(subscriptionActionOutput)
  .handler(async ({ context }) => {
    await subscriptionsOf(context).keepCurrentPlan(context.actor.storeId);
    return { success: true as const };
  });

const openCustomerPortal = sessionStoreProcedure("billing.openCustomerPortal", WRITE)
  .meta({ secretOutput: true })
  .input(subscriptionActionInput)
  .output(subscriptionPageOutput)
  .handler(({ context }) => subscriptionsOf(context).openCustomerPortal(context.actor.storeId));

const openBillingPortal = sessionStoreProcedure("billing.openBillingPortal", WRITE)
  .meta({ secretOutput: true })
  .input(subscriptionActionInput)
  .output(subscriptionPageOutput)
  .handler(({ context }) => subscriptionsOf(context).openBillingPortal(context.actor.storeId));

const cancel = sessionStoreProcedure("billing.cancelSubscription", WRITE)
  .input(subscriptionActionInput)
  .output(subscriptionActionOutput)
  .handler(async ({ context }) => {
    await subscriptionsOf(context).cancel(context.actor.storeId);
    return { success: true as const };
  });

const switchToPayAsYouGo = sessionStoreProcedure("billing.switchToPayAsYouGo", WRITE)
  .input(subscriptionActionInput)
  .output(switchToPayAsYouGoOutput)
  .handler(({ context }) => subscriptionsOf(context).switchToPayAsYouGo(context.actor.storeId));

const reactivate = sessionStoreProcedure("billing.reactivateSubscription", WRITE)
  .input(subscriptionActionInput)
  .output(subscriptionActionOutput)
  .handler(async ({ context }) => {
    await subscriptionsOf(context).reactivate(context.actor.storeId);
    return { success: true as const };
  });

export const dashboardSubscriptionsRouter = {
  createCheckout,
  previewPlanChange,
  changePlan,
  keepCurrentPlan,
  openCustomerPortal,
  openBillingPortal,
  cancel,
  switchToPayAsYouGo,
  reactivate,
};
