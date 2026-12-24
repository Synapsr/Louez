import type { ProcessorManifest } from "./manifest";
import { chargilyManifest as chargily } from "./processors/chargily.manifest";
import { konnectManifest as konnect } from "./processors/konnect.manifest";
import { mercadopagoManifest as mercadopago } from "./processors/mercadopago.manifest";
import { mollieManifest as mollie } from "./processors/mollie.manifest";
import { paypalManifest as paypal } from "./processors/paypal.manifest";
import { razorpayManifest as razorpay } from "./processors/razorpay.manifest";
import { squareManifest as square } from "./processors/square.manifest";
import { stripeManifest as stripe } from "./processors/stripe.manifest";
import { sumupManifest as sumup } from "./processors/sumup.manifest";
import { swiklyManifest as swikly } from "./processors/swikly.manifest";
import { tapManifest as tap } from "./processors/tap.manifest";
import { xenditManifest as xendit } from "./processors/xendit.manifest";

export * from "./manifest";
export { chargeableMinor } from "./amounts";

/**
 * Every processor's manifest, by its key, in the order the settings show them: Stripe, those
 * of a region, then those of the whole world, then the services that only take deposits.
 */
export const PROCESSOR_MANIFESTS = {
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
} satisfies { [Key in string]: ProcessorManifest<Key> };

export type ProcessorKey = keyof typeof PROCESSOR_MANIFESTS;

/** In the order above, as a tuple for the enums that name them; a test holds the two together. */
export const PROCESSOR_KEYS = [
  "stripe",
  "mollie",
  "sumup",
  "mercadopago",
  "razorpay",
  "xendit",
  "tap",
  "konnect",
  "chargily",
  "paypal",
  "square",
  "swikly",
] as const satisfies readonly ProcessorKey[];

export const isProcessorKey = (value: string | null | undefined): value is ProcessorKey =>
  PROCESSOR_KEYS.some((key) => key === value);
