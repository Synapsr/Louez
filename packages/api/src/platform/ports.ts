import type {
  Database,
  DatabaseOnConnection,
  ReservationEffectRunner,
  ReservationGateReason,
  Transaction,
} from "@louez/db";
import type { StoreSettings } from "@louez/types";

import type { StripeConnectClient } from "../adapters/stripe-connect";
import type { AiContentOrigin } from "../contracts/ai-content-reports";
import type { BillingStatus, PlanOfferView } from "../contracts/billing";
import type { Transport } from "./actor";
import type { ReportServerError } from "./error-reporting";
import type { IntegrationRequestsPort } from "./ports/integration-requests";
import type { InvoicesPort, PurchaseInvoicesPort } from "./ports/invoices";
import type { SmsTopupPort } from "./ports/sms-topup";
import type { AccountPort } from "./ports/account";
import type { AiPort } from "./ports/ai";
import type { BillingSettingsPort } from "./ports/billing-settings";
import type { RefusalLogEvent } from "./refusal-log";
import type { MarketplacePort } from "./ports/marketplace";
import type { OwnerNotificationsPort } from "./ports/owner-notifications";
import type { PlatformAdminSettingsPort } from "./ports/platform-admin-settings";
import type { ReviewBoosterPort } from "./ports/review-booster";
import type { PaymentProcessorsPort } from "./ports/payment-processors";
import type { SignedDocumentsPort } from "./ports/signed-documents";
import type { StripeAccountPort } from "./ports/stripe-account";
import type { SubscriptionsPort } from "./ports/subscriptions";

/**
 * What the agent-ready API takes from the app that serves it: only what is
 * bound to Next.js or to the billing service, and, for now, the image
 * storage (see `StoragePort`), the insurance contracts (`InsurancePort`), the
 * AI photo pipeline and credits (`ProductImagesPort`) and the app's effects
 * of a write (`afterCommit`). Business code (Stripe,
 * e-mail…) lives in the package as services and adapters, never here.
 *
 * Every handler of the app (RPC, OpenAPI, MCP, uploads) builds the same object
 * and puts it in the context as `ports`.
 */
export interface ApiPorts {
  /** Features of the plan in force for the store (billing owns plans). */
  planFeatures: (storeId: string) => Promise<{ apiAccess: boolean }>;
  /**
   * Whether the store gets « Être trouvé par les IA » (the app's
   * `canUseAiVisibility`, where it is decided). Absent: it does not.
   */
  aiVisibility?: (storeId: string) => Promise<boolean>;
  /**
   * The model behind reported AI content, as `provider/model` (the app's AI
   * configuration), or null when it has none. Absent: unknown.
   */
  aiModel?: (origin: AiContentOrigin) => string | null;
  storage: StoragePort;
  /**
   * The effects of a committed write that the app still owns: page
   * revalidation (Next.js), platform notifications (Discord, fromHello) and
   * product analytics (PostHog). Called once the transaction has committed;
   * it must never throw, and the answer does not wait for it.
   */
  afterCommit: (event: ApiEvent) => void;
  urls: UrlsPort;
  /**
   * Records or voids the pay-as-you-go fee of a reservation status change
   * (billing), right after its commit and before the answer. Never throws.
   */
  runReservationEffects: ReservationEffectRunner;
  insurance: InsurancePort;
  /**
   * Sends effects a write added to the outbox (`platform/effects.ts`), once
   * its transaction has committed. The app sends them after the answer; its
   * cron retries the failed ones. Never throws.
   */
  dispatchEffects: (ids: readonly string[]) => void;
  /**
   * Runs background jobs (`platform/jobs.ts`) a write queued, once its
   * transaction has committed. The app runs them after the answer, a few at
   * a time per process; its cron takes the ones left. Never throws. Absent
   * where no procedure queues one.
   */
  dispatchJobs?: (ids: readonly string[]) => void;
  /**
   * The AI photo pipeline and the AI credits, for the image jobs
   * (services/product-images.ts), until the AI layer moves into the package
   * (lot 7). Absent where no procedure needs it.
   */
  productImages?: ProductImagesPort;
  newStores: NewStorePort;
  /**
   * Who hosts this instance (`LOUEZ_HOSTED_BY`): on Louez Cloud the
   * storefront's legal notice names the host itself. Absent or null: the
   * operator hosts it, and the store's legal notice must name them.
   */
  hostedBy?: () => "lumycloud" | null;
  /**
   * The app's configured Stripe client, for Stripe Connect
   * (adapters/stripe-connect.ts), or null when this instance has no Stripe.
   * Absent where no procedure needs it.
   */
  stripeConnect?: () => StripeConnectClient | null;
  /** The dashboard's way back from Stripe Connect. Absent where no procedure needs it. */
  stripeAccount?: StripeAccountPort;
  /** The processors a store connects with its own key. Absent where no procedure needs it. */
  paymentProcessors?: PaymentProcessorsPort;
  /** Louez's billing of the store, owned by the app and the billing service. */
  billing?: BillingPort;
  /** The changes the billing settings make. Absent where no procedure needs it. */
  billingSettings?: BillingSettingsPort;
  /** The store's Louez plan, bought and changed. Absent where no procedure needs it. */
  subscriptions?: SubscriptionsPort;
  /**
   * The store's deposit holds (apps/web lib/reservations/deposit-hold.ts): its Stripe
   * calls and its one writer, until the deposit hold moves into the package. Absent
   * where no procedure needs it.
   */
  depositHolds?: DepositHoldsPort;
  /**
   * The app's writer of a payment the store records by hand
   * (services/payment-records.ts): the billing facts it adds are the app's.
   * Absent where no procedure needs it.
   */
  paymentRecords?: PaymentRecordsPort;
  /**
   * The app's writer of a refund the store gave by hand, and of its credit
   * note (services/payment-records.ts, `recordPaymentRefund`): the row's
   * billing facts and the invoicing are the app's. Absent where no procedure
   * needs it.
   */
  paymentRefunds?: PaymentRefundsPort;
  /**
   * The refund of a payment taken online, through Stripe: one durable operation per
   * refund (apps/web lib/reservations/stripe-refund.ts). Absent where no procedure
   * refunds online.
   */
  stripeRefunds?: StripeRefundsPort;
  /**
   * What the team procedures read from the app (services/team.ts). Absent
   * where no procedure needs it: no seat limit, and e-mail counted as sent.
   */
  team?: TeamPort;
  /** What the signed-in user changes on their account. Absent where no procedure needs it. */
  account?: AccountPort;
  /** The store's AI features: settings, credits, the voice agent's number. Absent as above. */
  ai?: AiPort;
  /** The store's own Discord channel and phone. Absent where no procedure needs it. */
  ownerNotifications?: OwnerNotificationsPort;
  /** The Review Booster's plan and Google Places. Absent where no procedure needs it. */
  reviewBooster?: ReviewBoosterPort;
  /** The marketplace's directory and launch offer. Absent where no procedure needs it. */
  marketplace?: MarketplacePort;
  /** What platform staff set on a store's billing. Absent where no procedure needs it. */
  platformAdminSettings?: PlatformAdminSettingsPort;
  /** The invoices the store issues, and the ones it receives. Absent where no procedure needs them. */
  invoices?: InvoicesPort;
  purchaseInvoices?: PurchaseInvoicesPort;
  /**
   * The documents a customer signs, read and rendered by the app: a signature
   * is kept with its PDF. Absent where no procedure needs them.
   */
  signedDocuments?: SignedDocumentsPort;
  /** The message a store sends the Louez team for an integration it lacks. */
  integrationRequests?: IntegrationRequestsPort;
  /** Louez's sale of SMS credits, through Stripe. */
  smsTopup?: SmsTopupPort;
  /**
   * Whether this instance can send e-mail (SMTP configured): a write that
   * promises the customer an e-mail refuses it without. Absent: it can.
   */
  emailConfigured?: () => boolean;
  /**
   * Whether this instance can send SMS (an SMS provider configured): a
   * preview names an SMS it cannot send as not sent. Absent: it can.
   */
  smsConfigured?: () => boolean;
  /**
   * Sends an unexpected server error to the app's error tracking
   * (platform/error-reporting.ts). Never throws, never waits. Absent: nothing
   * is sent (tests, scripts, an instance without error tracking).
   */
  reportError?: ReportServerError;
  /**
   * The app's structured logger, for what went wrong out of the caller's
   * sight. Each event holds sanitized facts only (`sanitize-error.ts`).
   * Absent: one JSON line on stderr.
   */
  log?: LogPort;
}

/** What the store's closing of an unconfirmed deposit hold came to. */
export type DepositAttemptResolution =
  | {
      ok: true;
      /** `closed`, or what the PaymentIntent Louez found at Stripe was recorded as. */
      outcome:
        | "closed"
        | "authorized"
        | "superseded"
        | "captured"
        | "released"
        | "failed"
        | "pending";
      paymentIntentId: string | null;
    }
  | {
      ok: false;
      error: "reservation_not_found" | "no_unconfirmed_attempt" | "attempt_in_progress";
    }
  | {
      ok: false;
      /**
       * Louez found the attempt's PaymentIntent, which does not match the attempt, and
       * Stripe may hold funds on it: the attempt is not closed.
       */
      error: "attempt_needs_stripe";
      paymentIntentId: string;
      /** Its status at Stripe. */
      status: string;
      /** Why it is not the attempt's: `facts_mismatch`, `other_reservation`… */
      reason: string;
      /** For a `facts_mismatch`, what differs: `amount`, `currency`, `card`, `customer`. */
      unmatchedFacts: readonly string[];
    };

/** The store's deposit holds, lent by the app (apps/web lib/api/deposit-holds-port.ts). */
export interface DepositHoldsPort {
  /**
   * Closes the reservation's deposit hold attempt Stripe has not confirmed, on the
   * store's word, once Louez's own lookup, when it can make one, found nothing; what it
   * finds is recorded instead, and what it finds but cannot record keeps the attempt
   * open while Stripe may hold funds on it.
   */
  resolveUnconfirmedAttempt: (input: {
    reservationId: string;
    storeId: string;
    actorUserId: string;
  }) => Promise<DepositAttemptResolution>;
}

/** A structured log event: a name, then fields that hold no personal data. */
export interface LogPort {
  error: (event: { event: string } & Record<string, unknown>) => void;
  /**
   * A call refused on purpose, by its facts only (platform/refusal-log.ts): the MCP
   * bridge's, which has no request log of its own. Absent: not logged.
   */
  refusal?: (event: RefusalLogEvent) => void;
}

/** What the billing facts of a payment the store records by hand are computed from. */
export interface RecordedPaymentDraft {
  reservationId: string;
  storeId: string;
  /** The store's settings as the call read them: its currency and its tax settings. */
  storeSettings: Pick<StoreSettings, "currency" | "tax"> | null;
  type: "rental" | "deposit" | "deposit_return" | "damage" | "adjustment";
  /** As stored, `decimal(10,2)`. */
  amount: string;
}

/**
 * The billing facts a recorded payment's row takes, as the app derives them
 * (apps/web `recordedPaymentFacts`): the currency it is recorded in, its
 * gross in minor units, and its insurance share.
 */
export interface RecordedPaymentFacts {
  currency: string;
  grossMinor: number | null;
  insuranceShareMinor: number | null;
}

/** A payment the store records by hand, as the app's writer takes it: with the facts it was bound to. */
export interface RecordedPayment {
  reservationId: string;
  storeId: string;
  type: RecordedPaymentDraft["type"];
  method: "cash" | "card" | "transfer" | "check" | "other";
  /** As stored, `decimal(10,2)`. */
  amount: string;
  /** `deposit` for a deposit given back, `manual` otherwise. */
  origin: "manual" | "deposit";
  paidAt: Date;
  notes: string | null;
  /** The billing facts `facts` computed for it, under the same lock: the row takes them as they are. */
  facts: RecordedPaymentFacts;
}

/** The app's writer of the payments a store records by hand (`ApiPorts.paymentRecords`). */
export interface PaymentRecordsPort {
  /**
   * In the caller's transaction, under the reservation's lock: the billing
   * facts the payment's row would take, read from the reservation and its
   * lines and the store's settings. Writes nothing.
   */
  facts: (tx: Transaction, draft: RecordedPaymentDraft) => Promise<RecordedPaymentFacts>;
  /**
   * In the caller's transaction: the payment, under a new id, with the
   * billing facts it is handed, and the reservation's mark for the billing
   * service.
   */
  insert: (tx: Transaction, payment: RecordedPayment) => Promise<void>;
}

/**
 * A refund the store gave by hand, as the app's writer takes it: one positive
 * row pointing at the payment it gives back, in that payment's currency,
 * which the approval showed. The payment it refunds keeps its amount.
 */
export interface RecordedRefund {
  reservationId: string;
  storeId: string;
  /** The payment it gives back: the row's `refundOfPaymentId`. */
  paymentId: string;
  /** `deposit_return` for a kept deposit given back, `rental` otherwise. */
  type: "rental" | "deposit_return";
  method: RecordedPayment["method"];
  /** As stored, `decimal(10,2)`, above zero. */
  amount: string;
  /** The refunded payment's currency, as the approval showed it. */
  currency: string;
  paidAt: Date;
  notes: string | null;
}

/**
 * What issuing a refund's credit note came to: issued (now, or by an
 * earlier run: one credit note per refund), nothing to issue (the store
 * issues no invoices, or the payment refunded has none), or a failure that
 * may pass.
 */
export type RefundCreditNoteOutcome =
  | { status: "issued"; number: string }
  | { status: "not_applicable"; reason: string }
  | { status: "failed"; reason: string };

/** The app's writer of the refunds a store gives by hand (`ApiPorts.paymentRefunds`). */
export interface PaymentRefundsPort {
  /**
   * In the caller's transaction, under the reservation's lock: the refund's
   * row, under a new id, and the reservation's mark for the billing service.
   * Returns the row's id.
   */
  insert: (tx: Transaction, refund: RecordedRefund) => Promise<{ id: string }>;
  /**
   * The refund's credit note, issued once per refund whoever asks and
   * however often: the writer's one attempt once the refund committed, and
   * the outbox row it owes it by (`payment.refundCreditNote`). Never throws.
   */
  creditNote: (refund: {
    paymentId: string;
    refundId: string;
    amount: string;
    /** Who asked, for the invoicing log. */
    source: string;
  }) => Promise<RefundCreditNoteOutcome>;
}

/** A refusal of the refund of an online payment, by its stable code, with its facts. */
export interface StripeRefundRefusal {
  code: string;
  [fact: string]: unknown;
}

/** The charge a refund comes off, as Stripe states it, read before any lock. */
export interface StripeRefundCharge {
  paymentId: string;
  reservationId: string;
  accountId: string;
  chargeId: string;
  amountCapturedMinor: number;
  amountRefundedMinor: number;
  /** Upper case. */
  currency: string;
  /** The card that paid, when Stripe states it. */
  card?: { brand: string; last4: string } | null;
}

/** A refund asked of the app's service: the payment, its amount in the charge's minor units. */
export interface StripeRefundRequest {
  storeId: string;
  paymentId: string;
  amountMinor: number;
  currency: string;
  reason: "requested_by_customer" | "duplicate";
  notes: string | null;
  charge: StripeRefundCharge;
}

/** What a refund is checked against under the caller's locks, writing nothing. */
export interface StripeRefundChecked {
  reservationId: string;
  accountId: string;
  chargeId: string;
  currency: string;
  paymentStatus: string;
  grossMinor: number | null;
  refunds: readonly { id: string; amountMinor: number }[];
  openOperations: readonly { id: string; amountMinor: number }[];
  /** Every dispute ever opened on the payment, by id: one opening since ends an approval. */
  disputes: readonly string[];
  ceiling: {
    paidMinor: number;
    refundedMinor: number;
    inFlightMinor: number;
    refundableMinor: number;
  };
}

/**
 * The store's Stripe account as a refund reads it, read with a short timeout: whether the
 * platform advances its negative balance (Express and Custom accounts, and any account
 * whose losses the platform carries), and what its balance holds available in the charge's
 * currency, in its minor units: negative when the account already owes Stripe, null when
 * Stripe did not tell it.
 */
export interface StripeRefundBalance {
  availableMinor: number | null;
  platformAdvancesNegativeBalance: boolean;
}

/** A Stripe account's money in one currency (upper case): what a refund's balance is about. */
export interface StripeRefundAccount {
  accountId: string;
  currency: string;
}

/** What a payment taken online could give back now, read without a lock (minor units). */
export interface StripeRefundPreview {
  /** Upper case. */
  currency: string;
  /** The card that paid, when Stripe states it. */
  card: { brand: string; last4: string } | null;
  ceiling: {
    paidMinor: number;
    refundedMinor: number;
    inFlightMinor: number;
    refundableMinor: number;
  };
  /** Whether a refund of it gets a credit note: the store issues invoices and the payment has one. */
  creditNote: boolean;
  /** The Stripe account the refund comes off: the one the payment was taken on. */
  accountId: string;
}

/** A refund operation as its caller reads it. */
export interface StripeRefundView {
  id: string;
  status: "requested" | "unresolved" | "pending" | "succeeded" | "failed";
  paymentId: string;
  reservationId: string;
  amountMinor: number;
  currency: string;
  reason: string;
  createdAt: Date;
  stripeRefundId: string | null;
  refundPaymentId: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  /**
   * The refund row's credit note: issued, still owed, or none to issue. `needsCorrection`
   * when the refund failed after its note was issued: the note stands, the store corrects it.
   */
  creditNote: {
    status: "issued" | "pending" | "not_applicable";
    number: string | null;
    needsCorrection: boolean;
  };
}

/** The app's service of the refund of an online payment (`ApiPorts.stripeRefunds`). */
export interface StripeRefundsPort {
  /** The payment's charge at Stripe, before any lock. Throws when Stripe cannot be read. */
  readCharge: (input: {
    storeId: string;
    paymentId: string;
  }) => Promise<
    { ok: false; refusal: StripeRefundRefusal } | { ok: true; charge: StripeRefundCharge }
  >;
  /**
   * The store's Stripe account and its balance in the charge's currency, read before any
   * lock: whether the platform advances its negative balance, and what it holds available
   * (null when Stripe did not tell it). Throws when the account cannot be read.
   */
  readBalance: (
    charge: Pick<StripeRefundCharge, "accountId" | "currency">,
  ) => Promise<StripeRefundBalance>;
  /**
   * Runs `run` alone among the refunds of that account in that currency, across every
   * instance (a named lock, held until `run` ends), after waiting a few seconds at most for
   * the one before; `{ ran: false }`, without running it, when it stays taken. `run` gets
   * the database on the connection that holds the lock: its reads and its transaction take
   * no second connection from the pool, which locks held at once could otherwise empty.
   */
  aloneOnAccount: <T>(
    account: StripeRefundAccount,
    run: (lockedDb: DatabaseOnConnection) => Promise<T>,
  ) => Promise<{ ran: true; value: T } | { ran: false }>;
  /**
   * What the refunds recorded on that account in that currency hold back that Stripe has
   * not made yet, whichever payment they refund, in its minor units: the operations still
   * open with no Stripe refund recorded.
   */
  accountInFlight: (
    executor: Database | DatabaseOnConnection,
    account: StripeRefundAccount,
  ) => Promise<number>;
  /**
   * The charge read at Stripe, then what it could give back now and the refusals any
   * amount would get, read without a lock: nothing written. Throws when the charge cannot
   * be read.
   */
  preview: (input: {
    storeId: string;
    paymentId: string;
  }) => Promise<
    { ok: false; refusal: StripeRefundRefusal } | { ok: true; preview: StripeRefundPreview }
  >;
  /** In the caller's transaction, under the reservation's lock: every check, nothing written. */
  check: (
    tx: Transaction,
    request: StripeRefundRequest,
  ) => Promise<
    { ok: false; refusal: StripeRefundRefusal } | { ok: true; checked: StripeRefundChecked }
  >;
  /** In the same transaction: the operation recorded, with the approval it carries out. */
  request: (
    tx: Transaction,
    request: StripeRefundRequest & {
      approvalId: string | null;
      requestedBy: { userId: string | null; credentialId: string | null };
    },
  ) => Promise<
    | { ok: false; refusal: StripeRefundRefusal }
    | { ok: true; operationId: string; effectIds: readonly string[] }
  >;
  /** After the commit: one attempt through the outbox's sender, with a short timeout. Never throws. */
  attempt: (effectIds: readonly string[]) => Promise<void>;
  /**
   * The store's operation of that id on that payment (on any of its payments with
   * `paymentId` null); null when it has none. With `reconcile`, an open one is first
   * given one bounded attempt to settle, unless an attempt was made too recently.
   */
  get: (input: {
    storeId: string;
    paymentId: string | null;
    operationId: string;
    reconcile: boolean;
  }) => Promise<StripeRefundView | null>;
}

/** The plan's team seats (billing owns plans) and whether this instance sends e-mail. */
export interface TeamPort {
  /** Most members with the `member` role the store's plan allows; null for unlimited. */
  collaboratorLimit: (storeId: string) => Promise<number | null>;
  /** Whether this instance can send e-mail: without it, the user shares the invitation link. */
  emailConfigured: () => boolean;
}

/** An AI photo operation: GPT Image with a cut-out background, or the cut-out alone. */
export type ProductImageOperation = "enhance" | "remove-background";

/** What an operation costs the store now, and whether this instance can run it. */
export interface ProductImageQuote {
  /** The instance has the providers it needs (GPT Image and rembg, or rembg alone). */
  available: boolean;
  /** What one run costs, in micro-credits; 0 when it is free or the credit layer is off. */
  priceMicro: number;
  /** The store's credits, when the run is billed; null otherwise. */
  credits: {
    /** The gate the dashboard applies: some credit left in either pocket. */
    allowed: boolean;
    /** What is left of this month's included credits; null for unlimited. */
    monthlyRemainingMicro: number | null;
    prepaidMicro: number;
  } | null;
}

/** Where an image to process is read from: the store's own product folder, or a demo catalog's trusted bucket. */
export type ProductImageSource =
  | { kind: "stored"; key: string }
  | { kind: "trusted-demo"; key: string; url: string };

/** A processed image, stored under the key the caller gave. */
export interface ProcessedProductImage {
  url: string;
  /** How the result was framed (`auto`, `contain`…); null when unknown. */
  framingMode: string | null;
  /** What the providers cost Louez, for the debit row. */
  providerCostMicroUsd: number;
  /** What the app keeps of the run for its diagnostics; opaque to the API. */
  report: unknown;
}

/**
 * Why processing an image failed. `retryable`: the same run may succeed later
 * (a provider outage, a timeout); otherwise it never will (an empty result,
 * an unreadable source).
 */
export class ProductImageFailure extends Error {
  constructor(
    readonly code:
      | "IMAGE_SOURCE_UNREADABLE"
      | "IMAGE_EMPTY"
      | "PROVIDER_ERROR"
      | "BACKGROUND_REMOVAL_ERROR"
      | "STORAGE_ERROR"
      | "PROCESSING_ERROR",
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProductImageFailure";
  }
}

/**
 * The app's AI photo pipeline (apps/web lib/ai/image): the same code the
 * dashboard's enhance route runs, so a result, its price and its debit are
 * the same whoever asked.
 */
export interface ProductImagesPort {
  quote: (storeId: string, operation: ProductImageOperation) => Promise<ProductImageQuote>;
  /** Where the image at `url` is read from, when the store may process it; null otherwise. */
  resolveSource: (storeId: string, url: string) => ProductImageSource | null;
  /**
   * Reads the source, runs the pipeline and stores the result under `key`,
   * replacing what is there. Throws a `ProductImageFailure`; stops when
   * `signal` aborts.
   */
  process: (input: {
    storeId: string;
    source: ProductImageSource;
    operation: ProductImageOperation;
    /** Tells GPT Image which object to keep. */
    productName: string;
    key: string;
    signal: AbortSignal;
  }) => Promise<ProcessedProductImage>;
  /** Deletes a stored result nobody will use. */
  discard: (key: string) => Promise<void>;
  /**
   * Debits one run in the caller's transaction, once per `dedupKey`, exactly
   * `priceMicro`: the price frozen when the run was started (and confirmed),
   * never the tariff in force now. Never called with a price of 0, which
   * writes no debit. `tx` runs READ COMMITTED: it read other rows before the
   * debit takes the store's credits lock, and the debit's sum of the month's
   * credits, taken under that lock, must see every debit committed meanwhile.
   * The micro-credits debited (0 when the key was already debited). Throws
   * when the debit could not be written.
   */
  debit: (
    tx: Transaction,
    input: {
      storeId: string;
      priceMicro: number;
      dedupKey: string;
      imageKey: string;
      providerCostMicroUsd: number;
    },
  ) => Promise<number>;
  /** Once the run's debit committed: the auto top-up, the diagnostics. Never throws. */
  afterSuccess: (input: {
    storeId: string;
    runId: string;
    operation: ProductImageOperation;
    sourceKey: string;
    key: string;
    debitedMicro: number;
    report: unknown;
  }) => Promise<void>;
}

/**
 * What the billing pages read and the billing card's checkout
 * (apps/web lib/billing, lib/billing-sync/pages.ts), for billing.getStatus
 * and the `billing_card_setup` handoff.
 */
export interface BillingPort {
  /** What the billing pages show, without the gate and the links (the service adds them). */
  status: (input: {
    storeId: string;
    locale: string;
    now: Date;
  }) => Promise<Omit<BillingStatus, "gate" | "cardSetup" | "links"> & BillingCardSetupState>;
  /** Whether Louez's billing service bills the store now: only then has it a card to add. */
  billedByService: (storeId: string, now: Date) => Promise<boolean>;
  /** Stripe Checkout in setup mode for the store's card, back to `returnUrl`. */
  startCardSetup: (input: {
    storeId: string;
    userId: string;
    locale: string;
    returnUrl: string;
  }) => Promise<{ ok: true; url: string } | { ok: false; reason: "unavailable" | "failed" }>;
  /**
   * Saves the card of the Checkout the user came back from, then refreshes the
   * store's policies: `refreshed` once both went through, `pending` while
   * Stripe has not confirmed the card.
   */
  finishCardSetup: (input: {
    storeId: string;
    checkoutSessionId: string;
  }) => Promise<"refreshed" | "pending">;
  /**
   * The plan that would have cost the store less than what it paid Louez, as its
   * dashboard offers it now, or null (apps/web lib/billing/plan-offer.ts). Absent: no
   * offer.
   */
  planOffer?: (input: { storeId: string; now: Date }) => Promise<PlanOfferView | null>;
  /** Counts the offer's card as seen by `userId`, with the figures it showed. Never throws. */
  recordPlanOfferShown?: (input: {
    storeId: string;
    userId: string;
    offer: PlanOfferView;
  }) => Promise<void>;
  /**
   * The offered plan's Stripe Checkout, monthly, no trial, opened only while the offer
   * still applies; null when it no longer does.
   */
  startPlanOfferCheckout?: (input: {
    storeId: string;
    affiliateReferral: string | null;
    now: Date;
  }) => Promise<{ url: string; offer: PlanOfferView } | null>;
}

/** Whether the billing service would open a card setup for the store now. */
export interface BillingCardSetupState {
  cardSetupOpen: boolean;
  cardSetupBlocked: "not_billed_by_service" | "off" | "in_louez" | null;
}

/**
 * What creating a store takes from the app (services/store-creation.ts): the
 * billing of a new store, owned by the billing service and Louez's legacy
 * pricing; the welcome AI credits; the instance's mode; the sign-up
 * attribution a dashboard request carries in its cookies.
 */
export interface NewStorePort {
  /** A standalone instance hosts one store: a second one is refused. */
  singleStore: () => boolean;
  /**
   * What a store created now in `currency` would pay Louez: what the preview
   * shows before the store exists. The creation checks it again (`subscribe`).
   */
  previewTerms: (input: { currency: string; referred: boolean }) => Promise<NewStoreTerms>;
  /**
   * In the transaction that just inserted the store: decides once, through
   * `tx`, whether Louez's own billing bills it, writes its subscription row
   * when it does (pay-as-you-go with the offer for new stores), and returns
   * the terms of that same decision.
   */
  subscribe: (
    tx: Transaction,
    input: { storeId: string; currency: string; referred: boolean },
  ) => Promise<NewStoreTerms>;
  /** The AI credits a new store gets now; 0 while the credit layer is off. */
  welcomeCredits: () => number;
  /**
   * The referral code and the sign-up origin a dashboard request carries
   * (cookies set when the user arrived), and the Klibon affiliate code the
   * page read from Klibon's tag; each null when absent or unknown.
   */
  signupAttribution: (headers: Headers) => {
    referralCode: string | null;
    signupOrigin: string | null;
    affiliateReferral: string | null;
  };
  /**
   * In the transaction that saves the onboarding's store step on a store
   * that already existed and was just attributed to a referrer: its
   * referred reward (more free reservations, at the pricing it already pays)
   * when Louez's own billing bills it. Whether it got it.
   */
  rewardReferredStore: (tx: Transaction, storeId: string) => Promise<boolean>;
  /**
   * The `Set-Cookie` values of a dashboard answer once the onboarding's store
   * step saved or created a store: it becomes the active store, and the
   * referral cookie it was attributed from is spent, so it attributes no
   * later store.
   */
  onboardingCookies: (input: { activeStoreId: string; spendReferral: boolean }) => string[];
  /**
   * Once the creation has committed: sends the new store to the billing service
   * at once and fetches the policy it answers with, within seconds rather than
   * at the next minute's cron. Until that policy is cached, a new store's
   * online payments take no fee at source; it takes reservations all the same.
   * Never throws; does nothing outside service mode.
   */
  syncBillingSoon: (storeId: string) => void;
}

/** What a new store pays Louez, as the billing code says it (see `NewStorePort.terms`). */
export type NewStoreTerms =
  /** An instance without platform billing. */
  | { billing: "none" }
  /** Louez's own billing: a fee per reservation, by monthly band, after free reservations. */
  | {
      billing: "pay_as_you_go";
      freeReservations: number;
      /** Fees in the store's currency, in minor units. */
      tiers: ReadonlyArray<{ upToCount: number | null; priceMinor: number }>;
      currency: string;
    }
  /** The billing service bills the store: its offer's label is the figure (null when unknown). */
  | { billing: "offer"; offer: string | null };

/**
 * The deployment's own addresses, from its settings (app URL, app domain,
 * deployment mode): a preview builds the preview's URLs. The links a
 * procedure returns (platform/links.ts) are built only through this port.
 */
export interface UrlsPort {
  /** Absolute URL of a dashboard path, such as `/dashboard/products/<id>`. */
  dashboard: (path: string) => string;
  /**
   * Absolute URL of a path on a store's storefront, routed as this deployment
   * routes storefronts (store subdomain, `/<slug>` on a local domain, or the
   * app's root in standalone mode).
   */
  storefront: (storeSlug: string, path: string) => string;
}

/**
 * The store's insurance contracts (Tulip), lent to the reservation status
 * changes until the integration moves into the package (lot 7). Both run
 * after the commit and never throw: a failure is logged by the app.
 */
export interface InsurancePort {
  /** Creates the contract of a confirmed reservation; the warning to show when it failed. */
  createContract: (reservationId: string) => Promise<{ key: string } | null>;
  /** Cancels the contract of a cancelled reservation. */
  cancelContract: (reservationId: string) => Promise<void>;
}

/** The store an event happened in, as the app's effects need it. */
export interface ApiEventStore {
  id: string;
  name: string;
  slug: string;
  /** The store owner: analytics count the event on them. */
  ownerUserId: string;
}

/** A section of the store settings (services/settings.ts). */
export type SettingsSection =
  | "storeInfo"
  | "company"
  | "legal"
  | "reservationRules"
  | "paymentInstructions"
  | "reservationList"
  | "businessHours"
  | "delivery"
  | "locations"
  | "taxes"
  | "inspections"
  | "promoCodes"
  | "notifications"
  | "reviewBooster"
  | "reviewBoosterTemplate"
  | "marketplace"
  | "invoicing";

/** What a committed write did, for `afterCommit`. */
export type ApiEvent =
  | {
      type: "product.created";
      store: ApiEventStore;
      transport: Transport;
      productId: string;
      productName: string;
      /** Facts about the new product, for analytics. */
      facts: Record<string, string | number | boolean | null>;
    }
  | { type: "product.updated"; store: ApiEventStore; productId: string; productName: string }
  /** A change the products list shows: status, deletion, duplicate, order. */
  | { type: "products.changed"; store: ApiEventStore }
  | { type: "product.seasonalPricing.changed"; store: ApiEventStore; productId: string }
  /** A unit retired, reinstated or changed, or a downtime declared, changed or removed. */
  | { type: "product.units.changed"; store: ApiEventStore; productId: string }
  /** A reservation's status or notes changed: its pages are revalidated. Its messages go to the outbox. */
  | { type: "reservation.statusChanged"; store: ApiEventStore; reservationId: string }
  | { type: "reservation.notesUpdated"; store: ApiEventStore; reservationId: string }
  /** A reservation entered or left the archive: its page, the daily list and the archive. */
  | { type: "reservation.archiveChanged"; store: ApiEventStore; reservationId: string }
  /** Part of a reservation's items came back, or such a return was undone: its pages are revalidated. */
  | { type: "reservation.returnsChanged"; store: ApiEventStore; reservationId: string }
  /** Marked prepared, or the mark cleared by the team: its page and the home's departures. */
  | { type: "reservation.preparationChanged"; store: ApiEventStore; reservationId: string }
  /** A reservation the store created (`reservations.create`): its pages, and the analytics event. */
  | {
      type: "reservation.created";
      store: ApiEventStore;
      reservationId: string;
      /** Facts about the new reservation, for analytics. */
      facts: Record<string, string | number | boolean | null>;
    }
  /** A reservation's dates moved through the API: its pages, and the edit's analytics event. */
  | {
      type: "reservation.datesChanged";
      store: ApiEventStore;
      reservationId: string;
      transport: Transport;
      status: string;
      itemCount: number;
      warningCount: number;
      notifyCustomer: boolean;
    }
  /** A reservation's delivery fee set, or left to the store's rates, through the API: as its dates. */
  | {
      type: "reservation.deliveryFeeChanged";
      store: ApiEventStore;
      reservationId: string;
      transport: Transport;
      status: string;
      itemCount: number;
      notifyCustomer: boolean;
    }
  /** The store turned down a customer's return-date request: its pages, and the customer's account. */
  | { type: "reservation.dateChangeRejected"; store: ApiEventStore; reservationId: string }
  /** A line moved to another unit: the product's pages, and the reservation's. */
  | {
      type: "reservation.unitReassigned";
      store: ApiEventStore;
      reservationId: string;
      productId: string;
    }
  /** A customer added from the dashboard: the customers list, and the platform's notice. */
  | { type: "customer.created"; store: ApiEventStore }
  /** A customer's record, notes or deletion: the list and their page. */
  | { type: "customer.changed"; store: ApiEventStore; customerId: string }
  /** An inspection created, completed or signed: the reservation's page, and the analytics event. */
  | {
      type: "inspection.changed";
      store: ApiEventStore;
      reservationId: string;
      inspectionType: "departure" | "return";
      step: "created" | "completed" | "signed";
      /** Facts about the inspection, for analytics. */
      facts: Record<string, string | number | boolean | null>;
    }
  /** A section of the store settings changed: its pages are revalidated. */
  | { type: "store.settingsUpdated"; store: ApiEventStore; section: SettingsSection }
  /** The store's Stripe account, or its move to one of its own: the payment settings and the home. */
  | { type: "store.stripeAccountChanged"; store: ApiEventStore }
  /** What opens the store's payments: the same pages, its storefront, and the analytics event. */
  | {
      type: "store.paymentProcessorChanged";
      store: ApiEventStore;
      userId: string;
      processor: string;
      action: "connected" | "chosen" | "chosen_for_deposits" | "disconnected";
    }
  /** A member's step of that move: the same pages, and the analytics event. */
  | {
      type: "store.stripeMigrationStep";
      store: ApiEventStore;
      userId: string;
      step: "started" | "resumed" | "canceled" | "prompt_dismissed";
      /** Where the move was offered. */
      surface?: string;
    }
  /** The online store's sections or look changed; `themeChanged`: its cached theme colour is stale. */
  | { type: "store.storefrontUpdated"; store: ApiEventStore; themeChanged: boolean }
  /** The store's legal profile was saved: its invoicing page, and the PDP's VAT regime. */
  | { type: "store.legalProfileUpdated"; store: ApiEventStore }
  /** The store went live: its storefront is public now. */
  | { type: "store.launched"; store: ApiEventStore }
  /** Someone was invited to the store, or added to it: the team page, and the platform's notice. */
  | { type: "team.memberInvited"; store: ApiEventStore; email: string }
  /** A member removed, an invitation cancelled or sent again: the team page. */
  | { type: "team.changed"; store: ApiEventStore }
  /** The store moved to a new web address (`store.slug`). */
  | { type: "store.slugChanged"; store: ApiEventStore; previousSlug: string }
  /** Not a write: the store's card gate refused a status change; the app logs it. */
  | {
      type: "reservation.gateRefused";
      store: ApiEventStore;
      transport: Transport;
      reason: ReservationGateReason;
    };

/** How a caller sends the bytes of an upload: one HTTP request, as given. */
export type UploadTarget =
  | { method: "PUT"; url: string; headers: Record<string, string> }
  | { method: "POST"; url: string; fields: Record<string, string> };

/**
 * The app's image storage, lent to the upload procedures
 * (services/uploads.ts). The storage client is configured from the app's
 * environment and shared with the dashboard's file routes and the `/files`
 * route; it moves into the package as an adapter when products need it too.
 * Keys are full storage keys (`<storeId>/categories/<id>.png`); the upload
 * service mints and checks them, the port never decides who owns what.
 */
export interface StoragePort {
  /**
   * A presigned upload straight to the bucket, bound to `contentType` and at
   * most `maxSize` bytes; null when the bucket is private and served through
   * the app, so uploads must go through the app (`uploadUrl`).
   */
  signUpload: (
    key: string,
    options: { contentType: string; maxSize: number; expiresIn: number },
  ) => Promise<UploadTarget | null>;
  /** Absolute URL of the app's upload endpoint for an upload token. */
  uploadUrl: (token: string) => string;
  /**
   * Stores bytes under a key, with their type. An image is stored without
   * its metadata (EXIF, GPS position, XMP): fewer bytes than were given.
   */
  put: (key: string, body: Uint8Array, contentType: string) => Promise<void>;
  /** Size and type of a stored object, or null when there is none. */
  head: (key: string) => Promise<{ size: number; contentType: string } | null>;
  /**
   * A stored object's bytes, reading at most `maxBytes` of them (a larger
   * object gives its first `maxBytes`); null when there is none.
   */
  read: (key: string, maxBytes: number) => Promise<Uint8Array | null>;
  /** The URL the app stores for an object, from its key alone. */
  url: (key: string) => Promise<string>;
  /** Makes a stored object publicly readable; returns its public URL. */
  publish: (key: string) => Promise<string>;
  /** One page of the objects whose key starts with `prefix`, with when each was written. */
  list: (
    prefix: string,
    cursor?: string,
  ) => Promise<{ items: { key: string; lastModified: Date | null }[]; cursor: string | null }>;
  delete: (key: string) => Promise<void>;
}
