"use client";

import { useStore } from "@tanstack/react-form";

import { type CustomerFormLayoutItem, selectCustomerFormItems } from "@louez/validations";

import type { CustomerFormApi } from "./use-customer-form";
import { groupCustomerFormItems } from "./util.customer-form";

/**
 * The form's items for the customer type picked right now, in the counter's
 * order: the company fields come and go as "Particulier | Professionnel" flips.
 */
export const useCustomerFormGroups = (
  form: CustomerFormApi,
  items: readonly CustomerFormLayoutItem[],
) => {
  const customerType = useStore(form.store, (state) => state.values.customerType);
  return groupCustomerFormItems(selectCustomerFormItems(items, { customerType }));
};
