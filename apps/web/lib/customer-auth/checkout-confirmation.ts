import "server-only";

import { cookies } from "next/headers";

import { env } from "@/env";

import { isSecureCookieOrigin } from "./cookie";
import {
  decodeCheckoutConfirmationPass,
  encodeCheckoutConfirmationPass,
  type CheckoutConfirmationPass,
} from "./util.checkout-confirmation";

/**
 * After a request sent from the checkout, the browser that sent it lands on
 * the "Demande envoyée !" screen of that reservation. The checkout does not
 * prove the e-mail belongs to whoever typed it, so no customer session is
 * opened: a signed cookie shows this one confirmation for an hour, and the
 * customer's other reservations still need the login by code.
 */
const CHECKOUT_CONFIRMATION_COOKIE = "checkout_confirmation";
const CHECKOUT_CONFIRMATION_TTL_SECONDS = 60 * 60;

const secret = () => `louez-checkout-confirmation:${env.AUTH_SECRET}`;

/** Server actions only: the cookie is set on the response. */
export const grantCheckoutConfirmation = async (
  pass: Omit<CheckoutConfirmationPass, "expiresAt">,
): Promise<void> => {
  const value = encodeCheckoutConfirmationPass(
    { ...pass, expiresAt: Date.now() + CHECKOUT_CONFIRMATION_TTL_SECONDS * 1000 },
    secret(),
  );
  (await cookies()).set(CHECKOUT_CONFIRMATION_COOKIE, value, {
    httpOnly: true,
    secure: isSecureCookieOrigin(),
    sameSite: "lax",
    path: "/",
    maxAge: CHECKOUT_CONFIRMATION_TTL_SECONDS,
  });
};

/** The pass this browser holds for `storeId`, or null. */
export const readCheckoutConfirmation = async (
  storeId: string,
): Promise<CheckoutConfirmationPass | null> => {
  const value = (await cookies()).get(CHECKOUT_CONFIRMATION_COOKIE)?.value;
  const pass = decodeCheckoutConfirmationPass(value, secret(), Date.now());
  return pass?.storeId === storeId ? pass : null;
};
