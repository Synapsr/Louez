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
    colorClass: 'text-success',
    bgClass: 'bg-success/10',
    borderClass: 'border-success',
  },
  {
    value: 'wear' as const,
    icon: AlertTriangle,
    labelKey: 'conditions.wear',
    colorClass: 'text-warning-ink',
    bgClass: 'bg-warning/10',
    borderClass: 'border-warning',
  },
  {
    value: 'damage' as const,
    icon: X,
    labelKey: 'conditions.damage',
    colorClass: 'text-destructive',
    bgClass: 'bg-destructive/10',
    borderClass: 'border-destructive',
  },
]

export function QuickConditionSelector({
  value,
  onChange,
  disabled = false,
}: QuickConditionSelectorProps) {
  const t = useTranslations('dashboard.settings.inspection')

  return (
    <div
      className="grid grid-cols-3 gap-l"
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
              'relative flex flex-col items-center justify-center gap-m',
              'corner-xl edge-m p-xl',
              'transition-all',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
              'active:scale-95',
              isSelected
                ? cn(condition.bgClass, condition.borderClass)
                : 'border-border hover:border-muted-foreground/30 hover:bg-muted/30',
              disabled && 'cursor-not-allowed opacity-50'
            )}
          >
            <div
              className={cn(
                'flex h-12 w-12 items-center justify-center corner-full transition-all',
                isSelected
                  ? cn(condition.bgClass, 'scale-110')
                  : 'bg-muted'
              )}
            >
              <Icon
                className={cn(
                  'h-6 w-6 transition-colors',
                  isSelected ? condition.colorClass : 'text-muted-foreground'
                )}
              />
            </div>
            <span
              className={cn(
                'text-body-m font-heavy transition-colors',
                isSelected ? condition.colorClass : 'text-muted-foreground'
              )}
            >
              {t(condition.labelKey)}
            </span>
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
