"use client";

import { useStore } from "@tanstack/react-form";

import type { CustomerFormLayoutItem } from "@louez/validations";

import type { CustomerFormApi } from "./use-customer-form";
import { getCustomerType, groupCustomerFormItems } from "./util.customer-form";

/**
 * The form's items in the counter's order, for the customer type the company
 * name gives right now: a field for businesses shows once a company is named.
 */
export const useCustomerFormGroups = (
  form: CustomerFormApi,
  items: readonly CustomerFormLayoutItem[],
) => {
  const customerType = useStore(form.store, (state) => getCustomerType(state.values.companyName));
  return groupCustomerFormItems(items, customerType);
};
