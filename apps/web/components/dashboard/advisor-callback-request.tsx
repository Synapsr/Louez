'use client';

import { Copy, PhoneCall } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Alert, AlertAction, AlertDescription, AlertTitle, Button, toastManager } from '@louez/ui';
import { useCopyToClipboard } from '@louez/ui/hooks/use-copy-to-clipboard';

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

  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: tPhone('copySuccess'), type: 'success' }),
    onError: () => toastManager.add({ title: tPhone('copyError'), type: 'error' }),
  });

  const copyNumber = () => {
    if (!number) return;
    void copy(number);
  };

  return (
    <Alert variant="warning" role="region" aria-labelledby="advisor-callback-title">
      <PhoneCall />
      <AlertTitle id="advisor-callback-title" role="heading" aria-level={3}>
        {t('title')}
      </AlertTitle>

      {(message || number) && (
        <AlertDescription>
          {message && (
            <div className="space-y-xxs">
              <p className="text-body-s">{t('message')}</p>
              <p className="text-body-m text-foreground break-words whitespace-pre-wrap">
                {message}
              </p>
            </div>
          )}

          {number && (
            <div className="space-y-xxs">
              <p className="text-body-s">{t('number')}</p>
              <p className="text-body-m text-foreground font-medium tabular-nums">
                {formatPhoneForDisplay(number)}
              </p>
            </div>
          )}
        </AlertDescription>
      )}

      {number && (
        <AlertAction>
          <Button variant="outline" className="h-11 flex-1 sm:flex-none" onClick={copyNumber}>
            <Copy className="h-4 w-4" />
            {tCommon('copy')}
          </Button>
          <Button className="h-11 flex-1 sm:flex-none" render={<a href={`tel:${number}`} />}>
            <PhoneCall className="h-4 w-4" />
            {t('call')}
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
};
