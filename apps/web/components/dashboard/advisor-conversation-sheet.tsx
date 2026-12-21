"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Coins, RefreshCw } from "lucide-react";

import {
  Badge,
  Button,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetTitle,
  Spinner,
} from "@louez/ui";

import { AdvisorLineIcon, VoiceAgentLineIcon } from "@louez/ui/icons";

import { AdvisorCallbackRequest } from "@/components/dashboard/advisor-callback-request";
import { AdvisorConversationOutcome } from "@/components/dashboard/advisor-conversation-outcome";
import {
  AdvisorCollectedData,
  AdvisorTranscriptMessages,
} from "@/components/dashboard/advisor-transcript";
import { ConversationChannelTile } from "@/components/dashboard/conversation-channel-tile";
import { CallRecordingPlayer } from "@/components/dashboard/call-recording-player";
import {
  formatCallDuration,
  getCollectedDataView,
  getConversationOutcome,
} from "@/components/dashboard/util.advisor-conversation";
import { orpc } from "@/lib/orpc/react";

interface AdvisorConversationSheetProps {
  /** Conversation to show; null keeps the sheet closed. */
  conversationId: string | null;
  onOpenChange: (open: boolean) => void;
  /** Off when the sheet is opened from the reservation it would link to. */
  showReservationLink?: boolean;
}

/**
 * The one conversation detail view: outcome, channel and credits, the
 * callback request and recording of a call, what the agent collected, then
 * the transcript. Shared by the AI assistant's conversations list and the
 * reservation detail card, so a call replays identically wherever it is
 * opened from.
 */
export const AdvisorConversationSheet = ({
  conversationId,
  onOpenChange,
  showReservationLink = true,
}: AdvisorConversationSheetProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.conversations");
  const tErrors = useTranslations("errors");
  const format = useFormatter();

  const transcriptQuery = useQuery({
    ...orpc.dashboard.aiAdvisor.getConversation.queryOptions({
      input: { conversationId: conversationId ?? "" },
    }),
    enabled: conversationId !== null,
  });

  const transcript = transcriptQuery.data;
  const isPhone = transcript?.channel === "phone";
  const outcome = transcript ? getConversationOutcome(transcript) : null;
  const { callback } = getCollectedDataView(transcript?.collectedData ?? null, {
    separateCallback: true,
  });

  return (
    <Sheet
      open={conversationId !== null}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false);
      }}
    >
      <SheetContent side="right" variant="inset" className="sm:max-w-lg">
        <SheetHeader className="gap-l pe-[calc(var(--space-xxl)*7/3)]">
          <div className="flex items-center gap-l">
            {transcript && <ConversationChannelTile channel={transcript.channel} size="md" />}
            <div className="min-w-0 space-y-s">
              <SheetTitle>{t("transcriptTitle")}</SheetTitle>
              {transcript && (
                <SheetDescription>
                  {[
                    isPhone ? t("callEnded") : null,
                    transcript.customerName,
                    format.dateTime(new Date(transcript.createdAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </SheetDescription>
              )}
            </div>
          </div>

          {transcript && outcome && (
            <div className="flex flex-wrap items-center gap-m">
              <AdvisorConversationOutcome
                outcome={outcome}
                reservationId={transcript.reservationId}
                reservationNumber={transcript.reservationNumber}
                showReservationLink={false}
              />
              <Badge variant="secondary">
                {isPhone ? <VoiceAgentLineIcon /> : <AdvisorLineIcon />}
                {isPhone
                  ? [
                      t("channelPhone"),
                      transcript.durationSeconds
                        ? formatCallDuration(transcript.durationSeconds)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : t("channelWeb")}
              </Badge>
              {transcript.creditsUsed > 0 && (
                <Badge variant="secondary" className="tabular-nums">
                  <Coins />
                  {t("creditsUsed", {
                    count: format.number(transcript.creditsUsed, { maximumFractionDigits: 1 }),
                  })}
                </Badge>
              )}
            </div>
          )}
        </SheetHeader>
        <SheetPanel className="space-y-xl">
          {transcriptQuery.isPending ? (
            <div className="flex justify-center py-[calc(var(--space-xxl)*5/3)]">
              <Spinner className="text-muted-foreground h-5 w-5" />
            </div>
          ) : transcript ? (
            <>
              {showReservationLink && transcript.reservationId && (
                <Button
                  variant="outline"
                  className="h-11 w-full"
                  render={<Link href={`/dashboard/reservations/${transcript.reservationId}`} />}
                >
                  <CalendarDays className="h-4 w-4" />
                  {t("viewReservation")}
                  {transcript.reservationNumber && (
                    <span className="font-heavy">#{transcript.reservationNumber}</span>
                  )}
                  <ChevronRight className="h-4 w-4" />
                </Button>
              )}
              {callback && (
                <AdvisorCallbackRequest message={callback.message} number={callback.number} />
              )}
              {isPhone && transcript.hasRecording && (
                <CallRecordingPlayer
                  conversationId={transcript.id}
                  durationSeconds={transcript.recordingDurationSeconds}
                />
              )}
              <AdvisorCollectedData
                collectedData={transcript.collectedData}
                separateCallback
                reportConversationId={transcript.id}
              />
              <AdvisorTranscriptMessages
                messages={transcript.messages}
                channel={transcript.channel}
                reportConversationId={transcript.id}
              />
            </>
          ) : (
            // A failed load is often passing (network, timeout): the way to
            // try again sits right under the message.
            <div role="alert" className="flex flex-col items-start gap-l">
              <p className="text-muted-foreground text-body-m">{t("transcriptError")}</p>
              <Button
                variant="outline"
                touch
                isPending={transcriptQuery.isFetching}
                onClick={() => void transcriptQuery.refetch()}
              >
                <RefreshCw />
                {tErrors("tryAgain")}
              </Button>
            </div>
          )}
        </SheetPanel>
      </SheetContent>
    </Sheet>
  );
};
