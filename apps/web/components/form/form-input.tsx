"use client";

import { Input, type InputProps } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

export function FormInput({
  label,
  labelHelper,
  labelAside,
  description,
  suffix,
  className,
  ...props
}: {
  label?: string;
  /** Extra detail shown in a tooltip beside the label. */
  labelHelper?: string;
  /** Shown at the end of the label row (a badge, a link). */
  labelAside?: React.ReactNode;
  description?: string;
  suffix?: React.ReactNode;
} & InputProps) {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;
  const error = errors[0];

  // The Field wires the label, the hint and the error to the input
  // (`htmlFor`, `aria-describedby`, `aria-invalid`).
  const inputElement = (
    <FieldControl
      render={
        <Input
          name={field.name}
          value={field.state.value}
          onChange={(e) => field.handleChange(e.target.value)}
          onBlur={field.handleBlur}
          {...props}
          className={suffix ? cn("pr-[calc(var(--space-xxl)*4/3)]", className) : className}
        />
      }
    />
  );

  const labelElement = label && <FieldLabel helper={labelHelper}>{label}</FieldLabel>;

  return (
    <Field id={props.id ?? field.name} invalid={errors.length > 0}>
      {labelElement && labelAside ? (
        <div className="flex items-center justify-between gap-m">
          {labelElement}
          {labelAside}
        </div>
      ) : (
        labelElement
      )}
      {suffix ? (
        <div className="relative">
          {inputElement}
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center">
            {suffix}
          </span>
        </div>
      ) : (
        inputElement
      )}
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
}
