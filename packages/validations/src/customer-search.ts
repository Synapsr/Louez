import { type MetadataJson, parsePhoneNumberFromString } from "libphonenumber-js/core";
import metadata from "libphonenumber-js/metadata.min.json";

/**
 * The customer search rule, shared by the customer list, the reservation
 * form's customer picker and the command palette: the API turns these terms
 * into SQL (packages/api/src/services/customer-search.ts), the picker matches
 * them in the browser with `customerMatchesSearch`.
 */

const phoneMetadata: MetadataJson = metadata;

/** Only digits and the separators people type in a phone number. */
const PHONE_QUERY = /^[\d\s+()./-]+$/;
/** Shorter than this, digits would match half the phone book. */
const MIN_PHONE_DIGITS = 3;
/** A full international number typed without its "+" has at least this many digits. */
const MIN_INTERNATIONAL_DIGITS = 11;
const MAX_WORDS = 8;

export interface CustomerSearchTerms {
  /** Each word must appear in the customer's name, company, email or phone, in any order. */
  words: string[];
  /**
   * What the query may be as a phone number: digits to find inside the
   * stored phone's digits, with the national "0" and the country code
   * dropped. "06 39 98 00 01", "0639980001", "+33639980001" and "639980001"
   * all give "639980001", which finds "+33639980001" as well as
   * "06 39 98 00 01". Empty when the query is not a number.
   */
  phoneDigits: string[];
}

function phoneSearchDigits(query: string): string[] {
  if (!PHONE_QUERY.test(query)) return [];

  const digits = query.replace(/\D/g, "");
  const candidates: string[] = [];

  if (query.startsWith("+") || digits.startsWith("00")) {
    // International: keep the national number, whatever the country code.
    const international = digits.replace(/^00/, "");
    const parsed = parsePhoneNumberFromString(`+${international}`, phoneMetadata);
    candidates.push(parsed?.nationalNumber ?? international);
  } else if (digits.startsWith("0")) {
    // National: the trunk "0" is not part of the stored international number.
    candidates.push(digits.slice(1));
  } else {
    candidates.push(digits);
    // "33639980001": a full number typed with its country code but no "+".
    const parsed =
      digits.length >= MIN_INTERNATIONAL_DIGITS
        ? parsePhoneNumberFromString(`+${digits}`, phoneMetadata)
        : undefined;
    if (parsed?.isValid()) candidates.push(parsed.nationalNumber);
  }

  return candidates.filter((candidate) => candidate.length >= MIN_PHONE_DIGITS);
}

/** Reads a search query into what a customer must match. */
export function parseCustomerSearch(query: string): CustomerSearchTerms {
  const trimmed = query.trim();
  const words = [...new Set(trimmed.split(/\s+/).filter(Boolean))].slice(0, MAX_WORDS);

  return { words, phoneDigits: phoneSearchDigits(trimmed) };
}

/** Case and accents aside, as the database compares text. */
export function foldSearchText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export interface SearchableCustomer {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  companyName?: string | null;
}

/** The browser's side of the rule: the same answer the API's SQL gives. */
export function customerMatchesSearch(
  customer: SearchableCustomer,
  terms: CustomerSearchTerms,
): boolean {
  const contact = foldSearchText(
    [customer.firstName, customer.lastName, customer.companyName, customer.email, customer.phone]
      .filter(Boolean)
      .join(" "),
  );
  if (
    terms.words.length > 0 &&
    terms.words.every((word) => contact.includes(foldSearchText(word)))
  ) {
    return true;
  }

  const phone = customer.phone?.replace(/\D/g, "") ?? "";
  return phone !== "" && terms.phoneDigits.some((digits) => phone.includes(digits));
}
