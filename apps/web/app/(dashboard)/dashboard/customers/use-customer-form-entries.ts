"use client";

import { useStore } from "@tanstack/react-form";

import type { CustomerFormLayoutItem } from "@louez/validations";

import type { CustomerFormApi } from "./use-customer-form";
import { layoutCustomerFormItems } from "./util.customer-form";

/**
 * The form in the owner's layout order, for the customer type it holds right
 * now: the company's fields, and those for businesses, show once
 * « Ajouter une entreprise » is ticked.
 */
export const useCustomerFormEntries = (
  form: CustomerFormApi,
  items: readonly CustomerFormLayoutItem[],
) => {
  const customerType = useStore(form.store, (state) => state.values.customerType);
  return layoutCustomerFormItems(items, customerType);
};
