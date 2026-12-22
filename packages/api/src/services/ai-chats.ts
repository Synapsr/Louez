import { aiChatMessages, aiChats, db } from "@louez/db";
import { and, desc, eq } from "drizzle-orm";

import { aiErrors, type ChatMessage, type ChatSummary } from "../contracts/ai";

/** How many conversations the history shows. */
const CHAT_LIMIT = 50;

/** Whose conversations: one member's, in one store. */
export interface ChatOwner {
  storeId: string;
  userId: string;
}

/** The member's latest conversations with the assistant in this store. */
export async function listChats(owner: ChatOwner): Promise<ChatSummary[]> {
  const rows = await db.query.aiChats.findMany({
    where: and(eq(aiChats.storeId, owner.storeId), eq(aiChats.userId, owner.userId)),
    columns: { id: true, title: true, updatedAt: true },
    orderBy: [desc(aiChats.updatedAt)],
    limit: CHAT_LIMIT,
  });
  return rows.map((row) => ({ ...row, title: row.title ?? "Untitled" }));
}

/** The messages of one of the member's conversations, oldest first. */
export async function getChatMessages(owner: ChatOwner, chatId: string): Promise<ChatMessage[]> {
  const chat = await db.query.aiChats.findFirst({
    where: and(
      eq(aiChats.id, chatId),
      eq(aiChats.storeId, owner.storeId),
      eq(aiChats.userId, owner.userId),
    ),
    columns: { id: true },
  });
  if (!chat) throw aiErrors.chatNotFound(chatId);

  const rows = await db.query.aiChatMessages.findMany({
    where: eq(aiChatMessages.chatId, chat.id),
    columns: { id: true, role: true, content: true, createdAt: true },
    orderBy: [aiChatMessages.createdAt],
  });
  return rows.map((row) => ({ ...row, content: row.content ?? "" }));
}
