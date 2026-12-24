import {
  chooseDepositProcessorInput,
  choosePaymentProcessorInput,
  connectPaymentProcessorInput,
  connectPaymentProcessorOutput,
  disconnectPaymentProcessorInput,
  listPaymentProcessorsInput,
  listPaymentProcessorsOutput,
  paymentProcessorActionOutput,
} from "../../contracts/payment-processors";
import type { ProcedureScope } from "../../platform/permissions";
import {
  chooseDepositProcessor,
  choosePaymentProcessor,
  connectPaymentProcessor,
  disconnectPaymentProcessor,
  listPaymentProcessors,
  type PaymentProcessorCaller,
} from "../../services/payment-processors";
import type { ProductContext } from "./product-context";
import { requirePort, sessionStoreProcedure } from "./session-procedures";
import { settingsActor } from "./settings-context";

/**
 * The processors a store connects with its own key. A person signed in to the dashboard
 * only: a key is never sent through an assistant or the API, and nothing else than a
 * person decides where a store's money goes.
 */

/** Only members who manage the settings choose where the store's money goes. */
const SCOPE: ProcedureScope = { domain: "settings", level: "write", role: "manage_settings" };

const callerOf = (context: ProductContext): PaymentProcessorCaller => ({
  store: { ...settingsActor(context).store, settings: context.store.settings },
  userId: context.actor.credential.userId,
  ports: context.ports,
  port: requirePort(context.ports.paymentProcessors),
});

const list = sessionStoreProcedure("payments.listProcessors", SCOPE)
  .input(listPaymentProcessorsInput)
  .output(listPaymentProcessorsOutput)
  .handler(({ context }) => listPaymentProcessors(callerOf(context)));

const connect = sessionStoreProcedure("payments.connectProcessor", SCOPE)
  .input(connectPaymentProcessorInput)
  .output(connectPaymentProcessorOutput)
  .handler(({ context, input }) => connectPaymentProcessor(callerOf(context), input));

const choose = sessionStoreProcedure("payments.chooseProcessor", SCOPE)
  .input(choosePaymentProcessorInput)
  .output(paymentProcessorActionOutput)
  .handler(async ({ context, input }) => {
    await choosePaymentProcessor(callerOf(context), input.processor);
    return { success: true as const };
  });

const chooseForDeposits = sessionStoreProcedure("payments.chooseDepositProcessor", SCOPE)
  .input(chooseDepositProcessorInput)
  .output(paymentProcessorActionOutput)
  .handler(async ({ context, input }) => {
    await chooseDepositProcessor(callerOf(context), input.processor);
    return { success: true as const };
  });

const disconnect = sessionStoreProcedure("payments.disconnectProcessor", SCOPE)
  .input(disconnectPaymentProcessorInput)
  .output(paymentProcessorActionOutput)
  .handler(async ({ context, input }) => {
    await disconnectPaymentProcessor(callerOf(context), input.processor);
    return { success: true as const };
  });

export const dashboardPaymentProcessorsRouter = {
  list,
  connect,
  choose,
  chooseForDeposits,
  disconnect,
};
