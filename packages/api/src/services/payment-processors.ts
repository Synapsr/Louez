import { and, eq } from "drizzle-orm";
import { nanoid } from "nanoid";

import { db, lockStoreRow, storePaymentConnections, stores, type Transaction } from "@louez/db";
import {
  credentialHint,
  isProcessorKey,
  PAYMENT_PROCESSORS,
  PROCESSOR_KEYS,
  ProcessorError,
  type ProcessorKey,
  readCredentials,
} from "@louez/payments";
import { takesPayments } from "@louez/payments/collector";

import {
  type PaymentProcessorsView,
  paymentProcessorErrors,
} from "../contracts/payment-processors";
import { platformErrors } from "../platform/errors";
import type { ApiEventStore, ApiPorts } from "../platform/ports";
import type { PaymentProcessorsPort } from "../platform/ports/payment-processors";

/**
 * The processors a store opens its payments with, connected with its own key. One is in
 * use at a time (`stores.payment_processor`, null for Stripe Connect), and another may take
 * its deposits (`stores.deposit_processor`); the others stay connected, so the pages already
 * opened there are still read. A key is written encrypted and never read back by anyone:
 * the settings show its last characters.
 */
export interface PaymentProcessorCaller {
  store: ApiEventStore & {
    settings: { currency?: string; country?: string } | null;
  };
  userId: string;
  ports: ApiPorts;
  port: PaymentProcessorsPort;
}

/** Stripe is offered by key only where Louez has no Stripe Connect of its own. */
const isOffered = (caller: PaymentProcessorCaller, processor: ProcessorKey): boolean =>
  processor !== "stripe" || !caller.ports.stripeConnect?.();

const currencyOf = ({ store }: PaymentProcessorCaller): string =>
  (store.settings?.currency || "EUR").toUpperCase();

const changed = (
  { ports, store, userId }: PaymentProcessorCaller,
  processor: string,
  action: "connected" | "chosen" | "chosen_for_deposits" | "disconnected",
) =>
  ports.afterCommit({
    type: "store.paymentProcessorChanged",
    store: {
      id: store.id,
      name: store.name,
      slug: store.slug,
      ownerUserId: store.ownerUserId,
    },
    userId,
    processor,
    action,
  });

export async function listPaymentProcessors(
  caller: PaymentProcessorCaller,
): Promise<PaymentProcessorsView> {
  const [[row], connections] = await Promise.all([
    db
      .select({
        paymentProcessor: stores.paymentProcessor,
        depositProcessor: stores.depositProcessor,
      })
      .from(stores)
      .where(eq(stores.id, caller.store.id)),
    db
      .select({
        processor: storePaymentConnections.processor,
        mode: storePaymentConnections.mode,
        accountName: storePaymentConnections.accountName,
        keyHint: storePaymentConnections.keyHint,
        refusedAt: storePaymentConnections.refusedAt,
        pageRefusedAt: storePaymentConnections.pageRefusedAt,
      })
      .from(storePaymentConnections)
      .where(eq(storePaymentConnections.storeId, caller.store.id)),
  ]);
  const currency = currencyOf(caller);
  const country = caller.store.settings?.country?.toUpperCase();
  const processors = PROCESSOR_KEYS.flatMap((key) => {
    const connection = connections.find(({ processor }) => processor === key);
    // One no longer offered still shows while the store has a key there.
    if (!connection && !isOffered(caller, key)) return [];
    const { name, currencies, countries } = PAYMENT_PROCESSORS[key].manifest;
    return [
      {
        key,
        name,
        chargesCurrency: currencies.has(currency),
        opensInCountry: country ? countries.has(country) : null,
        connection: connection
          ? {
              mode: connection.mode,
              accountName: connection.accountName,
              keyHint: connection.keyHint,
              refused: connection.refusedAt !== null,
              pageRefused: connection.pageRefusedAt !== null,
            }
          : null,
      },
    ];
  });
  const chosen = row?.paymentProcessor;
  const chosenForDeposits = row?.depositProcessor;
  return {
    chosen: isProcessorKey(chosen) ? chosen : "stripe_connect",
    chosenForDeposits: isProcessorKey(chosenForDeposits) ? chosenForDeposits : null,
    currency,
    canConnect: caller.port.canKeepKeys(),
    processors,
  };
}

/** The account a key opens, or why it opens none. */
async function readAccount(
  processor: ProcessorKey,
  credentials: Readonly<Record<string, string>>,
  currency: string,
) {
  try {
    return await PAYMENT_PROCESSORS[processor].checkAccount(credentials, currency);
  } catch (error) {
    if (!(error instanceof ProcessorError)) throw error;
    throw error.kind === "unavailable"
      ? paymentProcessorErrors.unavailable()
      : paymentProcessorErrors.keyRefused();
  }
}

/**
 * Connects a processor with the store's key, or replaces its key. The key is tried at the
 * processor first. It takes the store's payments, or its deposits (`use`), at once, unless
 * the account there cannot take one yet: the key is then kept, and the store is told what
 * is left to do.
 */
export async function connectPaymentProcessor(
  caller: PaymentProcessorCaller,
  input: {
    processor: ProcessorKey;
    credentials: Record<string, string>;
    use: "payments" | "deposits";
  },
): Promise<{
  status: "ready" | "no_payment_method" | "account_not_verified";
  mode: "live" | "test";
}> {
  const { processor } = input;
  const { manifest } = PAYMENT_PROCESSORS[processor];
  const currency = currencyOf(caller);
  if (!caller.port.canKeepKeys()) throw paymentProcessorErrors.notConfigured();
  if (!isOffered(caller, processor)) throw paymentProcessorErrors.notOffered();
  if (!manifest.currencies.has(currency)) {
    throw paymentProcessorErrors.currencyUnsupported(manifest.name, currency);
  }
  const credentials = readCredentials(manifest, input.credentials);
  if (!credentials) throw paymentProcessorErrors.keyMalformed();
  const account = await readAccount(processor, credentials, currency);

  // The key it replaces may be another account's: its pages are settled while it still
  // reads them. One already revoked reads nothing, which must not keep the new one out.
  await caller.port.closeOpenPages(caller.store.id, processor);

  const ready = account.pending === null;
  const forDeposits = input.use === "deposits" || manifest.depositOnly === true;
  const values = {
    mode: account.mode,
    accountName: account.name,
    keyHint: credentialHint(manifest, credentials),
    ...caller.port.encryptCredentials(credentials),
    refusedAt: null,
    pageRefusedAt: null,
    connectedByUserId: caller.userId,
  };
  await db.transaction(async (tx) => {
    if (!(await lockStoreRow(tx, caller.store.id))) throw platformErrors.noStore();
    await tx
      .insert(storePaymentConnections)
      .values({ id: nanoid(), storeId: caller.store.id, processor, ...values })
      .onDuplicateKeyUpdate({ set: values });
    if (ready) {
      await tx
        .update(stores)
        // An undefined column is left as it is.
        .set({
          paymentProcessor: forDeposits ? undefined : processor,
          depositProcessor: forDeposits ? processor : undefined,
          updatedAt: new Date(),
        })
        .where(eq(stores.id, caller.store.id));
    }
  });
  changed(caller, processor, "connected");
  return { status: account.pending ?? "ready", mode: account.mode };
}

/** Asks the processor again now: what was left to do there may be done, or undone, since. */
async function checkReady(caller: PaymentProcessorCaller, processor: ProcessorKey): Promise<void> {
  const currency = currencyOf(caller);
  const { manifest } = PAYMENT_PROCESSORS[processor];
  if (!manifest.currencies.has(currency)) {
    throw paymentProcessorErrors.currencyUnsupported(manifest.name, currency);
  }
  const credentials = await caller.port.readCredentials(caller.store.id, processor);
  if (!credentials) throw paymentProcessorErrors.notConnected();
  const account = await readAccount(processor, credentials, currency);
  if (account.pending !== null) throw paymentProcessorErrors.notReady();
}

/** The key just passed: a refusal noted before no longer holds. */
async function keepConnection(
  tx: Transaction,
  storeId: string,
  processor: ProcessorKey,
): Promise<void> {
  const [kept] = await tx
    .update(storePaymentConnections)
    .set({ refusedAt: null })
    .where(connectionOf(storeId, processor));
  if (kept.affectedRows === 0) throw paymentProcessorErrors.notConnected();
}

/**
 * Opens the store's next payments with `processor`, Stripe Connect or one it connected.
 * The payments already open are followed where they are.
 */
export async function choosePaymentProcessor(
  caller: PaymentProcessorCaller,
  processor: ProcessorKey | "stripe_connect",
): Promise<void> {
  if (processor !== "stripe_connect") {
    if (!takesPayments(processor)) throw paymentProcessorErrors.notOffered();
    await checkReady(caller, processor);
  }
  await db.transaction(async (tx) => {
    if (!(await lockStoreRow(tx, caller.store.id))) throw platformErrors.noStore();
    if (processor === "stripe_connect") {
      const [row] = await tx
        .select({ accountId: stores.stripeAccountId, chargeable: stores.stripeChargesEnabled })
        .from(stores)
        .where(eq(stores.id, caller.store.id));
      if (!row?.accountId || !row.chargeable) throw paymentProcessorErrors.notConnected();
    } else {
      await keepConnection(tx, caller.store.id, processor);
    }
    await tx
      .update(stores)
      .set({
        paymentProcessor: processor === "stripe_connect" ? null : processor,
        updatedAt: new Date(),
      })
      .where(eq(stores.id, caller.store.id));
  });
  changed(caller, processor, "chosen");
}

/**
 * Takes the store's next deposits with `processor`, one it connected, or with the one of its
 * payments (null). The deposits already left are followed where they are.
 */
export async function chooseDepositProcessor(
  caller: PaymentProcessorCaller,
  processor: ProcessorKey | null,
): Promise<void> {
  if (processor) await checkReady(caller, processor);
  await db.transaction(async (tx) => {
    if (!(await lockStoreRow(tx, caller.store.id))) throw platformErrors.noStore();
    if (processor) await keepConnection(tx, caller.store.id, processor);
    await tx
      .update(stores)
      .set({ depositProcessor: processor, updatedAt: new Date() })
      .where(eq(stores.id, caller.store.id));
  });
  changed(caller, processor ?? "as_payments", "chosen_for_deposits");
}

const connectionOf = (storeId: string, processor: ProcessorKey) =>
  and(
    eq(storePaymentConnections.storeId, storeId),
    eq(storePaymentConnections.processor, processor),
  );

/**
 * Deletes the store's key. Refused while a customer may still pay on a page opened with
 * it, unless the processor already refuses that key: Louez could not read the page anyway.
 * In use, it leaves the store with Stripe Connect when that takes payments, else with
 * booking requests; its deposits go back to the one of its payments.
 */
export async function disconnectPaymentProcessor(
  caller: PaymentProcessorCaller,
  processor: ProcessorKey,
): Promise<void> {
  const { stillOpen } = await caller.port.closeOpenPages(caller.store.id, processor);
  await db.transaction(async (tx) => {
    if (!(await lockStoreRow(tx, caller.store.id))) throw platformErrors.noStore();
    const [connection] = await tx
      .select({ id: storePaymentConnections.id, refusedAt: storePaymentConnections.refusedAt })
      .from(storePaymentConnections)
      .where(connectionOf(caller.store.id, processor));
    if (!connection) return;
    if (stillOpen > 0 && connection.refusedAt === null) throw paymentProcessorErrors.pagesOpen();
    await tx.delete(storePaymentConnections).where(eq(storePaymentConnections.id, connection.id));
    await tx
      .update(stores)
      .set({ paymentProcessor: null, updatedAt: new Date() })
      .where(and(eq(stores.id, caller.store.id), eq(stores.paymentProcessor, processor)));
    await tx
      .update(stores)
      .set({ depositProcessor: null, updatedAt: new Date() })
      .where(and(eq(stores.id, caller.store.id), eq(stores.depositProcessor, processor)));
  });
  changed(caller, processor, "disconnected");
}
