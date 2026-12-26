import type { ProcessorManifest } from "./manifest";

/**
 * What Louez asks of a payment processor a store connects with its own key: open a
 * hosted payment page, say what became of it, close it. The customer pays the store's
 * account directly, never Louez. No database, no framework and no SDK here: a
 * processor is three files of `processors/`, its manifest, its calls and its tests.
 *
 * Stripe Connect, Louez's own integration, is not one of them: it also refunds rentals
 * and takes Louez's commission (apps/web/lib/stripe).
 */
export interface PaymentProcessor {
  readonly manifest: ProcessorManifest;
  /** Reads the account the key opens. Throws `ProcessorError` when it opens none. */
  checkAccount(credentials: ProcessorCredentials, currency: string): Promise<ProcessorAccount>;
  /** Opens a hosted payment page. Never retried: a lost answer opens another one. */
  createCheckout(credentials: ProcessorCredentials, input: CheckoutInput): Promise<OpenedCheckout>;
  /**
   * What became of a page, as the processor says it now. It throws when the processor
   * does not answer: only `closed` means it can never be paid.
   */
  readCheckout(credentials: ProcessorCredentials, checkoutId: string): Promise<CheckoutState>;
  /** Asks the processor to close a page. It may refuse: read the page to know. */
  closeCheckout(credentials: ProcessorCredentials, checkoutId: string): Promise<void>;
  /**
   * Takes the money of an `agreed` page, or blocks it on a page opened with `hold`. Only for
   * a processor where the customer agrees on its page and the store then asks for the
   * payment: a page there can never be paid without Louez, so it is over once Louez stops
   * asking. Asked twice, it takes it once.
   */
  takePayment?(
    credentials: ProcessorCredentials,
    checkoutId: string,
    options: { readonly hold: boolean },
  ): Promise<void>;
  /** How it keeps a deposit on a card: for a manifest whose `deposit` is `hold` or `imprint`. */
  readonly holds?: ProcessorHolds;
  /** How it gives a deposit back: for a manifest whose `deposit` is `refund`. */
  readonly refunds?: ProcessorRefunds;
}

/**
 * An amount the customer's card answers for, that nothing debits until `capture`: blocked on
 * it (`hold`), or only promised (`imprint`). Each call is sent once: after it, and after a
 * lost answer, `read` says what the hold became.
 */
export interface ProcessorHolds {
  read(credentials: ProcessorCredentials, hold: HoldReference): Promise<HoldState>;
  /** Takes part or all of the hold, once: the processor releases the rest. */
  capture(
    credentials: ProcessorCredentials,
    hold: HoldReference,
    amountMinor: number,
    claim: HoldClaim,
  ): Promise<void>;
  release(credentials: ProcessorCredentials, hold: HoldReference): Promise<void>;
}

/** Why the store keeps part of a deposit. */
export interface HoldClaim {
  readonly reason: string;
  /** What shows it: a manifest that `asksProof` takes nothing without one. */
  readonly proof: ProofFile | null;
}

export interface ProofFile {
  readonly name: string;
  readonly type: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

/** A hold as its page gave it. */
export interface HoldReference {
  readonly checkoutId: string;
  readonly holdId: string;
  readonly currency: string;
}

export type HoldState =
  | { readonly state: "held" }
  /** Asked for, and on its way: an `imprint` is charged later, and not always in full. */
  | { readonly state: "collecting" }
  /** `amountMinor` is null for a processor that does not say it: what was asked. */
  | { readonly state: "captured"; readonly amountMinor: number | null }
  /** Given up, or past its date: nothing is blocked. */
  | { readonly state: "released" };

/**
 * Money given back on a payment. A refund is asked once, and never asked again when its
 * answer is lost: `list` says whether the processor made it.
 */
export interface ProcessorRefunds {
  give(credentials: ProcessorCredentials, refund: RefundRequest): Promise<void>;
  /** Every refund of the payment, whoever asked for it. */
  list(
    credentials: ProcessorCredentials,
    payment: PaymentReference,
  ): Promise<readonly ProcessorRefund[]>;
}

export interface PaymentReference {
  readonly checkoutId: string;
  readonly paymentId: string;
  readonly currency: string;
}

export interface RefundRequest extends PaymentReference {
  readonly amountMinor: number;
  /** The refund's id in Louez: unique, at most 40 characters. */
  readonly reference: string;
}

export interface ProcessorRefund {
  readonly id: string;
  readonly amountMinor: number;
  readonly state: "pending" | "given" | "failed";
}

/** The fields of the manifest's `credentials`, by name. */
export type ProcessorCredentials = Readonly<Record<string, string>>;

export interface ProcessorAccount {
  /** A test key takes no real money. */
  readonly mode: "live" | "test";
  /** The account's name at the processor, when it gives one. */
  readonly name: string | null;
  /** Why it cannot take a payment yet, for the store to finish there. */
  readonly pending: "no_payment_method" | "account_not_verified" | null;
}

export interface CheckoutInput {
  /** The payment's id in Louez: unique, at most 40 characters. */
  readonly reference: string;
  /** In the currency's minor units, as Louez counts them: cents, whole yen. */
  readonly amountMinor: number;
  readonly currency: string;
  readonly description: string;
  readonly customer: {
    readonly email: string;
    readonly name: string;
    /** With its country code. */
    readonly phone?: string | null;
  };
  /** The first and last days of the rental a deposit covers, as `2027-01-14`. */
  readonly rental?: { readonly from: string; readonly to: string };
  /** Where the customer lands once done, whatever the outcome. */
  readonly returnUrl: string;
  readonly cancelUrl: string;
  /** Where the processor says a page changed; null when it cannot reach Louez. */
  readonly webhookUrl: string | null;
  /** The storefront's language, such as `fr`. */
  readonly locale: string;
  /** When Louez stops waiting. A processor that takes no date is closed by Louez. */
  readonly expiresAt: Date;
  /** Blocks the amount on the customer's card instead of taking it (`holds`). */
  readonly hold?: boolean;
}

export interface OpenedCheckout {
  readonly checkoutId: string;
  readonly url: string;
}

export type CheckoutState =
  /**
   * May still be paid. `url` is where the customer goes back to it; null once they can no
   * longer reopen it, while the processor settles what they did there.
   */
  | { readonly state: "open"; readonly url: string | null }
  /** The customer agreed, and nothing is taken, nor blocked (`hold`), until `takePayment`. */
  | { readonly state: "agreed"; readonly hold: boolean }
  | { readonly state: "paid"; readonly payment: ProcessorPayment }
  /** Blocked on the customer's card, with nothing taken: only a page opened with `hold`. */
  | { readonly state: "held"; readonly hold: ProcessorHold }
  /** Can never be paid. */
  | { readonly state: "closed" };

export interface ProcessorPayment {
  /** The payment's id at the processor, for the store to find it there. */
  readonly id: string;
  readonly amountMinor: number;
  /** Upper case. */
  readonly currency: string;
  readonly paidAt: Date | null;
}

export interface ProcessorHold {
  /** The hold's id at the processor. */
  readonly id: string;
  readonly amountMinor: number;
  /** Upper case. */
  readonly currency: string;
  /** Until when the processor keeps it. */
  readonly expiresAt: Date;
}

/**
 * - `unauthorized`: the key is wrong, revoked, or lacks a permission;
 * - `refused`: the processor understood and said no;
 * - `unavailable`: it did not answer, or not in a way Louez reads.
 */
export type ProcessorErrorKind = "unauthorized" | "refused" | "unavailable";

/** A failed call. Its message is for the logs: it never holds a key or a customer. */
export class ProcessorError extends Error {
  constructor(
    readonly kind: ProcessorErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "ProcessorError";
  }
}
