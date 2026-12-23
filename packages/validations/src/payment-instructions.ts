import { z } from "zod";

/**
 * Characters of the payment instructions a customer reads. Also the most an approval's
 * page shows of one text: an agent's change could not be approved past it.
 */
export const PAYMENT_INSTRUCTIONS_MAX = 500;

/** Whether a link is an https page, with no name or password in it that would pass for its host. */
const isPaymentPage = (value: string): boolean => {
  if (!URL.canParse(value)) return false;
  const { protocol, username, password } = new URL(value);
  return protocol === "https:" && !username && !password;
};

/** What the store writes for its customers: plain text, its line breaks kept. */
export const paymentInstructionsTextSchema = z.string().trim().max(PAYMENT_INSTRUCTIONS_MAX);

/** The store's own payment page. The customer sees its host before they open it. */
export const paymentLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine(isPaymentPage, "An https link, such as https://paypal.me/your-store");
