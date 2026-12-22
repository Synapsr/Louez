import {
  requestIntegrationInput,
  requestIntegrationOutput,
} from "../../contracts/integration-requests";
import { requirePort, sessionStoreProcedure } from "./session-procedures";

/** Asks the Louez team for an integration it lacks: only members who manage the settings. */
export const requestIntegration = sessionStoreProcedure("integrations.request", {
  domain: "integrations",
  level: "write",
  role: "manage_settings",
})
  .input(requestIntegrationInput)
  .output(requestIntegrationOutput)
  .handler(async ({ context, input }) => {
    const { id, name, slug } = context.store;
    await requirePort(context.ports.integrationRequests).send({
      ...input,
      store: { id, name, slug },
      requesterEmail: context.actor.credential.email,
    });
    return { ok: true as const };
  });
