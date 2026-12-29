"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { ArrowRightIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { getCountryName, type Country } from "@louez/utils/countries";

interface StoreSettingsBillingSectionProps {
  form: any;
  billingAddressSameAsStore: boolean;
  billingAddress: string;
  billingCity: string;
  billingPostalCode: string;
  billingCountry: string;
  /** The store's own address, printed on contracts while the switch is on. */
  storeAddress: string | null;
  /** The countries this instance offers its stores. */
  countries: readonly Country[];
}

/**
 * The landlord's address on the rental contracts (lib/pdf/contract.tsx): the
 * store's address, or a billing address of its own. The row says which one
 * the contracts show, with the address itself, rather than a note repeating
 * the switch.
 */
export function StoreSettingsBillingSection({
  form,
  billingAddressSameAsStore,
  billingAddress,
  billingCity,
  billingPostalCode,
  billingCountry,
  storeAddress,
  countries,
}: StoreSettingsBillingSectionProps) {
  const t = useTranslations("dashboard.settings");
  const address = storeAddress?.trim();

  return (
    <SettingsSection
      title={t("billingAddress.title")}
      description={t("billingAddress.description")}
    >
      <form.AppField name="billingAddressSameAsStore">
        {(field: any) => (
          <field.Switch
            variant="row"
            label={t("billingAddress.sameAsStore")}
            description={
              billingAddressSameAsStore
                ? address
                  ? t("billingAddress.sameAsStoreFilled", { address })
                  : t("billingAddress.sameAsStoreEmpty")
                : t("billingAddress.infoDifferentAddress")
            }
          >
            {billingAddressSameAsStore ? (
              // The store's address is edited with its contact details.
              <Button
                size="sm"
                variant="outline"
                className="w-fit"
                render={<Link href="/online-store/contact" />}
              >
                {t("billingAddress.editStoreAddress")}
                <ArrowRightIcon className="size-4" aria-hidden />
              </Button>
            ) : (
              <div className="animate-in fade-in-0 slide-in-from-top-2 grid min-w-0 gap-xl duration-200">
                <form.AppField name="billingAddress">
                  {(addressField: any) => (
                    <addressField.Input
                      label={t("billingAddress.address")}
                      placeholder={t("billingAddress.addressPlaceholder")}
                    />
                  )}
                </form.AppField>

                <div className="grid min-w-0 gap-xl @md/section:grid-cols-2">
                  <form.AppField name="billingPostalCode">
                    {(postalCodeField: any) => (
                      <postalCodeField.Input
                        label={t("billingAddress.postalCode")}
                        placeholder={t("billingAddress.postalCodePlaceholder")}
                      />
                    )}
                  </form.AppField>

                  <form.AppField name="billingCity">
                    {(cityField: any) => (
                      <cityField.Input
                        label={t("billingAddress.city")}
                        placeholder={t("billingAddress.cityPlaceholder")}
                      />
                    )}
                  </form.AppField>
                </div>

                <form.AppField name="billingCountry">
                  {(countryField: any) => (
                    <countryField.CountrySelect
                      label={t("billingAddress.country")}
                      countries={countries}
                    />
                  )}
                </form.AppField>

                {(billingAddress || billingCity) && (
                  <div className="bg-muted min-w-0 corner-m p-xl text-body-m break-words">
                    <p className="text-muted-foreground mb-xs font-medium">
                      {t("billingAddress.preview")}
                    </p>
                    <p>{billingAddress}</p>
                    {(billingPostalCode || billingCity) && (
                      <p>
                        {billingPostalCode} {billingCity}
                      </p>
                    )}
                    {billingCountry && <p>{getCountryName(billingCountry)}</p>}
                  </div>
                )}
              </div>
            )}
          </field.Switch>
        )}
      </form.AppField>
    </SettingsSection>
  );
}
