"use client";

import { useStore } from "@tanstack/react-form";
import { ArrowRight, Wand2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger, StepContent } from "@louez/ui";
import type {
  CheckoutProfileField,
  CustomerExtraLayoutItem,
  CustomerFieldPublic,
} from "@louez/validations";

import type { CustomerProfileFormValues } from "@/components/storefront/customer-fields/customer-fields.types";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import type { AddressInputSource } from "@/components/ui/address-input";
import { buildLoginPath } from "@/lib/customer-auth/util.account-redirect";

import { withForm } from "@/hooks/form/form";

import type { CheckoutInitialCustomer } from "../checkout.types";
import type { CustomerAddressPick } from "../util.customer-address";
import { checkoutFormOptions, checkoutStepProps } from "../validator.checkout";

import { CheckoutAddressFields } from "./checkout-address-fields";
import { CheckoutBusinessFields } from "./checkout-business-fields";
import { CheckoutCustomerFields } from "./checkout-customer-fields";
import { CheckoutStepActions } from "./checkout-step-actions";

const IS_DEVELOPMENT = process.env.NODE_ENV === "development";
interface CheckoutContactStepProps {
  /** Show a fixed example customer without sign-in, autofill or business lookups. */
  sampleNotice?: string;
  storeId: string;
  /** ISO-2 country of the store — drives the phone prefix and the company identifier fields. */
  storeCountry: string;
  /** Whether the store requires the customer address. */
  showAddressFields: boolean;
  sessionCustomer: CheckoutInitialCustomer | null;
  onSessionCustomer: (customer: CheckoutInitialCustomer | null) => void;
  /** Test mode (lib/test-reservations): the owner's e-mail, which cannot be changed. */
  testModeEmail: string | null;
  addressPick: CustomerAddressPick | null;
  onAddressPickChange: (pick: CustomerAddressPick | null) => void;
  /** Where the address field looks addresses up; the platform's lookup by default. */
  addressSource?: AddressInputSource;
  /** Native profile fields this cart asks (birth date, source, links). */
  profileFields: CheckoutProfileField[];
  /** Customer-scope custom fields this cart asks the buyer's type. */
  customerFields: CustomerFieldPublic[];
  /** How the owner laid those native and custom fields out. */
  customerLayout: CustomerExtraLayoutItem[];
  /** Values the signed-in customer has on file; empty for a guest. */
  savedCustomerFieldValues: Record<string, string>;
  /** Native values the signed-in customer has on file; blank for a guest. */
  savedCustomerProfileValues: CustomerProfileFormValues;
  /** What the store asks is still loading: going on now could skip a question. */
  isCustomFieldsLoading: boolean;
  onContinue: () => void;
  /** Direction the step flow moved in, for the entrance animation. */
  stepDirection: "forward" | "backward";
}

export const CheckoutContactStep = withForm({
  ...checkoutFormOptions,
  props: checkoutStepProps<CheckoutContactStepProps>(),
  render: ({
    form,
    sampleNotice,
    storeId,
    storeCountry,
    showAddressFields,
    sessionCustomer,
    onSessionCustomer,
    testModeEmail,
    addressPick,
    onAddressPickChange,
    addressSource,
    profileFields,
    customerFields,
    customerLayout,
    savedCustomerFieldValues,
    savedCustomerProfileValues,
    isCustomFieldsLoading,
    onContinue,
    stepDirection,
  }) => {
    const t = useTranslations("storefront.checkout");
    const tTestMode = useTranslations("storefront.testMode");
    const isBusinessCustomer = useStore(form.store, (state) => state.values.isBusinessCustomer);
    const hasNotes = useStore(form.store, (state) => state.values.notes.length > 0);

    const handleDevAutofill = () => {
      onAddressPickChange(null);
      form.setFieldValue("firstName", "Teo");
      form.setFieldValue("lastName", "Lumy");
      form.setFieldValue("email", "teo+@lumy.bzh");
      form.setFieldValue("phone", "+33612345678");
      form.setFieldValue("isBusinessCustomer", false);
      form.setFieldValue("address", "1 rue de la Location");
      form.setFieldValue("postalCode", "75001");
      form.setFieldValue("city", "Paris");
      form.setFieldValue("acceptCgv", true);
    };

    return (
      <>
        <StepContent className="flex flex-col gap-xl" direction={stepDirection}>
          <div className="flex items-start justify-between gap-l">
            <div className="flex flex-col gap-xs">
              <SectionHeader title={t("steps.contact")} level="h2" className="mb-zero sm:mb-zero" />
              {sampleNotice && <p className="text-body-m text-muted-foreground">{sampleNotice}</p>}
              {!sampleNotice && !sessionCustomer && !testModeEmail && (
                <p className="text-body-m text-muted-foreground">
                  {t.rich("returningCustomer.loginLink", {
                    signin: (chunks) => (
                      <StorefrontLink
                        href={buildLoginPath({ redirect: "/checkout" })}
                        prefetch={false}
                        className="corner-s font-medium text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {chunks}
                      </StorefrontLink>
                    ),
                  })}
                </p>
              )}
            </div>
            {IS_DEVELOPMENT && !sampleNotice && (
              <Button type="button" variant="outline" size="sm" onClick={handleDevAutofill}>
                <Wand2 data-slot="icon" />
                Remplir dev
              </Button>
            )}
          </div>

          {sessionCustomer && (
            <div className="flex items-center justify-between gap-l corner-m bg-muted px-l py-m text-body-m">
              <span className="truncate">
                {t("returningCustomer.signedInAs", {
                  name:
                    `${sessionCustomer.firstName} ${sessionCustomer.lastName}`.trim() ||
                    sessionCustomer.email,
                })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="shrink-0 text-muted-foreground"
                onClick={() => onSessionCustomer(null)}
              >
                {t("returningCustomer.notYou")}
              </Button>
            </div>
          )}

          <fieldset className="contents" disabled={Boolean(sampleNotice)}>
            <form.AppField name="email">
              {(field) => (
                <field.Input
                  label={t("email")}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={t("emailPlaceholder")}
                  {...(testModeEmail
                    ? {
                        readOnly: true,
                        description: tTestMode("emailLocked", { email: testModeEmail }),
                      }
                    : {})}
                />
              )}
            </form.AppField>

            <div className="grid gap-l sm:grid-cols-2">
              <form.AppField name="firstName">
                {(field) => (
                  <field.Input
                    label={t("firstName")}
                    placeholder={t("firstNamePlaceholder")}
                    autoComplete="given-name"
                  />
                )}
              </form.AppField>
              <form.AppField name="lastName">
                {(field) => (
                  <field.Input
                    label={t("lastName")}
                    placeholder={t("lastNamePlaceholder")}
                    autoComplete="family-name"
                  />
                )}
              </form.AppField>
            </div>

            <form.AppField name="phone">
              {(field) => (
                <field.PhoneInput
                  label={t("phone")}
                  placeholder={t("phonePlaceholder")}
                  autoComplete="tel"
                  defaultCountry={storeCountry}
                />
              )}
            </form.AppField>

            {showAddressFields && (
              <CheckoutAddressFields
                form={form}
                pick={addressPick}
                onPickChange={onAddressPickChange}
                source={addressSource}
              />
            )}
          </fieldset>
          {!sampleNotice && (
            <>
              <form.AppField name="isBusinessCustomer">
                {(field) => (
                  <field.Checkbox
                    label={t("isBusinessCustomer")}
                    className="flex min-h-11 items-center gap-m"
                  />
                )}
              </form.AppField>

              {isBusinessCustomer && (
                <CheckoutBusinessFields form={form} storeId={storeId} country={storeCountry} />
              )}

              <CheckoutCustomerFields
                form={form}
                profileFields={profileFields}
                fields={customerFields}
                layout={customerLayout}
                savedValues={savedCustomerFieldValues}
                savedProfile={savedCustomerProfileValues}
              />

              <Collapsible defaultOpen={hasNotes}>
                <CollapsibleTrigger className="text-body-m text-muted-foreground transition-colors duration-200 hover:text-foreground">
                  {t("notesDisclosure")}
                </CollapsibleTrigger>
                <CollapsiblePanel>
                  <div className="pt-l">
                    <form.AppField name="notes">
                      {(field) => (
                        <field.Textarea
                          label={t("notes")}
                          placeholder={t("notesPlaceholder")}
                          rows={3}
                          className="text-body-l sm:text-body-m"
                        />
                      )}
                    </form.AppField>
                  </div>
                </CollapsiblePanel>
              </Collapsible>
            </>
          )}
        </StepContent>

        <CheckoutStepActions>
          <Button
            type="button"
            size="lg"
            onClick={onContinue}
            isPending={isCustomFieldsLoading}
            className="h-12 w-full lg:h-10 lg:w-auto lg:ml-auto"
          >
            {t("continue")}
            <ArrowRight data-slot="icon" />
          </Button>
        </CheckoutStepActions>
      </>
    );
  },
});
