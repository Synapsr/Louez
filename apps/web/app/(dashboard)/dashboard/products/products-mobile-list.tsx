'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'

import { Badge, Card } from '@louez/ui'

import { ProductImage } from '@/components/product/product-image'

import type { ProductActions } from './[id]/hooks/use-product-actions'
import { ProductRowMenu } from './product-row-menu'
import type { ProductListItem } from './types'
import { formatListQuantity } from './utils/util.product-list'
import { PRODUCT_STATUS_BADGE_VARIANTS } from './utils/util.product-status'

interface ProductsMobileListProps {
  products: ProductListItem[]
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
  actions,
  canDelete,
  formatPrice,
  getLinkProps,
}: ProductsMobileListProps) => {
  const t = useTranslations('dashboard.products')
  const tForm = useTranslations('dashboard.products.form')

  return (
    <Card render={<ul />} className="divide-y overflow-hidden">
      {products.map((product) => {
        const status = product.status || 'draft'

        return (
          <li
            key={product.id}
            className="has-[a:focus-visible]:bg-well active:bg-well relative flex items-center gap-3 py-2.5 ps-3 pe-1 transition-colors"
          >
            <ProductImage
              src={product.images?.[0]}
              alt={product.name}
              sizes="48px"
              containerClassName="size-12 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <Link
                {...getLinkProps(product)}
                data-product-open={product.id}
                className="line-clamp-2 font-medium outline-none before:absolute before:inset-0"
              >
                {product.name}
              </Link>
              <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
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
          </li>
        )
      })}
    </Card>
  )
}
