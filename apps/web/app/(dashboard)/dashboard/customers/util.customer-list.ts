interface CustomerIdentity {
  customerType: "individual" | "business";
  firstName: string;
  lastName: string;
  companyName: string | null;
}

/** What the list calls a customer: the company for a business, the person otherwise. */
export const getCustomerListName = (customer: CustomerIdentity): string =>
  customer.customerType === "business" && customer.companyName
    ? customer.companyName
    : `${customer.firstName} ${customer.lastName}`.trim();

/**
 * The filters that narrow the list, out of the URL. Search is apart: it has its
 * own "Effacer la recherche"; sort and paging never hide anyone.
 */
export const CUSTOMER_LIST_FILTER_KEYS = [
  "type",
  "source",
  "channel",
  "createdFrom",
  "createdTo",
] as const;

export const hasCustomerListFilters = (params: { get: (key: string) => string | null }) =>
  CUSTOMER_LIST_FILTER_KEYS.some((key) => {
    const value = params.get(key);
    return Boolean(value) && !(key === "type" && value === "all");
  });
