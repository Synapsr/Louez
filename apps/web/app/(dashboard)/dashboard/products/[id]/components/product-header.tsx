'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';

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
import {
  DetailHeader,
  DetailHeaderActions,
  DetailHeaderContent,
  DetailHeaderLeading,
  DetailHeaderTitle,
} from '@louez/ui/components/page-header';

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
  /**
   * The product's figures (revenue, bookings, use, stock), read on every tab:
   * under the name from `sm`, two by two under the whole header on a phone.
   */
  figures?: ReactNode;
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete?: boolean;
  onBack?: () => void;
}

export const ProductHeader = ({
  product,
  storeSlug,
  readOnly = false,
  figures,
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
          <Copy className="mr-m h-4 w-4" />
          {t('duplicate')}
        </DropdownMenuItem>
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => actions.requestDelete(productForActions)}
            >
              <Trash2 className="mr-m h-4 w-4" />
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
      <div className="sticky top-0 z-40 -mx-xl -mt-xl h-0 sm:-mx-xxl sm:-mt-xxl lg:-mx-[calc(var(--space-xxl)*4/3)]">
        {/* A div, not the primitive's header: the page's own header is the
            landmark. Its h2 keeps the page's single h1. */}
        <DetailHeader
          sticky
          compact
          hidden={!isHeaderScrolledOut}
          render={<div />}
          className="gap-m px-xl sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]"
        >
          <DetailHeaderLeading>
            <Button
              disabled={readOnly && !onBack}
              onClick={onBack}
              render={readOnly || onBack ? undefined : <Link href="/dashboard/products" />}
              variant="ghost"
              size="icon"
              className="-ml-m"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="sr-only">{tCommon('back')}</span>
            </Button>
          </DetailHeaderLeading>
          <DetailHeaderContent>
            <DetailHeaderTitle render={<h2 />}>{product.name}</DetailHeaderTitle>
          </DetailHeaderContent>
          <DetailHeaderActions>{actionsMenu()}</DetailHeaderActions>
        </DetailHeader>
      </div>

      {/* From `sm` a grid: back, photo, the name and status, the actions, all
          centred on the photo's middle; the figures on the next row, from the
          name's left edge to under the actions. The first group's wrapper
          dissolves into it (`contents`). */}
      <div
        ref={headerRef}
        className="flex flex-col gap-l sm:grid sm:grid-cols-[auto_auto_minmax(0,1fr)_auto] sm:items-center sm:gap-x-l sm:gap-y-l"
      >
        <div className="flex min-w-0 items-start gap-m sm:contents">
          <Button
            disabled={readOnly && !onBack}
            onClick={onBack}
            render={readOnly || onBack ? undefined : <Link href="/dashboard/products" />}
            variant="ghost"
            size="icon"
            className="shrink-0 -ml-m mt-xxs sm:mt-zero"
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

          {/* The name with its status beside it (a badge that opens the three
              statuses), the way a record names its state; under them, the
              figures. On a phone the name takes its own line, and the status
              shares the next one with the storefront (as an icon) and the
              menu. Dates live in their tabs (Produit, Historique). */}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-l gap-y-s">
              <h1 className="text-body-l font-heavy wrap-break-word max-sm:basis-full sm:text-body-xxl">
                {product.name}
              </h1>
              <ProductStatusSelect
                status={status}
                onStatusChange={changeStatus}
                disabled={isChanging}
                readOnly={readOnly}
              />
              <div className="ms-auto flex shrink-0 items-center gap-m sm:hidden">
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
        <div className="flex items-center gap-m max-sm:hidden sm:ms-xs">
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
              <ExternalLink className="mr-m h-4 w-4" />
              {tDetail('viewOnStorefront')}
            </Button>
          )}
          {actionsMenu()}
        </div>

        {figures ? (
          // A container: the figures go on one row only when the cell can hold
          // four columns (with the sidebar open on a tablet it could not, and
          // « Taux d'utilisation » ran into « Stock »).
          <div className="@container/figures max-sm:hidden sm:col-span-2 sm:col-start-3">{figures}</div>
        ) : null}
      </div>

      {figures ? <div className="edge-t-s pt-l sm:hidden">{figures}</div> : null}

      {!readOnly && (
        <ProductActionDialogs actions={actions} deleteRedirectTo="/dashboard/products" />
      )}
    </>
  );
};
