import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

/**
 * Pure half of the checkout confirmation pass: a signed, short-lived proof
 * that this browser just sent this reservation. It names one reservation of
 * one store and carries the e-mail typed at the checkout, to prefill the
 * login. It is not a session: it opens nothing else.
 */

const passSchema = z.object({
  storeId: z.string(),
  reservationId: z.string(),
  email: z.string(),
  /** Expiry, in milliseconds since the epoch. */
  expiresAt: z.number(),
});

export type CheckoutConfirmationPass = z.infer<typeof passSchema>;

const sign = (payload: string, secret: string) =>
  createHmac("sha256", secret).update(payload).digest("base64url");

export const encodeCheckoutConfirmationPass = (
  pass: CheckoutConfirmationPass,
  secret: string,
): string => {
  const payload = Buffer.from(JSON.stringify(pass), "utf8").toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
};

/** The pass when the signature holds and it has not expired; null otherwise. */
export const decodeCheckoutConfirmationPass = (
  value: string | undefined,
  secret: string,
  now: number,
): CheckoutConfirmationPass | null => {
  const [payload, signature, extra] = value?.split(".") ?? [];
  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const pass = passSchema.safeParse(
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
    );
    return pass.success && pass.data.expiresAt > now ? pass.data : null;
  } catch {
    return null;
  }
};
