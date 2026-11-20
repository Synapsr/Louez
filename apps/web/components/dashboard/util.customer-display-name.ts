import type { DashboardCustomer } from "./customer.types";

type NamedCustomer = Pick<
  DashboardCustomer,
  "firstName" | "lastName" | "customerType" | "companyName"
>;

/** A business customer goes by its company, anyone else by their name. */
export const getCustomerDisplayName = (customer: NamedCustomer): string => {
  const company = customer.customerType === "business" ? customer.companyName?.trim() : null;
  return company || `${customer.firstName} ${customer.lastName}`.trim();
};
