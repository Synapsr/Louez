"use client";

import type { ReactNode } from "react";

import type { UIMessage } from "@ai-sdk/react";

import { cn } from "@louez/utils";

import { useStoreTimezone } from "@/contexts/store-context";
import { isVerificationKickoff } from "@/lib/ai/advisor/kickoff";

import { AdvisorAssistantAvatar } from "./advisor-assistant-avatar";
import { AdvisorCartAddition } from "./advisor-cart-addition";
import { AdvisorProductCards } from "./advisor-product-cards";
import { AdvisorTypingIndicator } from "./advisor-typing-indicator";
import { getAdvisorPartViews, isAdvisorReplyPending } from "./util.advisor-message-parts";

type AdvisorMessagesProps = {
  messages: UIMessage[];
  isLoading: boolean;
  /** Static assistant-styled welcome bubble shown before any exchange. */
  welcomeText: string;
  /** Suppress the welcome bubble (required-mode inline verification). */
  hideWelcome?: boolean;
  /** Under each answer, what the page adds (the dashboard's test: its report action). */
  answerFooter?: (message: UIMessage) => ReactNode;
};

export const AdvisorMessages = ({
  messages,
  isLoading,
  welcomeText,
  hideWelcome = false,
  answerFooter,
}: AdvisorMessagesProps) => {
  const timezone = useStoreTimezone();

  // The hidden verification kickoff is a real user turn (persisted + sent to
  // the model) but must never render as a customer message on any surface.
  // A message with nothing to show yet (a tool still running) is skipped, so
  // no lone avatar stands in for the typing indicator.
  const visibleMessages = messages
    .filter((message) => !isVerificationKickoff(message))
    .map((message) => ({ message, views: getAdvisorPartViews(message, timezone) }))
    .filter(({ views }) => views.length > 0);

  return (
    <div className="space-y-xl pb-m">
      {!hideWelcome && (
        <div className="flex justify-start">
          <AdvisorAssistantAvatar />
          <div className="max-w-[85%] pt-xxs text-body-m text-foreground">{welcomeText}</div>
        </div>
      )}

      {visibleMessages.map(({ message, views }) => (
        <div
          key={message.id}
          className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
        >
          {message.role === "assistant" && <AdvisorAssistantAvatar />}
          <div
            className={cn(
              "min-w-0 max-w-[85%] text-body-m",
              message.role === "user"
                ? "corner-xl corner-br-s bg-primary px-xl py-m text-primary-foreground"
                : "flex-1 pt-xxs text-foreground",
            )}
          >
            {views.map((view) => {
              if (view.kind === "text") {
                return (
                  <p key={view.key} className="whitespace-pre-wrap">
                    {view.text}
                  </p>
                );
              }
              if (view.kind === "products") {
                return <AdvisorProductCards key={view.key} products={view.products} />;
              }
              return <AdvisorCartAddition key={view.key} addition={view.addition} />;
            })}
            {message.role === "assistant" && answerFooter?.(message)}
          </div>
        </div>
      ))}

      {isAdvisorReplyPending(messages, isLoading) && <AdvisorTypingIndicator />}
    </div>
  );
};
