"use client";

import type { CustomerFieldDefinition, CustomerFieldValues } from "@louez/types";
import { cn } from "@louez/utils";

import { CustomerFieldValue } from "@/components/dashboard/customers/customer-field-value";

interface CustomerListFieldsLineProps {
  fields: CustomerFieldDefinition[];
  values?: CustomerFieldValues;
  className?: string;
}

/**
 * The custom list columns of one customer as a small line under the name,
 * where the list has no room for them as columns. Empty values are skipped.
 */
export const CustomerListFieldsLine = ({
  fields,
  values,
  className,
}: CustomerListFieldsLineProps) => {
  const filled = fields.filter((field) => values?.[field.id]);
  if (filled.length === 0) return null;

  return (
    <div
      className={cn(
        "text-muted-foreground flex min-w-0 flex-wrap gap-x-l gap-y-xxs text-body-s",
        className,
      )}
      // The row or card opens the record: a value's own popover or link must not.
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a, button"))
          event.stopPropagation();
      }}
    >
      {filled.map((field) => (
        <span key={field.id} className="relative flex max-w-full min-w-0 items-center gap-xs">
          <span className="shrink-0">{field.label}</span>
          <span className="text-foreground flex min-w-0 [&_button]:text-body-s">
            <CustomerFieldValue definition={field} value={values?.[field.id] ?? ""} />
          </span>
        </span>
      ))}
    </div>
  );
};
