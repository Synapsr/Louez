"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import { History, PanelLeftClose, PanelLeftOpen, PenSquare } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  Button,
  Sheet,
  SheetPopup,
  SheetTitle,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { AiDataConsentCard } from "@/components/dashboard/ai-consent/ai-data-consent-card";
import { useAiDataConsent } from "@/components/dashboard/ai-consent/ai-data-consent-provider";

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
 * ⌘J modal, sharing its wiring (useDashboardChat) and thus its
 * history. Desktop shows a history rail the person may fold away (the
 * choice is remembered, the fold animated so the whole column moves with
 * the orb); below `lg` the rail becomes a left sheet. No bar of its own:
 * the history and a new conversation float at the top of the chat.
 */
export const ChatPage = ({ access, advisorDiscovery, voiceDiscovery }: ChatPageProps) => {
  const t = useTranslations("dashboard.aiChat");
  const router = useRouter();
  // In the app, nothing is written to the assistant before the user agreed.
  const consentNeeded = useAiDataConsent().needs("assistant");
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
      className={cn(
        "flex h-[calc(100svh-var(--dashboard-header-h,3.5rem)-var(--dashboard-tabbar-h,0px))] overflow-hidden",
        "-mx-(--dashboard-gutter) -mt-(--dashboard-gutter) -mb-m",
        // md+: the 3.5rem header and the SidebarInset's margin above and below.
        "md:-mb-xxl md:h-[calc(100svh-var(--dashboard-header-h,3.5rem)-2*var(--space-l))]",
      )}
    >
      {/* Desktop history rail: it folds in width, at the orb's pace, so the
          chat column slides with it instead of jumping while the orb glides.
          Animated only once the person folds it, not when the stored choice
          lands after hydration. */}
      <div
        id="ai-chat-history-rail"
        inert={!railOpen}
        className={cn(
          "bg-muted hidden shrink-0 overflow-hidden lg:block",
          railOpen ? "w-64 edge-r-s xl:w-72" : "w-0",
          railChoice !== null &&
            "transition-[width] duration-[540ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
        )}
      >
        <div className="h-full w-64 xl:w-72">
          <ChatHistory
            ref={historyRef}
            variant="page"
            activeChatId={chatId}
            onSelectChat={selectChat}
            onNewChat={startNewChat}
            open
          />
        </div>
      </div>

      {/* Mobile history sheet */}
      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetPopup side="left" className="w-80 max-w-[85vw]">
          <SheetTitle className="edge-b-s px-xl py-xl text-body-m font-medium">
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
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* No bar of its own: the history and, once a conversation is open,
            a new one float over the top of the chat, on the page's ground. */}
        <div className="pointer-events-none absolute inset-x-(--space-xl) top-(--space-xl) z-10 flex items-center justify-between gap-m">
          <Button
            variant="outline"
            size="sm"
            className="bg-background/90 pointer-events-auto gap-s backdrop-blur lg:hidden"
            onClick={() => setMobileHistoryOpen(true)}
            aria-haspopup="dialog"
          >
            <History className="size-4" />
            {t("history.title")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="bg-background/90 pointer-events-auto hidden gap-s backdrop-blur lg:inline-flex"
            onClick={toggleRail}
            aria-expanded={railOpen}
            aria-controls="ai-chat-history-rail"
          >
            <RailIcon className="size-4" />
            {t("history.title")}
          </Button>

          {hasConversation && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    className={cn(
                      "bg-background/90 pointer-events-auto backdrop-blur",
                      railOpen && "lg:hidden",
                    )}
                    onClick={startNewChat}
                    aria-label={t("newConversation")}
                  />
                }
              >
                <PenSquare className="size-4" />
              </TooltipTrigger>
              <TooltipContent>{t("newConversation")}</TooltipContent>
            </Tooltip>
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
            <div
              className={cn(
                "relative flex min-h-full w-full max-w-3xl flex-col",
                // Clear of the floating history button at the top.
                "mx-auto px-xl pt-[calc(var(--space-xxl)*2.5)] pb-xxl",
                "sm:px-xxl",
              )}
            >
              {consentNeeded ? (
                <AiDataConsentCard
                  feature="assistant"
                  onDecline={() => router.push("/dashboard")}
                />
              ) : hasConversation ? (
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
                  advisorDiscovery={advisorDiscovery}
                  voiceDiscovery={voiceDiscovery}
                />
              )}
            </div>
          </ChatOrbGroup>
        </div>

        {/* Error / rate limit banner */}
        {errorMessage && (
          <div className="mx-auto w-full max-w-3xl px-xl sm:px-xxl">
            <ChatErrorBanner
              message={errorMessage}
              limitKind={limitKind}
              canUpgrade={access.canUpgrade}
              className="mb-m"
            />
          </div>
        )}

        {/* Input pinned at the bottom: none on a plan without the assistant. */}
        {access.available && !consentNeeded && (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-xs sm:px-l">
            <ChatInput onSend={send} isLoading={isLoading} />
            {/* The assistant can be wrong: said under its input, as in prod. */}
            <p className="text-muted-foreground pt-xs pb-m text-center text-body-xs">
              {t("disclaimer")}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
