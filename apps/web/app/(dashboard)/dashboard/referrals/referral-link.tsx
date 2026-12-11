'use client';

import { Check, Copy, Crown, Gift } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePostHog } from 'posthog-js/react';

import { Button, Card, Input, toastManager } from '@louez/ui';
import { useCopyToClipboard } from '@louez/ui/hooks/use-copy-to-clipboard';

import {
  referralAnalyticsBaseProperties,
  referralAnalyticsEvents,
} from '@/lib/referral/analytics-events';
import { formatCurrency } from '@/lib/utils';
import { useFormatLocale } from '@/hooks/use-format-locale';

interface ReferralLinkProps {
  storeId: string;
  referralUrl: string;
  referrerReward: number;
  referredReward: number;
  rewardKind: 'free_reservations' | 'invoice_credit';
  rewardValueCents: number;
  currency: string;
}

export const ReferralLink = ({
  storeId,
  referralUrl,
  referrerReward,
  referredReward,
  rewardKind,
  rewardValueCents,
  currency,
}: ReferralLinkProps) => {
  const t = useTranslations('dashboard.referrals.link');
  const { intl: formatLocale } = useFormatLocale();
  const posthog = usePostHog();

  const rewardValue = formatCurrency(
    rewardValueCents / 100,
    currency.toUpperCase(),
    formatLocale,
  );

  const analyticsProperties = {
    ...referralAnalyticsBaseProperties,
    placement: 'dashboard_referrals',
    referrer_store_id: storeId,
    reward_kind: rewardKind,
    referrer_reward_free_reservations: referrerReward,
    referred_reward_free_reservations: referredReward,
    reward_value_cents: rewardValueCents,
    currency,
  };

  // The hidden-textarea fallback stays on: some webviews still refuse the Clipboard API.
  const { copy, copied } = useCopyToClipboard({
    legacyFallback: true,
    onCopy: () => {
      posthog.capture(referralAnalyticsEvents.linkCopied, analyticsProperties);
      toastManager.add({ title: t('linkCopied'), type: 'success' });
    },
    onError: () => {
      posthog.capture(referralAnalyticsEvents.linkCopyFailed, analyticsProperties);
      toastManager.add({ title: t('linkCopyFailed'), type: 'error' });
    },
  });

  return (
    <Card variant="inset" className="p-xxl md:p-[calc(var(--space-xxl)*4/3)]">
      <div className="flex flex-col gap-xxl">
        <div className="flex flex-col items-start gap-xl sm:flex-row sm:items-center sm:gap-xxl">
          <div className="bg-card shadow-hairline flex h-14 w-14 shrink-0 items-center justify-center corner-full">
            <Gift className="text-foreground h-7 w-7" />
          </div>
          <div className="space-y-xs">
            <h2 className="text-body-xl font-heavy">
              {t('title')}
            </h2>
            <p className="text-muted-foreground text-body-m">{t('description')}</p>
          </div>
        </div>

        <Card variant="inset" className="flex-row items-center gap-l corner-m px-xl py-l">
          <Crown className="h-5 w-5 shrink-0 text-foreground" />
          <p className="text-body-m font-medium text-foreground">
            {rewardKind === 'invoice_credit'
              ? t('rewardInvoiceCredit', { rewardValue })
              : t('reward', { referrer: referrerReward, rewardValue })}
          </p>
        </Card>

        <div className="flex flex-col gap-m sm:flex-row">
          <Input
            value={referralUrl}
            readOnly
            aria-label={t('inputLabel')}
            className="bg-background min-w-0 text-body-m"
          />
          <Button
            onClick={() => void copy(referralUrl)}
            className="w-full shrink-0 gap-m sm:w-auto"
          >
            {copied ? (
              <Check className="h-4 w-4" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {/* The button itself confirms the copy for two seconds, like the
                home page's link, not only the passing toast. */}
            {copied ? t('linkCopied') : t('copyLink')}
          </Button>
        </div>
      </div>
    </Card>
  );
};
