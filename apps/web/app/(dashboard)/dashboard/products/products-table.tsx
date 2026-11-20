'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { SearchX } from 'lucide-react'
import { ProductGlassIcon, ReservationsGlassIcon, WhatsNewGlassIcon } from '@louez/ui/icons/glass'

import { Button } from '@louez/ui'
import { Badge } from '@louez/ui'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@louez/ui'

import { cn, formatCurrency } from '@louez/utils'

import { DashboardIconTile } from '@/components/dashboard/shared/dashboard-icon-tile'
import { DashboardPageEmptyState } from '@/components/dashboard/shared/dashboard-page-empty-state'
import { ProductImage } from '@/components/product/product-image'
import { useFormatLocale } from '@/hooks/use-format-locale'

import { ProductActionDialogs } from './[id]/components/product-action-dialogs'
import { useProductActions } from './[id]/hooks/use-product-actions'
import { ProductRowMenu } from './product-row-menu'
import { ProductsMobileList } from './products-mobile-list'
import type { ProductListItem } from './types'
import { formatListQuantity } from './utils/util.product-list'
import { PRODUCT_STATUS_BADGE_VARIANTS } from './utils/util.product-status'

interface ProductsTableProps {
  products: ProductListItem[]
  currency?: string
  readOnly?: boolean
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete?: boolean
  /** A status or category filter narrows the list: when empty, it says so instead of welcoming. */
  isFiltered?: boolean
  onOpenProduct?: (id: string) => void
  getProductHref?: (id: string) => string
}

export const ProductsTable = ({ products, currency = 'EUR', readOnly = false, canDelete = true, isFiltered = false, onOpenProduct, getProductHref }: ProductsTableProps) => {
  const t = useTranslations('dashboard.products')
  const tForm = useTranslations('dashboard.products.form')
  const tCommon = useTranslations('common')
  const { intl: formatLocale } = useFormatLocale()
  const tableRef = useRef<HTMLTableElement>(null)
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false)
  const [showActionsFade, setShowActionsFade] = useState(false)

  const actions = useProductActions({ readOnly })

  const formatPrice = (price: string) => formatCurrency(Number.parseFloat(price), currency, formatLocale)
  const getLinkProps = (product: ProductListItem) => ({
    href: getProductHref?.(product.id) ?? `/dashboard/products/${product.id}`,
    prefetch: readOnly || onOpenProduct ? false : undefined,
    onClick: (event: MouseEvent) => {
      if (onOpenProduct || readOnly) event.preventDefault()
      onOpenProduct?.(product.id)
    },
  })

  useEffect(() => {
    const table = tableRef.current
    const scrollContainer = table?.parentElement

    if (!table || !scrollContainer) return

    const updateActionsFade = () => {
      const maxScrollLeft = scrollContainer.scrollWidth - scrollContainer.clientWidth
      const isOverflowing = maxScrollLeft > 1

      setHasHorizontalOverflow(isOverflowing)
      setShowActionsFade(isOverflowing && scrollContainer.scrollLeft < maxScrollLeft - 1)
    }

    updateActionsFade()

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateActionsFade)
    resizeObserver?.observe(table)
    resizeObserver?.observe(scrollContainer)
    scrollContainer.addEventListener('scroll', updateActionsFade, { passive: true })

    return () => {
      resizeObserver?.disconnect()
      scrollContainer.removeEventListener('scroll', updateActionsFade)
    }
  }, [products])

  const actionsFadeClassName = cn(
    showActionsFade &&
      "before:pointer-events-none before:absolute before:inset-y-0 before:-left-6 before:w-6 before:bg-linear-to-r before:from-transparent before:via-background/70 before:to-background before:backdrop-blur-[1px] before:content-['']",
  )

  if (products.length === 0 && isFiltered) {
    return (
      <section className="flex flex-col items-center justify-center gap-4 px-4 py-12 text-center sm:py-16">
        <DashboardIconTile icon={SearchX} accent="neutral" />
        <h2 className="font-semibold text-balance">{t('noProducts')}</h2>
      </section>
    )
  }

  if (products.length === 0) {
    return (
      <DashboardPageEmptyState
        illustration={{ main: ProductGlassIcon, companions: [ReservationsGlassIcon, WhatsNewGlassIcon] }}
        title={t('emptyState.title')}
        description={t('emptyState.description')}
        actions={
          <Button
            size="lg"
            disabled={readOnly}
            render={readOnly ? undefined : <Link href="/dashboard/products/new" />}
          >
            {t('addProduct')}
          </Button>
        }
      />
    )
  }

  return (
    <>
      <div className="hidden overflow-hidden rounded-md border md:block">
        <Table ref={tableRef}>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[80px]">{t('images')}</TableHead>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('category')}</TableHead>
              <TableHead className="text-right">{t('price')}</TableHead>
              <TableHead className="text-center">{t('quantity')}</TableHead>
              <TableHead>{tCommon('status')}</TableHead>
              <TableHead
                className={cn(
                  'sticky right-0 z-20 w-[70px] bg-background',
                  hasHorizontalOverflow && 'border-l',
                  actionsFadeClassName,
                )}
              >
                <span className="sr-only">{tCommon('actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product) => {
              const statusVariant = PRODUCT_STATUS_BADGE_VARIANTS[product.status || 'draft']

              return (
                <TableRow key={product.id}>
                  <TableCell>
                    <ProductImage
                      src={product.images?.[0]}
                      alt={product.name}
                      sizes="64px"
                      containerClassName="h-12 shrink-0"
                    />
                  </TableCell>
                  <TableCell>
                    <Link
                      {...getLinkProps(product)}
                      data-product-open={product.id}
                      className="font-medium hover:underline"
                    >
                      {product.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {product.category?.name || '-'}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatPrice(product.price)}
                  </TableCell>
                  <TableCell className="text-center">
                    {product.stockKind === 'untracked'
                      ? tForm('stockKindUntracked')
                      : formatListQuantity(product)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant}>
                      {t(`status.${product.status || 'draft'}`)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      'sticky right-0 z-10 bg-background',
                      hasHorizontalOverflow && 'border-l',
                      actionsFadeClassName,
                    )}
                  >
                    <ProductRowMenu product={product} actions={actions} canDelete={canDelete} />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <div className="md:hidden">
        <ProductsMobileList
          products={products}
          actions={actions}
          canDelete={canDelete}
          formatPrice={formatPrice}
          getLinkProps={getLinkProps}
        />
      </div>

      <ProductActionDialogs actions={actions} />
    </>
  )
}
