"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useTranslations } from "next-intl";

import { Sheet, SheetContent } from "@louez/ui";
import type { AiAdvisorSettingsInput } from "@louez/validations";
import { cn } from "@louez/utils";

import { AiDataConsentCard } from "@/components/dashboard/ai-consent/ai-data-consent-card";
import { AiReportButton } from "@/components/dashboard/ai-report/ai-report-button";
import { reportableTextOf } from "@/components/dashboard/ai-report/util.ai-report";
import { useAiDataConsent } from "@/components/dashboard/ai-consent/ai-data-consent-provider";
import { AdvisorComposer } from "@/components/storefront/advisor/advisor-composer";
import { AdvisorMessages } from "@/components/storefront/advisor/advisor-messages";
import { AdvisorPanelHeader } from "@/components/storefront/advisor/advisor-panel-header";
import { AdvisorSuggestions } from "@/components/storefront/advisor/advisor-suggestions";
import { getStoreThemeVariables, type StoreThemeInput } from "@/lib/theme/util.store-theme";

type ThemeStyle = CSSProperties & Record<`--${string}`, string>;

interface AdvisorTestSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The settings on screen, saved or not: the test answers with them. */
  settings: AiAdvisorSettingsInput;
  /** The storefront's colours, so the widget looks as customers see it. */
  theme: StoreThemeInput;
}

/**
 * The real advisor, to try from the dashboard: the storefront's panel in the
 * store's colours, answering with the settings being edited. Nothing is kept:
 * closing it, or « Recommencer », starts over, and no conversation reaches
 * the customers' list.
 */
export const AdvisorTestSheet = ({
  open,
  onOpenChange,
  settings,
  theme,
}: AdvisorTestSheetProps) => {
  const t = useTranslations("storefront.advisor");
  const tTest = useTranslations("dashboard.settings.aiAdvisor.test");
  // In the app, the test sends what the owner writes to the assistant's
  // provider: not before they agreed.
  const consentNeeded = useAiDataConsent().needs("assistant");
  const scrollRef = useRef<HTMLDivElement>(null);

  // The transport reads the latest settings when a message leaves.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/dashboard/advisor-test",
        body: () => ({ settings: settingsRef.current }),
      }),
    [],
  );
  const { messages, sendMessage, status, setMessages, error, clearError, stop } = useChat({
    transport,
  });
  const isLoading = status === "submitted" || status === "streaming";

  const restart = () => {
    stop();
    clearError();
    setMessages([]);
  };

  // Follow the conversation as it grows.
  useEffect(() => {
    const element = scrollRef.current;
    if (element && open) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages, isLoading, open]);

  // The transport puts the refused response's body in `error.message`.
  const errorCode = error?.message?.trim() ?? "";
  const errorMessage = error
    ? errorCode === "rate_limit:test"
      ? tTest("dailyLimit")
      : errorCode.startsWith("rate_limit")
        ? t("errors.rateLimited")
        : errorCode === "credits_exhausted"
          ? t("errors.unavailable")
          : t("errors.generic")
    : null;

  const send = (text: string) => {
    clearError();
    void sendMessage({ text });
  };

  const variables = getStoreThemeVariables(theme);
  const themeStyle: ThemeStyle | undefined = variables ? { ...variables } : undefined;
  const title = settings.displayName?.trim() || t("title");

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) restart();
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="right"
        variant="inset"
        showCloseButton={false}
        aria-label={title}
        className="overflow-hidden sm:max-w-md"
      >
        <div
          style={themeStyle}
          className={cn(
            // `.light` too: a light store keeps its palette inside a dark dashboard.
            theme.mode === "dark" ? "dark" : "light",
            "flex min-h-0 flex-1 flex-col bg-card text-foreground [font-family:var(--font-sans)]",
          )}
        >
          <AdvisorPanelHeader
            title={title}
            inSheet
            onRestart={messages.length > 0 ? restart : undefined}
          />
          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            aria-label={title}
            className="min-h-0 flex-1 overflow-y-auto px-xl py-xl"
          >
            {consentNeeded ? (
              <AiDataConsentCard feature="assistant" onDecline={() => onOpenChange(false)} />
            ) : (
              <>
                <AdvisorMessages
                  messages={messages}
                  isLoading={isLoading}
                  welcomeText={settings.welcomeMessage?.trim() || t("welcome")}
                  answerFooter={(message) => {
                    // An answer can be reported once it is written: never while it streams.
                    const content = reportableTextOf(message.parts);
                    const streaming = isLoading && message.id === messages.at(-1)?.id;
                    if (!content || streaming) return null;
                    return (
                      <AiReportButton
                        className="mt-s"
                        target={{ surface: "advisor_test", content, messageId: message.id }}
                      />
                    );
                  }}
                />
                {messages.length === 0 ? <AdvisorSuggestions intent={null} onPick={send} /> : null}
              </>
            )}
          </div>
          {consentNeeded ? null : (
            <AdvisorComposer errorMessage={errorMessage} onSend={send} isLoading={isLoading} />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
