"use client";

import type { CustomerFieldIssueCode, CustomerFormLayoutItem } from "@louez/validations";
import { cn } from "@louez/utils";

import { CustomerFormBuiltInField } from "./customer-form-built-in-field";
import { CustomerFormCompanyToggle } from "./customer-form-company";
import { CustomerFormCustomField } from "./customer-form-custom-field";
import type { CustomerEmailOwner } from "./customer-form.types";
import type { CustomerFormApi } from "./use-customer-form";
import type { CustomerFormEntry } from "./util.customer-form";

interface CustomerFormFieldsProps {
  form: CustomerFormApi;
  /** `useCustomerFormEntries`: the layout order, narrowed to the customer type. */
  entries: readonly CustomerFormEntry<CustomerFormLayoutItem>[];
  fieldIssues: Record<string, CustomerFieldIssueCode>;
  /** Record being edited, left out of the duplicate lookups. */
  customerId?: string;
  /** The customer already holding the e-mail sent, to show under it. */
  emailOwner?: CustomerEmailOwner | null;
}

/**
 * The customer's fields as the owner laid them out (Settings → Fiche client):
 * one grid, two columns from `sm`, a full-width item on its own row;
 * « Ajouter une entreprise » on its own row where the company sits.
 */
export const CustomerFormFields = ({
  form,
  entries,
  fieldIssues,
  customerId,
  emailOwner,
}: CustomerFormFieldsProps) => (
  <div className="grid items-start gap-xl sm:grid-cols-2">
    {entries.map((entry) =>
      entry.kind === "companyToggle" ? (
        <div key="company-toggle" className="min-w-0 sm:col-span-2">
          <CustomerFormCompanyToggle form={form} />
        </div>
      ) : (
        <div
          key={entry.item.key}
          className={cn("min-w-0", entry.item.width === "full" && "sm:col-span-2")}
        >
          {entry.item.kind === "builtin" ? (
            <CustomerFormBuiltInField
              form={form}
              item={entry.item}
              emailOwner={emailOwner}
              customerId={customerId}
            />
          ) : (
            <CustomerFormCustomField
              form={form}
              definition={entry.item.definition}
              issue={fieldIssues[entry.item.definition.id]}
              customerId={customerId}
            />
          )}
        </div>
      ),
    )}
  </div>
);
