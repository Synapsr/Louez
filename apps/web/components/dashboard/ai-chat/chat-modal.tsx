"use client";

import { useCallback, useEffect, useState } from "react";
import type { MouseEvent } from "react";

import { Maximize2, PanelLeftClose, PanelLeftOpen, PenSquare, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogClose,
  DialogPopup,
  DialogTitle,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import type { ChatSummary } from "@/app/(dashboard)/dashboard/ai-chat-actions";

import { ChatEmptyState } from "./chat-empty-state";
import { ChatErrorBanner } from "./chat-error-banner";
import { ChatHistory } from "./chat-history";
import { ChatInput } from "./chat-input";
import { ChatMessages } from "./chat-messages";
import { useDashboardChat } from "./use-dashboard-chat";
import { useStickToBottom } from "./use-stick-to-bottom";
import type { ChatAccess } from "./util.chat-access";
import { readHistoryPanelPreference, writeHistoryPanelPreference } from "./util.history-panel";

interface ChatModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the store's plan has the assistant (`chatAccessOf`). */
  access: ChatAccess;
  /** Follows whether an answer is on its way (the header's mascot thinks meanwhile). */
  onLoadingChange?: (loading: boolean) => void;
}

/** Below `sm` the dialog is a bottom sheet: the panel covers the chat rather than squeezing it. */
const PHONE_QUERY = "(max-width: 639px)";

/**
 * The copilot behind Cmd+Shift+K and the header's mascot — the same chat as
 * `/dashboard/ai-assistant` in a dialog, down to the shared empty state, chips
 * and composer. Only the chrome differs: the header names the open
 * conversation, and the history panel folds away with a labelled button. It
 * opens by itself when there are conversations to go back to, unless the
 * person folded it, which is remembered.
 */
export const ChatModal = ({ open, onOpenChange, access, onLoadingChange }: ChatModalProps) => {
  const t = useTranslations("dashboard.aiChat");
  const router = useRouter();
  // null until the person chooses: then the conversations decide.
  const [historyPreference, setHistoryPreference] = useState<boolean | null>(
    readHistoryPanelPreference,
  );
  const [hasChats, setHasChats] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  const historyOpen = historyPreference ?? (hasChats && !isPhone);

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
  } = useDashboardChat();

  const { scrollRef, onScroll } = useStickToBottom(messages);

  useEffect(() => {
    onLoadingChange?.(isLoading);
  }, [isLoading, onLoadingChange]);

  useEffect(() => {
    if (!open) return;
    const query = window.matchMedia(PHONE_QUERY);
    const sync = () => setIsPhone(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [open]);

  const toggleHistory = () => {
    const next = !historyOpen;
    // A phone's choice is for this visit only: the panel covers the chat there.
    if (!isPhone) writeHistoryPanelPreference(next);
    setHistoryPreference(next);
  };

  const handleHistoryLoaded = useCallback((chats: ChatSummary[]) => {
    setHasChats(chats.length > 0);
  }, []);

  const handleSelectChat = (id: string) => {
    selectChat(id);
    // On a phone the panel covers the conversation: show it.
    if (isPhone) setHistoryPreference(false);
  };

  const handleNewChat = () => {
    startNewChat();
    if (isPhone) setHistoryPreference(false);
  };

  const handleOpenFullPage = () => {
    onOpenChange(false);
    router.push("/dashboard/ai-assistant");
  };

  // Answers link to reservations, customers and products. Following one
  // navigates the page underneath, so the dialog has to step aside — staying
  // open would cover the very record the merchant asked to see.
  const handleContentClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof HTMLElement && event.target.closest("a")) {
      onOpenChange(false);
    }
  };

  const failed = errorMessage !== null && messages[messages.length - 1]?.role === "user";
  const HistoryIcon = historyOpen ? PanelLeftClose : PanelLeftOpen;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        showCloseButton={false}
        bottomStickOnMobile
        className={cn(
          "dashboard flex h-[min(80vh,720px)] w-full flex-col overflow-hidden",
          historyOpen ? "sm:max-w-3xl" : "sm:max-w-2xl",
          "transition-[max-width] duration-200",
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <DialogTitle className="truncate text-sm leading-none font-semibold">
              {t("title")}
            </DialogTitle>
            {/* The open conversation, by its title; a new one keeps the invitation. */}
            <p className="text-muted-foreground mt-1 truncate text-xs">{title ?? t("subtitle")}</p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <TooltipProvider>
              {/* Open as full page */}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-foreground max-sm:size-11"
                      onClick={handleOpenFullPage}
                      aria-label={t("openFullPage")}
                    />
                  }
                >
                  <Maximize2 className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent>{t("openFullPage")}</TooltipContent>
              </Tooltip>

              {/* History panel: named, and it says whether it is shown. */}
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "text-muted-foreground hover:text-foreground gap-1.5 px-2 max-sm:h-11",
                  historyOpen && "bg-muted text-foreground",
                )}
                onClick={toggleHistory}
                aria-expanded={historyOpen}
                aria-controls="ai-chat-modal-history"
              >
                <HistoryIcon className="size-4" />
                {t("history.title")}
              </Button>

              {/* New conversation */}
              {messages.length > 0 && (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-foreground max-sm:size-11"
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
                    <DialogClose
                      render={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-foreground max-sm:size-11"
                          aria-label={t("close")}
                        />
                      }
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

        {/* Body: sidebar + chat */}
        <div className="relative flex min-h-0 flex-1">
          {/* History sidebar */}
          <div id="ai-chat-modal-history" className="contents">
            <ChatHistory
              ref={historyRef}
              activeChatId={chatId}
              onSelectChat={handleSelectChat}
              onNewChat={handleNewChat}
              onLoaded={handleHistoryLoaded}
              open={historyOpen}
              className={cn(
                "max-sm:bg-popover max-sm:absolute max-sm:inset-y-0 max-sm:left-0 max-sm:z-10",
                historyOpen && "max-sm:w-full",
              )}
            />
          </div>

          {/* Chat area */}
          <div className="flex min-w-0 flex-1 flex-col">
            {/* Messages area — the only scroll container in the dialog */}
            <div
              ref={scrollRef}
              onScroll={onScroll}
              onClick={handleContentClick}
              className="min-h-0 flex-1 overflow-y-auto motion-safe:scroll-smooth"
            >
              <div className="flex min-h-full flex-col px-4 py-4 sm:px-5">
                {messages.length > 0 ? (
                  <ChatMessages
                    messages={messages}
                    isLoading={isLoading}
                    onApprovalContinue={continueApproval}
                    followUpIds={followUpIds}
                    continuedIds={continuedIds}
                    failed={failed}
                    onRetry={limitKind === "upgrade" ? undefined : retry}
                    hideMascot={errorMessage !== null}
                  />
                ) : (
                  <ChatEmptyState onPrompt={send} locked={!access.available} />
                )}
              </div>
            </div>

            {/* Error / rate limit banner */}
            {errorMessage && (
              <ChatErrorBanner
                message={errorMessage}
                limitKind={limitKind}
                canUpgrade={access.canUpgrade}
                onUpgradeNavigate={() => onOpenChange(false)}
                className="mx-4 mb-2"
              />
            )}

            {/* Input: none on a plan without the assistant, it would only be refused. */}
            {access.available && (
              <>
                <ChatInput onSend={send} isLoading={isLoading} className="mb-1.5" />
                <p className="text-muted-foreground px-4 pb-2.5 text-center text-xs text-balance">
                  {t("disclaimer")}
                </p>
              </>
            )}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
};
