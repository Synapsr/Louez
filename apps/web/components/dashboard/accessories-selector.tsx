'use client';

import { useMemo } from 'react';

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
import { cn, formatCurrency } from '@louez/utils';

import { CartGlassIcon, ProductGlassIcon } from '@louez/ui/icons/glass';

import { AccessoriesPickerDialog } from '@/components/dashboard/accessories-picker-dialog';
import { GlassIllustration } from '@/components/dashboard/shared/glass-illustration';
import { PanelSegmentedControl } from '@/components/online-store/panel/panel-segmented-control';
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
  onChange,
  onRemove,
}: {
  link: ProductAccessoryLinkInput;
  product: Product;
  index: number;
  currency: string;
  disabled: boolean;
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
        'bg-background flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-4',
        // Room under the stepper for « par unité louée », clear of the rule.
        link.required && 'sm:pb-7',
        isDragging && 'relative z-10 rounded-lg shadow-lg ring-2 ring-ring/25',
      )}
    >
      <button
        ref={handleRef}
        type="button"
        aria-label={`${tProducts('reorder')} — ${product.name}`}
        disabled={disabled}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 -mx-1 flex size-8 cursor-grab touch-none items-center justify-center rounded-md outline-none focus-visible:ring-2 active:cursor-grabbing disabled:cursor-default"
      >
        <GripVertical className="size-4" />
      </button>

      <ProductImage
        src={product.images?.[0]}
        alt={product.name}
        sizes="40px"
        containerClassName="aspect-square size-10 shrink-0 rounded-md"
      />

      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-sm font-medium sm:truncate">{product.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {formatCurrency(parseFloat(product.price), currency)}
        </p>
      </div>

      {/* How many, then whether it is suggested or required: one control that
          names the state (each choice says what it means in a tooltip). On a
          computer the quantity has a fixed slot, empty while suggested, so
          every control sits at the same place. */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 max-sm:order-last max-sm:basis-full max-sm:ps-[5.25rem] sm:grid sm:grid-cols-[7rem_auto]">
        <div className="flex justify-end max-sm:order-last">
          {link.required ? (
            // « par unité louée » hangs under the stepper without taking part
            // in the line's centring: stepper, control and bin share one axis.
            <div className="relative w-fit max-sm:mb-4">
              <InputQuantity
                variant="field"
                value={link.quantity}
                onChange={(next) => onChange({ quantity: next })}
                min={1}
                disabled={disabled}
                ariaLabel={t('accessoryQuantity')}
              />
              <span className="text-muted-foreground absolute top-full left-1/2 mt-0.5 -translate-x-1/2 text-[11px] leading-tight whitespace-nowrap">
                {t('accessoryQuantityPerUnit')}
              </span>
            </div>
          ) : null}
        </div>
        <PanelSegmentedControl
          aria-label={product.name}
          value={link.required ? 'required' : 'suggested'}
          onChange={(next) => onChange({ required: next === 'required' })}
          disabled={disabled}
          options={[
            {
              value: 'suggested',
              label: t('accessorySuggested'),
              hint: t('accessoryOptionalHint'),
            },
            {
              value: 'required',
              label: t('accessoryRequired'),
              hint: t('accessoryRequiredHint'),
            },
          ]}
        />
      </div>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-destructive size-8 shrink-0"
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

  const picker = (
    <AccessoriesPickerDialog
      options={availableProducts}
      selectedIds={selectedIds}
      onToggle={handleToggle}
      currency={currency}
      disabled={disabled}
      trigger={isEmptyPage ? 'button' : 'link'}
    />
  );


  // The picker keeps one place in the tree in both states: choosing the first
  // accessory turns the empty line into the list without closing the picker.
  return (
    <div className="space-y-3">
      {isEmptyPage ? (
        <AccessoriesEmptyIntro
          title={tDetail('noAccessories')}
          description={t('accessoriesDescription')}
        />
      ) : isEmpty ? null : (
        <>
          <DragDropProvider onDragEnd={handleDragEnd}>
            <div className="bg-background divide-y overflow-hidden rounded-xl border">
              {selectedLinks.map(({ link, product }, index) => (
                <AccessoryRow
                  key={product.id}
                  link={link}
                  product={product}
                  index={index}
                  currency={currency}
                  disabled={disabled}
                  onChange={(patch) => handleLinkChange(product.id, patch)}
                  onRemove={() => handleRemove(product.id)}
                />
              ))}
            </div>
          </DragDropProvider>

        </>
      )}

      {/* Empty, in a long form: a light dashed line saying none is chosen yet,
          the way to add one beside it. Empty, as a tab of its own: the intro
          above, the same picker as its button. Then the same link under the
          list. */}
      <div
        className={cn(
          isEmptyPage
            ? 'flex justify-center pb-6'
            : isEmpty
              ? 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-dashed px-4 py-2.5'
              : 'flex',
        )}
      >
        {isEmpty && !isEmptyPage ? (
          <p className="text-muted-foreground text-sm">
            {t('accessoriesSelectedCount', { count: 0 })}
          </p>
        ) : null}
        {picker}
      </div>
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
    <div className="flex flex-col items-center gap-6 px-4 pt-10 text-center sm:pt-14">
      <GlassIllustration
        main={ProductGlassIcon}
        companions={[ProductGlassIcon, CartGlassIcon]}
        size="sm"
      />
      <div className="animate-enter flex max-w-md flex-col items-center gap-1.5 [animation-delay:80ms]">
        <h3 className="text-lg font-bold tracking-tight text-balance">{title}</h3>
        <p className="text-muted-foreground text-sm text-balance">{description}</p>
      </div>
    </div>
  );
}
