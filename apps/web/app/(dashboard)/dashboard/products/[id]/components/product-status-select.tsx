'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Badge, Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@louez/ui';
import { cn } from '@louez/utils';

export type ProductStatus = 'active' | 'draft' | 'archived';

const STATUSES = ['active', 'draft', 'archived'] as const satisfies readonly ProductStatus[];

/** Literal keys, so next-intl keeps checking them against `messages/*.json`. */
const STATUS_COPY = {
  active: { label: 'statusActive', description: 'statusActiveDescription' },
  draft: { label: 'statusDraft', description: 'statusDraftDescription' },
  archived: { label: 'statusArchived', description: 'statusArchivedDescription' },
} as const;

/** The status badges of the product list and of main's header. */
const STATUS_VARIANTS = {
  active: 'success',
  draft: 'pending',
  archived: 'expired',
} as const satisfies Record<ProductStatus, string>;

const STATUS_DOTS: Record<ProductStatus, string> = {
  active: 'bg-badge-success-foreground',
  draft: 'bg-badge-pending-foreground',
  archived: 'bg-badge-expired-foreground',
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
 * The product's status under its name: the status badge, with a chevron, that
 * opens the three statuses, each with what it means. Archiving still goes
 * through its confirmation.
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
  const label = tForm(STATUS_COPY[status].label);

  return (
    <Menu>
      <MenuTrigger
        disabled={disabled || readOnly}
        aria-label={`${t('status.title')} : ${label}`}
        render={
          <Badge
            variant={STATUS_VARIANTS[status]}
            size="lg"
            className={cn('gap-1.5', className)}
            render={<button type="button" />}
          />
        }
      >
        {label}
        {readOnly ? null : <ChevronDown aria-hidden className="size-3.5" />}
      </MenuTrigger>
      <MenuPopup align="start" className="w-64 max-w-[calc(100vw-2rem)]">
        <MenuRadioGroup
          value={status}
          onValueChange={(value) => {
            if (isProductStatus(value) && value !== status) onStatusChange(value);
          }}
        >
          {STATUSES.map((option) => (
            <MenuRadioItem key={option} value={option} closeOnClick className="items-start py-2">
              <span className="flex items-start gap-2.5">
                <span
                  aria-hidden
                  className={cn('mt-1.5 size-2 shrink-0 rounded-full', STATUS_DOTS[option])}
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm">{tForm(STATUS_COPY[option].label)}</span>
                  <span className="text-muted-foreground text-xs font-normal">
                    {tForm(STATUS_COPY[option].description)}
                  </span>
                </span>
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
};
