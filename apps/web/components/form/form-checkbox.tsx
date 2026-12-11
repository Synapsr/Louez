'use client';

import { Checkbox } from '@louez/ui';
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field';
import { cn } from '@louez/utils';

import { useFieldContext, getFieldError } from '@/hooks/form/form-context';

export function FormCheckbox({
  label,
  description,
  className,
}: {
  label?: string;
  description?: string;
  className?: string;
}) {
  const field = useFieldContext<boolean>();
  const errors = field.state.meta.errors;
  const error = errors[0];

  return (
    // The box sits beside its text: the field runs in a row (its gap-m is the
    // old space-x-m), a caller's className still sets the rest.
    <Field
      id={field.name}
      invalid={errors.length > 0}
      className={cn('flex-row', className ?? 'items-center')}
    >
      <FieldControl
        render={
          <Checkbox
            checked={field.state.value}
            onCheckedChange={(checked) => field.handleChange(checked as boolean)}
          />
        }
      />
      <div className="space-y-xs leading-none">
        {label && (
          <FieldLabel className="cursor-pointer text-body-m font-regular">
            {label}
          </FieldLabel>
        )}
        {description && <FieldDescription>{description}</FieldDescription>}
        <FieldError>{error ? getFieldError(error) : null}</FieldError>
      </div>
    </Field>
  );
}
