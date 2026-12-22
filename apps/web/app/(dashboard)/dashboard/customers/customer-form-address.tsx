"use client";

import { useState } from "react";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import { Label } from "@louez/ui";

import {
  type CustomerAddressPick,
  getLocalityAfterStreetEdit,
} from "@/app/(storefront)/[slug]/checkout/util.customer-address";
import { AddressInput } from "@/components/ui/address-input";

import type { CustomerFormApi } from "./use-customer-form";
import { getCustomerFormAddressFromDetails } from "./util.customer-form";

interface CustomerFormAddressProps {
  form: CustomerFormApi;
}

const ADDRESS_ID = "customer-address";

/**
 * The address as one item of the layout: its line on top, searched as it is
 * typed, postal code, city and country under it. A suggestion picked fills
 * all four; the line can still be typed by hand.
 */
export const CustomerFormAddress = ({ form }: CustomerFormAddressProps) => {
  const t = useTranslations("dashboard.customers.form");
  const postalCode = useStore(form.store, (state) => state.values.postalCode);
  const city = useStore(form.store, (state) => state.values.city);
  // What the last suggestion filled: editing the street then clears it.
  const [pick, setPick] = useState<CustomerAddressPick | null>(null);

  return (
    <div className="grid gap-xl">
      <form.Field name="address">
        {(field) => (
          <div className="flex min-w-0 flex-col gap-m">
            <Label htmlFor={ADDRESS_ID}>{t("address")}</Label>
            <AddressInput
              id={ADDRESS_ID}
              name={field.name}
              value={field.state.value}
              displayAddress={field.state.value}
              onChange={(nextAddress, latitude) => {
                field.handleChange(nextAddress);
                // With coordinates, a pick is landing: onAddressResolved fills the fields.
                if (latitude !== null) return;
                const locality = getLocalityAfterStreetEdit(pick, {
                  address: nextAddress,
                  postalCode: form.getFieldValue("postalCode"),
                  city: form.getFieldValue("city"),
                });
                form.setFieldValue("postalCode", locality.postalCode);
                form.setFieldValue("city", locality.city);
                if (pick) setPick(null);
              }}
              onAddressResolved={(details) => {
                const { country, ...fields } = getCustomerFormAddressFromDetails(details);
                field.handleChange(fields.address);
                form.setFieldValue("postalCode", fields.postalCode);
                form.setFieldValue("city", fields.city);
                if (country) form.setFieldValue("country", country);
                setPick({ fields, latitude: details.latitude, longitude: details.longitude });
              }}
              // The customer's address is kept as typed: no coordinates needed.
              needsCoordinates={false}
              showMapPicker={false}
              relatedValues={[postalCode, city]}
              onBlur={field.handleBlur}
              // Looks like a search, and says so: picking fills the rest.
              showSearchIcon
            />
          </div>
        )}
      </form.Field>
      <div className="grid gap-xl sm:grid-cols-3">
        <form.AppField name="postalCode">
          {(field) => (
            <field.Input label={t("postalCode")} placeholder={t("postalCodePlaceholder")} />
          )}
        </form.AppField>
        <form.AppField name="city">
          {(field) => <field.Input label={t("city")} placeholder={t("cityPlaceholder")} />}
        </form.AppField>
        <form.AppField name="country">
          {(field) => <field.CountrySelect label={t("country")} placeholder={t("selectCountry")} />}
        </form.AppField>
      </div>
    </div>
  );
};
