'use client'

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field'

import { getFieldError, useFieldContext } from '@/hooks/form/form-context'

import {
  PriceDurationInput,
  type PriceDurationValue,
} from '@/components/ui/price-duration-input'

export function FormPriceDuration({
  label,
  description,
  currency,
  className,
}: {
  label?: string
  description?: string
  currency?: string
  className?: string
}) {
  const field = useFieldContext<PriceDurationValue>()
  const errors = field.state.meta.errors
  const error = errors[0]

  // PriceDurationInput takes no id nor aria-describedby (two controls, each
  // named on its own): it only learns that the field is invalid.
  return (
    <Field id={field.name} invalid={errors.length > 0}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <PriceDurationInput
        value={field.state.value}
        onChange={field.handleChange}
        currency={currency}
        className={className}
        invalid={errors.length > 0}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  )
}
