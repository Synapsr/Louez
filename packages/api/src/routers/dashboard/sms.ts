import { createSmsTopupCheckoutInput, createSmsTopupCheckoutOutput } from "../../contracts/sms";
import { requirePort, sessionStoreProcedure } from "./session-procedures";

/** Opens the payment of a pack of SMS credits on Stripe's page. For who manages the settings; refused in the Louez app. */
const createTopupCheckout = sessionStoreProcedure("sms.createTopupCheckout", {
  domain: "billing",
  level: "write",
  role: "manage_settings",
})
  .meta({ sensitive: "money" })
  .input(createSmsTopupCheckoutInput)
  .output(createSmsTopupCheckoutOutput)
  .handler(({ context, input }) =>
    requirePort(context.ports.smsTopup).createCheckout({
      storeId: context.actor.storeId,
      quantity: input.quantity,
      locale: input.locale,
    }),
  );

export const dashboardSmsRouter = { createTopupCheckout };
