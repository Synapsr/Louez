'use client';

import { useId } from 'react';

import { getFieldError } from '@/hooks/form/form-context';
import { RadioGroup } from '@louez/ui';
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field';

export type FormRadioGroupProps = React.ComponentProps<typeof RadioGroup> & {
  label?: string;
  helpText?: string;
  errors?: unknown[];
};

export const FormRadioGroup = ({
  label,
  helpText,
  errors = [],
  children,
  ...radioGroupProps
}: FormRadioGroupProps) => {
  const labelId = useId();

  return (
    <Field invalid={errors.length > 0} className="grid content-start gap-m">
      {/* A group is named by its label's id: `for` cannot point at it. */}
      {label && (
        <FieldLabel id={labelId} htmlFor={undefined}>
          {label}
        </FieldLabel>
      )}
      <FieldControl
        render={
          <RadioGroup
            aria-labelledby={label ? labelId : undefined}
            {...radioGroupProps}
          >
            {children}
          </RadioGroup>
        }
      />
      {helpText && <FieldDescription>{helpText}</FieldDescription>}
      <FieldError>{errors.length > 0 ? getFieldError(errors[0]) : null}</FieldError>
    </Field>
  );
};
