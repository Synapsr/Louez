import type { RequestIntegrationInput } from "../../contracts/integration-requests";

/** The message to the Louez team, sent by the app (apps/web lib/api/integration-requests-port.ts). */
export interface IntegrationRequestsPort {
  /** Throws `integrationRequestErrors` when the team did not get it. */
  send: (
    request: RequestIntegrationInput & {
      store: { id: string; name: string; slug: string };
      /** Who asked: the team replies to them. */
      requesterEmail: string | null;
    },
  ) => Promise<void>;
}
