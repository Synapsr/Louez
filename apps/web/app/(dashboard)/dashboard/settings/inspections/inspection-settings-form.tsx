"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";
import { InputQuantity, toastManager } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { useStore } from "@tanstack/react-form";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FormRadioCardGroup } from "@/components/form/form-radio-card-group";
import type { StoreSettings, InspectionSettings } from "@louez/types";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { RootError } from "@/components/form/root-error";
import { getFieldError } from "@/hooks/form/form-context";
import { apiErrorText } from "@/lib/orpc/errors";
import { inspectionsMutations } from "@/lib/queries/inspections.queries";

const INSPECTION_MODES = ["optional", "recommended", "required"] as const;

const createInspectionSettingsSchema = (
  t: (key: string, params?: Record<string, string | number | Date>) => string,
) =>
  z.object({
    enabled: z.boolean(),
    mode: z.enum(INSPECTION_MODES),
    requireCustomerSignature: z.boolean(),
    autoGeneratePdf: z.boolean(),
    maxPhotosPerItem: z
      .number()
      .min(1, t("minValue", { min: 1 }))
      .max(50, t("maxValue", { max: 50 })),
  });

interface Store {
  id: string;
  settings: StoreSettings | null;
}

interface InspectionSettingsFormProps {
  store: Store;
  readOnly?: boolean;
}

export function InspectionSettingsForm({ store, readOnly = false }: InspectionSettingsFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const t = useTranslations("dashboard.settings.inspection");
  const tValidation = useTranslations("validation");
  const tErrors = useTranslations("errors");
  const updateSettings = useMutation(inspectionsMutations.updateSettings());

  const inspectionSettingsSchema = createInspectionSettingsSchema(tValidation);

  const currentInspection: InspectionSettings = store.settings?.inspection || {
    enabled: false,
    mode: "optional",
    requireCustomerSignature: true,
    autoGeneratePdf: true,
    maxPhotosPerItem: 10,
  };

  const [rootError, setRootError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: {
      enabled: currentInspection.enabled,
      mode: currentInspection.mode || "optional",
      requireCustomerSignature: currentInspection.requireCustomerSignature,
      autoGeneratePdf: currentInspection.autoGeneratePdf,
      maxPhotosPerItem: currentInspection.maxPhotosPerItem,
    },
    validators: { onSubmit: inspectionSettingsSchema },
    onSubmit: async ({ value }) => {
      if (readOnly) return;
      setRootError(null);
      startTransition(async () => {
        try {
          await updateSettings.mutateAsync(value);
        } catch (error) {
          setRootError(apiErrorText(error, tErrors));
          return;
        }
        toastManager.add({ title: t("saved"), type: "success" });
        form.options.defaultValues = value;
        form.reset();
        startTransition(() => router.refresh());
      });
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  const isEnabled = useStore(form.store, (s) => s.values.enabled);
  return (
    <form.AppForm>
      <form.Form
        className="space-y-xl sm:space-y-xxl"
        {...(readOnly
          ? {
              onSubmit: (event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                event.stopPropagation();
              },
            }
          : {})}
      >
        <RootError error={rootError} />

        {/* The switch row says what the feature is: the card title that
            repeated it ("Fonctionnalité d'état des lieux") is gone. */}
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
            <form.Field name="mode">
              {(field) => (
                <SettingsRow
                  layout="stack"
                  label={t("modeSection")}
                  labelId="inspection-mode-label"
                  description={t("modeSectionDescription")}
                  control={
                    <div data-demo-target="inspection-mode">
                      <FormRadioCardGroup
                        value={field.state.value}
                        onChange={field.handleChange}
                        labelledBy="inspection-mode-label"
                        options={[
                          {
                            value: "optional",
                            label: t("modeOptional"),
                            description: t("modeOptionalDescription"),
                          },
                          {
                            value: "recommended",
                            label: t("modeRecommended"),
                            description: t("modeRecommendedDescription"),
                          },
                          {
                            value: "required",
                            label: t("modeRequired"),
                            description: t("modeRequiredDescription"),
                          },
                        ]}
                        columns={1}
                        indicatorPosition="end"
                        errors={field.state.meta.errors}
                      />
                    </div>
                  }
                />
              )}
            </form.Field>
          )}
        </SettingsSection>

        {/* What an inspection holds: its photos, the customer's signature, its PDF. */}
        {isEnabled && (
          <SettingsSection title={t("contentSection")}>
            <form.Field name="maxPhotosPerItem">
              {(field) => (
                <SettingsRow
                  // Inline, like the switches: the compact −/+ field ends the
                  // row on the right edge, at every width.
                  layout="inline"
                  label={t("maxPhotosPerItem")}
                  description={t("maxPhotosPerItemDescription")}
                  htmlFor={field.name}
                  control={
                    // The custom quantity field (−/+, figures typed), not the
                    // browser's arrows; the label already says "photos".
                    <InputQuantity
                      id={field.name}
                      variant="field"
                      value={field.state.value}
                      onChange={field.handleChange}
                      min={1}
                      max={50}
                      maxDigits={2}
                      ariaLabel={t("maxPhotosPerItem")}
                    />
                  }
                >
                  {field.state.meta.errors.length > 0 && (
                    <FieldError>{getFieldError(field.state.meta.errors[0])}</FieldError>
                  )}
                </SettingsRow>
              )}
            </form.Field>

            {/* The landing demo flips this switch: it keeps its target. */}
            <div data-demo-target="inspection-signature-setting">
              <form.AppField name="requireCustomerSignature">
                {(field) => (
                  <field.Switch
                    variant="row"
                    label={t("requireCustomerSignature")}
                    description={t("requireCustomerSignatureDescription")}
                  />
                )}
              </form.AppField>
            </div>

            <form.AppField name="autoGeneratePdf">
              {(field) => (
                <field.Switch
                  variant="row"
                  label={t("autoGeneratePdf")}
                  description={t("autoGeneratePdfDescription")}
                />
              )}
            </form.AppField>
          </SettingsSection>
        )}

        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={isPending}
          onReset={() => form.reset()}
        />
      </form.Form>
    </form.AppForm>
  );
}
