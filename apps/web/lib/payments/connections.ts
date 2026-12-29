import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { db, storePaymentConnections } from "@louez/db";
import type { ProcessorCredentials, ProcessorKey } from "@louez/payments";

import { log } from "@/lib/evlog";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "@/lib/integrations/credentials";

const credentialsSchema = z.record(z.string(), z.string());

/** A store's key at a processor, opened for one call. Never logged, never returned to a page. */
export interface PaymentConnection {
  id: string;
  credentials: ProcessorCredentials;
  /** It refused the last page asked of it. */
  pageRefused: boolean;
}

/** Null when the store has no key there, or none this instance can still read. */
export async function readPaymentConnection(
  storeId: string,
  processor: ProcessorKey,
): Promise<PaymentConnection | null> {
  const [row] = await db
    .select({
      id: storePaymentConnections.id,
      credentialsEncrypted: storePaymentConnections.credentialsEncrypted,
      pageRefusedAt: storePaymentConnections.pageRefusedAt,
    })
    .from(storePaymentConnections)
    .where(
      and(
        eq(storePaymentConnections.storeId, storeId),
        eq(storePaymentConnections.processor, processor),
      ),
    );
  if (!row) return null;
  try {
    const credentials = credentialsSchema.parse(
      JSON.parse(decryptIntegrationSecret(row.credentialsEncrypted)),
    );
    return { id: row.id, credentials, pageRefused: row.pageRefusedAt !== null };
  } catch {
    // Encrypted with another INTEGRATION_ENCRYPTION_KEY: as lost as a key refused.
    log.error({ payments: { event: "processor_key_unreadable", storeId, processor } });
    await markConnectionRefused(row.id);
    return null;
  }
}

/** The columns that hold a key, encrypted. */
export function encryptCredentials(credentials: ProcessorCredentials) {
  const { encrypted, keyVersion } = encryptIntegrationSecret(JSON.stringify(credentials));
  return { credentialsEncrypted: encrypted, keyVersion };
}

/** The processor refused the key: the settings say so until a call or a new key passes. */
export async function markConnectionRefused(connectionId: string): Promise<void> {
  await db
    .update(storePaymentConnections)
    .set({ refusedAt: new Date() })
    .where(
      and(eq(storePaymentConnections.id, connectionId), isNull(storePaymentConnections.refusedAt)),
    );
}

/** Whether the processor opened the last page: the settings warn the store while it does not. */
export async function notePageRefused(
  { id, pageRefused }: PaymentConnection,
  refused: boolean,
): Promise<void> {
  if (pageRefused === refused) return;
  await db
    .update(storePaymentConnections)
    .set({ pageRefusedAt: refused ? new Date() : null })
    .where(eq(storePaymentConnections.id, id));
}
