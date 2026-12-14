import { productPerformance } from '@louez/api/services/analytics'

import { serverApi } from '@/lib/api/server-api'
import { getCurrentStore } from '@/lib/store-context'
import { getStoreLimits, getStorePlan } from '@/lib/plan-limits'
import { ProductsPageContent } from './products-page-content'
import { productPermissions } from './util.product-permissions'
import { PRODUCT_STATUS_FILTERS, type ProductStatusFilter } from './types'
import {
  buildCatalogPerformance,
  PRODUCT_PERFORMANCE_PERIOD,
} from './utils/util.product-performance'

/** Every product that brought a payment: the ranking query reads them all anyway. */
const RANK_EVERY_PRODUCT = 10_000

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

function parseStatus(value: string | undefined): ProductStatusFilter {
  return PRODUCT_STATUS_FILTERS.includes(value as ProductStatusFilter)
    ? (value as ProductStatusFilter)
    : 'all'
}

/** nuqs serializes arrays as a comma-separated list; `all` is the legacy "no filter" value. */
function parseCategoryIds(value: string | undefined): string[] {
  if (!value || value === 'all') return []
  return value.split(',').filter(Boolean)
}

interface ProductsPageProps {
  searchParams: Promise<{ status?: string; category?: string; search?: string }>
}

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  const store = await getCurrentStore()
  if (!store) return null

  const params = await searchParams
  const status = parseStatus(params.status)
  const categoryIds = parseCategoryIds(params.category)
  const search = params.search?.trim() ?? ''

  const api = await serverApi()
  const [initialData, limits, plan, ranking] = await Promise.all([
    api.products.list({ status, categoryIds, search }),
    getStoreLimits(store.id),
    getStorePlan(store.id),
    // The rentals only add to the list: if they fail, the list shows without them.
    productPerformance(store, {
      period: PRODUCT_PERFORMANCE_PERIOD,
      limit: RANK_EVERY_PRODUCT,
    }).catch(() => null),
  ])
  const performance = ranking
    ? buildCatalogPerformance({ ranking: ranking.products, currency: ranking.currency })
    : undefined

  return (
    <ProductsPageContent
      storeId={store.id}
      initialData={initialData}
      initialFilters={{ status, categoryIds, search }}
      limits={limits.products}
      planSlug={plan.slug}
      currency={store.settings?.currency}
      canDelete={productPermissions(store.role).canDelete}
      performance={performance}
    />
  )
}
