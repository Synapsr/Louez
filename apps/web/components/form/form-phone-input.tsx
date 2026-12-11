'use client';

import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@louez/ui/components/field';

import { PhoneInput, type PhoneInputProps } from '@/components/ui/phone-input';

import { getFieldError, useFieldContext } from '@/hooks/form/form-context';

interface FormPhoneInputProps extends Omit<
  PhoneInputProps,
  'value' | 'onChange'
> {
  label?: string;
  description?: string;
}

export const FormPhoneInput = ({
  label,
  description,
  ...props
}: FormPhoneInputProps) => {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;
  const error = errors[0];

  return (
    <Field id={props.id ?? field.name} invalid={errors.length > 0}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <FieldControl
        render={
          <PhoneInput
            name={field.name}
            value={field.state.value}
            onChange={field.handleChange}
            onBlur={field.handleBlur}
            {...props}
          />
        }
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
