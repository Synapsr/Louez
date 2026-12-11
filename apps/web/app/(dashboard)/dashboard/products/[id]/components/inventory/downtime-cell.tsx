'use client';

import { useTranslations } from 'next-intl';

import { formatDateTime } from '@/lib/utils';
import { useFormatLocale } from '@/hooks/use-format-locale';

import type { InventoryDowntimeSummary } from '../../queries';

interface DowntimeCellProps {
  currentDowntime: InventoryDowntimeSummary | null;
  nextDowntime: InventoryDowntimeSummary | null;
}

export const DowntimeCell = ({
  currentDowntime,
  nextDowntime,
}: DowntimeCellProps) => {
  const t = useTranslations('dashboard.inventory');
  const { intl: formatLocale } = useFormatLocale();
  const tReasons = useTranslations('dashboard.inventory.downtimeReasons');

  if (currentDowntime) {
    return (
      <div className="space-y-xs">
        <p className="text-body-m font-medium">
          {t('downtime.current', {
            reason: tReasons(currentDowntime.reason),
          })}
        </p>
        <p className="text-muted-foreground text-body-s">
          {currentDowntime.endsAt
            ? t('downtime.until', {
                date: formatDateTime(currentDowntime.endsAt, formatLocale),
              })
            : t('downtime.openEnded')}
        </p>
      </div>
    );
  }

  if (nextDowntime) {
    return (
      <div className="space-y-xs">
        <p className="text-body-m">
          {t('downtime.next', {
            reason: tReasons(nextDowntime.reason),
          })}
        </p>
        <p className="text-muted-foreground text-body-s">
          {formatDateTime(nextDowntime.startsAt, formatLocale)}
        </p>
      </div>
    );
  }

  return (
    <span className="text-muted-foreground text-body-m">{t('downtime.none')}</span>
  );
};
