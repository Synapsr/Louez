"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { revalidateLogic, useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import type { StoreSettings } from "@louez/types";
import { toastManager } from "@louez/ui";
import {
  getCountryTimezones,
  isSameTimezone,
  suggestCountryTimezone,
} from "@louez/utils/country-timezone";
import type { StoreRegions } from "@louez/utils/store-regions";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { RootError } from "@/components/form/root-error";
import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { currenciesByCode, getDefaultCurrencyForCountry } from "@/lib/utils/currency";
import { StoreSettingsBillingSection } from "./components/store-settings-billing-section";
import { TimezoneChangeDialog } from "./timezone-change-dialog";
import { buildCompanyUpdate, type CompanySettingsValues } from "./util.company-settings";

/**
 * A currency this instance offers, or the one the store already uses: a store
 * set up in a former currency (HRK) keeps it until it changes.
 */
const createCompanySettingsSchema = (
  currencies: readonly string[],
  storedCurrency: string | null,
) =>
  z.object({
    country: z.string().length(2),
    timezone: z.string().min(1),
    currency: z
      .string()
      .refine((code) => currencies.includes(code) || code === storedCurrency, "errors.invalidData"),
    billingAddressSameAsStore: z.boolean(),
    billingAddress: z.string(),
    billingCity: z.string(),
    billingPostalCode: z.string(),
    billingCountry: z.string(),
  });

const TIMEZONE_LABEL_ID = "company-timezone-label";

interface CompanySettingsFormProps {
  settings: StoreSettings | null;
  /** The store's own address (edited with its contact details), shown on contracts by default. */
  storeAddress: string | null;
  /** The countries and currencies this instance offers its stores. */
  regions: StoreRegions;
  /** The reservations not over yet, which a new time zone shows at another time of day. */
  upcomingReservationCount: number;
}

export const CompanySettingsForm = ({
  settings,
  storeAddress,
  regions,
  upcomingReservationCount,
}: CompanySettingsFormProps) => {
  const router = useRouter();
  const t = useTranslations("dashboard.settings");
  const tErrors = useTranslations("errors");
  const [rootError, setRootError] = useState<string | null>(null);
  const [isConfirmingTimezone, setIsConfirmingTimezone] = useState(false);
  const updateCompany = useMutation(orpc.dashboard.settings.updateCompany.mutationOptions());

  const defaultCountry = settings?.country || "FR";
  const storedCurrency = settings?.currency ?? null;
  const legacyCurrency =
    storedCurrency && !regions.currencies.some((code) => code === storedCurrency)
      ? { code: storedCurrency, label: t("storeSettings.currencyLegacy", { code: storedCurrency }) }
      : null;
  const companySettingsSchema = createCompanySettingsSchema(regions.currencies, storedCurrency);
  const billingAddress = settings?.billingAddress ?? { useSameAsStore: true };

  const save = async (value: CompanySettingsValues): Promise<void> => {
    setRootError(null);
    try {
      await updateCompany.mutateAsync(buildCompanyUpdate(value, storedCurrency));
    } catch (error) {
      const key = apiErrorKey(error);
      setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
      return;
    }
    toastManager.add({ title: t("settingsSaved"), type: "success" });
    form.reset();
    router.refresh();
  };

  const form = useAppForm({
    defaultValues: {
      country: defaultCountry,
      timezone: suggestCountryTimezone(defaultCountry, settings?.timezone),
      currency: settings?.currency || getDefaultCurrencyForCountry(defaultCountry),
      billingAddressSameAsStore: billingAddress.useSameAsStore,
      billingAddress: billingAddress.address ?? "",
      billingCity: billingAddress.city ?? "",
      billingPostalCode: billingAddress.postalCode ?? "",
      billingCountry: billingAddress.country ?? defaultCountry,
    },
    validators: { onSubmit: companySettingsSchema },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    onSubmit: async ({ value }) => {
      if (settings?.timezone && !isSameTimezone(value.timezone, settings.timezone)) {
        setIsConfirmingTimezone(true);
        return;
      }
      await save(value);
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);
  const billingAddressSameAsStore = useStore(
    form.store,
    (state) => state.values.billingAddressSameAsStore,
  );
  const billingAddressValue = useStore(form.store, (state) => state.values.billingAddress);
  const billingCity = useStore(form.store, (state) => state.values.billingCity);
  const billingPostalCode = useStore(form.store, (state) => state.values.billingPostalCode);
  const billingCountry = useStore(form.store, (state) => state.values.billingCountry);
  const country = useStore(form.store, (state) => state.values.country);
  const timezone = useStore(form.store, (state) => state.values.timezone);
  const timezones = getCountryTimezones(country, timezone);
  const selectedTimezone = timezones.find((zone) => zone.timezone === timezone);

  // A new country brings its usual currency along, and its main time zone
  // unless it has the store's; the store can still override both.
  const handleCountryChange = (nextCountry: string) => {
    form.setFieldValue("currency", getDefaultCurrencyForCountry(nextCountry));
    form.setFieldValue("timezone", suggestCountryTimezone(nextCountry, timezone));
  };

  const confirmTimezone = async () => {
    await save(form.state.values);
    setIsConfirmingTimezone(false);
  };

  return (
    <form.AppForm>
      <form.Form className="space-y-xl sm:space-y-xxl">
        <RootError error={rootError} />

        {/* No title: "Pays et devise" only repeated the two labels. What each one
            changes is now said on its own row. */}
        <SettingsSection>
          <form.AppField name="country">
            {(field) => (
              <SettingsRow
                label={t("storeSettings.country")}
                htmlFor={field.name}
                wideControl
                control={
                  <field.CountrySelect
                    countries={regions.countries}
                    onValueChange={handleCountryChange}
                  />
                }
              />
            )}
          </form.AppField>

          <form.AppField name="timezone">
            {(field) => (
              <SettingsRow
                label={t("storeSettings.countryTimezone")}
                labelId={TIMEZONE_LABEL_ID}
                htmlFor={timezones.length > 1 ? field.name : undefined}
                wideControl
                control={<field.TimezoneSelect country={country} labelId={TIMEZONE_LABEL_ID} />}
              />
            )}
          </form.AppField>

          <form.AppField name="currency">
            {(field) => (
              <SettingsRow
                label={t("storeSettings.currency")}
                description={t("companySettings.localization.currencyDescription")}
                htmlFor={field.name}
                wideControl
                control={
                  <field.CurrencySelect
                    currencies={currenciesByCode(regions.currencies)}
                    legacyCurrency={legacyCurrency}
                  />
                }
              />
            )}
          </form.AppField>
        </SettingsSection>

        <StoreSettingsBillingSection
          form={form}
          billingAddressSameAsStore={billingAddressSameAsStore}
          billingAddress={billingAddressValue}
          billingCity={billingCity}
          billingPostalCode={billingPostalCode}
          billingCountry={billingCountry}
          storeAddress={storeAddress}
          countries={regions.countries}
        />

        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={updateCompany.isPending}
          onReset={() => form.reset()}
        />

        {selectedTimezone && (
          <TimezoneChangeDialog
            open={isConfirmingTimezone}
            timezone={selectedTimezone}
            upcomingReservationCount={upcomingReservationCount}
            isPending={updateCompany.isPending}
            onConfirm={() => void confirmTimezone()}
            onCancel={() => setIsConfirmingTimezone(false)}
          />
        )}
      </form.Form>
    </form.AppForm>
  );
};
