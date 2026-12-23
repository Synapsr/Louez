import type { PaymentProcessor } from "./contract";
import type { ProcessorKey } from "./manifests";
import { mollie } from "./processors/mollie";
import { razorpay } from "./processors/razorpay";
import { stripe } from "./processors/stripe";

export * from "./contract";
export * from "./manifests";

/** The processors a store can connect with a key. Adding one is a file and a line here. */
export const PAYMENT_PROCESSORS = { stripe, mollie, razorpay } satisfies Record<
  ProcessorKey,
  PaymentProcessor
>;
