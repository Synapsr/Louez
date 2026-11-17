'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { MoreHorizontal, Pencil, Copy, Archive, Trash2, Eye, EyeOff } from 'lucide-react'
import { ProductGlassIcon, ReservationsGlassIcon, WhatsNewGlassIcon } from '@louez/ui/icons/glass'

import { Button } from '@louez/ui'
import type { StockKind } from '@louez/types'
import { Badge } from '@louez/ui'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@louez/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@louez/ui'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@louez/ui'

import { cn, getCurrencySymbol } from '@louez/utils'

import { DashboardPageEmptyState } from '@/components/dashboard/shared/dashboard-page-empty-state'
import { ProductImage } from '@/components/product/product-image'

import { useProductActions } from './[id]/hooks/use-product-actions'

interface Product {
  id: string
  name: string
  images: string[] | null
  price: string
  deposit: string | null
  quantity: number
  stockKind: StockKind
  status: 'draft' | 'active' | 'archived' | null
  category: {
    id: string
    name: string
  } | null
}

interface ProductsTableProps {
  products: Product[]
  currency?: string
  readOnly?: boolean
  /** The member may delete products: otherwise the delete action is hidden. */
  canDelete?: boolean
  onOpenProduct?: (id: string) => void
  getProductHref?: (id: string) => string
}

const STATUS_VARIANTS = {
  active: 'success',
  draft: 'pending',
  archived: 'expired',
} as const

export const ProductsTable = ({ products, currency = 'EUR', readOnly = false, canDelete = true, onOpenProduct, getProductHref }: ProductsTableProps) => {
  const t = useTranslations('dashboard.products')
  const tForm = useTranslations('dashboard.products.form')
  const tCommon = useTranslations('common')
  const currencySymbol = getCurrencySymbol(currency)
  const tableRef = useRef<HTMLTableElement>(null)
  const [hasHorizontalOverflow, setHasHorizontalOverflow] = useState(false)
  const [showActionsFade, setShowActionsFade] = useState(false)

  const {
    isLoading,
    deleteDialogOpen,
    setDeleteDialogOpen,
    handleStatusToggle,
    handleArchive,
    handleDuplicate,
    requestDelete,
    handleDelete,
  } = useProductActions({ readOnly })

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
      <div className="overflow-hidden rounded-md border">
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
              const statusVariant = STATUS_VARIANTS[product.status || 'draft']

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
                      href={getProductHref?.(product.id) ?? `/dashboard/products/${product.id}`}
                      prefetch={readOnly || onOpenProduct ? false : undefined}
                      data-product-open={product.id}
                      onClick={(event) => {
                        if (onOpenProduct || readOnly) event.preventDefault()
                        onOpenProduct?.(product.id)
                      }}
                      className="font-medium hover:underline"
                    >
                      {product.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {product.category?.name || '-'}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {parseFloat(product.price).toFixed(2)} {currencySymbol}
                  </TableCell>
                  <TableCell className="text-center">
                    {product.stockKind === 'untracked'
                      ? tForm('stockKindUntracked')
                      : product.quantity}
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
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" disabled={readOnly || isLoading} />}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                        <span className="sr-only">{tCommon('actions')}</span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          render={<Link href={`/dashboard/products/${product.id}/edit`} />}
                        >
                          <Pencil className="mr-2 h-4 w-4" />
                          {tCommon('edit')}
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleDuplicate(product)}>
                          <Copy className="mr-2 h-4 w-4" />
                          {t('duplicate')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => handleStatusToggle(product)}>
                          {product.status === 'active' ? (
                            <>
                              <EyeOff className="mr-2 h-4 w-4" />
                              {t('unpublish')}
                            </>
                          ) : (
                            <>
                              <Eye className="mr-2 h-4 w-4" />
                              {t('publish')}
                            </>
                          )}
                        </DropdownMenuItem>
                        {product.status !== 'archived' && (
                          <DropdownMenuItem onClick={() => handleArchive(product)}>
                            <Archive className="mr-2 h-4 w-4" />
                            {t('archive')}
                          </DropdownMenuItem>
                        )}
                        {canDelete && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => requestDelete(product)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" />
                              {tCommon('delete')}
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {!readOnly && <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteConfirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteConfirm.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {tCommon('cancel')}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" />}
              onClick={() => handleDelete()}
            >
              {tCommon('delete')}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>}
    </>
  )
}
