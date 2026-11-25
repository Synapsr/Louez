'use client';

import { useTranslations } from 'next-intl';

import { PanelSegmentedControl } from '@/components/online-store/panel/panel-segmented-control';
import { cn } from '@louez/utils';

export type ProductStatus = 'active' | 'draft' | 'archived';

const STATUSES = ['active', 'draft', 'archived'] as const satisfies readonly ProductStatus[];

/** Literal keys, so next-intl keeps checking them against `messages/*.json`. */
const STATUS_COPY = {
  active: { label: 'statusActive', description: 'statusActiveDescription' },
  draft: { label: 'statusDraft', description: 'statusDraftDescription' },
  archived: { label: 'statusArchived', description: 'statusArchivedDescription' },
} as const;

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
 * The product's status, shown and changed in one place: one strip
 * « Actif | Brouillon | Archivé » (the form's segmented control), each choice
 * saying what it means in a tooltip. Archiving still goes through its
 * confirmation.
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
    <div className={cn('min-w-0', className)}>
      <PanelSegmentedControl
        aria-label={t('status.title')}
        value={status}
        disabled={disabled || readOnly}
        onChange={(value) => {
          if (isProductStatus(value) && value !== status) onStatusChange(value);
        }}
        options={STATUSES.map((option) => ({
          value: option,
          label: tForm(STATUS_COPY[option].label),
          hint: tForm(STATUS_COPY[option].description),
        }))}
      />
    </div>
  );
};
