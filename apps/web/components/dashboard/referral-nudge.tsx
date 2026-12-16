'use client';

import { useEffect, useRef, useState } from 'react';

import Link from 'next/link';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Gift, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePostHog } from 'posthog-js/react';

import { Card } from '@louez/ui';
import { IconTile } from '@louez/ui/components/icon-tile';
import { cn } from '@louez/utils';

import { useInstanceConfig } from '@/components/instance-provider';
import { orpc } from '@/lib/orpc/react';
import {
  referralAnalyticsBaseProperties,
  referralAnalyticsEvents,
} from '@/lib/referral/analytics-events';
import { formatCurrency } from '@/lib/utils';
import { useFormatLocale } from '@/hooks/use-format-locale';

interface ReferralNudgeProps {
  className?: string;
}

const REFERRAL_NUDGE_DISMISSED_KEY = 'louez:referral-nudge-dismissed';

/**
 * On hold since 16 Dec 2026: mounted nowhere. It sat under a fully paid
 * reservation's payments (unified-payment-section, `!readOnly && isFullyPaid &&
 * !hasDepositToReturn`); put it back there to bring it back.
 *
 * A discreet, dismissible referral nudge surfaced at a satisfaction moment (e.g. once a
 * reservation is fully paid). Links to the referral hub. Niveau B — contextual, not a
 * permanent banner.
 */
export const ReferralNudge = ({ className }: ReferralNudgeProps) => {
  const t = useTranslations('dashboard.referrals.nudge');
  const { intl: formatLocale } = useFormatLocale();
  const posthog = usePostHog();
  const hasTrackedView = useRef(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem(REFERRAL_NUDGE_DISMISSED_KEY) === '1'
      );
    } catch {
      return false;
    }
  });

  // Referral rewards are billing credits: no nudge, and no query, when billing is off.
  const { billingEnabled } = useInstanceConfig();

  // Self-contained: the nudge fetches its own reward summary over oRPC so it can be dropped
  // anywhere without threading props through the payment UI. It stays hidden until the
  // (cheap, store-scoped) query resolves, so it never flashes a reward-less teaser.
  const { data: summary } = useQuery({
    ...orpc.dashboard.referral.getRewardSummary.queryOptions({ input: {} }),
    enabled: billingEnabled,
  });

  useEffect(() => {
    if (!summary || hasTrackedView.current) return;

    hasTrackedView.current = true;
    posthog.capture(referralAnalyticsEvents.nudgeViewed, {
      ...referralAnalyticsBaseProperties,
      placement: 'post_payment_reservation_detail',
      reward_kind: summary.rewardKind,
      referrer_reward_free_reservations: summary.referrerReward,
      reward_value_cents: summary.rewardValueCents,
      currency: summary.currency,
      free_reservations_remaining: summary.freeReservationsRemaining,
      free_reservations_granted: summary.freeReservationsGranted,
    });
  }, [posthog, summary]);

  if (!billingEnabled || dismissed || !summary) return null;

  const rewardValue = formatCurrency(
    summary.rewardValueCents / 100,
    summary.currency.toUpperCase(),
    formatLocale,
  );

  const dismiss = () => {
    posthog.capture(referralAnalyticsEvents.nudgeDismissed, {
      ...referralAnalyticsBaseProperties,
      placement: 'post_payment_reservation_detail',
      reward_kind: summary.rewardKind,
      referrer_reward_free_reservations: summary.referrerReward,
      reward_value_cents: summary.rewardValueCents,
      currency: summary.currency,
    });
    setDismissed(true);
    try {
      window.localStorage.setItem(REFERRAL_NUDGE_DISMISSED_KEY, '1');
    } catch {}
  };

  return (
    // A content card on the well, not an alert: an invitation, dismissible.
    <Card
      variant="inset"
      className={cn(
        'gap-l',
        'corner-l edge-s p-xl',
        'border-border',
        'sm:flex-row sm:items-center',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-l sm:items-center">
        <IconTile shape="round" variant="key">
          <Gift className="size-4" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <p className="text-body-m font-medium">{t('title')}</p>
          <p className="text-muted-foreground text-body-s">
            {summary.rewardKind === 'invoice_credit'
              ? t('descriptionInvoiceCredit', { rewardValue })
              : t('description', {
                  count: summary.referrerReward,
                  rewardValue,
                })}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-m sm:shrink-0">
        <Link
          href="/dashboard/settings/referrals"
          onClick={() => {
            posthog.capture(referralAnalyticsEvents.nudgeClicked, {
              ...referralAnalyticsBaseProperties,
              placement: 'post_payment_reservation_detail',
              reward_kind: summary.rewardKind,
              referrer_reward_free_reservations: summary.referrerReward,
              reward_value_cents: summary.rewardValueCents,
              currency: summary.currency,
            });
          }}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-xs',
            'corner-full px-l py-s',
            'text-body-s font-medium',
            'bg-card shadow-hairline text-foreground transition-shadow',
            'hover:shadow-hairline-hover sm:flex-none',
          )}
        >
          {t('cta')}
          <ArrowRight className="h-3 w-3" />
        </Link>
        <button
          type="button"
          onClick={dismiss}
          className="text-muted-foreground hover:text-foreground shrink-0 p-xs transition-colors"
          aria-label={t('dismiss')}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </Card>
  );
};
