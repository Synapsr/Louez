import {
  aiWriteOutput,
  createCreditTopupCheckoutInput,
  createCreditTopupCheckoutOutput,
  getChatMessagesInput,
  getChatMessagesOutput,
  listChatsInput,
  listChatsOutput,
  releaseVoiceNumberInput,
  searchVoiceNumbersInput,
  searchVoiceNumbersOutput,
  updateCreditsAutoTopupInput,
  updatePhoneSettingsInput,
  updatePhoneSettingsOutput,
  voiceNumberInput,
  voiceNumberOutput,
} from "../../contracts/ai";
import { reportAiContentInput, reportAiContentOutput } from "../../contracts/ai-content-reports";
import type { ApiPorts } from "../../platform/ports";
import type { AiPort } from "../../platform/ports/ai";
import { missingTransport, storeProcedure } from "../../platform/procedures";
import { getChatMessages, listChats } from "../../services/ai-chats";
import { reportAiContent } from "../../services/ai-content-reports";
import { sessionStoreProcedure } from "./session-procedures";

/**
 * Reports AI-generated content the person saw in the dashboard (an assistant
 * answer, an AI photo, the advisor's test) to the team that runs Louez. A
 * person in a session reports what they saw: never a key, an OAuth or MCP
 * connection, nor the in-app assistant, and not exposed.
 */
const reportContent = storeProcedure
  .meta({
    capability: "ai.reportContent",
    actors: ["session"],
    // Every member who sees an AI answer may report it. Only a session calls
    // it, so no connection's scope is ever read: the domain is the store's.
    scope: { domain: "stores", level: "write", role: "read" },
    mcp: { exclude: "a person reports what an AI showed them in the dashboard" },
  })
  .input(reportAiContentInput)
  .output(reportAiContentOutput)
  .handler(({ context, input }) =>
    reportAiContent(
      {
        store: { id: context.store.id, name: context.store.name, slug: context.store.slug },
        userId: context.actor.credential.userId,
        email: context.actor.credential.email,
      },
      input,
      context.ports,
    ),
  );

/** The app's side of the AI features; a handler built without it is misconfigured. */
export function aiPort(ports: ApiPorts): AiPort {
  if (!ports.ai) throw missingTransport();
  return ports.ai;
}

/** The voice agent's behaviour. Turning it off releases its number, which stops its rental. */
const updatePhoneSettings = sessionStoreProcedure("ai.updatePhoneSettings", {
  domain: "settings",
  level: "write",
  role: "manage_settings",
})
  .input(updatePhoneSettingsInput)
  .output(updatePhoneSettingsOutput)
  .handler(({ context, input }) =>
    aiPort(context.ports).updatePhoneSettings({ storeId: context.actor.storeId, settings: input }),
  );

// Credits are bought on the store's account and a rented number is paid every
// month: for who manages the store's settings, as its plan and its card are.
const CREDITS_WRITE = { domain: "billing", level: "write", role: "manage_settings" } as const;
const NUMBER_READ = { domain: "settings", level: "read", role: "manage_settings" } as const;
const NUMBER_WRITE = { domain: "settings", level: "write", role: "manage_settings" } as const;

const createCreditTopupCheckout = sessionStoreProcedure(
  "ai.createCreditTopupCheckout",
  CREDITS_WRITE,
)
  .meta({ sensitive: "money" })
  .input(createCreditTopupCheckoutInput)
  .output(createCreditTopupCheckoutOutput)
  .handler(({ context, input }) =>
    aiPort(context.ports).createCreditTopupCheckout({ storeId: context.actor.storeId, ...input }),
  );

const updateCreditsAutoTopup = sessionStoreProcedure("ai.updateCreditsAutoTopup", CREDITS_WRITE)
  .meta({ sensitive: "money" })
  .input(updateCreditsAutoTopupInput)
  .output(aiWriteOutput)
  .handler(async ({ context, input }) => {
    await aiPort(context.ports).updateCreditsAutoTopup({
      storeId: context.actor.storeId,
      ...input,
    });
    return { ok: true as const };
  });

const searchVoiceNumbers = sessionStoreProcedure("ai.searchVoiceNumbers", NUMBER_READ)
  .input(searchVoiceNumbersInput)
  .output(searchVoiceNumbersOutput)
  .handler(({ context, input }) =>
    aiPort(context.ports).searchVoiceNumbers({ storeId: context.actor.storeId, ...input }),
  );

const provisionVoiceNumber = sessionStoreProcedure("ai.provisionVoiceNumber", NUMBER_WRITE)
  .meta({ sensitive: "spend" })
  .input(voiceNumberInput)
  .output(voiceNumberOutput)
  .handler(({ context, input }) =>
    aiPort(context.ports).provisionVoiceNumber({ storeId: context.actor.storeId, ...input }),
  );

const linkVoiceNumber = sessionStoreProcedure("ai.linkVoiceNumber", NUMBER_WRITE)
  .input(voiceNumberInput)
  .output(voiceNumberOutput)
  .handler(({ context, input }) =>
    aiPort(context.ports).linkVoiceNumber({ storeId: context.actor.storeId, ...input }),
  );

const releaseVoiceNumber = sessionStoreProcedure("ai.releaseVoiceNumber", NUMBER_WRITE)
  .meta({ sensitive: "destructive" })
  .input(releaseVoiceNumberInput)
  .output(aiWriteOutput)
  .handler(async ({ context }) => {
    await aiPort(context.ports).releaseVoiceNumber({ storeId: context.actor.storeId });
    return { ok: true as const };
  });

// The signed-in member's own conversations with the assistant, in this store.
const CHATS_READ = { domain: "stores", level: "read" } as const;

const listChatsProcedure = sessionStoreProcedure("ai.listChats", CHATS_READ)
  .input(listChatsInput)
  .output(listChatsOutput)
  .handler(async ({ context }) => ({
    chats: await listChats({
      storeId: context.actor.storeId,
      userId: context.actor.credential.userId,
    }),
  }));

const getChatMessagesProcedure = sessionStoreProcedure("ai.getChatMessages", CHATS_READ)
  .input(getChatMessagesInput)
  .output(getChatMessagesOutput)
  .handler(async ({ context, input }) => ({
    messages: await getChatMessages(
      { storeId: context.actor.storeId, userId: context.actor.credential.userId },
      input.chatId,
    ),
  }));

export const dashboardAiRouter = {
  reportContent,
  updatePhoneSettings,
  createCreditTopupCheckout,
  updateCreditsAutoTopup,
  searchVoiceNumbers,
  provisionVoiceNumber,
  linkVoiceNumber,
  releaseVoiceNumber,
  listChats: listChatsProcedure,
  getChatMessages: getChatMessagesProcedure,
};
