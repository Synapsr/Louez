import { and, eq } from "drizzle-orm";

import { db, reservationActivity } from "@louez/db";

import { extensionAttemptAccount, getExtensionAttempt } from "./extension.types";

/**
 * The connected account an extension's Checkout Session lives on, as its attempt on the
 * reservation says (`extensionAttemptAccount`): the account it was created on, which
 * the store may have left since. An extension's session has no payment row before it
 * is paid: its attempt is the record of it. Null when the reservation has no attempt
 * of that id, or the attempt's session is another.
 */
export async function extensionSessionAccount(input: {
  readonly reservationId: string;
  readonly extensionId: string;
  readonly sessionId: string;
  readonly storeAccountId: string | null;
}): Promise<string | null> {
  const [row] = await db
    .select({ metadata: reservationActivity.metadata })
    .from(reservationActivity)
    .where(
      and(
        eq(reservationActivity.id, input.extensionId),
        eq(reservationActivity.reservationId, input.reservationId),
      ),
    )
    .limit(1);
  const attempt = getExtensionAttempt(row?.metadata);
  if (!attempt || (attempt.sessionId && attempt.sessionId !== input.sessionId)) return null;
  return extensionAttemptAccount(attempt, input.storeAccountId);
}
