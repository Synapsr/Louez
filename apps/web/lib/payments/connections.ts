import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { db, storePaymentConnections } from "@louez/db";
import type { ProcessorCredentials, ProcessorKey } from "@louez/payments";

import { decryptIntegrationSecret, encryptIntegrationSecret } from "@/lib/integrations/credentials";

const credentialsSchema = z.record(z.string(), z.string());

/** A store's key at a processor, opened for one call. Never logged, never returned to a page. */
export interface PaymentConnection {
  id: string;
  credentials: ProcessorCredentials;
}

/** Null when the store has no key there: it never had one, or disconnected it since. */
export async function readPaymentConnection(
  storeId: string,
  processor: ProcessorKey,
): Promise<PaymentConnection | null> {
  const [row] = await db
    .select({
      id: storePaymentConnections.id,
      credentialsEncrypted: storePaymentConnections.credentialsEncrypted,
    })
    .from(storePaymentConnections)
    .where(
      and(
        eq(storePaymentConnections.storeId, storeId),
        eq(storePaymentConnections.processor, processor),
      ),
    );
  if (!row) return null;
  const credentials = credentialsSchema.parse(
    JSON.parse(decryptIntegrationSecret(row.credentialsEncrypted)),
  );
  return { id: row.id, credentials };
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
