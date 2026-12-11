'use client'

import type { ComponentProps, ReactNode } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'

import { Badge, Card } from '@louez/ui'
import { cn } from '@louez/utils'

import { ProductImage } from '@/components/product/product-image'

import type { ProductActions } from './[id]/hooks/use-product-actions'
import { ProductDragHandle, useProductSortable } from './product-drag-handle'
import { ProductRowMenu } from './product-row-menu'
import type { ProductListItem } from './types'
import { formatListQuantity } from './utils/util.product-list'
import { PRODUCT_STATUS_BADGE_VARIANTS } from './utils/util.product-status'

interface ProductsMobileListProps {
  products: ProductListItem[]
  /** Each card starts with a grip that moves it (inside the table's drag provider). */
  canReorder?: boolean
  actions: ProductActions
  canDelete: boolean
  formatPrice: (price: string) => string
  getLinkProps: (product: ProductListItem) => Pick<ComponentProps<typeof Link>, 'href' | 'prefetch' | 'onClick'>
}

/**
 * The list on a phone: one card per product with what the table's hidden
 * columns hold (price, stock, status) under its name. The whole card opens
 * the product; the category is the filter's business.
 */
export const ProductsMobileList = ({
  products,
  canReorder = false,
  actions,
  canDelete,
  formatPrice,
  getLinkProps,
}: ProductsMobileListProps) => {
  const t = useTranslations('dashboard.products')
  const tForm = useTranslations('dashboard.products.form')

  return (
    <Card render={<ul />} className="divide-y overflow-hidden">
      {products.map((product, index) => {
        const status = product.status || 'draft'

        return (
          <SortableItem key={product.id} id={product.id} index={index} canReorder={canReorder}>
            <ProductImage
              src={product.images?.[0]}
              alt={product.name}
              sizes="48px"
              containerClassName="size-12 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-xs">
              <Link
                {...getLinkProps(product)}
                data-product-open={product.id}
                className="line-clamp-2 font-medium outline-none before:absolute before:inset-0"
              >
                {product.name}
              </Link>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-s gap-y-xs text-body-m">
                <span className="font-medium text-foreground tabular-nums">
                  <span className="sr-only">{t('price')} : </span>
                  {formatPrice(product.price)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  <span className="sr-only">{t('quantity')} : </span>
                  {product.stockKind === 'untracked' ? tForm('stockKindUntracked') : formatListQuantity(product)}
                </span>
                <span aria-hidden="true">·</span>
                <Badge variant={PRODUCT_STATUS_BADGE_VARIANTS[status]}>{t(`status.${status}`)}</Badge>
              </p>
            </div>
            <ProductRowMenu
              product={product}
              actions={actions}
              canDelete={canDelete}
              triggerClassName="relative size-11 shrink-0"
            />
          </SortableItem>
        )
      })}
    </Card>
  )
}

/** One card; with reordering on, a grip above the card's link moves it. */
const SortableItem = ({
  id,
  index,
  canReorder,
  children,
}: {
  id: string
  index: number
  canReorder: boolean
  children: ReactNode
}) => {
  const { ref, handleRef, isDragging } = useProductSortable(id, index, !canReorder)

  return (
    <li
      ref={canReorder ? ref : undefined}
      className={cn(
        'relative flex items-center gap-l',
        'py-l ps-l pe-xs',
        'transition-colors',
        'has-[a:focus-visible]:bg-muted active:bg-muted',
        canReorder && 'ps-xs',
        isDragging && 'z-30 bg-background shadow-raised',
      )}
    >
      {canReorder && (
        // Above the link that covers the card, so a press here never opens it.
        <ProductDragHandle handleRef={handleRef} className="relative z-10 -me-m size-8 shrink-0 text-muted-foreground/85" />
      )}
      {children}
    </li>
  )
}
