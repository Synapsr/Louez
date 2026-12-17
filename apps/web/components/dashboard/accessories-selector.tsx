'use client';

import { useMemo } from 'react';

import Link from 'next/link';

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { GripVertical, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Button,
  InputQuantity,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@louez/ui';
import { PlusIcon } from '@louez/ui/icons';
import { SegmentedControl, SegmentedControlItem } from '@louez/ui/components/segmented-control';
import { cn, formatCurrency } from '@louez/utils';

import { CartGlassIcon, ProductGlassIcon } from '@louez/ui/icons/glass';

import { AccessoriesPickerDialog } from '@/components/dashboard/accessories-picker-dialog';
import { GlassIllustration } from '@/components/dashboard/shared/glass-illustration';
import { ProductImage } from '@/components/product/product-image';

import type { ProductAccessoryLinkInput } from '@louez/validations';

interface Product {
  id: string;
  name: string;
  price: string;
  images: string[] | null;
}

interface AccessoriesSelectorProps {
  availableProducts: Product[];
  value: ProductAccessoryLinkInput[];
  onChange: (links: ProductAccessoryLinkInput[]) => void;
  currency?: string;
  disabled?: boolean;
  /**
   * With nothing chosen: `line`, a light dashed line in a long form (creation);
   * `page`, the empty state of a tab that holds only this list (the product
   * page's Accessoires).
   */
  emptyPresentation?: 'line' | 'page';
  /**
   * The picker, opened by the empty state's own button here, or by
   * `AccessoriesAddButton` in the section's title row once the list has a line.
   */
  pickerOpen: boolean;
  onPickerOpenChange: (open: boolean) => void;
  /** Each accessory's name opens its own product page (the product page's tab). */
  getProductHref?: (productId: string) => string;
}

/**
 * « Ajouter un accessoire », a real button as the other sections' actions
 * (outline, small, the plus before the words): top right of the section's
 * title row, or beside the « none chosen » line of the long form.
 */
export function AccessoriesAddButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations('dashboard.products.form');

  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick} disabled={disabled}>
      <PlusIcon data-slot="icon" />
      {t('addAccessory')}
    </Button>
  );
}

/**
 * One accessory on one line: the handle to reorder it (mouse, finger or
 * keyboard), its picture, name and price, whether it is required (and then
 * how many per rented unit), and the bin. On a phone the required controls
 * take the line under the name.
 */
function AccessoryRow({
  link,
  product,
  index,
  currency,
  disabled,
  href,
  onChange,
  onRemove,
}: {
  link: ProductAccessoryLinkInput;
  product: Product;
  index: number;
  currency: string;
  disabled: boolean;
  href?: string;
  onChange: (patch: Partial<Omit<ProductAccessoryLinkInput, 'accessoryId'>>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('dashboard.products.form');
  const tProducts = useTranslations('dashboard.products');
  const tCommon = useTranslations('common');
  const { ref, handleRef, isDragging } = useSortable({
    id: product.id,
    index,
    disabled,
    transition: { duration: 160, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', idle: false },
  });

  return (
    <div
      ref={ref}
      className={cn(
        'flex flex-wrap items-center gap-x-l gap-y-m',
        // One 16px inset all round, read on the handle's and the bin's
        // glyphs (their 32px hit areas hang 8px into it).
        'px-xl py-xl',
        'bg-background transition-colors hover:bg-muted/40',
        // Room under the stepper for « par unité louée », clear of the rule.
        link.required && 'sm:pb-[calc(var(--space-xxl)*1.25)]',
        isDragging && 'relative z-10 corner-m shadow-raised ring-2 ring-ring/25',
      )}
    >
      <button
        ref={handleRef}
        type="button"
        aria-label={`${tProducts('reorder')} — ${product.name}`}
        disabled={disabled}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 -ms-m flex size-8 shrink-0 cursor-grab touch-none items-center justify-center corner-s outline-none focus-visible:ring-2 active:cursor-grabbing disabled:cursor-default"
      >
        <GripVertical className="size-4" />
      </button>

      {/* 4:3 as every product picture, 40px high whatever the line. */}
      <ProductImage
        src={product.images?.[0]}
        alt={product.name}
        sizes="56px"
        containerClassName="h-10 shrink-0 rounded-md"
      />

      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-body-m font-medium sm:truncate">
          {href ? (
            <Link href={href} className="hover:underline focus-visible:underline outline-none">
              {product.name}
            </Link>
          ) : (
            product.name
          )}
        </p>
        <p className="text-muted-foreground text-body-s tabular-nums">
          {formatCurrency(parseFloat(product.price), currency)}
        </p>
      </div>

      {/* How many, then whether it is suggested or required: one control that
          names the state (each choice says what it means in a tooltip). On a
          computer the quantity has a fixed slot, empty while suggested, so
          every control sits at the same place. On a phone the controls wrap
          under the name, past the handle and the photo. */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-l gap-y-m [--accessory-text-inset:calc(var(--space-xxl)+var(--space-l)*2+2.5rem*4/3)] max-sm:order-last max-sm:basis-full max-sm:ps-(--accessory-text-inset) sm:grid sm:grid-cols-[7rem_auto]">
        <div className="flex justify-end max-sm:order-last">
          {link.required ? (
            // « par unité louée » hangs under the stepper without taking part
            // in the line's centring: stepper, control and bin share one axis.
            <div className="relative w-fit max-sm:mb-xl">
              <InputQuantity
                variant="field"
                value={link.quantity}
                onChange={(next) => onChange({ quantity: next })}
                min={1}
                disabled={disabled}
                ariaLabel={t('accessoryQuantity')}
              />
              <span className={cn(
                'absolute top-full left-1/2',
                'mt-xxs',
                'text-body-s whitespace-nowrap',
                'text-muted-foreground -translate-x-1/2',
              )}>
                {t('accessoryQuantityPerUnit')}
              </span>
            </div>
          ) : null}
        </div>
        <SegmentedControl
          fullWidth
          aria-label={product.name}
          value={link.required ? 'required' : 'suggested'}
          onValueChange={(next) => onChange({ required: next === 'required' })}
          disabled={disabled}
        >
          <Tooltip>
            <TooltipTrigger
              render={
                <SegmentedControlItem value="suggested">
                  {t('accessorySuggested')}
                </SegmentedControlItem>
              }
            />
            <TooltipContent>{t('accessoryOptionalHint')}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger
              render={
                <SegmentedControlItem value="required">
                  {t('accessoryRequired')}
                </SegmentedControlItem>
              }
            />
            <TooltipContent>{t('accessoryRequiredHint')}</TooltipContent>
          </Tooltip>
        </SegmentedControl>
      </div>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive -me-m size-8 shrink-0"
              onClick={onRemove}
              disabled={disabled}
              aria-label={`${tCommon('remove')} — ${product.name}`}
            />
          }
        >
          <Trash2 className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{tCommon('remove')}</TooltipContent>
      </Tooltip>
    </div>
  );
}

export function AccessoriesSelector({
  availableProducts,
  value,
  onChange,
  currency = 'EUR',
  disabled = false,
  emptyPresentation = 'line',
  pickerOpen,
  onPickerOpenChange,
  getProductHref,
}: AccessoriesSelectorProps) {
  const t = useTranslations('dashboard.products.form');
  const tDetail = useTranslations('dashboard.products.detail.info');

  // Pair each link with its catalog entry; links pointing at a product that is
  // no longer selectable (archived, deleted) are dropped from the display.
  const selectedLinks = useMemo(() => {
    return value.flatMap((link) => {
      const product = availableProducts.find((p) => p.id === link.accessoryId);
      return product ? [{ link, product }] : [];
    });
  }, [value, availableProducts]);

  const selectedIds = useMemo(
    () => value.map((link) => link.accessoryId),
    [value],
  );

  const handleRemove = (productId: string) => {
    onChange(value.filter((link) => link.accessoryId !== productId));
  };

  // The picker toggles a link on and off; a product added back starts from the
  // default "suggested, one per unit" link again.
  const handleToggle = (productId: string) => {
    if (value.some((link) => link.accessoryId === productId)) {
      handleRemove(productId);
      return;
    }

    onChange([...value, { accessoryId: productId, required: false, quantity: 1 }]);
  };

  const handleLinkChange = (
    productId: string,
    patch: Partial<Omit<ProductAccessoryLinkInput, 'accessoryId'>>,
  ) => {
    onChange(
      value.map((link) =>
        link.accessoryId === productId ? { ...link, ...patch } : link,
      ),
    );
  };

  // Reordered among the links shown; links to products no longer offered
  // (archived, deleted) keep their place after them.
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.canceled) return;
    const { source } = event.operation;
    if (!isSortable(source) || source.initialIndex === source.index) return;
    const shown = selectedLinks.map(({ link }) => link);
    const [moved] = shown.splice(source.initialIndex, 1);
    if (!moved) return;
    shown.splice(source.index, 0, moved);
    const shownIds = new Set(shown.map((link) => link.accessoryId));
    onChange([...shown, ...value.filter((link) => !shownIds.has(link.accessoryId))]);
  };

  const isEmpty = selectedLinks.length === 0;
  const isEmptyPage = isEmpty && emptyPresentation === 'page';

  const cannotAdd = disabled || availableProducts.length === 0;
  const openPicker = () => onPickerOpenChange(true);

  // The dialog keeps one place in the tree in every state: choosing the first
  // accessory turns the empty state into the list without closing it. Once
  // the list has a line, its button sits in the section's title row.
  return (
    <div className="space-y-l">
      {isEmptyPage ? (
        <>
          <AccessoriesEmptyIntro
            title={tDetail('noAccessories')}
            description={t('accessoriesDescription')}
          />
          <div className="flex justify-center pb-xxl">
            <Button type="button" onClick={openPicker} disabled={cannotAdd}>
              <PlusIcon data-slot="icon" />
              {t('addAccessory')}
            </Button>
          </div>
        </>
      ) : isEmpty ? (
        // In a long form: a light dashed line saying none is chosen yet, the
        // button to add one beside it.
        <div className="flex flex-wrap items-center justify-between gap-x-xl gap-y-xs corner-l edge-s border-dashed px-xl py-l">
          <p className="text-muted-foreground text-body-m">
            {t('accessoriesSelectedCount', { count: 0 })}
          </p>
          <AccessoriesAddButton onClick={openPicker} disabled={cannotAdd} />
        </div>
      ) : (
        <DragDropProvider onDragEnd={handleDragEnd}>
          <div className="bg-background divide-y overflow-hidden corner-l edge-s">
            {selectedLinks.map(({ link, product }, index) => (
              <AccessoryRow
                key={product.id}
                link={link}
                product={product}
                index={index}
                currency={currency}
                disabled={disabled}
                href={getProductHref?.(product.id)}
                onChange={(patch) => handleLinkChange(product.id, patch)}
                onRemove={() => handleRemove(product.id)}
              />
            ))}
          </div>
        </DragDropProvider>
      )}

      <AccessoriesPickerDialog
        options={availableProducts}
        selectedIds={selectedIds}
        onToggle={handleToggle}
        currency={currency}
        disabled={disabled}
        open={pickerOpen}
        onOpenChange={onPickerOpenChange}
      />
    </div>
  );
}

/**
 * What an accessory is, for a product that has none yet: the Lagon glass
 * illustration (the product, a smaller one beside it, the cart where the
 * customer meets it), then the sentence the form already uses.
 */
export function AccessoriesEmptyIntro({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className={cn(
      'flex flex-col items-center gap-xxl',
      'px-xl pt-[calc(var(--space-xxl)*5/3)]',
      'text-center',
      'sm:pt-[calc(var(--space-xxl)*7/3)]',
    )}>
      <GlassIllustration
        main={ProductGlassIcon}
        companions={[ProductGlassIcon, CartGlassIcon]}
        size="sm"
      />
      <div className="animate-enter flex max-w-md flex-col items-center gap-s [animation-delay:80ms]">
        <h3 className="text-body-l font-heavy text-balance">{title}</h3>
        <p className="text-muted-foreground text-body-m text-balance">{description}</p>
      </div>
    </div>
  );
}
