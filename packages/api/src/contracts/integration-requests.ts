import { z } from "zod";

import { apiError } from "../platform/errors";

/** A store asks the Louez team for an integration it lacks. */

export const requestIntegrationInput = z.object({
  tool: z.string().trim().min(2).max(120),
  usage: z.string().trim().max(1000).optional(),
});
export type RequestIntegrationInput = z.infer<typeof requestIntegrationInput>;
export const requestIntegrationOutput = z.object({ ok: z.literal(true) });

export const integrationRequestErrors = {
  /** A self-hosted instance: nobody at Louez would be the one to answer. */
  selfHosted: () =>
    apiError("FORBIDDEN", "INTEGRATION_REQUEST_SELF_HOSTED", {
      message: "Integrations are requested on Louez Cloud only.",
      i18nKey: "errors.unauthorized",
    }),
  tooMany: (retryAfterSeconds: number) =>
    apiError("TOO_MANY_REQUESTS", "INTEGRATION_REQUEST_LIMIT", {
      message: "This store sent several requests already this hour.",
      i18nKey: "errors.tooManyRequests",
      retryable: true,
      details: { retryAfterSeconds },
    }),
  notSent: () =>
    apiError("CONFLICT", "INTEGRATION_REQUEST_NOT_SENT", {
      message: "The request reached nobody at Louez.",
      i18nKey: "errors.generic",
      retryable: true,
    }),
};
