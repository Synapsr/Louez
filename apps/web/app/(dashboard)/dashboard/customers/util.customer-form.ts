import type { AddressDetails, CustomerFieldValues, CustomerFormBuiltInKey } from "@louez/types";
import { resolveCustomerSocialLinks } from "@louez/utils";
import { getCountryByCode } from "@louez/utils/countries";
import {
  type CustomerFormLayoutItem,
  type CustomerInput,
  type CustomerType,
  selectCustomerFormItems,
} from "@louez/validations";

import {
  type CustomerAddressFields,
  getCustomerAddressFields,
} from "@/app/(storefront)/[slug]/checkout/util.customer-address";

import type {
  CustomerFormCustomer,
  CustomerFormPrefill,
  CustomerFormValues,
} from "./customer-form.types";

/** The record's title: its header shows them, its Informations card never lists them. */
const RECORD_TITLE_KEYS: readonly CustomerFormBuiltInKey[] = [
  "firstName",
  "lastName",
  "companyName",
];

type LayoutItem = CustomerFormLayoutItem<{ id: string }>;

/** The company's fields: optional, they unfold under « Ajouter une entreprise ». */
const COMPANY_KEYS: readonly CustomerFormBuiltInKey[] = [
  "companyName",
  "companyNumber",
  "vatNumber",
];

/** True for the company's fields, which « Ajouter une entreprise » unfolds. */
export const isCustomerCompanyItem = (item: CustomerFormLayoutItem<unknown>): boolean =>
  item.kind === "builtin" && COMPANY_KEYS.includes(item.key);

/** The form's starting values: the customer's, or blanks (with what a search already typed). */
export const getCustomerFormDefaults = (
  customer: CustomerFormCustomer | undefined,
  customFields: CustomerFieldValues,
  prefill: CustomerFormPrefill = {},
): CustomerFormValues => ({
  customerType: customer?.customerType ?? "individual",
  email: customer?.email ?? prefill.email ?? "",
  firstName: customer?.firstName ?? prefill.firstName ?? "",
  lastName: customer?.lastName ?? prefill.lastName ?? "",
  companyName: customer?.companyName ?? "",
  companyNumber: customer?.companyNumber ?? "",
  vatNumber: customer?.vatNumber ?? "",
  phone: customer?.phone ?? prefill.phone ?? "",
  address: customer?.address ?? "",
  city: customer?.city ?? "",
  postalCode: customer?.postalCode ?? "",
  country: customer?.country ?? "",
  birthDate: customer?.birthDate ?? "",
  acquisitionSource: customer?.acquisitionSource ?? "",
  acquisitionSourceDetail: customer?.acquisitionSourceDetail ?? "",
  socialLinks: Object.fromEntries(
    resolveCustomerSocialLinks(customer?.socialLinks).map(({ network, value }) => [network, value]),
  ),
  notes: customer?.notes ?? "",
  customFields,
});

const blankToUndefined = (value: string) => (value.trim() === "" ? undefined : value);

/** What the create and update procedures expect: blanks dropped rather than sent as empty strings. */
export const toCustomerInput = (values: CustomerFormValues): CustomerInput => ({
  ...values,
  // The stored type: only « Ajouter une entreprise » changes it, never a name on file.
  customerType: values.customerType,
  companyName: blankToUndefined(values.companyName),
  companyNumber: blankToUndefined(values.companyNumber),
  vatNumber: blankToUndefined(values.vatNumber),
  phone: blankToUndefined(values.phone),
  address: blankToUndefined(values.address),
  city: blankToUndefined(values.city),
  postalCode: blankToUndefined(values.postalCode),
  country: blankToUndefined(values.country),
  birthDate: blankToUndefined(values.birthDate),
  acquisitionSource: values.acquisitionSource || undefined,
  acquisitionSourceDetail: blankToUndefined(values.acquisitionSourceDetail),
  notes: blankToUndefined(values.notes),
});

/** The items the record's "Informations" card lists: all but its title. */
export const listCustomerRecordItems = <TItem extends LayoutItem>(
  items: readonly TItem[],
): TItem[] =>
  items.filter((item) => item.kind === "custom" || !RECORD_TITLE_KEYS.includes(item.key));

/** One place in the form: a field, or « Ajouter une entreprise » where the company sits. */
export type CustomerFormEntry<TItem> = { kind: "item"; item: TItem } | { kind: "companyToggle" };

/**
 * The form in the owner's layout order (Settings → Fiche client), narrowed to
 * the customer type, as in prod. « Ajouter une entreprise » stands where the
 * layout puts the company's first field; the company's fields follow their
 * own places in the layout once it is ticked (the customer is a business).
 */
export const layoutCustomerFormItems = <TItem extends LayoutItem>(
  items: readonly TItem[],
  customerType: CustomerType,
): CustomerFormEntry<TItem>[] => {
  const shown = new Set<TItem>(
    selectCustomerFormItems(
      items.filter((item) => !isCustomerCompanyItem(item)),
      { customerType },
    ),
  );
  const entries: CustomerFormEntry<TItem>[] = [];
  let hasToggle = false;
  for (const item of items) {
    if (isCustomerCompanyItem(item)) {
      if (!hasToggle) {
        entries.push({ kind: "companyToggle" });
        hasToggle = true;
      }
      if (customerType === "business") entries.push({ kind: "item", item });
    } else if (shown.has(item)) {
      entries.push({ kind: "item", item });
    }
  }
  return entries;
};

const hasText = (value: string | null | undefined) => Boolean(value?.trim());

/** True when the record holds something for this item: the card only lists those. */
export const isCustomerRecordItemFilled = (
  item: LayoutItem,
  customer: CustomerFormCustomer,
  customFields: CustomerFieldValues,
): boolean => {
  if (item.kind === "custom") return hasText(customFields[item.definition.id]);
  switch (item.key) {
    case "address":
      return hasText(customer.address) || hasText(customer.city) || hasText(customer.postalCode);
    case "socialLinks":
      return resolveCustomerSocialLinks(customer.socialLinks).length > 0;
    case "acquisitionSource":
      return customer.acquisitionSource !== null;
    default:
      return hasText(customer[item.key]);
  }
};

/** SIREN in France, BCE number in Belgium, a plain "company number" elsewhere. */
export const getCompanyNumberLabelKey = (
  country: string | null | undefined,
): "companyNumberSiren" | "companyNumberBce" | "companyNumber" =>
  country === "FR" ? "companyNumberSiren" : country === "BE" ? "companyNumberBce" : "companyNumber";

/**
 * A company number as it is read, out of its field: « 123 456 789 » for a
 * SIREN, « 0123.456.789 » for a BCE number. Anything else stays as typed.
 */
export const formatCompanyNumber = (country: string | null | undefined, value: string): string => {
  if (!/^[\d\s.]+$/.test(value)) return value;
  const digits = value.replace(/\D/g, "");
  if (country === "FR" && digits.length === 9) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})/, "$1 $2 $3");
  }
  if (country === "BE" && digits.length === 10) {
    return digits.replace(/(\d{4})(\d{3})(\d{3})/, "$1.$2.$3");
  }
  return value;
};

/**
 * What a picked suggestion fills in the customer's address: the street, the
 * postal code, the city, and the country as the country select lists it. A
 * country the select does not offer (an overseas territory such as « RE »)
 * comes back null: the country chosen before is kept.
 */
export const getCustomerFormAddressFromDetails = (
  details: AddressDetails,
): CustomerAddressFields & { country: string | null } => {
  const countryCode = details.countryCode?.trim().toUpperCase() ?? "";
  return {
    ...getCustomerAddressFields(details),
    country: getCountryByCode(countryCode) ? countryCode : null,
  };
};
