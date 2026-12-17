"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldScope, CustomerFieldType } from "@louez/types";
import { Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { CustomerFieldFormatSelect } from "./customer-field-format-select";
import { CustomerFieldOptionsInput } from "./customer-field-options-input";
import { CustomerFieldTextSetting } from "./customer-field-text-setting";
import type {
  CustomerFieldSettingKey,
  CustomerFieldSettingsChanges,
  CustomerFieldSettingsValues,
} from "./util.customer-fields-builder";

interface CustomerFieldGeneralGroupProps {
  idPrefix: string;
  scope: CustomerFieldScope;
  type: CustomerFieldType;
  values: Pick<CustomerFieldSettingsValues, "label" | "helpText" | "options" | "unit" | "format">;
  /** Returns false when a text is refused, so the saved one comes back. */
  onChange: (key: CustomerFieldSettingKey, changes: CustomerFieldSettingsChanges) => boolean | void;
  errorFor: (key: CustomerFieldSettingKey) => string | undefined;
}

/**
 * What a store field is: its name, its help line, and what its type needs.
 * First in the « Général » tab, which already names it: no heading of its own.
 */
export const CustomerFieldGeneralGroup = ({
  idPrefix,
  scope,
  type,
  values,
  onChange,
  errorFor,
}: CustomerFieldGeneralGroupProps) => {
  const t = useTranslations("dashboard.settings.customerFields");

  return (
    <section className="flex flex-col gap-xl py-xxl first:pt-zero last:pb-zero">
      <CustomerFieldTextSetting
        id={`${idPrefix}-label`}
        label={t("dialog.label")}
        value={values.label}
        placeholder={t(
          scope === "customer" ? "dialog.labelPlaceholder" : "dialog.labelPlaceholderItem",
        )}
        maxLength={100}
        error={errorFor("label")}
        onChange={(label) => onChange("label", { label })}
      />
      <CustomerFieldTextSetting
        id={`${idPrefix}-help`}
        label={t("dialog.helpText")}
        value={values.helpText}
        placeholder={t("dialog.helpTextPlaceholder")}
        maxLength={255}
        error={errorFor("helpText")}
        onChange={(helpText) => onChange("helpText", { helpText })}
      />
      {type === "select" && (
        <div className="flex min-w-0 flex-col gap-m">
          <Label htmlFor={`${idPrefix}-options`}>{t("dialog.options")}</Label>
          <CustomerFieldOptionsInput
            id={`${idPrefix}-options`}
            value={values.options}
            placeholder={t("dialog.optionsPlaceholder")}
            invalid={Boolean(errorFor("options"))}
            onChange={(options) => onChange("options", { options })}
          />
          <FieldError>{errorFor("options")}</FieldError>
        </div>
      )}
      {type === "number" && (
        <CustomerFieldTextSetting
          id={`${idPrefix}-unit`}
          label={t("dialog.unit")}
          value={values.unit}
          placeholder={t("dialog.unitPlaceholder")}
          maxLength={32}
            error={errorFor("unit")}
          onChange={(unit) => onChange("unit", { unit })}
        />
      )}
      {type === "text" && (
        <CustomerFieldFormatSelect
          id={`${idPrefix}-format`}
          value={values.format}
          onChange={(format) => onChange("format", { format })}
        />
      )}
    </section>
  );
};
