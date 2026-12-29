"use client";

import { type ReactNode, useId, useState } from "react";
import { Globe, Undo2 } from "lucide-react";
import {
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@louez/ui";
import { Chip } from "@louez/ui/components/chip";
import { Field, FieldControl, FieldError, FieldLabel } from "@louez/ui/components/field";

import { getFieldError } from "@/hooks/form/form-context";

type FormStoreNameSlugProps = {
  nameValue: string;
  nameErrors: unknown[];
  slugValue: string;
  slugErrors: unknown[];
  onNameChange: (nextValue: string) => void;
  onNameBlur: () => void;
  onSlugChange: (nextValue: string) => void;
  label: string;
  slugLabel: string;
  namePlaceholder: string;
  slugPlaceholder: string;
  domain: string;
  resetAriaLabel: string;
  /** Free addresses to offer under the slug's error: one tap takes one. */
  slugSuggestions?: readonly string[];
  /** What the suggestions are, read before them. */
  slugSuggestionsLabel?: string;
  /** An action under the slug's error. */
  slugAction?: ReactNode;
};

function slugifyStoreName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function sanitizeSlugValue(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-/, "");
}

export function FormStoreNameSlug({
  nameValue,
  nameErrors,
  slugValue,
  slugErrors,
  onNameChange,
  onNameBlur,
  onSlugChange,
  label,
  slugLabel,
  namePlaceholder,
  slugPlaceholder,
  domain,
  resetAriaLabel,
  slugSuggestions = [],
  slugSuggestionsLabel,
  slugAction,
}: FormStoreNameSlugProps) {
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);
  const suggestionsLabelId = useId();

  const generatedSlug = slugifyStoreName(nameValue);
  const canResetSlug = nameValue.length > 0 && slugValue !== generatedSlug;

  const handleStoreNameChange = (value: string) => {
    onNameChange(value);

    if (isSlugManuallyEdited) return;

    onSlugChange(slugifyStoreName(value));
  };

  const handleSlugInputChange = (value: string) => {
    onSlugChange(sanitizeSlugValue(value));
    setIsSlugManuallyEdited(true);
  };

  // A free address the server offered: taken as it is, and kept when the name changes.
  const pickSlugSuggestion = (suggestion: string) => {
    onSlugChange(suggestion);
    setIsSlugManuallyEdited(true);
  };

  const resetSlugToGeneratedValue = () => {
    setIsSlugManuallyEdited(false);
    onSlugChange(generatedSlug);
  };

  return (
    <div className="space-y-xl">
      <Field id="name" invalid={nameErrors.length > 0}>
        <FieldLabel>{label}</FieldLabel>
        <FieldControl
          render={
            <Input
              name="name"
              placeholder={namePlaceholder}
              value={nameValue}
              onChange={(e) => handleStoreNameChange(e.target.value)}
              onBlur={onNameBlur}
            />
          }
        />
        <FieldError>{nameErrors.length > 0 ? getFieldError(nameErrors[0]) : null}</FieldError>
      </Field>

      <Field id="slug" invalid={slugErrors.length > 0}>
        <FieldLabel>{slugLabel}</FieldLabel>
        <InputGroup>
          <InputGroupAddon className="pr-m">
            <Globe />
          </InputGroupAddon>
          <FieldControl
            render={
              <InputGroupInput
                name="slug"
                value={slugValue}
                onChange={(e) => handleSlugInputChange(e.target.value)}
                placeholder={slugPlaceholder}
                size={Math.max((slugValue || slugPlaceholder).length, 1)}
                className="max-w-full flex-none font-medium field-sizing-content"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            }
          />
          <InputGroupAddon align="inline-end" className="min-w-0 flex-1 justify-start">
            <InputGroupText className="select-none truncate">.{domain}</InputGroupText>
            {canResetSlug && (
              <InputGroupButton
                size="icon-xs"
                className="ml-auto"
                onClick={resetSlugToGeneratedValue}
                aria-label={resetAriaLabel}
                title={resetAriaLabel}
              >
                <Undo2 />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
        <FieldError>{slugErrors.length > 0 ? getFieldError(slugErrors[0]) : null}</FieldError>
        {slugSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-s">
            <span id={suggestionsLabelId} className="text-muted-foreground text-body-s">
              {slugSuggestionsLabel}
            </span>
            <div role="group" aria-labelledby={suggestionsLabelId} className="contents">
              {slugSuggestions.map((suggestion) => (
                <Chip
                  key={suggestion}
                  size="sm"
                  className="min-w-0 max-w-full"
                  title={suggestion}
                  render={<button type="button" />}
                  onClick={() => pickSlugSuggestion(suggestion)}
                >
                  <span className="truncate">{suggestion}</span>
                </Chip>
              ))}
            </div>
          </div>
        )}
        {slugAction}
      </Field>
    </div>
  );
}
