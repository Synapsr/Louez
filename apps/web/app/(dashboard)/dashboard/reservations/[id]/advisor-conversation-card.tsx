'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageSquare, MessagesSquare, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@louez/ui';

import { AdvisorConversationSheet } from '@/components/dashboard/advisor-conversation-sheet';
import { AdvisorCollectedData } from '@/components/dashboard/advisor-transcript';
import { CallRecordingPlayer } from '@/components/dashboard/call-recording-player';
import { formatCallDuration } from '@/components/dashboard/util.advisor-conversation';
import { orpc } from '@/lib/orpc/react';

interface AdvisorConversationCardProps {
  reservationId: string;
  className?: string;
}

/**
 * What the online advisor or the voice agent agreed with the customer, next
 * to the reservation it led to. Named after the agent that spoke.
 */
export const AdvisorConversationCard = ({
  reservationId,
  className,
}: AdvisorConversationCardProps) => {
  const t = useTranslations('dashboard.reservations.advisor');
  const tPages = useTranslations('dashboard.aiAssistant.pages');
  const tConversations = useTranslations('dashboard.settings.aiAdvisor.conversations');
  const [sheetOpen, setSheetOpen] = useState(false);

  const { data: conversation } = useQuery(
    orpc.dashboard.aiAdvisor.getByReservation.queryOptions({
      input: { reservationId },
    }),
  );

  if (!conversation) return null;

  const isPhone = conversation.channel === 'phone';

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-body-l flex items-center gap-m">
          {isPhone ? (
            <Phone className="h-4 w-4" />
          ) : (
            <MessagesSquare className="h-4 w-4" />
          )}
          {isPhone ? tPages('voice.title') : tPages('advisor.title')}
          {conversation.validatedAt && (
            <Badge variant="success" className="ml-auto">
              {t('validated')}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-l">
        {isPhone && (
          <>
            <p className="text-muted-foreground text-body-m">
              {[
                tConversations('channelPhone'),
                conversation.durationSeconds
                  ? formatCallDuration(conversation.durationSeconds)
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {conversation.hasRecording && (
              <CallRecordingPlayer
                conversationId={conversation.id}
                durationSeconds={conversation.recordingDurationSeconds}
              />
            )}
          </>
        )}

        <AdvisorCollectedData collectedData={conversation.collectedData} />

        {/* The full detail (transcript + call recording) opens in the same
            sheet as the AI assistant's conversations list. */}
        <Button
          variant="outline"
          className="h-11 w-full sm:h-9"
          onClick={() => setSheetOpen(true)}
        >
          <MessageSquare className="mr-s h-3.5 w-3.5" />
          {t('viewConversation')}
        </Button>
        <AdvisorConversationSheet
          conversationId={sheetOpen ? conversation.id : null}
          onOpenChange={setSheetOpen}
          showReservationLink={false}
        />
      </CardContent>
    </Card>
  );
};
