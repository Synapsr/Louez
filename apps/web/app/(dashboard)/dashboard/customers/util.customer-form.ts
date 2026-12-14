import type { CustomerFieldValues, CustomerFormBuiltInKey } from "@louez/types";
import { resolveCustomerSocialLinks } from "@louez/utils";
import {
  type CustomerFormLayoutItem,
  type CustomerInput,
  type CustomerType,
  selectCustomerFormItems,
} from "@louez/validations";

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

/** True for the company's fields, which the form shows in their own block. */
export const isCustomerCompanyItem = (item: CustomerFormLayoutItem<unknown>): boolean =>
  item.kind === "builtin" && COMPANY_KEYS.includes(item.key);

/**
 * A customer is a person; one with a company name is also a business. The
 * type is never asked: it follows the name, and each reservation then bills
 * the company or the person.
 */
export const getCustomerType = (companyName: string): CustomerType =>
  companyName.trim() === "" ? "individual" : "business";

/** True when the form holds any of the company's fields: its block then starts open. */
export const hasCustomerCompanyValues = (
  values: Pick<CustomerFormValues, "companyName" | "companyNumber" | "vatNumber">,
): boolean =>
  [values.companyName, values.companyNumber, values.vatNumber].some((value) => value.trim() !== "");

/** The form's starting values: the customer's, or blanks (with what a search already typed). */
export const getCustomerFormDefaults = (
  customer: CustomerFormCustomer | undefined,
  customFields: CustomerFieldValues,
  prefill: CustomerFormPrefill = {},
): CustomerFormValues => ({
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

/** What the create and update actions expect: blanks dropped rather than sent as empty strings. */
export const toCustomerInput = (values: CustomerFormValues): CustomerInput => ({
  ...values,
  customerType: getCustomerType(values.companyName),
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

/** What is asked first at the counter, group by group: who the customer is, how to reach them. */
const ESSENTIAL_GROUPS: readonly (readonly CustomerFormBuiltInKey[])[] = [
  ["firstName", "lastName"],
  ["email", "phone"],
];

const essentialGroupOf = (item: LayoutItem) =>
  item.kind === "builtin" ? ESSENTIAL_GROUPS.findIndex((group) => group.includes(item.key)) : -1;

/**
 * The form's items in the counter's order: the essential groups (empty ones
 * left out), the company's fields, then everything else, narrowed to the
 * customer type the company name gives (a field for businesses shows once a
 * company is named). Inside each part, the owner's layout order.
 */
export const groupCustomerFormItems = <TItem extends LayoutItem>(
  items: readonly TItem[],
  customerType: CustomerType,
): { essentials: TItem[][]; company: TItem[]; more: TItem[] } => {
  const others = selectCustomerFormItems(
    items.filter((item) => !isCustomerCompanyItem(item)),
    { customerType },
  );
  return {
    essentials: ESSENTIAL_GROUPS.map((_, index) =>
      others.filter((item) => essentialGroupOf(item) === index),
    ).filter((group) => group.length > 0),
    company: items.filter(isCustomerCompanyItem),
    more: others.filter((item) => essentialGroupOf(item) === -1),
  };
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
