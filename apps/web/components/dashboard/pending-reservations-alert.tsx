'use client';

import Link from 'next/link';

import { ArrowRight, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@louez/utils';

import { DashboardIconTile } from '@/components/dashboard/shared/dashboard-icon-tile';
import { useReservationPolling } from '@/contexts/reservation-polling-context';

interface PendingReservationsAlertProps {
  className?: string;
  onNavigate?: () => void;
}

export function PendingReservationsAlert({
  className,
  onNavigate,
}: PendingReservationsAlertProps) {
  const { pendingCount } = useReservationPolling();
  const t = useTranslations('dashboard.pendingAlert');

  // Don't show if no pending reservations
  if (pendingCount === 0) return null;

  return (
    <Link
      href="/dashboard/reservations?status=pending"
      onClick={onNavigate}
      className={cn(
        'group flex items-center gap-3 rounded-xl p-2 transition-all duration-200',
        // A white card like the referral widget: the pending tile and the
        // count say "waiting", no orange wash.
        'bg-card shadow-hairline hover:shadow-hairline-hover',
        'animate-in fade-in slide-in-from-bottom-2 duration-300',
        className,
      )}
    >
      {/* Icon with pulse animation */}
      <div className="relative">
        <DashboardIconTile icon={Clock} accent="pending" />
        {/* Pulse indicator */}
        <span className="absolute -top-1 -right-1 flex h-4 w-4">
          <span className="bg-notification absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 motion-reduce:animate-none" />
          <span className="bg-notification text-notification-foreground relative inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold">
            {pendingCount > 9 ? '9+' : pendingCount}
          </span>
        </span>
      </div>

      {/* Text */}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">
          {pendingCount === 1
            ? t('singlePending')
            : t('multiplePending', { count: pendingCount })}
        </p>
        {/*  <p className="text-xs text-muted-foreground">
          {t('clickToView')}
        </p> */}
      </div>

      {/* Arrow */}
      <ArrowRight className="text-muted-foreground h-4 w-4 transition-transform group-hover:translate-x-1" />
    </Link>
  );
}
