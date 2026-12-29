import type { PaymentProcessor } from "./contract";
import type { ProcessorKey } from "./manifests";
import { chargily } from "./processors/chargily";
import { konnect } from "./processors/konnect";
import { mercadopago } from "./processors/mercadopago";
import { mollie } from "./processors/mollie";
import { paypal } from "./processors/paypal";
import { razorpay } from "./processors/razorpay";
import { square } from "./processors/square";
import { stripe } from "./processors/stripe";
import { sumup } from "./processors/sumup";
import { swikly } from "./processors/swikly";
import { tap } from "./processors/tap";
import { xendit } from "./processors/xendit";

export { toDecimal } from "./amounts";
export * from "./contract";
export * from "./manifests";

/** The processors a store can connect with a key. */
export const PAYMENT_PROCESSORS = {
  stripe,
  mollie,
  sumup,
  mercadopago,
  razorpay,
  xendit,
  tap,
  konnect,
  chargily,
  paypal,
  square,
  swikly,
} satisfies Record<ProcessorKey, PaymentProcessor>;
