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

const stripeCauseDataSchema = z.object({
  stripeCause: z.object({
    code: z.string().nullable(),
    declineCode: z.string().nullable(),
    intentStatus: z.string().nullable(),
  }),
});

/**
 * What Stripe said of a deposit hold it refused (`createDepositHold`'s refusal data), as
 * product analytics properties: its codes and the PaymentIntent's status, no personal
 * data. Empty for any other error.
 */
export const depositHoldStripeCauseOf = (
  error: unknown,
): { stripe_code?: string | null; decline_code?: string | null; intent_status?: string | null } => {
  if (!(error instanceof ORPCError)) return {};
  const parsed = stripeCauseDataSchema.safeParse(error.data);
  if (!parsed.success) return {};
  const { code, declineCode, intentStatus } = parsed.data.stripeCause;
  return { stripe_code: code, decline_code: declineCode, intent_status: intentStatus };
};
