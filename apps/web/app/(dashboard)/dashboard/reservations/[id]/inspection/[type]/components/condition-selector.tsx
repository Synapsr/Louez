'use client'

import { useTranslations } from 'next-intl'
import { Check, AlertTriangle, X, Sparkles } from 'lucide-react'
import { cn } from '@louez/utils'
import type { ConditionRating } from '@louez/types'

interface ConditionSelectorProps {
  value: ConditionRating
  onChange: (value: ConditionRating) => void
  disabled?: boolean
  compact?: boolean
}

const CONDITIONS: {
  value: ConditionRating
  icon: React.ElementType
  colorClass: string
  bgClass: string
  ringClass: string
}[] = [
  {
    value: 'excellent',
    icon: Sparkles,
    colorClass: 'text-success',
    bgClass: 'bg-success/10',
    ringClass: 'ring-success',
  },
  {
    value: 'good',
    icon: Check,
    colorClass: 'text-primary',
    bgClass: 'bg-muted dark:bg-primary/15',
    ringClass: 'ring-primary',
  },
  {
    value: 'fair',
    icon: AlertTriangle,
    colorClass: 'text-warning-ink',
    bgClass: 'bg-warning/10',
    ringClass: 'ring-warning',
  },
  {
    value: 'damaged',
    icon: X,
    colorClass: 'text-destructive',
    bgClass: 'bg-destructive/10',
    ringClass: 'ring-destructive',
  },
]

export function ConditionSelector({
  value,
  onChange,
  disabled = false,
  compact = false,
}: ConditionSelectorProps) {
  const t = useTranslations('dashboard.settings.inspection')

  return (
    <div
      className={cn(
        'grid gap-m',
        compact ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'
      )}
      role="radiogroup"
      aria-label={t('wizard.condition')}
    >
      {CONDITIONS.map((condition) => {
        const Icon = condition.icon
        const isSelected = value === condition.value

        return (
          <button
            key={condition.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onChange(condition.value)}
            className={cn(
              'relative flex flex-col items-center justify-center gap-s',
              'corner-l edge-m p-l',
              'transition-all',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
              compact ? 'p-m' : 'p-l sm:p-xl',
              isSelected
                ? cn(
                    'border-transparent',
                    condition.bgClass,
                    condition.ringClass,
                    'ring-2'
                  )
                : 'border-border hover:border-muted-foreground/30 hover:bg-muted/50',
              disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <div
              className={cn(
                'flex h-8 w-8 items-center justify-center corner-full transition-transform',
                compact ? 'h-6 w-6' : 'h-8 w-8 sm:h-10 sm:w-10',
                isSelected ? condition.bgClass : 'bg-muted',
                isSelected && 'scale-110'
              )}
            >
              <Icon
                className={cn(
                  'transition-colors',
                  compact ? 'h-3.5 w-3.5' : 'h-4 w-4 sm:h-5 sm:w-5',
                  isSelected ? condition.colorClass : 'text-muted-foreground'
                )}
              />
            </div>
            <span
              className={cn(
                'text-center font-medium transition-colors',
                compact ? 'text-body-xs' : 'text-body-s sm:text-body-m',
                isSelected ? condition.colorClass : 'text-muted-foreground'
              )}
            >
              {t(`conditions.${condition.value}`)}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * A simpler 3-state version for quick inspections
 * Maps to: OK (excellent/good) | Usure (fair) | Dommage (damaged)
 */
interface QuickConditionSelectorProps {
  value: 'ok' | 'wear' | 'damage'
  onChange: (value: 'ok' | 'wear' | 'damage') => void
  disabled?: boolean
}

const QUICK_CONDITIONS = [
  {
    value: 'ok' as const,
    icon: Check,
    labelKey: 'conditions.ok',
    selectedClass: 'bg-background text-success-ink shadow-xs',
  },
  {
    value: 'wear' as const,
    icon: AlertTriangle,
    labelKey: 'conditions.wear',
    selectedClass: 'bg-background text-warning-ink shadow-xs',
  },
  {
    value: 'damage' as const,
    icon: X,
    labelKey: 'conditions.damage',
    selectedClass: 'bg-background text-destructive shadow-xs',
  },
]

/**
 * OK, wear or damage, as one compact segmented control on the item's row:
 * the state reads at a glance, and a single tap changes it.
 */
export function QuickConditionSelector({
  value,
  onChange,
  disabled = false,
}: QuickConditionSelectorProps) {
  const t = useTranslations('dashboard.settings.inspection')

  return (
    <div
      className="inline-flex shrink-0 items-center gap-xxs corner-m bg-muted p-xxs"
      role="radiogroup"
      aria-label={t('wizard.condition')}
    >
      {QUICK_CONDITIONS.map((condition) => {
        const Icon = condition.icon
        const isSelected = value === condition.value

        return (
          <button
            key={condition.value}
            data-inspection-condition={condition.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onChange(condition.value)}
            className={cn(
              'flex h-8 items-center gap-xs corner-s px-m text-body-s font-medium',
              'transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              isSelected
                ? condition.selectedClass
                : 'text-muted-foreground hover:text-foreground',
              disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <Icon className="size-3.5" />
            {t(condition.labelKey)}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Convert quick condition to full condition rating
 */
export function quickToFullCondition(quick: 'ok' | 'wear' | 'damage'): ConditionRating {
  switch (quick) {
    case 'ok':
      return 'good'
    case 'wear':
      return 'fair'
    case 'damage':
      return 'damaged'
  }
}

/**
 * Convert full condition to quick condition
 */
export function fullToQuickCondition(full: ConditionRating): 'ok' | 'wear' | 'damage' {
  switch (full) {
    case 'excellent':
    case 'good':
      return 'ok'
    case 'fair':
      return 'wear'
    case 'damaged':
      return 'damage'
  }
}
