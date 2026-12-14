"use client";

import type { CustomerFieldIssueCode, CustomerFormLayoutItem } from "@louez/validations";

import { CustomerFormCompany } from "./customer-form-company";
import { CustomerFormFields } from "./customer-form-fields";
import type { CustomerEmailOwner } from "./customer-form.types";
import type { CustomerFormApi } from "./use-customer-form";

interface CustomerFormEssentialsProps {
  form: CustomerFormApi;
  /** `useCustomerFormGroups`' essentials: names, contact. */
  groups: readonly CustomerFormLayoutItem[][];
  /** `useCustomerFormGroups`' company fields, unfolded on demand. */
  company: readonly CustomerFormLayoutItem[];
  fieldIssues: Record<string, CustomerFieldIssueCode>;
  customerId?: string;
  emailOwner?: CustomerEmailOwner | null;
}

/** What is asked first at the counter: each essential group, then the company, if any. */
export const CustomerFormEssentials = ({
  form,
  groups,
  company,
  fieldIssues,
  customerId,
  emailOwner,
}: CustomerFormEssentialsProps) => (
  <div className="grid gap-xl">
    {groups.map((group) => (
      <CustomerFormFields
        key={group[0].key}
        form={form}
        items={group}
        fieldIssues={fieldIssues}
        customerId={customerId}
        emailOwner={emailOwner}
      />
    ))}
    <CustomerFormCompany
      form={form}
      items={company}
      fieldIssues={fieldIssues}
      customerId={customerId}
    />
  </div>
);
