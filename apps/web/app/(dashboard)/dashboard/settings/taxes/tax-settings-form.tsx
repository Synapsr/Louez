"use client";

import { useRouter } from "next/navigation";
import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { z } from "zod";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  toastManager,
} from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";

import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import type { StoreSettings, TaxSettings } from "@louez/types";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { RootError } from "@/components/form/root-error";
import { getFieldError } from "@/hooks/form/form-context";

const createTaxSettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    defaultRate: z
      .number()
      .min(0, t("minValue", { min: 0 }))
      .max(100, t("maxValue", { max: 100 })),
    displayMode: z.enum(["inclusive", "exclusive"]),
    taxLabel: z.string().max(20),
    taxNumber: z.string().max(30),
  });

interface Store {
  id: string;
  settings: StoreSettings | null;
}

interface TaxSettingsFormProps {
  store: Store;
}

export function TaxSettingsForm({ store }: TaxSettingsFormProps) {
  const router = useRouter();
  const updateTaxes = useMutation(orpc.dashboard.settings.updateTaxes.mutationOptions());
  const tErrors = useTranslations("errors");
  const t = useTranslations("dashboard.settings.taxes");
  const tValidation = useTranslations("validation");
  const format = useFormatter();
  // The VAT rate as typed ("5,"), until the field is left.
  const [rateDraft, setRateDraft] = useState<string | null>(null);

  const taxSettingsSchema = createTaxSettingsSchema(tValidation);

  const currentTax: TaxSettings = store.settings?.tax || {
    enabled: false,
    defaultRate: 20,
    displayMode: "inclusive",
    taxLabel: "",
    taxNumber: "",
  };

  const [rootError, setRootError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: {
      enabled: currentTax.enabled,
      defaultRate: currentTax.defaultRate,
      displayMode: currentTax.displayMode,
      taxLabel: currentTax.taxLabel || "",
      taxNumber: currentTax.taxNumber || "",
    },
    validators: { onSubmit: taxSettingsSchema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await updateTaxes.mutateAsync({
          ...value,
          taxLabel: value.taxLabel || null,
          taxNumber: value.taxNumber || null,
        });
      } catch (error) {
        const key = apiErrorKey(error);
        setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
        return;
      }
      toastManager.add({ title: t("saved"), type: "success" });
      form.options.defaultValues = value;
      form.reset();
      router.refresh();
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  const isEnabled = useStore(form.store, (s) => s.values.enabled);
  const displayMode = useStore(form.store, (s) => s.values.displayMode);
  const defaultRate = useStore(form.store, (s) => s.values.defaultRate);

  const taxLabel = useStore(form.store, (s) => s.values.taxLabel);

  // A worked example in the store's currency, so the choice reads as money,
  // not as a definition of TTC and HT.
  const money = (amount: number) =>
    format.number(amount, { style: "currency", currency: store.settings?.currency || "EUR" });
  const rate = defaultRate || 0;
  const label = taxLabel.trim() || t("taxLabelPlaceholder");
  const incl = t("displayModeInclusive");
  const excl = t("displayModeExclusive");
  const example =
    displayMode === "inclusive"
      ? t("exampleInclusive", {
          price: money(100),
          net: money(100 / (1 + rate / 100)),
          tax: money(100 - 100 / (1 + rate / 100)),
          label,
          incl,
          excl,
        })
      : t("exampleExclusive", {
          price: money(100),
          total: money(100 + rate),
          tax: money(rate),
          label,
          incl,
          excl,
        });

  return (
    <form.AppForm>
      <form.Form className="space-y-xl sm:space-y-xxl">
        <RootError error={rootError} />

        <SettingsSection>
          <form.AppField name="enabled">
            {(field) => (
              <field.Switch
                variant="row"
                label={t("enabled")}
                description={t("enabledDescription")}
              />
            )}
          </form.AppField>

          {isEnabled && (
            <form.Field name="defaultRate">
              {(field) => (
                <SettingsRow
                  label={t("defaultRate")}
                  description={t("defaultRateDescription")}
                  htmlFor={field.name}
                  control={
                    // A plain field, no browser arrows: figures and one decimal
                    // separator (a comma or a point, 5,5 or 5.5), at most two
                    // decimals, kept as typed until the field is left.
                    <InputGroup>
                      <InputGroupInput
                        id={field.name}
                        inputMode="decimal"
                        autoComplete="off"
                        className="tabular-nums"
                        value={
                          rateDraft ??
                          format.number(field.state.value, {
                            maximumFractionDigits: 2,
                            useGrouping: false,
                          })
                        }
                        onChange={(event) => {
                          const typed = event.target.value.replace(/[^\d.,]/g, "");
                          const match = typed.match(/^(\d{0,3})(?:([.,])(\d{0,2}))?/);
                          const draft = match ? match[0] : "";
                          setRateDraft(draft);
                          const rate = Number.parseFloat(draft.replace(",", "."));
                          field.handleChange(Number.isNaN(rate) ? 0 : Math.min(100, rate));
                        }}
                        onBlur={() => {
                          setRateDraft(null);
                          field.handleBlur();
                        }}
                        aria-invalid={field.state.meta.errors.length > 0}
                      />
                      <InputGroupAddon align="inline-end">
                        <InputGroupText>%</InputGroupText>
                      </InputGroupAddon>
                    </InputGroup>
                  }
                >
                  {field.state.meta.errors.length > 0 && (
                    <FieldError>{getFieldError(field.state.meta.errors[0])}</FieldError>
                  )}
                </SettingsRow>
              )}
            </form.Field>
          )}

          {isEnabled && (
            <form.Field name="displayMode">
              {(field) => (
                <SettingsRow
                  layout="stack"
                  label={t("displayModeSection")}
                  labelId="tax-display-mode-label"
                  control={
                    // Two cards side by side, each with its own legend, so
                    // both options are compared at a glance.
                    <FormRadioCardGroup
                      value={field.state.value}
                      onChange={field.handleChange}
                      labelledBy="tax-display-mode-label"
                      options={[
                        {
                          value: "inclusive",
                          label: incl,
                          description: t("displayModeInclusiveDescription"),
                        },
                        {
                          value: "exclusive",
                          label: excl,
                          description: t("displayModeExclusiveDescription"),
                        },
                      ]}
                      columns={2}
                      indicatorPosition="end"
                      errors={field.state.meta.errors}
                    />
                  }
                >
                  <p className="bg-muted text-foreground/80 corner-m px-l py-m text-body-m tabular-nums">
                    {example}
                  </p>
                </SettingsRow>
              )}
            </form.Field>
          )}
        </SettingsSection>

        {isEnabled && (
          <SettingsSection title={t("documentsSection")}>
            <form.AppField name="taxNumber">
              {(field) => (
                <SettingsRow
                  label={t("taxNumber")}
                  description={t("taxNumberDescription")}
                  htmlFor={field.name}
                  control={<field.Input placeholder={t("taxNumberPlaceholder")} />}
                />
              )}
            </form.AppField>

            <form.AppField name="taxLabel">
              {(field) => (
                <SettingsRow
                  label={t("taxLabel")}
                  description={t("taxLabelDescription")}
                  htmlFor={field.name}
                  control={<field.Input placeholder={t("taxLabelPlaceholder")} />}
                />
              )}
            </form.AppField>
          </SettingsSection>
        )}

        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={updateTaxes.isPending}
          onReset={() => form.reset()}
        />
      </form.Form>
    </form.AppForm>
  );
}
