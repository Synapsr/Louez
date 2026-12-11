'use client'

import { useFieldContext, getFieldError } from '@/hooks/form/form-context'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '@louez/ui'
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field'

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
  const error = errors[0]
  // The trigger is a combobox: it takes its name from the visible label, not
  // from <label for>; the Field has it read the hint and the error with it
  // (audit AA 2026-11-30).
  const labelId = label ? `${field.name}-label` : undefined

  return (
    <Field
      id={field.name}
      invalid={errors.length > 0}
      className="grid content-start gap-m"
    >
      {label && (
        <FieldLabel id={labelId} helper={labelHelper}>
          {label}
        </FieldLabel>
      )}
      <Select
        items={items}
        onValueChange={(value) => {
          if (value !== null) field.handleChange(value)
        }}
        value={field.state.value || null}
      >
        <FieldControl
          render={
            <SelectTrigger aria-labelledby={labelId} className={className}>
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
          }
        />
        <SelectContent>{children}</SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  )
}
