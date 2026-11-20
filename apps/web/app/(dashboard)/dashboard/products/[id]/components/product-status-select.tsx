'use client';

import { useTranslations } from 'next-intl';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@louez/ui';
import { cn } from '@louez/utils';

export type ProductStatus = 'active' | 'draft' | 'archived';

const STATUSES = ['active', 'draft', 'archived'] as const satisfies readonly ProductStatus[];

/** Literal keys, so next-intl keeps checking them against `messages/*.json`. */
const STATUS_COPY = {
  active: { label: 'statusActive', description: 'statusActiveDescription' },
  draft: { label: 'statusDraft', description: 'statusDraftDescription' },
  archived: { label: 'statusArchived', description: 'statusArchivedDescription' },
} as const;

/** Same tones as the status badges of the products list. */
const DOT_CLASS: Record<ProductStatus, string> = {
  active: 'bg-badge-success-foreground',
  draft: 'bg-badge-pending-foreground',
  archived: 'bg-muted-foreground/60',
};

const isProductStatus = (value: unknown): value is ProductStatus =>
  STATUSES.some((status) => status === value);

interface ProductStatusSelectProps {
  status: ProductStatus;
  onStatusChange: (status: ProductStatus) => void;
  disabled?: boolean;
  /** Shows the status without letting it change (landing demos). */
  readOnly?: boolean;
  className?: string;
}

/**
 * The product's status, shown and changed in one place: the trigger reads
 * like the badge it replaces, the options say what each status means.
 */
export const ProductStatusSelect = ({
  status,
  onStatusChange,
  disabled = false,
  readOnly = false,
  className,
}: ProductStatusSelectProps) => {
  const t = useTranslations('dashboard.products');
  const tForm = useTranslations('dashboard.products.form');

  return (
    <Select
      value={status}
      disabled={disabled}
      readOnly={readOnly}
      onValueChange={(value) => {
        if (isProductStatus(value) && value !== status) onStatusChange(value);
      }}
    >
      <SelectTrigger
        aria-label={t('status.title')}
        className={cn('w-auto min-w-0 max-sm:min-h-11', className)}
      >
        <SelectValue>
          <span className="flex min-w-0 items-center gap-2">
            <span aria-hidden className={cn('size-2 shrink-0 rounded-full', DOT_CLASS[status])} />
            <span className="font-medium">{tForm(STATUS_COPY[status].label)}</span>
            <span className="text-muted-foreground truncate text-xs">
              {tForm(STATUS_COPY[status].description)}
            </span>
          </span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {STATUSES.map((option) => (
          <SelectItem key={option} value={option} label={tForm(STATUS_COPY[option].label)}>
            <span className="flex items-start gap-2.5 py-0.5">
              <span
                aria-hidden
                className={cn('mt-1.5 size-2 shrink-0 rounded-full', DOT_CLASS[option])}
              />
              <span className="grid">
                <span className="font-medium">{tForm(STATUS_COPY[option].label)}</span>
                <span className="text-muted-foreground text-xs">
                  {tForm(STATUS_COPY[option].description)}
                </span>
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};
