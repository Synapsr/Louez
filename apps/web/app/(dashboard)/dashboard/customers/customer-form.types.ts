import type {
  CustomerAcquisitionSource,
  CustomerFieldValues,
  CustomerSocialLinks,
  CustomerSocialNetwork,
} from "@louez/types";

import type { DashboardCreationSource } from "@/lib/openreplay/events";

export type CustomerFormOpenReplaySource = DashboardCreationSource;

/** The columns of a customer the form edits. */
export interface CustomerFormCustomer {
  id: string;
  customerType: "individual" | "business";
  email: string;
  firstName: string;
  lastName: string;
  companyName: string | null;
  companyNumber: string | null;
  vatNumber: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  postalCode: string | null;
  country: string | null;
  birthDate: string | null;
  acquisitionSource: CustomerAcquisitionSource | null;
  acquisitionSourceDetail: string | null;
  socialLinks: CustomerSocialLinks | null;
  notes: string | null;
}

/**
 * What the customer form holds: strings, blank when empty, and the customer
 * type as stored. The type only changes when the owner ticks or unticks
 * « Ajouter une entreprise »: a person with a company name on file stays a
 * person.
 */
export interface CustomerFormValues {
  customerType: "individual" | "business";
  email: string;
  firstName: string;
  lastName: string;
  companyName: string;
  companyNumber: string;
  vatNumber: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  birthDate: string;
  acquisitionSource: CustomerAcquisitionSource | "";
  acquisitionSourceDetail: string;
  socialLinks: Partial<Record<CustomerSocialNetwork, string>>;
  notes: string;
  customFields: CustomerFieldValues;
}

/**
 * Where the form saves. The new-customer page and dialog create; the record,
 * which is its own form, writes everything but its notes (they save on their
 * own, `updateCustomerNotes`).
 */
export type CustomerFormSave = { kind: "create" } | { kind: "update"; customerId: string };

/** Who already has the e-mail the server refused, to point at their record. */
export interface CustomerEmailOwner {
  id: string;
  name: string;
  /** The e-mail as it was sent: the notice goes once it is changed. */
  email: string;
}

/** Values a search already typed, to start a new customer from (the quick-create dialog). */
export type CustomerFormPrefill = Partial<
  Pick<CustomerFormValues, "email" | "firstName" | "lastName" | "phone">
>;
