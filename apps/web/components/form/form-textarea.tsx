"use client";

import { useFieldContext, getFieldError } from "@/hooks/form/form-context";
import { Textarea, type TextareaProps } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";

export function FormTextarea({
  label,
  labelHelper,
  description,
  ...props
}: { label?: string; labelHelper?: string; description?: string } & TextareaProps) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;
  const error = errors[0];

  return (
    <Field
      id={props.id ?? field.name}
      invalid={errors.length > 0}
      className="grid content-start gap-m"
    >
      {label && <FieldLabel helper={labelHelper}>{label}</FieldLabel>}
      <FieldControl
        render={
          <Textarea
            name={field.name}
            value={field.state.value}
            onChange={(e) => field.handleChange(e.target.value)}
            onBlur={field.handleBlur}
            {...props}
          />
        }
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
}
