"use client";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";

import { useChat } from "@ai-sdk/react";
import type { UIMessage } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useTranslations } from "next-intl";

import { loadChatMessages } from "@/app/(dashboard)/dashboard/ai-chat-actions";
import { approvalFollowUp, type ApprovalCard } from "@/lib/ai/approval-card";

import type { ChatHistoryHandle } from "./chat-history";
import { conversationTitleOf } from "./util.chat-activity";

/** Error codes returned by the API route */
const RATE_LIMIT_CODES = new Set(["rate_limit:minute", "rate_limit:hour", "rate_limit:day"]);

/** Which limit the API answered, if the error is one. */
export type ChatLimitKind = "upgrade" | "minute" | "hour" | "day";

/**
 * The dashboard copilot's client wiring, shared by the Cmd+Shift+K modal and
 * the full-page chat: one `useChat` whose transport sends the current
 * conversation id, intercepts the `X-Chat-Id` the API mints for brand-new
 * conversations, loads stored conversations back into UI messages, and maps
 * the API's error codes to translated copy. Both surfaces read and write the
 * same history — only the chrome around this hook differs.
 */
export const useDashboardChat = () => {
  const t = useTranslations("dashboard.aiChat");

  const [chatId, setChatId] = useState<string | null>(null);
  const chatIdRef = useRef<string | null>(null);
  const historyRef = useRef<ChatHistoryHandle>(null);
  const [, startTransition] = useTransition();

  // Custom fetch to intercept the X-Chat-Id header from the API response
  const customFetch = useCallback(async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await fetch(input, init);
    const newChatId = res.headers.get("X-Chat-Id");
    if (newChatId && newChatId !== chatIdRef.current) {
      chatIdRef.current = newChatId;
      setChatId(newChatId);
      // Refresh the history sidebar so the new conversation appears
      historyRef.current?.refresh();
    }
    return res;
  }, []);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        body: () => (chatIdRef.current ? { chatId: chatIdRef.current } : {}),
        fetch: customFetch,
      }),
    [customFetch],
  );

  const { messages, sendMessage, regenerate, status, setMessages, error, clearError } = useChat({
    transport,
  });

  const isLoading = status === "submitted" || status === "streaming";
  // When the conversation was last active: its last stored message when
  // reopened, the last turn sent since.
  const [lastActivityAt, setLastActivityAt] = useState<Date | null>(null);

  // Parse the error code from the SDK error message
  const errorCode = error?.message?.trim() ?? "";
  const isUpgradeRequired = errorCode === "upgrade_required";
  const isRateLimited = RATE_LIMIT_CODES.has(errorCode);
  const limitKind: ChatLimitKind | null = isUpgradeRequired
    ? "upgrade"
    : isRateLimited
      ? (errorCode.slice("rate_limit:".length) as ChatLimitKind)
      : null;

  // Resolve the translated error message
  const errorMessage = error
    ? isUpgradeRequired
      ? t("limits.upgradeRequired")
      : isRateLimited
        ? t(`limits.${errorCode.replace(":", "_")}` as Parameters<typeof t>[0])
        : t("error")
    : null;

  const startNewChat = useCallback(() => {
    chatIdRef.current = null;
    setChatId(null);
    setMessages([]);
    setLastActivityAt(null);
    clearError();
  }, [setMessages, clearError]);

  const selectChat = useCallback(
    (selectedChatId: string) => {
      if (selectedChatId === chatId) return;

      startTransition(async () => {
        const result = await loadChatMessages(selectedChatId);
        if (result.error || !result.messages.length) return;

        // Convert DB messages to UIMessage format
        const uiMessages: UIMessage[] = result.messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({
            id: m.id,
            role: m.role as "user" | "assistant",
            content: m.content,
            parts: [{ type: "text" as const, text: m.content }],
            createdAt: m.createdAt,
          }));

        chatIdRef.current = selectedChatId;
        setChatId(selectedChatId);
        setMessages(uiMessages);
        setLastActivityAt(new Date(result.messages[result.messages.length - 1].createdAt));
        clearError();
      });
    },
    [chatId, setMessages, clearError],
  );

  const send = useCallback(
    (text: string) => {
      if (!text.trim() || isLoading) return;
      clearError();
      setLastActivityAt(new Date());
      sendMessage({ text });
    },
    [isLoading, clearError, sendMessage],
  );

  /** Sends the turn the API refused again, as it was: the question stays where it is. */
  const retry = useCallback(() => {
    if (isLoading) return;
    clearError();
    setLastActivityAt(new Date());
    void regenerate();
  }, [isLoading, clearError, regenerate]);

  // The approvals whose follow-up this chat sent: once each, on its own.
  const continuedRef = useRef(new Set<string>());
  // The same, for the cards: "Continue" stays hidden once the follow-up left.
  const [continuedIds, setContinuedIds] = useState<ReadonlySet<string>>(() => new Set());
  // The follow-up turns this chat sent, by the id it gave them: only these
  // read as "Approved, continuing", whatever any other message says.
  const [followUpIds, setFollowUpIds] = useState<ReadonlySet<string>>(() => new Set());

  /**
   * Once the person approved a payment the assistant prepared (on its page,
   * read by the card), the turn that lets the model carry it out: sent once
   * per approval, and never while an answer streams (the card asks again
   * when it ends). The person's own click (`manual`) sends it again: the
   * procedure carries an approval out once, and answers `used` after.
   */
  const continueApproval = useCallback(
    (card: ApprovalCard, options: { manual?: boolean } = {}) => {
      if (isLoading) return;
      if (!options.manual && continuedRef.current.has(card.approvalId)) return;
      continuedRef.current.add(card.approvalId);
      setContinuedIds(new Set(continuedRef.current));
      clearError();
      setLastActivityAt(new Date());
      const id = crypto.randomUUID();
      setFollowUpIds((sent) => new Set(sent).add(id));
      sendMessage({ id, role: "user", parts: [{ type: "text", text: approvalFollowUp(card) }] });
    },
    [isLoading, clearError, sendMessage],
  );

  return {
    messages,
    isLoading,
    /** `submitted` until the answer's first chunk, `streaming` while it arrives. */
    status,
    chatId,
    /** The open conversation's title, as the server stores it, or null for a new one. */
    title: conversationTitleOf(messages),
    lastActivityAt,
    /** Attach to the ChatHistory that must refresh when a chat is created. */
    historyRef,
    errorMessage,
    /** Limit-shaped errors (rate limit / plan gate): softer banner + upgrade CTA. */
    isLimitError: isUpgradeRequired || isRateLimited,
    limitKind,
    startNewChat,
    selectChat,
    send,
    retry,
    continueApproval,
    followUpIds,
    /** The approvals whose follow-up turn this chat sent. */
    continuedIds,
  };
};
