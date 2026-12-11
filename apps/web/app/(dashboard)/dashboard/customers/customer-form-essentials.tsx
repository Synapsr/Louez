"use client";

import type { CustomerFieldIssueCode, CustomerFormLayoutItem } from "@louez/validations";

import { CustomerFormFields } from "./customer-form-fields";
import { CustomerFormTypeSwitch } from "./customer-form-type-switch";
import type { CustomerEmailOwner } from "./customer-form.types";
import type { CustomerFormApi } from "./use-customer-form";

interface CustomerFormEssentialsProps {
  form: CustomerFormApi;
  /** `useCustomerFormGroups`' essentials: company, names, contact. */
  groups: readonly CustomerFormLayoutItem[][];
  fieldIssues: Record<string, CustomerFieldIssueCode>;
  customerId?: string;
  emailOwner?: CustomerEmailOwner | null;
}

/** What is asked first at the counter: the customer type, then each essential group. */
export const CustomerFormEssentials = ({
  form,
  groups,
  fieldIssues,
  customerId,
  emailOwner,
}: CustomerFormEssentialsProps) => (
  <div className="grid gap-xxl">
    <CustomerFormTypeSwitch form={form} />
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
    </div>
  </div>
);
