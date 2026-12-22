"use client";

import { useState } from "react";
import type { MouseEvent } from "react";

import { History, Maximize2, PenSquare, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  Button,
  DialogTitle,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { AiDataConsentCard } from "@/components/dashboard/ai-consent/ai-data-consent-card";
import { useAiDataConsent } from "@/components/dashboard/ai-consent/ai-data-consent-provider";

import { ChatEmptyState } from "./chat-empty-state";
import { ChatErrorBanner } from "./chat-error-banner";
import { ChatHistory } from "./chat-history";
import { ChatInput } from "./chat-input";
import { ChatMessages } from "./chat-messages";
import { ChatOrbGroup } from "./chat-orb";
import { ChatSky } from "./chat-sky";
import type { useDashboardChat } from "./use-dashboard-chat";
import { useStickToBottom } from "./use-stick-to-bottom";
import type { ChatAccess } from "./util.chat-access";

interface ChatSurfaceProps {
  /** The conversation, owned by `ChatDock` so the panel and the sheet share it. */
  chat: ReturnType<typeof useDashboardChat>;
  /** Whether the store's plan has the assistant (`chatAccessOf`). */
  access: ChatAccess;
  /** The sheet names itself through its dialog; the panel through a heading. */
  container: "dialog" | "panel";
  titleId?: string;
  onClose: () => void;
}

/**
 * The copilot's chrome, shared by the side panel and the phone's sheet — the
 * same chat as `/dashboard/ai-assistant`, down to the shared empty state,
 * chips and composer. The header names the open conversation. Both are too
 * narrow for the history beside the conversation: its clock button lays
 * it over the conversation, and picking one (or starting a new one) folds
 * it back.
 */
export const ChatSurface = ({ chat, access, container, titleId, onClose }: ChatSurfaceProps) => {
  const t = useTranslations("dashboard.aiChat");
  const router = useRouter();
  // In the app, nothing is written to the assistant before the user agreed.
  const consentNeeded = useAiDataConsent().needs("assistant");
  // It covers the conversation, so it never opens by itself.
  const [historyOpen, setHistoryOpen] = useState(false);

  const {
    messages,
    isLoading,
    continueApproval,
    followUpIds,
    continuedIds,
    chatId,
    title,
    historyRef,
    errorMessage,
    limitKind,
    startNewChat,
    selectChat,
    send,
    retry,
  } = chat;

  const { scrollRef, onScroll } = useStickToBottom(messages);

  const handleSelectChat = (id: string) => {
    selectChat(id);
    // The history covers the conversation: show it.
    setHistoryOpen(false);
  };

  const handleNewChat = () => {
    startNewChat();
    setHistoryOpen(false);
  };

  const handleOpenFullPage = () => {
    onClose();
    router.push("/dashboard/ai-assistant");
  };

  // Answers link to reservations, customers and products. Beside the page,
  // following one changes the page and the conversation stays. The sheet
  // covers the page, so it steps aside: it would hide the very record the
  // merchant asked to see.
  const handleContentClick = (event: MouseEvent<HTMLDivElement>) => {
    if (container !== "dialog") return;
    if (event.target instanceof HTMLElement && event.target.closest("a")) {
      onClose();
    }
  };

  const failed = errorMessage !== null && messages[messages.length - 1]?.role === "user";
  const toggleHistory = () => setHistoryOpen((current) => !current);
  const titleClassName = "truncate text-body-m leading-none font-heavy";
  const historyId = `ai-chat-${container}-history`;

  const empty = messages.length === 0;

  return (
    <>
      {/* The pink sky starts at the very top, behind the header, and fades
          into the surface before the suggestions: one frame, no white band
          over it. It goes away with the first message. */}
      {empty && <ChatSky className="h-[min(62%,520px)]" />}
      {/* Header: on the sky while the chat is empty, its hairline back with
          the conversation. */}
      <div
        className={cn(
          "relative flex items-center justify-between gap-l",
          "edge-b-s px-xl py-l",
          "transition-colors",
          "sm:px-xxl",
          empty && "border-transparent",
        )}
      >
        <div className="min-w-0">
          {container === "dialog" ? (
            <DialogTitle className={titleClassName}>{t("title")}</DialogTitle>
          ) : (
            <h2 id={titleId} className={titleClassName}>
              {t("title")}
            </h2>
          )}
          {/* The open conversation, by its title; a new one keeps the invitation.
              Two lines before an ellipsis: in the panel and on a phone the
              invitation was cut at « sur votre bo… ». */}
          <p className="text-muted-foreground mt-xs line-clamp-2 text-body-s">
            {title ?? t("subtitle")}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-xs">
          <TooltipProvider>
            {/* Open as full page */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    touch
                    className="text-muted-foreground hover:text-foreground"
                    onClick={handleOpenFullPage}
                    aria-label={t("openFullPage")}
                  />
                }
              >
                <Maximize2 className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>{t("openFullPage")}</TooltipContent>
            </Tooltip>

            {/* History: a clock, like the browsers' assistants; it says whether it is shown. */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    touch
                    className={cn(
                      "text-muted-foreground hover:text-foreground",
                      historyOpen && "bg-muted text-foreground",
                    )}
                    onClick={toggleHistory}
                    aria-label={t("history.title")}
                    aria-expanded={historyOpen}
                    aria-controls={historyId}
                  />
                }
              >
                <History className="size-4" />
              </TooltipTrigger>
              <TooltipContent>{t("history.title")}</TooltipContent>
            </Tooltip>

            {/* New conversation */}
            {messages.length > 0 && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      touch
                      className="text-muted-foreground hover:text-foreground"
                      onClick={handleNewChat}
                      aria-label={t("newConversation")}
                    />
                  }
                >
                  <PenSquare className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent>{t("newConversation")}</TooltipContent>
              </Tooltip>
            )}

            {/* Close */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    touch
                    className="text-muted-foreground hover:text-foreground"
                    onClick={onClose}
                    aria-label={t("close")}
                  />
                }
              >
                <X className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent>{t("close")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* Body: history + chat */}
      <div className="relative flex min-h-0 flex-1">
        {/* History */}
        <div id={historyId} className="contents">
          <ChatHistory
            ref={historyRef}
            activeChatId={chatId}
            onSelectChat={handleSelectChat}
            onNewChat={handleNewChat}
            open={historyOpen}
            className={cn("bg-card absolute inset-y-0 left-0 z-10", historyOpen && "w-full")}
          />
        </div>

        {/* Chat area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Messages area — the only scroll container of the surface */}
          <div
            ref={scrollRef}
            onScroll={onScroll}
            onClick={handleContentClick}
            className="relative min-h-0 flex-1 overflow-y-auto motion-safe:scroll-smooth"
          >
            <ChatOrbGroup id={`ai-chat-${container}`}>
              <div className="relative flex min-h-full flex-col px-xl py-xl sm:px-xxl">
                {consentNeeded ? (
                  <AiDataConsentCard feature="assistant" onDecline={onClose} />
                ) : messages.length > 0 ? (
                  <ChatMessages
                    messages={messages}
                    isLoading={isLoading}
                    onApprovalContinue={continueApproval}
                    followUpIds={followUpIds}
                    continuedIds={continuedIds}
                    failed={failed}
                    onRetry={limitKind === "upgrade" ? undefined : retry}
                    hideMascot={errorMessage !== null}
                    conversationId={chatId}
                  />
                ) : (
                  <ChatEmptyState
                    onPrompt={send}
                    locked={!access.available}
                    narrow={container === "panel"}
                    // The plan page needs the room: the chat closes as it opens.
                    onUpgrade={onClose}
                  />
                )}
              </div>
            </ChatOrbGroup>
          </div>

          {/* Error / rate limit banner */}
          {errorMessage && (
            <ChatErrorBanner
              message={errorMessage}
              limitKind={limitKind}
              canUpgrade={access.canUpgrade}
              onUpgradeNavigate={onClose}
              className="mx-xl mb-m"
            />
          )}

          {/* Input: none on a plan without the assistant, it would only be refused. */}
          {access.available && !consentNeeded && <ChatInput onSend={send} isLoading={isLoading} />}
        </div>
      </div>
    </>
  );
};
