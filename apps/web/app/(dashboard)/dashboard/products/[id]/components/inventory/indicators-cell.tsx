'use client';

import { AlertTriangle, StickyNote } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@louez/ui';

import type { ProductInventoryUnit } from '../../queries';

interface IndicatorsCellProps {
  row: ProductInventoryUnit;
}

export const IndicatorsCell = ({ row }: IndicatorsCellProps) => {
  const t = useTranslations('dashboard.inventory.indicators');

  return (
    <TooltipProvider>
      <div className="flex justify-center gap-xs">
        {row.hasConflicts ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="inline-flex h-8 w-8 items-center justify-center corner-s text-warning-ink" />
              }
            >
              <AlertTriangle className="h-4 w-4" />
            </TooltipTrigger>
            <TooltipContent>{t('conflicts')}</TooltipContent>
          </Tooltip>
        ) : null}
        {row.notes ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span className="text-muted-foreground inline-flex h-8 w-8 items-center justify-center corner-s" />
              }
            >
              <StickyNote className="h-4 w-4" aria-label={t('notes')} />
            </TooltipTrigger>
            {/* The note itself, not the word « Notes ». */}
            <TooltipContent className="max-w-xs whitespace-pre-line">{row.notes}</TooltipContent>
          </Tooltip>
        ) : null}
        {!row.hasConflicts && !row.notes ? (
          <span className="text-muted-foreground text-body-m">-</span>
        ) : null}
      </div>
    </TooltipProvider>
  );
};
