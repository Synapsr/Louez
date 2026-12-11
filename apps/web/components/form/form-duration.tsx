'use client';

import { useTranslations } from 'next-intl';

import { InputDuration } from '@louez/ui';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field';

import { getFieldError, useFieldContext } from '@/hooks/form/form-context';

import {
  type DurationUnit,
  useDurationUnitOptions,
} from '@/components/ui/price-duration-input';

export interface DurationValue {
  duration: number;
  unit: DurationUnit;
}

export function FormDuration({
  label,
  description,
  className,
}: {
  label?: string;
  description?: string;
  className?: string;
}) {
  const t = useTranslations('common');
  const field = useFieldContext<DurationValue>();
  const errors = field.state.meta.errors;
  const error = errors[0];
  const value = field.state.value;
  const units = useDurationUnitOptions(value.duration);

  // InputDuration takes an id (the label points at its amount) but no
  // aria-describedby: the hint and the error are not read with it yet.
  return (
    <Field id={field.name} invalid={errors.length > 0}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <InputDuration
        id={field.name}
        value={value.duration}
        onValueCommitted={(duration) =>
          field.handleChange({ ...value, duration })
        }
        unit={value.unit}
        onUnitChange={(unit) => field.handleChange({ ...value, unit })}
        units={units}
        ariaLabel={label ?? t('duration')}
        aria-invalid={errors.length > 0 || undefined}
        className={className}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
}
