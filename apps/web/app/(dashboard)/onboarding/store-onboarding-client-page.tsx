"use client";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { Button, Label } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { getCountryTimezones } from "@louez/utils/country-timezone";
import type { StoreRegions } from "@louez/utils/store-regions";

import { AgentAssistantCard } from "@/components/agent-connections/agent-assistant-card";
import { StoreSwitcher } from "@/components/dashboard/store-switcher";
import { FormStoreNameSlug } from "@/components/form/form-store-name-slug";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { AddressInput } from "@/components/ui/address-input";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { currenciesByCode } from "@/lib/utils/currency";

import { getFieldError } from "@/hooks/form/form-context";

import { OnboardingStepHeader } from "./_components/step-header";
import { useOnboardingSteps } from "./_lib/steps-context";
import { useStoreStep } from "./use-store-step";

interface StoreWithRole {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  onboardingCompleted: boolean;
  role: "owner" | "member" | "platform_admin";
}

interface StoreOnboardingClientPageProps {
  stores: StoreWithRole[];
  currentStoreId: string | null;
  editingStoreId: string | null;
  /** The countries and currencies this instance offers its stores. */
  regions: StoreRegions;
  initialCountry: string;
  /** The country of the request's IP address, null when unknown. */
  requestCountry: string | null;
  /** False once the store has a country of its own. */
  shouldDetectCountry: boolean;
  /** The signed-in user's email. */
  accountEmail: string;
  /** Where an assistant connects, for the offer above the form. */
  mcpEndpoint: McpEndpoint;
}

export function StoreOnboardingClientPage({
  stores,
  currentStoreId,
  editingStoreId,
  regions,
  initialCountry,
  requestCountry,
  shouldDetectCountry,
  accountEmail,
  mcpEndpoint,
}: StoreOnboardingClientPageProps) {
  const router = useRouter();
  const t = useTranslations("onboarding.store");
  const tCommon = useTranslations("common");
  const {
    form,
    clearSlugSubmitError,
    handleCountrySelection,
    country,
    latitude,
    longitude,
    isNavigating,
  } = useStoreStep({
    editingStoreId,
    accountEmail,
    countries: regions.countries,
    initialCountry,
    requestCountry,
    shouldDetectCountry,
  });

  const { NEXT_PUBLIC_APP_DOMAIN: domain } = usePublicEnv();
  const canSwitchAccount = Boolean(currentStoreId && stores.length > 0);
  // Back to profile only when it is part of this flow (first onboarding):
  // the step list is snapshotted per page load, so it still includes the
  // profile step right after completing it — exactly when "go fix a typo"
  // matters — and excludes it on later store creations.
  const hasProfileStep = useOnboardingSteps().some((step) => step.key === "profile");

  return (
    <>
      {canSwitchAccount && currentStoreId && (
        <div className="mb-xxl">
          <StoreSwitcher stores={stores} currentStoreId={currentStoreId} />
        </div>
      )}
      {/* The header and the assistant card read as one block, the form as the next. */}
      <OnboardingStepHeader title={t("title")} description={t("description")} className="mb-xl" />
      {/* Never in the way: the form below works without it. */}
      <AgentAssistantCard {...mcpEndpoint} className="mb-[calc(var(--space-xxl)*4/3)]" />
      <form.AppForm>
        <form.Form className="space-y-xxl">
          {/* Store Name + Slug Preview */}
          <form.Field name="name">
            {(nameField) => (
              <form.Field name="slug">
                {(slugField) => (
                  <FormStoreNameSlug
                    nameValue={nameField.state.value}
                    nameErrors={nameField.state.meta.errors}
                    slugValue={slugField.state.value}
                    slugErrors={slugField.state.meta.errors}
                    onNameChange={nameField.handleChange}
                    onNameBlur={nameField.handleBlur}
                    onSlugChange={(value) => {
                      clearSlugSubmitError();
                      slugField.handleChange(value);
                    }}
                    label={t("name")}
                    slugLabel={t("slug")}
                    namePlaceholder={t("namePlaceholder")}
                    slugPlaceholder={t("slugPlaceholder")}
                    domain={domain}
                    resetAriaLabel={t("resetSlug")}
                  />
                )}
              </form.Field>
            )}
          </form.Field>

          {/* Location & Contact Section */}
          <div className="space-y-xl edge-t-s pt-xl">
            {/* <div className="text-muted-foreground flex items-center gap-2 text-sm font-medium">
              <Globe className="h-4 w-4" />
              {t('locationSection')}
            </div> */}
            <div className="grid grid-cols-2 gap-xl">
              <form.AppField name="country">
                {(field) => (
                  <field.CountrySelect
                    label={t("country")}
                    placeholder={t("countryPlaceholder")}
                    countries={regions.countries}
                    onValueChange={handleCountrySelection}
                  />
                )}
              </form.AppField>

              <form.AppField name="currency">
                {(field) => (
                  <field.CurrencySelect
                    label={t("currency")}
                    placeholder={t("currencyPlaceholder")}
                    currencies={currenciesByCode(regions.currencies)}
                  />
                )}
              </form.AppField>
            </div>
            {getCountryTimezones(country).length > 1 && (
              <form.AppField name="timezone">
                {(field) => <field.TimezoneSelect label={t("timezone")} country={country} />}
              </form.AppField>
            )}
            <div className="grid md:grid-cols-2 gap-xl">
              <form.AppField name="email">
                {(field) => (
                  <field.Input
                    label={t("contactEmail")}
                    type="email"
                    placeholder={t("emailPlaceholder")}
                  />
                )}
              </form.AppField>

              <form.AppField name="phone">
                {(field) => (
                  <field.PhoneInput
                    label={t("contactPhone")}
                    defaultCountry={country}
                    placeholder={t("phonePlaceholder")}
                  />
                )}
              </form.AppField>
            </div>
            <form.Field name="address">
              {(field) => (
                <div className="grid gap-m">
                  <Label htmlFor="address">{t("address")}</Label>
                  <AddressInput
                    id="address"
                    value={field.state.value || ""}
                    latitude={latitude}
                    longitude={longitude}
                    onChange={(address, lat, lng) => {
                      field.handleChange(address);
                      form.setFieldValue("latitude", lat);
                      form.setFieldValue("longitude", lng);
                    }}
                    placeholder={t("addressPlaceholder")}
                  />
                  <p className="text-muted-foreground text-body-m">{t("addressHelp")}</p>
                  {field.state.meta.errors.length > 0 && (
                    <FieldError>{getFieldError(field.state.meta.errors[0])}</FieldError>
                  )}
                </div>
              )}
            </form.Field>
          </div>

          <div className="mt-m flex items-center gap-l">
            {hasProfileStep && (
              <Button
                type="button"
                touch
                variant="ghost"
                disabled={isNavigating}
                onClick={() => router.push("/onboarding/profile")}
              >
                {tCommon("back")}
              </Button>
            )}
            <form.SubscribeButton touch className="flex-1" isPending={isNavigating}>
              {tCommon("next")}
            </form.SubscribeButton>
          </div>
        </form.Form>
      </form.AppForm>
    </>
  );
}
