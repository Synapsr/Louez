"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import { History, PanelLeftClose, PanelLeftOpen, PenSquare } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Button, Sheet, SheetPopup, SheetTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import { ChatEmptyState, type ChatDiscovery } from "./chat-empty-state";
import { ChatErrorBanner } from "./chat-error-banner";
import { ChatHistory } from "./chat-history";
import { ChatInput } from "./chat-input";
import { ChatMessages } from "./chat-messages";
import { ChatOrbGroup } from "./chat-orb";
import { ChatSky } from "./chat-sky";
import { useDashboardChat } from "./use-dashboard-chat";
import { useStickToBottom } from "./use-stick-to-bottom";
import type { ChatAccess } from "./util.chat-access";
import { activityDay } from "./util.chat-activity";
import { readHistoryPanelPreference, writeHistoryPanelPreference } from "./util.history-panel";

interface ChatPageProps {
  /** Whether the store's plan has the assistant (`resolveChatLimits`), and a plan above. */
  access: ChatAccess;
  advisorDiscovery: ChatDiscovery;
  voiceDiscovery: ChatDiscovery;
}

const subscribeToNothing = () => () => undefined;

/**
 * The merchant copilot as a full page — the ChatGPT-shaped sibling of the
 * Cmd+Shift+K modal, sharing its wiring (useDashboardChat) and thus its
 * history. Desktop shows a history rail the person may fold away (the
 * choice is remembered); below `lg` the rail becomes a left sheet. A title
 * line names the open conversation and when it was last active.
 */
export const ChatPage = ({ access, advisorDiscovery, voiceDiscovery }: ChatPageProps) => {
  const t = useTranslations("dashboard.aiChat");
  const format = useFormatter();
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  // The rail's stored state, read once hydrated (the server renders it open).
  const storedRail = useSyncExternalStore(
    subscribeToNothing,
    () => readHistoryPanelPreference("page"),
    () => null,
  );
  const [railChoice, setRailChoice] = useState<boolean | null>(null);
  const railOpen = railChoice ?? storedRail ?? true;

  const {
    messages,
    isLoading,
    continueApproval,
    followUpIds,
    continuedIds,
    chatId,
    title,
    lastActivityAt,
    historyRef,
    errorMessage,
    limitKind,
    startNewChat,
    selectChat,
    send,
    retry,
  } = useDashboardChat();

  const { scrollRef, onScroll } = useStickToBottom(messages);

  const toggleRail = () => {
    writeHistoryPanelPreference(!railOpen, "page");
    setRailChoice(!railOpen);
  };

  const handleMobileSelectChat = useCallback(
    (id: string) => {
      selectChat(id);
      setMobileHistoryOpen(false);
    },
    [selectChat],
  );

  const handleMobileNewChat = useCallback(() => {
    startNewChat();
    setMobileHistoryOpen(false);
  }, [startNewChat]);

  const hasConversation = messages.length > 0;
  const failed = errorMessage !== null && messages[messages.length - 1]?.role === "user";

  const lastActivity = lastActivityAt
    ? t("lastActivity", {
        day: (() => {
          const day = activityDay(lastActivityAt, new Date());
          return day === "earlier"
            ? format.dateTime(lastActivityAt, { day: "numeric", month: "short" })
            : t(`history.${day}`);
        })(),
        time: format.dateTime(lastActivityAt, { hour: "2-digit", minute: "2-digit" }),
      })
    : null;

  const RailIcon = railOpen ? PanelLeftClose : PanelLeftOpen;

  return (
    <div
      // Full bleed: the chat *is* the page surface, so it cancels the content
      // gutter (px-4 sm:px-6 lg:px-8 / py-4 pb-2 md:py-6) instead of sitting in
      // it as a card. The SidebarInset panel is already a rounded, bordered
      // frame — a second box inside it was chrome for nothing.
      // What the gutter leaves once cancelled:
      //   mobile — 3.5rem header, and the floating tab bar's height: the
      //            content keeps that much padding under the chat, so the
      //            composer stands above the tabs (0 while they step aside)
      //   md+    — 3.5rem header + 1rem SidebarInset m-2
      // svh, not dvh: the shell root is h-svh, so dvh would overflow it on
      // mobile browsers whose URL bar collapses.
      className="-mx-4 -mt-4 -mb-2 flex h-[calc(100svh-3.5rem-var(--dashboard-tabbar-h,0px))] overflow-hidden sm:-mx-6 md:-mt-6 md:-mb-6 md:h-[calc(100svh-4.5rem)] lg:-mx-8"
    >
      {/* Desktop history rail */}
      {railOpen && (
        <div
          id="ai-chat-history-rail"
          className="bg-muted/30 hidden w-64 shrink-0 border-r lg:block xl:w-72"
        >
          <ChatHistory
            ref={historyRef}
            variant="page"
            activeChatId={chatId}
            onSelectChat={selectChat}
            onNewChat={startNewChat}
            open
          />
        </div>
      )}

      {/* Mobile history sheet */}
      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetPopup side="left" className="w-80 max-w-[85vw]">
          <SheetTitle className="border-b px-4 py-3.5 text-sm font-medium">
            {t("history.title")}
          </SheetTitle>
          <ChatHistory
            variant="page"
            activeChatId={chatId}
            onSelectChat={handleMobileSelectChat}
            onNewChat={handleMobileNewChat}
            open
            className="min-h-0 flex-1"
          />
        </SheetPopup>
      </Sheet>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Title line: the history (a sheet on phones, the rail folding away
            on desktop), the open conversation and when it was last active,
            and a new conversation where the rail does not offer one. */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2.5 lg:px-4">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground h-11 gap-1.5 px-2.5 lg:hidden"
            onClick={() => setMobileHistoryOpen(true)}
            aria-haspopup="dialog"
          >
            <History className="size-4" />
            {t("history.title")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-foreground hidden gap-1.5 px-2 lg:inline-flex"
            onClick={toggleRail}
            aria-expanded={railOpen}
            aria-controls="ai-chat-history-rail"
          >
            <RailIcon className="size-4" />
            {t("history.title")}
          </Button>

          <div className="flex min-w-0 flex-1 items-baseline gap-2 max-sm:invisible lg:ps-2">
            {hasConversation && title && (
              <>
                <h2 className="truncate text-sm font-semibold">{title}</h2>
                {lastActivity && (
                  <span className="text-muted-foreground shrink-0 text-xs">{lastActivity}</span>
                )}
              </>
            )}
          </div>

          {hasConversation && (
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "text-muted-foreground hover:text-foreground size-11 lg:size-8",
                railOpen && "lg:hidden",
              )}
              onClick={startNewChat}
              aria-label={t("newConversation")}
            >
              <PenSquare className="size-4" />
            </Button>
          )}
        </div>

        {/* Messages area — the only scroll container on the page */}
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="relative min-h-0 flex-1 overflow-y-auto motion-safe:scroll-smooth"
        >
          {!hasConversation && <ChatSky />}
          <ChatOrbGroup id="ai-chat-page">
            <div className="relative mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
              {hasConversation ? (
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
                <ChatEmptyState
                  onPrompt={send}
                  locked={!access.available}
                  advisorDiscovery={advisorDiscovery}
                  voiceDiscovery={voiceDiscovery}
                />
              )}
            </div>
          </ChatOrbGroup>
        </div>

        {/* Error / rate limit banner */}
        {errorMessage && (
          <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
            <ChatErrorBanner
              message={errorMessage}
              limitKind={limitKind}
              canUpgrade={access.canUpgrade}
              className="mb-2"
            />
          </div>
        )}

        {/* Input pinned at the bottom: none on a plan without the assistant. */}
        {access.available && (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-1 sm:px-3">
            <ChatInput onSend={send} isLoading={isLoading} className="mb-1.5" />
            <p className="text-muted-foreground px-3 pb-2.5 text-center text-xs text-balance">
              {t("disclaimer")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
