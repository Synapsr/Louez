"use client";

import { useState } from "react";

import { EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@louez/ui";
import { Field, FieldControl, FieldError, FieldLabel } from "@louez/ui/components/field";
import { EyeIcon } from "@louez/ui/icons";

import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

import { PasswordRulesChecklist } from "./password-rules-checklist";

interface FormPasswordProps {
  label?: string;
  placeholder?: string;
  /** `new-password` for a password being chosen, `current-password` to sign in. */
  autoComplete: "current-password" | "new-password";
  autoFocus?: boolean;
  /** Shows the live rule checklist — only where a password is being chosen. */
  showRules?: boolean;
  /** Applied to the input group, e.g. a taller control on the login screen. */
  className?: string;
}

/**
 * Password field with a show/hide toggle. Forms deliberately ask for a new
 * password once: seeing what was typed is a better guard against typos than
 * typing it blind twice. The mandatory change of a temporary password is the
 * one exception, and asks for it twice.
 */
export const FormPassword = ({
  label,
  placeholder,
  autoComplete,
  autoFocus,
  showRules = false,
  className,
}: FormPasswordProps) => {
  const t = useTranslations("auth");
  const field = useFieldContext<string>();
  const [isVisible, setIsVisible] = useState(false);
  const errors = field.state.meta.errors;
  const error = errors[0];

  return (
    <Field id={field.name} invalid={errors.length > 0}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <InputGroup className={className}>
        <FieldControl
          render={
            <InputGroupInput
              // Session replay hides a password field's value, not once it is shown as text.
              data-openreplay-obscured
              name={field.name}
              type={isVisible ? "text" : "password"}
              value={field.state.value}
              onChange={(event) => field.handleChange(event.target.value)}
              onBlur={field.handleBlur}
              placeholder={placeholder}
              autoComplete={autoComplete}
              autoFocus={autoFocus}
            />
          }
        />
        {/* The toggle fills the field's inner box, an xs inset on every side (the addon already
            keeps it on the right), its corner concentric with the field's. */}
        <InputGroupAddon align="inline-end" className="self-stretch py-xs">
          <InputGroupButton
            size="icon-xs"
            className="size-auto aspect-square self-stretch rounded-[calc(var(--radius-m)-var(--border-s)-var(--space-xs))] p-zero in-[.theme-lagon]:px-zero"
            aria-label={isVisible ? t("hidePassword") : t("showPassword")}
            aria-pressed={isVisible}
            onClick={() => setIsVisible((visible) => !visible)}
          >
            {isVisible ? <EyeOff /> : <EyeIcon />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {showRules && <PasswordRulesChecklist password={field.state.value} />}
      <FieldError>{error ? getFieldError(error) : null}</FieldError>
    </Field>
  );
};
