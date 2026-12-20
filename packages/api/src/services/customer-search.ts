import { customers } from "@louez/db";
import { parseCustomerSearch } from "@louez/validations";
import { and, or, sql, type SQL } from "drizzle-orm";

import { customerFieldSearchCondition } from "./customer-fields";

/**
 * The customer search, as SQL: one rule for the customer list, the command
 * palette and (in the browser, with `customerMatchesSearch`) the reservation
 * form's picker. The columns compare without case or accents (their
 * collation), as `foldSearchText` does in the browser.
 */

/** `%value%`, with LIKE's wildcards in the value taken literally. */
function contains(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function everyWord(text: SQL, words: string[]) {
  return and(...words.map((word) => sql`${text} LIKE ${contains(word)}`));
}

/**
 * Customers whose name or company holds every word of the query, in any
 * order: what a reservation is found by through its customer.
 */
export function customerNameSearchCondition(query: string) {
  const { words } = parseCustomerSearch(query);
  return everyWord(
    sql`CONCAT_WS(' ', ${customers.firstName}, ${customers.lastName}, ${customers.companyName})`,
    words,
  );
}

/**
 * Customers matching the query: every word in the name, company, email or
 * phone; the number however it is typed ("06 39 98 00 01", "+33639980001")
 * against the stored phone's digits; or a searchable custom field.
 * `sensitive: false` leaves out the fields the store flagged sensitive, for
 * an agent's search.
 */
export function customerSearchCondition(
  storeId: string,
  query: string,
  options: { sensitive?: boolean } = {},
) {
  const { words, phoneDigits } = parseCustomerSearch(query);
  const contact = sql`CONCAT_WS(' ', ${customers.firstName}, ${customers.lastName}, ${customers.companyName}, ${customers.email}, ${customers.phone})`;
  const phone = sql`REGEXP_REPLACE(${customers.phone}, '[^0-9]', '')`;

  return or(
    everyWord(contact, words),
    ...phoneDigits.map((digits) => sql`${phone} LIKE ${`%${digits}%`}`),
    customerFieldSearchCondition(storeId, query, { sensitive: options.sensitive }) ?? undefined,
  );
}
