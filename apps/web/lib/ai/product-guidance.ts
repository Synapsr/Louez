import { and, eq, isNotNull } from 'drizzle-orm'

import { db, products } from '@louez/db'
import type { ProductDeliveryMode } from '@louez/types'
import {
  getProductDeliveryBadge,
  resolveProductDeliveryMode,
  type DeliveryAvailability,
} from '@louez/utils'

// Bounds for the owner guidance injected into an AI system prompt.
const GUIDANCE_MAX_PER_PRODUCT = 600
const GUIDANCE_MAX_TOTAL = 15_000

// Bounds for the compact catalog injected for the phone receptionist.
const CATALOG_MAX_PRODUCTS = 50
const CATALOG_DESC_MAX = 180
const CATALOG_MAX_TOTAL = 8_000

const HANDOVER_MARKS = {
  pickup_only: ' [pickup only]',
  delivery_only: ' [delivery required]',
} as const

/**
 * A product's own handover, as the catalog marks it: picked up only,
 * delivered only, or left to the caller in a store whose own products are
 * all delivered. None when it is handed over as the store's own products are.
 */
function handoverMark(
  deliveryMode: ProductDeliveryMode,
  availability: DeliveryAvailability,
): string {
  const badge = getProductDeliveryBadge(deliveryMode)
  if (badge) return HANDOVER_MARKS[badge]
  const own = resolveProductDeliveryMode(deliveryMode, availability).mode
  const store = resolveProductDeliveryMode('inherit', availability).mode
  return own === 'optional' && store === 'delivery_only' ? ' [pickup or delivery]' : ''
}

/** One catalog line: the product's name, id, own handover and short description. */
export function formatCatalogLine(
  row: {
    id: string
    name: string
    description: string | null
    deliveryMode: ProductDeliveryMode
  },
  availability: DeliveryAvailability,
): string {
  const desc = (row.description ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CATALOG_DESC_MAX)
  const mark = handoverMark(row.deliveryMode, availability)
  return `- "${row.name}" (id: ${row.id})${mark}${desc ? `: ${desc}` : ''}`
}

/**
 * Compact active-product catalog (name, id, short description) for the phone
 * receptionist's system prompt, so it never has to call list_products just to
 * know what the store rents or to get a product id. Descriptions are trimmed;
 * exact prices are never included here — those come only from quote_reservation.
 */
export async function buildStoreCatalog(
  storeId: string,
  availability: DeliveryAvailability,
): Promise<string | null> {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      deliveryMode: products.deliveryMode,
    })
    .from(products)
    .where(and(eq(products.storeId, storeId), eq(products.status, 'active')))
    // Deterministic order so the injected subset is stable, not arbitrary.
    .orderBy(products.name)
    .limit(CATALOG_MAX_PRODUCTS)

  const lines: string[] = []
  let total = 0
  for (const row of rows) {
    const line = formatCatalogLine(row, availability)
    if (total + line.length > CATALOG_MAX_TOTAL) break
    lines.push(line)
    total += line.length
  }

  return lines.length > 0 ? lines.join('\n') : null
}

/**
 * Per-product owner guidance (products.aiContext) formatted for a system prompt.
 * This is the ONLY channel through which aiContext reaches a model — tool
 * outputs are streamed to the customer and must never contain it. Shared by the
 * storefront advisor and the phone receptionist so both honor the same guidance.
 */
export async function buildProductGuidance(
  storeId: string,
): Promise<string | null> {
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      aiContext: products.aiContext,
    })
    .from(products)
    .where(
      and(
        eq(products.storeId, storeId),
        eq(products.status, 'active'),
        isNotNull(products.aiContext),
      ),
    )
    .limit(100)

  const lines: string[] = []
  let total = 0
  for (const row of rows) {
    const guidance = row.aiContext?.trim()
    if (!guidance) continue
    const line = `- "${row.name}" (productId: ${row.id}): ${guidance.slice(0, GUIDANCE_MAX_PER_PRODUCT)}`
    if (total + line.length > GUIDANCE_MAX_TOTAL) break
    lines.push(line)
    total += line.length
  }

  return lines.length > 0 ? lines.join('\n') : null
}
