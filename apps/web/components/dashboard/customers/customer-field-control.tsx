"use client";

import type { ReactNode } from "react";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldDefinition } from "@louez/types";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Textarea,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { hasSuspiciousIdentityValue } from "@louez/validations";

import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import { dateToIsoDay, isoDayToDate } from "@/components/form/util.iso-day";
import { PhoneInput } from "@/components/ui/phone-input";
import { useStoreCountry } from "@/contexts/store-context";

import { CustomerFieldDuplicateHint } from "./customer-field-duplicate-hint";

type ControlDefinition = Pick<
  CustomerFieldDefinition,
  | "id"
  | "label"
  | "type"
  | "format"
  | "options"
  | "unit"
  | "helpText"
  | "isRequired"
  | "isSensitive"
  | "isSearchable"
>;

interface CustomerFieldControlProps {
  definition: ControlDefinition;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  /** Already-translated error, when the server or the form refused the value. */
  error?: string;
  /** Record being edited, left out of the duplicate lookup. */
  customerId?: string;
  /** Disables the duplicate lookup, e.g. in the editor preview. */
  preview?: boolean;
  /** Needed when the same field is rendered several times on one page (one block per rented unit). */
  inputId?: string;
  /** Shown at the end of the label row: the record's quick actions (open, call, write). */
  labelAside?: ReactNode;
  /** Focuses the input on mount: a sensitive value just unlocked for editing. */
  autoFocus?: boolean;
}

const getInputType = (type: ControlDefinition["type"]) =>
  type === "email" || type === "url" ? type : "text";

// A custom date can be far back (a licence obtained) or ahead (one expiring).
const DATE_CALENDAR_BOUNDS = {
  startMonth: new Date(1900, 0, 1),
  endMonth: new Date(new Date().getFullYear() + 30, 11, 31),
};

const getInputMode = (type: ControlDefinition["type"]) => {
  if (type === "number") return "decimal";
  if (type === "email" || type === "url") return type;
  return undefined;
};

/** The input of one custom field, whatever form library holds its value. */
export const CustomerFieldControl = ({
  definition,
  value,
  onChange,
  onBlur,
  error,
  customerId,
  preview = false,
  inputId,
  labelAside,
  autoFocus,
}: CustomerFieldControlProps) => {
  const t = useTranslations("dashboard.customers.fields");
  const tPicker = useTranslations("common.dateTimePicker");
  const storeCountry = useStoreCountry();
  const id = inputId ?? `custom-field-${definition.id}`;
  const label = definition.isRequired ? `${definition.label} *` : definition.label;
  const sensitive = definition.isSensitive ? { "data-openreplay-obscured": true } : {};

  if (definition.type === "checkbox") {
    return (
      <div className="flex items-center justify-between gap-xl corner-m edge-s p-l">
        <div className="min-w-0 space-y-xxs">
          <Label htmlFor={id}>{label}</Label>
          {definition.helpText && (
            <p className="text-muted-foreground text-body-m">{definition.helpText}</p>
          )}
        </div>
        <Switch
          id={id}
          checked={value === "true"}
          onCheckedChange={(checked) => onChange(checked ? "true" : "")}
        />
      </div>
    );
  }

  const renderInput = () => {
    switch (definition.type) {
      case "textarea":
        return (
          <Textarea
            id={id}
            rows={3}
            value={value}
            aria-invalid={Boolean(error)}
            onChange={(event) => onChange(event.target.value)}
            onBlur={onBlur}
            autoFocus={autoFocus}
            {...sensitive}
          />
        );
      case "select": {
        const options = definition.options ?? [];
        return (
          <Select
            items={options.map((option) => ({ value: option, label: option }))}
            value={value || null}
            onValueChange={(next) => onChange(next ?? "")}
          >
            {/* The select's own id is replaced by its library: the label names it by id. */}
            <SelectTrigger id={id} aria-labelledby={`${id}-label`} aria-invalid={Boolean(error)}>
              <SelectValue placeholder={t("selectPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option} value={option} label={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      }
      case "date":
        // Typed ("12/03/2031") or picked in the calendar, its menus a century wide.
        return (
          <ReservationDatePickerControl
            id={id}
            value={isoDayToDate(value)}
            onChange={(date) => {
              onChange(dateToIsoDay(date));
              onBlur?.();
            }}
            showTime={false}
            placeholder={tPicker("chooseDate")}
            calendarBounds={DATE_CALENDAR_BOUNDS}
          />
        );
      case "phone":
        return (
          <PhoneInput
            id={id}
            value={value}
            defaultCountry={storeCountry}
            aria-invalid={Boolean(error)}
            onChange={onChange}
            onBlur={onBlur}
          />
        );
      default:
        return (
          <div className="relative">
            <Input
              id={id}
              value={value}
              type={getInputType(definition.type)}
              inputMode={getInputMode(definition.type)}
              autoComplete="off"
              aria-invalid={Boolean(error)}
              className={definition.unit ? "pr-[calc(var(--space-xxl)*2)]" : undefined}
              onChange={(event) => onChange(event.target.value)}
              onBlur={onBlur}
              autoFocus={autoFocus}
              {...sensitive}
            />
            {definition.unit && (
              <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-body-m">
                {definition.unit}
              </span>
            )}
          </div>
        );
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-m">
      {labelAside ? (
        <div className="flex min-w-0 items-center justify-between gap-s">
          <Label id={`${id}-label`} htmlFor={id} data-error={Boolean(error)}>
            {label}
          </Label>
          <div className="-my-xs flex shrink-0 items-center gap-xxs">{labelAside}</div>
        </div>
      ) : (
        <Label id={`${id}-label`} htmlFor={id} data-error={Boolean(error)}>
          {label}
        </Label>
      )}
      {renderInput()}
      {definition.helpText && !error && (
        <p className="text-muted-foreground text-body-m">{definition.helpText}</p>
      )}
      <FieldError>{error}</FieldError>
      {!error && hasSuspiciousIdentityValue(definition.format, value) && (
        <p className="flex items-start gap-s text-body-m">
          <TriangleAlert
            aria-hidden
            className="text-warning-ink mt-xxs size-4 shrink-0"
          />
          {t("suspicious")}
        </p>
      )}
      {!preview && definition.isSearchable && (
        <CustomerFieldDuplicateHint
          definitionId={definition.id}
          value={value}
          customerId={customerId}
        />
      )}
    </div>
  );
};
