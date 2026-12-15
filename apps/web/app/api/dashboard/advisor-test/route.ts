import { convertToModelMessages, stepCountIs, streamText } from "ai";
import type { UIMessage } from "ai";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { AI_ADVISOR_MESSAGE_MAX_LENGTH, aiAdvisorSettingsSchema } from "@louez/validations";

import { checkAdvisorCredits } from "@/lib/ai/advisor/credits";
import { checkAdvisorRateLimit } from "@/lib/ai/advisor/rate-limit";
import { buildAdvisorSystemPrompt } from "@/lib/ai/advisor/system-prompt";
import { createAdvisorTools } from "@/lib/ai/advisor/tools";
import { buildProductGuidance } from "@/lib/ai/product-guidance";
import { getAdvisorAIModel, isAIChatConfigured } from "@/lib/ai/provider";
import { auth } from "@/lib/auth";
import { getStorePlan } from "@/lib/plan-limits";
import { getClientIp } from "@/lib/request";
import { currentUserHasPermission, getCurrentStore } from "@/lib/store-context";

// The dashboard's "try it" chat: the owner talks to the advisor with the
// settings on screen, saved or not. Nothing is stored (no conversation in
// « Conversations clients », no credit debit); the run is gated like the
// storefront's (plan, credits left, rate limits) so it cannot be farmed.

const MAX_BODY_BYTES = 128 * 1024;
// A test is a few turns: keep the prompt (and the cost) small.
const HISTORY_WINDOW = 12;
const MAX_TURNS = 20;
// No conversation row exists: tools that write to it match nothing.
const TEST_CONVERSATION_ID = "dashboard-test-000000";

const advisorTestRequestSchema = z.object({
  messages: z
    .array(
      z
        .object({
          role: z.string(),
          parts: z.array(z.looseObject({ type: z.string() })).optional(),
        })
        .loose(),
    )
    .min(1)
    .max(MAX_TURNS * 2),
  settings: aiAdvisorSettingsSchema,
});

const messageText = (message: { parts?: Array<{ type: string }> }): string =>
  (message.parts ?? [])
    .filter(
      (part): part is { type: "text"; text: string } =>
        part.type === "text" && typeof (part as { text?: unknown }).text === "string",
    )
    .map((part) => part.text)
    .join("\n");

export const maxDuration = 60;

export async function POST(req: Request) {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return new Response("Payload too large", { status: 413 });
  }

  const session = await auth();
  if (!session?.user?.id) {
    return new Response("unauthorized", { status: 401 });
  }
  const store = await getCurrentStore();
  // The advisor's settings are the store's settings: same right as saving them.
  if (!store || !(await currentUserHasPermission("manage_settings"))) {
    return new Response("forbidden", { status: 403 });
  }
  // A demo store calls no paid model.
  if (store.demoVertical) {
    return new Response("Not found", { status: 404 });
  }
  if (!isAIChatConfigured()) {
    return new Response("AI advisor is not configured", { status: 503 });
  }

  const body = advisorTestRequestSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return new Response("Invalid request body", { status: 400 });
  }
  const { messages: rawMessages, settings } = body.data;

  const lastMessage = rawMessages[rawMessages.length - 1];
  const lastUserText = lastMessage?.role === "user" ? messageText(lastMessage) : "";
  if (!lastUserText || lastUserText.length > AI_ADVISOR_MESSAGE_MAX_LENGTH) {
    return new Response("Invalid message", { status: 400 });
  }

  let modelMessages;
  try {
    modelMessages = await convertToModelMessages(
      rawMessages.slice(-HISTORY_WINDOW) as unknown as UIMessage[],
    );
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const plan = await getStorePlan(store.id);
  if (!plan.features.aiAdvisor) {
    return new Response("forbidden", { status: 403 });
  }

  const [rateCheck, creditCheck] = await Promise.all([
    checkAdvisorRateLimit({
      storeId: store.id,
      conversationId: null,
      ip: getClientIp(req.headers),
    }),
    checkAdvisorCredits(store.id, plan),
  ]);
  if (!rateCheck.allowed) {
    return new Response(rateCheck.code, {
      status: 429,
      headers: rateCheck.retryAfter ? { "Retry-After": String(rateCheck.retryAfter) } : undefined,
    });
  }
  if (!creditCheck.allowed) {
    return new Response(creditCheck.code ?? "credits_exhausted", { status: 402 });
  }

  const [productGuidance, locale] = await Promise.all([
    buildProductGuidance(store.id),
    getLocale(),
  ]);

  const systemPrompt = buildAdvisorSystemPrompt({
    storeName: store.name,
    storeDescription: store.description,
    settings: { ...settings, enabled: true },
    cartSummary: null,
    productGuidance,
    locale,
    currency: store.settings?.currency ?? "EUR",
  });

  // No cart here: the client-side add_to_cart tool is left out.
  const { add_to_cart: _addToCart, ...tools } = createAdvisorTools({
    storeId: store.id,
    storeSlug: store.slug,
    conversationId: TEST_CONVERSATION_ID,
    cart: null,
  });

  const result = streamText({
    model: getAdvisorAIModel(),
    system: systemPrompt,
    messages: modelMessages,
    tools,
    stopWhen: stepCountIs(8),
  });

  return result.toUIMessageStreamResponse();
}
