import { db, users } from "@louez/db";
import { eq } from "drizzle-orm";

import {
  parseAiDataConsents,
  type AiDataConsents,
  type AiDataFeature,
  type AiDataProvider,
} from "../contracts/ai-data-consent";

/**
 * Records, or withdraws, the user's consent to send a feature's data to an AI
 * provider. Merged under the user's row lock, so a second tab cannot erase
 * what the first one recorded.
 */
export async function setAiDataConsent(input: {
  userId: string;
  feature: AiDataFeature;
  provider: AiDataProvider;
  granted: boolean;
  now?: Date;
}): Promise<AiDataConsents> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ aiDataConsents: users.aiDataConsents })
      .from(users)
      .where(eq(users.id, input.userId))
      .for("update")
      .limit(1);
    const consents = parseAiDataConsents(row?.aiDataConsents);
    const now = input.now ?? new Date();
    const next: AiDataConsents = { ...consents };
    if (input.granted) {
      next[input.feature] = { provider: input.provider, grantedAt: now.toISOString() };
    } else {
      delete next[input.feature];
    }
    await tx
      .update(users)
      .set({ aiDataConsents: next, updatedAt: now })
      .where(eq(users.id, input.userId));
    return next;
  });
}
