'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { cn } from '@louez/utils';

import {
  getCollectedDataView,
  groupTranscript,
  type FactLabel,
  type FactValue,
} from '@/components/dashboard/util.advisor-conversation';
import { formatPhoneForDisplay } from '@/lib/sms/phone';

const LONG_VALUE_LENGTH = 60;

type AdvisorCollectedDataProps = {
  collectedData: Record<string, string> | null;
  /** The sheet shows the callback request in its own block, above. */
  separateCallback?: boolean;
  className?: string;
};

/** Summary sentence + labelled facts from an advisor conversation, on a tinted surface. */
export const AdvisorCollectedData = ({
  collectedData,
  separateCallback = false,
  className,
}: AdvisorCollectedDataProps) => {
  const format = useFormatter();
  const tCustomers = useTranslations('dashboard.customers');
  const tReservations = useTranslations('dashboard.reservations');
  const tCallback = useTranslations('dashboard.settings.aiAdvisor.conversations.callback');

  const { summary, facts } = getCollectedDataView(collectedData, { separateCallback });

  if (!summary && facts.length === 0) return null;

  const labelOf = (label: FactLabel) => {
    if (label.kind === 'free') return label.text;
    switch (label.key) {
      case 'firstName':
        return tCustomers('firstName');
      case 'lastName':
        return tCustomers('lastName');
      case 'email':
        return tCustomers('email');
      case 'startDate':
        return tReservations('periodStart');
      case 'endDate':
        return tReservations('periodEnd');
      case 'product':
        return tReservations('productName');
      case 'message':
        return tCallback('message');
      case 'callbackNumber':
        return tCallback('number');
    }
  };

  const valueOf = (value: FactValue) => {
    if (value.kind === 'text') return value.text;
    // A date-only value is a calendar day: format it in UTC so it never shifts.
    return value.hasTime
      ? format.dateTime(value.date, { dateStyle: 'medium', timeStyle: 'short' })
      : format.dateTime(value.date, { dateStyle: 'medium', timeZone: 'UTC' });
  };

  return (
    <div className={cn('bg-muted/50 space-y-2 rounded-xl p-3', className)}>
      {summary && <p className="text-foreground/80 text-sm italic">{summary}</p>}
      {facts.length > 0 && (
        <dl className="space-y-1 text-sm">
          {facts.map((fact) => {
            // A sentence (a message, a description) reads better under its label.
            const isLong = fact.value.kind === 'text' && fact.value.text.length > LONG_VALUE_LENGTH;
            return (
              <div
                key={fact.id}
                className={cn('flex gap-3', isLong ? 'flex-col gap-0.5' : 'justify-between')}
              >
                <dt className="text-muted-foreground shrink-0">{labelOf(fact.label)}</dt>
                <dd className={cn('min-w-0 font-medium break-words', !isLong && 'text-right')}>
                  {fact.label.kind === 'known' &&
                  fact.label.key === 'callbackNumber' &&
                  fact.value.kind === 'text'
                    ? formatPhoneForDisplay(fact.value.text)
                    : valueOf(fact.value)}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
};

type AdvisorTranscriptMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: Date | string;
};

type AdvisorTranscriptMessagesProps = {
  messages: AdvisorTranscriptMessage[];
  /** Names the agent: the web advisor or the voice agent. */
  channel: 'web' | 'phone';
};

/**
 * The transcript as an ordered list: who speaks and at what time above each
 * turn (repeated only when the speaker or the minute changes), role-styled
 * bubbles below.
 */
export const AdvisorTranscriptMessages = ({
  messages,
  channel,
}: AdvisorTranscriptMessagesProps) => {
  const format = useFormatter();
  const tReservations = useTranslations('dashboard.reservations');
  const tAdvisor = useTranslations('dashboard.settings.aiAdvisor');
  const tPages = useTranslations('dashboard.aiAssistant.pages');

  const agentLabel = channel === 'phone' ? tPages('voice.title') : tAdvisor('title');
  // The sheet's header gives the first day: past midnight, the time alone would mislead.
  const firstDay = messages[0] ? new Date(messages[0].createdAt).toDateString() : null;

  return (
    <ol className="space-y-1.5">
      {groupTranscript(messages).map((message, index) => {
        const isCustomer = message.role === 'user';
        const speaker = isCustomer ? tReservations('customer') : agentLabel;
        return (
          <li
            key={message.id}
            className={cn(
              'flex flex-col gap-1',
              isCustomer ? 'items-end' : 'items-start',
              message.showMeta && index > 0 && 'pt-2.5',
            )}
          >
            {message.showMeta ? (
              <p className="text-muted-foreground text-xs">
                <span className="font-medium">{speaker}</span>
                {' · '}
                <time dateTime={new Date(message.createdAt).toISOString()}>
                  {format.dateTime(
                    new Date(message.createdAt),
                    new Date(message.createdAt).toDateString() === firstDay
                      ? { timeStyle: 'short' }
                      : { dateStyle: 'short', timeStyle: 'short' },
                  )}
                </time>
              </p>
            ) : (
              <span className="sr-only">{speaker}</span>
            )}
            <div
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-2 text-sm break-words whitespace-pre-wrap',
                // Two neutral voices: Outremer is kept for what is chosen.
                isCustomer ? 'bg-card text-foreground shadow-hairline' : 'bg-muted text-foreground',
              )}
            >
              {message.content}
            </div>
          </li>
        );
      })}
    </ol>
  );
};
