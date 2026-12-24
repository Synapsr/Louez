"use client";

import { useFormatter, useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { cn, toStoreDate } from "@louez/utils";

import { AiReportButton } from "@/components/dashboard/ai-report/ai-report-button";
import {
  getCollectedDataView,
  groupTranscript,
  type FactLabel,
  type FactValue,
} from "@/components/dashboard/util.advisor-conversation";
import { useStoreTimezone } from "@/contexts/store-context";
import { formatPhoneForDisplay } from "@/lib/sms/phone";

const LONG_VALUE_LENGTH = 60;

type AdvisorCollectedDataProps = {
  collectedData: Record<string, string> | null;
  /** The sheet shows the callback request in its own block, above. */
  separateCallback?: boolean;
  /** The stored conversation: its summary, written by the AI, can be reported. */
  reportConversationId?: string;
  className?: string;
};

/** Summary sentence + labelled facts from an advisor conversation, on a tinted surface. */
export const AdvisorCollectedData = ({
  collectedData,
  separateCallback = false,
  reportConversationId,
  className,
}: AdvisorCollectedDataProps) => {
  const format = useFormatter();
  const tCustomers = useTranslations("dashboard.customers");
  const tReservations = useTranslations("dashboard.reservations");
  const tCallback = useTranslations("dashboard.settings.aiAdvisor.conversations.callback");

  const { summary, facts } = getCollectedDataView(collectedData, { separateCallback });

  if (!summary && facts.length === 0) return null;

  const labelOf = (label: FactLabel) => {
    if (label.kind === "free") return label.text;
    switch (label.key) {
      case "firstName":
        return tCustomers("firstName");
      case "lastName":
        return tCustomers("lastName");
      case "email":
        return tCustomers("email");
      case "startDate":
        return tReservations("periodStart");
      case "endDate":
        return tReservations("periodEnd");
      case "product":
        return tReservations("productName");
      case "message":
        return tCallback("message");
      case "callbackNumber":
        return tCallback("number");
    }
  };

  const valueOf = (value: FactValue) => {
    if (value.kind === "text") return value.text;
    // A date-only value is a calendar day: format it in UTC so it never shifts.
    return value.hasTime
      ? format.dateTime(value.date, { dateStyle: "medium", timeStyle: "short" })
      : format.dateTime(value.date, { dateStyle: "medium", timeZone: "UTC" });
  };

  return (
    <div className={cn("bg-muted space-y-m corner-l p-l", className)}>
      {summary && (
        <div className="space-y-xs">
          <p className="text-foreground/80 text-body-m italic">{summary}</p>
          {reportConversationId && (
            <AiReportButton
              target={{
                surface: "advisor_conversation",
                content: summary,
                conversationId: reportConversationId,
              }}
            />
          )}
        </div>
      )}
      {facts.length > 0 && (
        <DescriptionList className="gap-xs">
          {facts.map((fact) => {
            // A sentence (a message, a description) reads better under its label.
            const isLong = fact.value.kind === "text" && fact.value.text.length > LONG_VALUE_LENGTH;
            return (
              <DescriptionItem
                key={fact.id}
                className={cn("gap-l", isLong && "flex-col items-start gap-xxs")}
              >
                <DescriptionTerm className="shrink-0">{labelOf(fact.label)}</DescriptionTerm>
                <DescriptionDetails className={cn("min-w-0 break-words", isLong && "text-start")}>
                  {fact.label.kind === "known" &&
                  fact.label.key === "callbackNumber" &&
                  fact.value.kind === "text"
                    ? formatPhoneForDisplay(fact.value.text)
                    : valueOf(fact.value)}
                </DescriptionDetails>
              </DescriptionItem>
            );
          })}
        </DescriptionList>
      )}
    </div>
  );
};

type AdvisorTranscriptMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date | string;
};

type AdvisorTranscriptMessagesProps = {
  messages: AdvisorTranscriptMessage[];
  /** Names the agent: the web advisor or the voice agent. */
  channel: "web" | "phone";
  /** The stored conversation: each of the agent's answers can be reported. */
  reportConversationId?: string;
};

/**
 * The transcript as an ordered list: who speaks and at what time above each
 * turn (repeated only when the speaker or the minute changes), role-styled
 * bubbles below.
 */
export const AdvisorTranscriptMessages = ({
  messages,
  channel,
  reportConversationId,
}: AdvisorTranscriptMessagesProps) => {
  const format = useFormatter();
  const timezone = useStoreTimezone();
  const tReservations = useTranslations("dashboard.reservations");
  const tAdvisor = useTranslations("dashboard.settings.aiAdvisor");
  const tPages = useTranslations("dashboard.aiAssistant.pages");

  const agentLabel = channel === "phone" ? tPages("voice.title") : tAdvisor("title");
  // The sheet's header gives the first day: past midnight, the time alone would mislead.
  const dayOf = (createdAt: Date | string) => toStoreDate(new Date(createdAt), timezone);
  const firstDay = messages[0] ? dayOf(messages[0].createdAt) : null;

  return (
    <ol className="space-y-s">
      {groupTranscript(messages).map((message, index) => {
        const isCustomer = message.role === "user";
        const speaker = isCustomer ? tReservations("customer") : agentLabel;
        return (
          <li
            key={message.id}
            className={cn(
              "flex flex-col gap-xs",
              isCustomer ? "items-end" : "items-start",
              message.showMeta && index > 0 && "pt-l",
            )}
          >
            {message.showMeta ? (
              <p className="text-muted-foreground text-body-s">
                <span className="font-medium">{speaker}</span>
                {" · "}
                <time dateTime={new Date(message.createdAt).toISOString()}>
                  {format.dateTime(
                    new Date(message.createdAt),
                    dayOf(message.createdAt) === firstDay
                      ? { timeStyle: "short" }
                      : { dateStyle: "short", timeStyle: "short" },
                  )}
                </time>
              </p>
            ) : (
              <span className="sr-only">{speaker}</span>
            )}
            <div
              className={cn(
                "max-w-[85%] corner-m px-l py-m text-body-m break-words whitespace-pre-wrap",
                // Two neutral voices: Outremer is kept for what is chosen.
                isCustomer ? "bg-card text-foreground shadow-hairline" : "bg-muted text-foreground",
              )}
            >
              {message.content}
            </div>
            {!isCustomer && reportConversationId && message.content.trim() && (
              <AiReportButton
                target={{
                  surface: "advisor_conversation",
                  content: message.content,
                  conversationId: reportConversationId,
                  messageId: message.id,
                }}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
};
