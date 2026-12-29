"use client";

import { useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { DisabledControlsProvider, toastManager } from "@louez/ui";

import {
  type BillingDetails,
  type BillingDetailsField,
  billingDetailsFieldSchema,
} from "@louez/api/contracts/billing";
import type { Country } from "@louez/utils/countries";

import type { BillingDetailsView } from "@/lib/billing-sync/pages";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorCode, apiErrorDetails } from "@/lib/orpc/errors";
import { billingSettingsMutations } from "@/lib/queries/billing.queries";

/** The fields a refused save names (packages/api `billingSettingsErrors.detailsInvalid`). */
const refusedFields = z.object({ fields: z.array(billingDetailsFieldSchema) });

type ReadyDetails = Extract<BillingDetailsView, { kind: "ready" }>;

/**
 * The billing details on Louez's invoices to the store: legal name, billing email,
 * address and EU VAT number. They live on the store's Stripe customer, which the
 * service writes; Stripe checks the VAT number with VIES after a save.
 */
export const BillingDetailsFormView = ({
  details,
  countries,
  readOnly,
}: {
  details: ReadyDetails;
  /** The countries this instance offers its stores. */
  countries: readonly Country[];
  readOnly: boolean;
}) => {
  const t = useTranslations("dashboard.settings.billing.details");
  const router = useRouter();
  const [rootError, setRootError] = useState<string | null>(null);
  const save = useMutation(billingSettingsMutations.saveDetails());

  const schema = useMemo(() => {
    const required = z.string().trim().min(1, t("errors.required"));
    return z.object({
      legalName: required,
      email: z.string().trim().email(t("errors.email")),
      line1: required,
      line2: z.string(),
      postalCode: z.string(),
      city: required,
      state: z.string(),
      country: required,
      vatNumber: z.string(),
    });
  }, [t]);

  const form = useAppForm({
    defaultValues: {
      legalName: details.legalName,
      email: details.email,
      line1: details.address.line1,
      line2: details.address.line2,
      postalCode: details.address.postalCode,
      city: details.address.city,
      state: details.address.state,
      country: details.address.country || details.storeCountry || "",
      vatNumber: details.vat?.number ?? "",
    } satisfies BillingDetails,
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await save.mutateAsync(value);
      } catch (error) {
        const code = apiErrorCode(error);
        if (code === "BILLING_DETAILS_INVALID") {
          const refused = refusedFields.safeParse(apiErrorDetails(error));
          for (const field of refused.data?.fields ?? []) refuse(field);
          return;
        }
        setRootError(
          code === "BILLING_SERVICE_UNAVAILABLE" ? t("errors.unavailable") : t("errors.failed"),
        );
        return;
      }
      toastManager.add({ type: "success", title: t("saved") });
      form.options.defaultValues = value;
      form.reset();
      router.refresh();
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  // A country filled in from the store, never saved yet: the details as shown
  // differ from the stored ones, so they can be saved untouched (prod's button
  // always could).
  const prefilled = !details.address.country && Boolean(details.storeCountry);
  const isSubmitting = useStore(form.store, (s) => s.isSubmitting);

  /** A field the service or Stripe refused, said under the field. */
  const refuse = (field: BillingDetailsField) =>
    form.setFieldMeta(field, (prev) => ({
      ...prev,
      isTouched: true,
      errorMap: {
        ...prev.errorMap,
        onSubmit: field === "vatNumber" ? t("errors.vatNumber") : t("errors.refused"),
      },
    }));

  return (
    <DisabledControlsProvider disabled={readOnly}>
      <form.AppForm>
        <form.Form className="space-y-xl" formName="settings.billing.details">
          <form.AppField name="legalName">
            {(field) => (
              <field.Input
                label={t("legalName")}
                description={t("legalNameHint")}
                autoComplete="organization"
              />
            )}
          </form.AppField>
          <form.AppField name="email">
            {(field) => (
              <field.Input
                label={t("email")}
                description={t("emailHint")}
                type="email"
                autoComplete="email"
              />
            )}
          </form.AppField>
          <form.AppField name="line1">
            {(field) => <field.Input label={t("line1")} autoComplete="address-line1" />}
          </form.AppField>
          <form.AppField name="line2">
            {(field) => <field.Input label={t("line2")} autoComplete="address-line2" />}
          </form.AppField>
          <div className="grid gap-xl sm:grid-cols-2">
            <form.AppField name="postalCode">
              {(field) => <field.Input label={t("postalCode")} autoComplete="postal-code" />}
            </form.AppField>
            <form.AppField name="city">
              {(field) => <field.Input label={t("city")} autoComplete="address-level2" />}
            </form.AppField>
          </div>
          <div className="grid gap-xl sm:grid-cols-2">
            <form.AppField name="state">
              {(field) => <field.Input label={t("state")} autoComplete="address-level1" />}
            </form.AppField>
            <form.AppField name="country">
              {(field) => (
                <field.CountrySelect
                  label={t("country")}
                  placeholder={t("countryPlaceholder")}
                  countries={countries}
                />
              )}
            </form.AppField>
          </div>
          <form.AppField name="vatNumber">
            {(field) => (
              <field.Input
                label={t("vatNumber")}
                description={
                  details.vat && field.state.value === details.vat.number
                    ? t(`vat.${details.vat.check}`)
                    : t("vatNumberHint")
                }
              />
            )}
          </form.AppField>

          <RootError error={rootError} />
          {/* Saved like every other settings page: the bar shows once something changed, or
              while a prefilled value waits to be saved. */}
          {!readOnly && (
            <FloatingSaveBar
              isDirty={isDirty || prefilled}
              changeCount={Math.max(changeCount, prefilled ? 1 : 0)}
              isLoading={isSubmitting || save.isPending}
              onReset={() => form.reset()}
            />
          )}
        </form.Form>
      </form.AppForm>
    </DisabledControlsProvider>
  );
};
