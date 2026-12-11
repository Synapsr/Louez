'use client'

import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { DragDropProvider } from '@dnd-kit/react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ProductGlassIcon, ReservationsGlassIcon, WhatsNewGlassIcon } from '@louez/ui/icons/glass'

import { Button } from '@louez/ui'
import { Badge } from '@louez/ui'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@louez/ui'

import { cn, formatCurrency } from '@louez/utils'

import { LIST_TABLE_FRAME } from '@/components/dashboard/shared/list-toolbar'
import { FilteredEmptyState } from '@/components/dashboard/shared/filtered-empty-state'
import { DashboardPageEmptyState } from '@/components/dashboard/shared/dashboard-page-empty-state'
import { ProductImage } from '@/components/product/product-image'
import { useFormatLocale } from '@/hooks/use-format-locale'

import { ProductActionDialogs } from './[id]/components/product-action-dialogs'
import { useProductActions } from './[id]/hooks/use-product-actions'
import { ProductDragHandle, useProductSortable } from './product-drag-handle'
import { useProductsReorder } from './hooks/use-products-reorder'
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
  /** Rows carry a grip and a drop saves the new order at once. */
  reorderable?: boolean
}

export const ProductsTable = ({ products, currency = 'EUR', readOnly = false, canDelete = true, isFiltered = false, onOpenProduct, getProductHref, reorderable = false }: ProductsTableProps) => {
  const t = useTranslations('dashboard.products')
  const tForm = useTranslations('dashboard.products.form')
  const tCommon = useTranslations('common')
  const { intl: formatLocale } = useFormatLocale()
  const tableRef = useRef<HTMLTableElement>(null)
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false)
  const [showActionsFade, setShowActionsFade] = useState(false)

  const actions = useProductActions({ readOnly })
  const canReorder = reorderable && !readOnly && products.length > 1
  const reorder = useProductsReorder(products)
  const rows = canReorder ? reorder.products : products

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

  // The products page puts its way back (clear, reset) in its own state
  // before the table; other callers keep the plain title.
  if (products.length === 0 && isFiltered) {
    return <FilteredEmptyState title={t('noProducts')} />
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
      {/* The seven columns need ~840px. The layout follows the room the list
          gets (sidebar open or folded), not the window, like the customers
          list: narrower (a tablet, 1024 with the sidebar open), the quantity
          and status slid behind the actions, so the cards take over, with
          the same price, stock and status. */}
      <div className="@container/products">
      <div className={cn(LIST_TABLE_FRAME, 'hidden @[53rem]/products:block')}>
        <Table ref={tableRef}>
          <TableHeader>
            <TableRow>
              {canReorder && (
                <TableHead className="w-0 pe-zero">
                  <span className="sr-only">{t('reorder')}</span>
                </TableHead>
              )}
              <TableHead className="w-[80px]">{t('images')}</TableHead>
              <TableHead>{t('name')}</TableHead>
              <TableHead>{t('category')}</TableHead>
              <TableHead className="text-right">{t('price')}</TableHead>
              <TableHead className="text-center">{t('quantity')}</TableHead>
              <TableHead>{tCommon('status')}</TableHead>
              <TableHead
                className={cn(
                  'sticky right-0 z-20 w-[70px] bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-card))]',
                  hasHorizontalOverflow && 'edge-l-s',
                  actionsFadeClassName,
                )}
              >
                <span className="sr-only">{tCommon('actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <DragDropProvider onDragEnd={reorder.finishMove}>
            <TableBody>
              {rows.map((product, index) => (
                <ProductTableRow
                  key={product.id}
                  product={product}
                  index={index}
                  canReorder={canReorder}
                >
                  <>
                    <TableCell>
                      <ProductImage
                        src={product.images?.[0]}
                        alt={product.name}
                        sizes="64px"
                        containerClassName="h-11 shrink-0"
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
                      <Badge variant={PRODUCT_STATUS_BADGE_VARIANTS[product.status || 'draft']}>
                        {t(`status.${product.status || 'draft'}`)}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        'sticky right-0 z-10 bg-card group-hover/row:bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-card))]',
                        hasHorizontalOverflow && 'edge-l-s',
                        actionsFadeClassName,
                      )}
                    >
                      <ProductRowMenu product={product} actions={actions} canDelete={canDelete} />
                    </TableCell>
                  </>
                </ProductTableRow>
              ))}
            </TableBody>
          </DragDropProvider>
        </Table>
      </div>

      <div className="@[53rem]/products:hidden">
        <DragDropProvider onDragEnd={reorder.finishMove}>
        <ProductsMobileList
          products={rows}
          canReorder={canReorder}
          actions={actions}
          canDelete={canDelete}
          formatPrice={formatPrice}
          getLinkProps={getLinkProps}
        />
        </DragDropProvider>
      </div>
      </div>

      <ProductActionDialogs actions={actions} />
    </>
  )
}

/** A table row; with reordering on, its first cell is the grip that moves it. */
const ProductTableRow = ({
  product,
  index,
  canReorder,
  children,
}: {
  product: ProductListItem
  index: number
  canReorder: boolean
  children: React.ReactNode
}) => {
  const { ref, handleRef, isDragging } = useProductSortable(product.id, index, !canReorder)

  return (
    <TableRow
      ref={canReorder ? ref : undefined}
      className={cn(
        'group/row',
        isDragging && 'relative z-30 bg-background shadow-raised',
      )}
    >
      {canReorder && (
        <TableCell className="w-0 pe-zero">
          <ProductDragHandle handleRef={handleRef} />
        </TableCell>
      )}
      {children}
    </TableRow>
  )
}
