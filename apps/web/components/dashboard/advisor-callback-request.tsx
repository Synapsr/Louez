'use client';

import { Copy, PhoneCall } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button, toastManager } from '@louez/ui';

import { formatPhoneForDisplay } from '@/lib/sms/phone';

interface AdvisorCallbackRequestProps {
  message: string | null;
  number: string | null;
}

/**
 * The message the voice agent took for the owner: what the caller wants and
 * the number to call back. The "A customer to call back" email lands here.
 */
export const AdvisorCallbackRequest = ({ message, number }: AdvisorCallbackRequestProps) => {
  const t = useTranslations('dashboard.settings.aiAdvisor.conversations.callback');
  const tCommon = useTranslations('common');
  const tPhone = useTranslations('dashboard.phoneContact');

  const copyNumber = async () => {
    if (!number) return;
    try {
      await navigator.clipboard.writeText(number);
      toastManager.add({ title: tPhone('copySuccess'), type: 'success' });
    } catch {
      toastManager.add({ title: tPhone('copyError'), type: 'error' });
    }
  };

  return (
    <section
      aria-labelledby="advisor-callback-title"
      className="space-y-3 rounded-xl bg-amber-50 p-3 sm:p-4 dark:bg-amber-950/30"
    >
      <h3
        id="advisor-callback-title"
        className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200"
      >
        <PhoneCall className="h-4 w-4 shrink-0" />
        {t('title')}
      </h3>

      {message && (
        <div className="space-y-0.5">
          <p className="text-muted-foreground text-xs">{t('message')}</p>
          <p className="text-sm break-words whitespace-pre-wrap">{message}</p>
        </div>
      )}

      {number && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-0.5">
            <p className="text-muted-foreground text-xs">{t('number')}</p>
            <p className="text-sm font-medium tabular-nums">{formatPhoneForDisplay(number)}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-11 flex-1 sm:flex-none" onClick={copyNumber}>
              <Copy className="h-4 w-4" />
              {tCommon('copy')}
            </Button>
            <Button className="h-11 flex-1 sm:flex-none" render={<a href={`tel:${number}`} />}>
              <PhoneCall className="h-4 w-4" />
              {t('call')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
};
