"use client";

import { REGEXP_ONLY_DIGITS } from "input-otp";

import { InputOTP, InputOTPGroup, InputOTPSeparator, InputOTPSlot } from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { cn } from "@louez/utils";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

interface FormOtpProps {
  /** Accessible name when no visible `label` is shown (e.g. the login code). */
  ariaLabel?: string;
  autoFocus?: boolean;
  className?: string;
  containerClassName?: string;
  description?: string;
  disabled?: boolean;
  label?: string;
  length?: number;
  onComplete?: (value: string) => void;
  /** Insert a visual separator after this many slots (e.g. 3 renders 3-3). */
  separatorAt?: number;
  slotClassName?: string;
}

export const FormOtp = ({
  ariaLabel,
  autoFocus,
  className,
  containerClassName,
  description,
  disabled,
  label,
  length = 6,
  onComplete,
  separatorAt,
  slotClassName,
}: FormOtpProps) => {
  const field = useFieldContext<string>();
  const errors = field.state.meta.errors;

  const slotClass = cn("h-12 w-10 text-body-l sm:h-14 sm:w-12", slotClassName);
  const shouldSplit = separatorAt !== undefined && separatorAt > 0 && separatorAt < length;

  // A code is a credential: session replay records neither the field's value nor the
  // digits the slots echo.
  return (
    <Field id={field.name} invalid={errors.length > 0}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <FieldControl
        render={
          <InputOTP
            data-openreplay-obscured
            name={field.name}
            maxLength={length}
            pattern={REGEXP_ONLY_DIGITS}
            pasteTransformer={(pastedText) => pastedText.replace(/\D/g, "").slice(0, length)}
            value={field.state.value}
            onChange={field.handleChange}
            onComplete={onComplete}
            onBlur={field.handleBlur}
            aria-label={label ? undefined : ariaLabel}
            autoFocus={autoFocus}
            disabled={disabled}
            className={className}
            containerClassName={containerClassName}
          >
            {shouldSplit ? (
              <>
                <InputOTPGroup data-openreplay-obscured>
                  {Array.from({ length: separatorAt }, (_, index) => (
                    <InputOTPSlot key={index} index={index} className={slotClass} />
                  ))}
                </InputOTPGroup>
                <InputOTPSeparator className="text-muted-foreground/60" />
                <InputOTPGroup data-openreplay-obscured>
                  {Array.from({ length: length - separatorAt }, (_, index) => (
                    <InputOTPSlot
                      key={separatorAt + index}
                      index={separatorAt + index}
                      className={slotClass}
                    />
                  ))}
                </InputOTPGroup>
              </>
            ) : (
              <InputOTPGroup data-openreplay-obscured>
                {Array.from({ length }, (_, index) => (
                  <InputOTPSlot key={index} index={index} className={slotClass} />
                ))}
              </InputOTPGroup>
            )}
          </InputOTP>
        }
      />
      {description && <FieldDescription>{description}</FieldDescription>}
      <FieldError>{errors.length > 0 ? getFieldError(errors[0]) : null}</FieldError>
    </Field>
  );
};
