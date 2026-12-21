import { db, users } from "@louez/db";
import {
  hasAiDataConsent,
  parseAiDataConsents,
  type AiDataConsents,
  type AiDataFeature,
  type AiDataProvider,
} from "@louez/api/contracts/ai-data-consent";
import { eq } from "drizzle-orm";

import { env } from "@/env";
import { nativeAppContextFromHeaders } from "@/lib/native/app-context";

/** What a route answers the app when the user has not agreed yet: the dashboard asks them. */
export const AI_CONSENT_REQUIRED = "ai_consent_required";

/**
 * The provider a feature's data goes to on this instance: the assistant's
 * language model (`AI_PROVIDER`, lib/ai/provider.ts), and OpenAI for the
 * product photos (lib/ai/image/provider.ts). Null when it is not set up.
 */
export function aiDataProviderOf(feature: AiDataFeature): AiDataProvider | null {
  return feature === "assistant" ? (env.AI_PROVIDER ?? null) : "openai";
}

export async function readAiDataConsents(userId: string): Promise<AiDataConsents> {
  const row = await db.query.users.findFirst({
    columns: { aiDataConsents: true },
    where: eq(users.id, userId),
  });
  return parseAiDataConsents(row?.aiDataConsents);
}

/**
 * Whether this request may not use the feature yet: it comes from the Louez
 * app, and the user has not agreed to send the feature's data to its provider
 * (packages/api/src/contracts/ai-data-consent.ts). A browser is not asked.
 */
export async function aiDataConsentMissing(
  request: Request,
  userId: string,
  feature: AiDataFeature,
  read: (userId: string) => Promise<AiDataConsents> = readAiDataConsents,
): Promise<boolean> {
  if (!nativeAppContextFromHeaders(request.headers).isNativeApp) return false;
  const provider = aiDataProviderOf(feature);
  // Not set up: the route refuses the feature on its own.
  if (!provider) return false;
  return !hasAiDataConsent(await read(userId), feature, provider);
}
