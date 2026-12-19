"use client";

import { useEffect, useRef } from "react";

import type { UIMessage } from "@ai-sdk/react";
import { useTranslations } from "next-intl";

import { Sheet, SheetPopup } from "@louez/ui";

import type { AdvisorIntent } from "@/contexts/advisor-context";

import { AdvisorComposer } from "./advisor-composer";
import { AdvisorMessages } from "./advisor-messages";
import { AdvisorPanelHeader } from "./advisor-panel-header";
import { AdvisorSuggestions } from "./advisor-suggestions";

interface AdvisorPanelProps {
  isOpen: boolean;
  autoFocus?: boolean;
  modal?: boolean;
  onClose: () => void;
  displayName?: string;
  welcomeMessage?: string;
  intent: AdvisorIntent;
  onIntentConsumed: () => void;
  messages: UIMessage[];
  isLoading: boolean;
  hasError: boolean;
  errorCode: string;
  onSend: (text: string) => void;
  onRestart: () => void;
}

/**
 * The advisor conversation, on the shared Sheet: full screen on phones,
 * a panel anchored bottom-right from `sm`. Focus, Escape and the backdrop
 * are the primitive's.
 */
export const AdvisorPanel = ({
  isOpen,
  autoFocus = true,
  modal = true,
  onClose,
  displayName,
  welcomeMessage,
  intent,
  onIntentConsumed,
  messages,
  isLoading,
  hasError,
  errorCode,
  onSend,
  onRestart,
}: AdvisorPanelProps) => {
  const t = useTranslations("storefront.advisor");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Follow the conversation: the thread is an external, growing list.
  useEffect(() => {
    const element = scrollRef.current;
    if (element && isOpen) {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isLoading, isOpen]);

  const handleSuggestion = (text: string) => {
    onIntentConsumed();
    onSend(text);
  };

  const isRateLimited = errorCode.startsWith("rate_limit");
  const isUnavailable = errorCode === "credits_exhausted";
  const errorMessage = hasError
    ? isRateLimited
      ? t("errors.rateLimited")
      : isUnavailable
        ? t("errors.unavailable")
        : t("errors.generic")
    : null;

  const title = displayName || t("title");

  return (
    <Sheet
      modal={modal}
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetPopup
        initialFocus={autoFocus}
        finalFocus={autoFocus}
        side="right"
        variant="inset"
        showCloseButton={false}
        aria-label={title}
        className="max-sm:w-full max-sm:max-w-none sm:h-[min(640px,100%)] sm:w-100 sm:self-end sm:shadow-overlay"
      >
        <AdvisorPanelHeader
          title={title}
          inSheet
          onRestart={messages.length > 0 ? onRestart : undefined}
        />

        {/* The thread is a log: new replies are announced to screen readers. */}
        <div
          ref={scrollRef}
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
          aria-label={title}
          className="min-h-0 flex-1 overflow-y-auto px-xl py-xl"
        >
          <AdvisorMessages
            messages={messages}
            isLoading={isLoading}
            welcomeText={welcomeMessage || t("welcome")}
          />

          {messages.length === 0 ? (
            <AdvisorSuggestions intent={intent} onPick={handleSuggestion} />
          ) : null}
        </div>

        <AdvisorComposer errorMessage={errorMessage} onSend={onSend} isLoading={isLoading} />
      </SheetPopup>
    </Sheet>
  );
};
