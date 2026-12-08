import { ORPCError } from "@orpc/client";
import { z } from "zod";

const refusalDataSchema = z.object({
  depositAuthorizationRequest: z.object({
    fallbackLinkSent: z.boolean(),
    authorizationUrl: z.url(),
  }),
});

/** The new authorization of the deposit a refused hold asked the customer for. */
export type DepositAuthorizationRequest = z.infer<
  typeof refusalDataSchema
>["depositAuthorizationRequest"];

/**
 * What a refused deposit hold says of the customer's new authorization (packages/api
 * routers/dashboard/reservations.ts, `createDepositHold`): the card could not be held
 * on the account it was saved on, a link to authorize the deposit again was made, and
 * emailed to the customer (`fallbackLinkSent`) or not. Null for any other error.
 */
export const depositAuthorizationRequestOf = (
  error: unknown,
): DepositAuthorizationRequest | null => {
  if (!(error instanceof ORPCError)) return null;
  const parsed = refusalDataSchema.safeParse(error.data);
  return parsed.success ? parsed.data.depositAuthorizationRequest : null;
};
