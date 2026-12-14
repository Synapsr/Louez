'use client'

import { useEffect, useMemo, useState } from 'react'

import {  } from 'lucide-react'
import { useTranslations } from 'next-intl'

import {
  Badge,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@louez/ui'

import type {
  TulipCatalogItem,
  TulipProductDraft,
} from '@/lib/integrations/tulip/product-form-utils'
import {
  buildActionInput,
  initDraftFromTulipProduct,
  resolveTulipCatalog,
  validateDraft,
} from '@/lib/integrations/tulip/product-form-utils'

import { TulipProductFormFields } from './tulip-product-form-fields'
import { InsuranceFillIcon } from "@louez/ui/icons/fill";

export type { TulipProductActionInput as ProductAssuranceActionInput } from '@/lib/integrations/tulip/product-form-utils'
export type ProductAssuranceDialogMode = 'create' | 'update'

interface ProductAssuranceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: ProductAssuranceDialogMode
  disabled: boolean
  supportsMargin: boolean
  product: {
    id: string
    name: string
    price: number
    tulipProductId: string | null
  }
  tulipCatalog: TulipCatalogItem[]
  tulipProducts: Array<{
    id: string
    title: string
    louezManaged: boolean
    margin: number | null
    valueExcl: number | null
    brand: string | null
    model: string | null
    productType: string | null
    productSubtype: string | null
    purchasedDate: string | null
  }>
  isCreatePending: boolean
  isPushPending: boolean
  onPushProduct: (input: ReturnType<typeof buildActionInput>) => Promise<void>
  onCreateProduct: (input: ReturnType<typeof buildActionInput>) => Promise<void>
}

export function ProductAssuranceDialog({
  open,
  onOpenChange,
  mode,
  disabled,
  supportsMargin,
  product,
  tulipCatalog,
  tulipProducts,
  isCreatePending,
  isPushPending,
  onPushProduct,
  onCreateProduct,
}: ProductAssuranceDialogProps) {
  const t = useTranslations('dashboard.products.form.assurance.dialog')
  const tAssurance = useTranslations('dashboard.products.form.assurance')

  const [draft, setDraft] = useState<TulipProductDraft | null>(null)

  const tulipProductById = useMemo(
    () => new Map(tulipProducts.map((item) => [item.id, item] as const)),
    [tulipProducts],
  )
  const resolvedCatalog = useMemo(
    () => resolveTulipCatalog(tulipCatalog),
    [tulipCatalog],
  )

  const hasValidMapping =
    !!product.tulipProductId && tulipProductById.has(product.tulipProductId)

  useEffect(() => {
    if (!open) return

    const mappedTulipProduct = product.tulipProductId
      ? (tulipProductById.get(product.tulipProductId) ?? null)
      : null

    setDraft(
      initDraftFromTulipProduct(resolvedCatalog, mappedTulipProduct),
    )
  }, [open, product.price, product.tulipProductId, resolvedCatalog, tulipProductById])

  const mappedTulipProduct =
    product.tulipProductId && hasValidMapping
      ? (tulipProductById.get(product.tulipProductId) ?? null)
      : null

  const validation = validateDraft(draft)
  const saveMode: ProductAssuranceDialogMode =
    mode === 'update' && hasValidMapping ? 'update' : 'create'
  const disableSaveButton =
    disabled ||
    !draft ||
    validation.hasMissingProductType ||
    validation.hasMissingSubtype ||
    validation.hasMissingBrand ||
    validation.hasMissingModel ||
    validation.hasMissingValueExcl ||
    validation.hasInvalidValueExcl ||
    validation.hasInvalidMargin ||
    validation.hasInvalidPurchasedDate ||
    isCreatePending ||
    isPushPending

  const handleSave = async () => {
    if (!draft) return
    const input = buildActionInput(product.id, draft, {
      includeMargin: saveMode === 'create',
    })

    if (saveMode === 'update') {
      await onPushProduct(input)
    } else {
      await onCreateProduct(input)
    }

    onOpenChange(false)
  }

  const defaultTitle = mappedTulipProduct
    ? mappedTulipProduct.louezManaged
      ? `${mappedTulipProduct.title} (Louez)`
      : mappedTulipProduct.title
    : product.name

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader sky="lagon" layout="hero" heroKey={<InsuranceFillIcon />}>
          <DialogTitle>{product.name}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {draft && (
            <div className="space-y-xl py-m">
              <div className="flex items-center gap-m">
                <Badge variant={hasValidMapping ? 'success' : 'expired'} size="sm">
                  {hasValidMapping ? tAssurance('statusMapped') : tAssurance('statusNotMapped')}
                </Badge>
                {hasValidMapping && mappedTulipProduct && (
                  <span className="text-muted-foreground text-body-m">
                    &rarr; {defaultTitle}
                  </span>
                )}
              </div>

              <TulipProductFormFields
                draft={draft}
                onDraftChange={(updater) => setDraft((prev) => (prev ? updater(prev) : prev))}
                disabled={disabled}
                supportsMargin={supportsMargin}
                disableMargin={saveMode === 'update'}
                defaultPrice={product.price}
                defaultTitle={defaultTitle}
                resolvedCatalog={resolvedCatalog}
                tulipProducts={tulipProducts}
                t={t}
                validation={validation}
              />
            </div>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button data-dismiss type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={disableSaveButton}
          >
            {saveMode === 'update'
              ? isPushPending
                ? t('updatingButton')
                : t('updateButton')
              : isCreatePending
                ? t('creatingButton')
                : t('createButton')}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}
