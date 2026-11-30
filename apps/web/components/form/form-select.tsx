'use client'

import { useFieldContext, getFieldError } from '@/hooks/form/form-context'
import {
  Label,
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '@louez/ui'

export function FormSelect({
  label,
  labelHelper,
  description,
  placeholder,
  children,
  className,
  items,
}: {
  label?: string
  /** Extra detail shown in a tooltip beside the label. */
  labelHelper?: string
  description?: string
  placeholder?: string
  children: React.ReactNode
  className?: string
  /** Maps values to display labels in the trigger (Base UI `Select.Root` items). */
  items?:
    | Record<string, React.ReactNode>
    | ReadonlyArray<{ value: string; label: React.ReactNode }>
}) {
  const field = useFieldContext<string>()
  const errors = field.state.meta.errors
  // The trigger is a combobox: it takes its name from the visible label, not
  // from <label for>, and reads the hint and the error with it (audit AA 2026-11-30).
  const labelId = label ? `${field.name}-label` : undefined
  const descriptionId = description ? `${field.name}-description` : undefined
  const errorId = errors.length > 0 ? `${field.name}-error` : undefined
  const describedBy =
    [descriptionId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className="grid content-start gap-2">
      {label && (
        <Label
          id={labelId}
          htmlFor={field.name}
          helper={labelHelper}
          data-error={errors.length > 0}
        >
          {label}
        </Label>
      )}
      <Select
        items={items}
        onValueChange={(value) => {
          if (value !== null) field.handleChange(value)
        }}
        value={field.state.value || null}
      >
        <SelectTrigger
          id={field.name}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={errors.length > 0 || undefined}
          className={className}
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>{children}</SelectContent>
      </Select>
      {description && (
        <p id={descriptionId} className="text-muted-foreground text-sm">
          {description}
        </p>
      )}
      {errors.length > 0 && (
        <p id={errorId} className="text-destructive text-sm">
          {getFieldError(errors[0])}
        </p>
      )}
    </div>
  )
}
