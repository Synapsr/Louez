'use client'

import type { Ref } from 'react'
import { KeyboardSensor, PointerSensor } from '@dnd-kit/react'
import { useSortable } from '@dnd-kit/react/sortable'
import { GripVertical } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { cn } from '@louez/utils'

/** Only the grip picks a row up, by pointer or keyboard: the rest of the row stays a link. */
const PRODUCT_ROW_SENSORS = [PointerSensor, KeyboardSensor]

export const useProductSortable = (id: string, index: number, disabled: boolean) =>
  useSortable({
    id,
    index,
    disabled,
    sensors: PRODUCT_ROW_SENSORS,
    transition: { duration: 160, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', idle: false },
  })

/**
 * The grip at the start of a product row. Faint until the row is hovered, so
 * the table reads as before; the tooltip says what the order is for.
 */
export const ProductDragHandle = ({
  handleRef,
  sorted = false,
  className,
}: {
  handleRef: Ref<HTMLButtonElement>
  /**
   * A column sorts the list: the grip stays in its place, faint, and says the
   * way back (the order it moves is the catalogue's, not the sorted one).
   */
  sorted?: boolean
  className?: string
}) => {
  const t = useTranslations('dashboard.products')

  return (
    <button
      ref={handleRef}
      type="button"
      aria-label={t('reorder')}
      aria-disabled={sorted || undefined}
      title={sorted ? t('performance.reorderSorted') : t('orderDialog.description')}
      className={cn(
        'flex size-7 items-center justify-center',
        'corner-s',
        'text-muted-foreground/85 cursor-grab touch-none outline-none',
        'group-hover/row:text-muted-foreground',
        'hover:bg-well-hover hover:text-foreground',
        'focus-visible:text-foreground focus-visible:ring-ring focus-visible:ring-2',
        'active:cursor-grabbing',
        sorted && 'cursor-not-allowed text-muted-foreground/40 group-hover/row:text-muted-foreground/40 hover:bg-transparent hover:text-muted-foreground/40 active:cursor-not-allowed',
        className,
      )}
    >
      <GripVertical className="size-4" />
    </button>
  )
}
