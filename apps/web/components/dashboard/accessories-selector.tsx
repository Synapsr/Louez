'use client';

import { useMemo } from 'react';

import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { GripVertical, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  Button,
  InputQuantity,
  Label,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@louez/ui';
import { cn, formatCurrency } from '@louez/utils';

import { AccessoriesPickerDialog } from '@/components/dashboard/accessories-picker-dialog';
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
}

/** A small switch drawn on or off: the key of the legend under the list. */
function SwitchGlyph({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex h-3.5 w-6 shrink-0 rounded-full transition-colors',
        on ? 'bg-primary' : 'bg-input',
      )}
    >
      <span
        className={cn(
          'bg-background absolute top-0.5 size-2.5 rounded-full shadow-xs',
          on ? 'right-0.5' : 'left-0.5',
        )}
      />
    </span>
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
        'bg-background flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5',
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
        <p className="truncate text-sm font-medium">{product.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {formatCurrency(parseFloat(product.price), currency)}
        </p>
      </div>

      {/* Required, then how many: on the same line on a computer. */}
      <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2 max-sm:order-last max-sm:basis-full max-sm:ps-[5.25rem]">
        <div className="flex items-center gap-2">
          <Switch
            id={`accessory-required-${product.id}`}
            checked={link.required}
            onCheckedChange={(checked) => onChange({ required: checked })}
            disabled={disabled}
          />
          <Label htmlFor={`accessory-required-${product.id}`} className="font-normal">
            {t('accessoryRequired')}
          </Label>
        </div>
        {link.required ? (
          <div className="flex items-center gap-2">
            <InputQuantity
              variant="field"
              value={link.quantity}
              onChange={(next) => onChange({ quantity: next })}
              min={1}
              disabled={disabled}
              ariaLabel={t('accessoryQuantity')}
            />
            <span className="text-muted-foreground text-xs">
              {t('accessoryQuantityPerUnit')}
            </span>
          </div>
        ) : null}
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
}: AccessoriesSelectorProps) {
  const t = useTranslations('dashboard.products.form');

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

  const picker = (
    <AccessoriesPickerDialog
      options={availableProducts}
      selectedIds={selectedIds}
      onToggle={handleToggle}
      currency={currency}
      disabled={disabled}
    />
  );

  const isEmpty = selectedLinks.length === 0;

  // The picker keeps one place in the tree in both states: choosing the first
  // accessory turns the empty line into the list without closing the picker.
  return (
    <div className="space-y-3">
      {isEmpty ? null : (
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

          {/* What « Requis » does, said once for the whole list. */}
          <div className="text-muted-foreground flex flex-col gap-1 text-xs">
            <p className="flex items-center gap-2">
              <SwitchGlyph on />
              {t('accessoryRequiredHint')}
            </p>
            <p className="flex items-center gap-2">
              <SwitchGlyph on={false} />
              {t('accessoryOptionalHint')}
            </p>
          </div>
        </>
      )}

      {/* Empty: a light dashed line saying none is chosen yet, the way to add
          one beside it. Then the same link under the list. */}
      <div
        className={cn(
          isEmpty
            ? 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-dashed px-4 py-2.5'
            : 'flex',
        )}
      >
        {isEmpty ? (
          <p className="text-muted-foreground text-sm">
            {t('accessoriesSelectedCount', { count: 0 })}
          </p>
        ) : null}
        {picker}
      </div>
    </div>
  );
}
