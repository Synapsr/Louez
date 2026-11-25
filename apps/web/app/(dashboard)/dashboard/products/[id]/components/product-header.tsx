'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useTranslations } from 'next-intl';
import { ArrowLeft, Copy, ExternalLink, MoreHorizontal, Trash2 } from 'lucide-react';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@louez/ui';

import { ProductImage } from '@/components/product/product-image';

import { useProductActions } from '../hooks/use-product-actions';
import { ProductActionDialogs } from './product-action-dialogs';
import { ProductStatusSelect } from './product-status-select';
import { useProductStatusChange } from './use-product-status-change';

/**
 * True once the observed element has fully scrolled out of view. Drives the
 * compact sticky bar, which lives outside the flow so toggling it never
 * changes the page height (a height change would shift the scroll position
 * and re-trigger the observer, producing a flicker loop).
 */
function useIsScrolledOut(ref: React.RefObject<HTMLElement | null>) {
  const [isScrolledOut, setIsScrolledOut] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(([entry]) => {
      setIsScrolledOut(entry ? !entry.isIntersecting : false);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [ref]);

  return isScrolledOut;
}

interface ProductHeaderProps {
  product: {
    id: string;
    name: string;
    images: string[] | null;
    status: 'draft' | 'active' | 'archived' | null;
    /** Not shown: the categories are edited in the Produit tab. */
    categories?: Array<{ id: string; name: string }>;
  };
  storeSlug: string;
  readOnly?: boolean;
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete?: boolean;
  onBack?: () => void;
}

export const ProductHeader = ({
  product,
  storeSlug,
  readOnly = false,
  canDelete = true,
  onBack,
}: ProductHeaderProps) => {
  const headerRef = useRef<HTMLDivElement>(null);
  const t = useTranslations('dashboard.products');
  const tDetail = useTranslations('dashboard.products.detail');
  const tCommon = useTranslations('common');

  const actions = useProductActions({ readOnly });
  const { status, changeStatus, isChanging } = useProductStatusChange(actions, product);

  const image = product.images?.[0];
  const isHeaderScrolledOut = useIsScrolledOut(headerRef);
  // Only an active product has a storefront page.
  const storefrontHref = status === 'active' ? `/${storeSlug}/product/${product.id}` : null;
  const productForActions = { id: product.id, name: product.name, status };

  const actionsMenu = (className?: string) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className={className}
            disabled={readOnly || actions.isLoading}
          />
        }
      >
        <MoreHorizontal className="h-4 w-4" />
        <span className="sr-only">{tCommon('actions')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* What the header does not already show: editing is in the tabs,
            the storefront link beside this menu. */}
        <DropdownMenuItem onClick={() => actions.handleDuplicate(productForActions)}>
          <Copy className="mr-2 h-4 w-4" />
          {t('duplicate')}
        </DropdownMenuItem>
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => actions.requestDelete(productForActions)}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {tCommon('delete')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <>
      {/* Compact sticky bar. The wrapper is zero-height and sticks to the top
          of the dashboard scroll area; negative margins cancel the layout
          padding so the bar spans the full content width, flush with the top.
          `z-40` keeps it above the timeline's own sticky header (`z-30`). */}
      <div className="sticky top-0 z-40 -mx-4 -mt-4 h-0 sm:-mx-6 sm:-mt-6 lg:-mx-8">
        <div
          hidden={!isHeaderScrolledOut}
          className="bg-background flex items-center gap-2 border-b px-4 py-2 shadow-xs sm:px-6 lg:px-8"
        >
          <Button
            disabled={readOnly && !onBack}
            onClick={onBack}
            render={readOnly || onBack ? undefined : <Link href="/dashboard/products" />}
            variant="ghost"
            size="icon"
            className="-ml-2 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">{tCommon('back')}</span>
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">
            {product.name}
          </h2>
          <div className="flex shrink-0 items-center gap-2">{actionsMenu()}</div>
        </div>
      </div>

      <div
        ref={headerRef}
        className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
      >
        <div className="flex min-w-0 items-start gap-2 sm:gap-3">
          <Button
            disabled={readOnly && !onBack}
            onClick={onBack}
            render={readOnly || onBack ? undefined : <Link href="/dashboard/products" />}
            variant="ghost"
            size="icon"
            className="shrink-0 -ml-2 mt-0.5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="sr-only">{tCommon('back')}</span>
          </Button>

          <ProductImage
            src={image}
            alt={product.name}
            sizes="56px"
            containerClassName="aspect-square size-11 shrink-0 sm:size-14"
          />

          {/* The name, and under it the status: a badge that opens the three
              statuses. Dates live in their tabs (Produit, Historique). */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <h1 className="text-lg font-bold tracking-tight wrap-break-word sm:text-2xl">
              {product.name}
            </h1>
            {/* Phone: the storefront (as an icon) and the menu share the
                status's line, so the tabs come up a row. */}
            <div className="flex items-center justify-between gap-2">
              <ProductStatusSelect
                status={status}
                onStatusChange={changeStatus}
                disabled={isChanging}
                readOnly={readOnly}
              />
              <div className="flex shrink-0 items-center gap-2 sm:hidden">
                {storefrontHref && (
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11"
                    disabled={readOnly}
                    aria-label={tDetail('viewOnStorefront')}
                    render={
                      readOnly ? undefined : (
                        <a href={storefrontHref} target="_blank" rel="noopener noreferrer" />
                      )
                    }
                  >
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                )}
                {actionsMenu('size-11')}
              </div>
            </div>
          </div>
        </div>

        {/* From `sm`: the storefront link and the menu on the right. */}
        <div className="flex items-center gap-2 max-sm:hidden sm:shrink-0">
          {storefrontHref && (
            <Button
              variant="outline"
              disabled={readOnly}
              render={
                readOnly ? undefined : (
                  <a href={storefrontHref} target="_blank" rel="noopener noreferrer" />
                )
              }
            >
              <ExternalLink className="mr-2 h-4 w-4" />
              {tDetail('viewOnStorefront')}
            </Button>
          )}
          {actionsMenu()}
        </div>
      </div>

      {!readOnly && (
        <ProductActionDialogs actions={actions} deleteRedirectTo="/dashboard/products" />
      )}
    </>
  );
};
