"use client";

import { useEffect, useMemo, useState } from "react";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { Field, FieldError } from "@louez/ui/components/field";

import { CustomerCombobox } from "@/components/dashboard/customer-combobox";
import { CustomerCreateDialog } from "@/components/dashboard/customer-create-dialog";
import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";
import { parseCustomerQuery } from "@/components/dashboard/util.customer-query";
import { useWhatsNew } from "@/hooks/use-whats-new";

import type { Customer, NewReservationFormComponentApi, StepFieldName } from "../types";
import { ReservationBlock } from "./new-reservation-section";

interface NewReservationStepCustomerProps {
  form: NewReservationFormComponentApi;
  customers: Customer[];
  clearStepFieldError: (name: StepFieldName) => void;
  getFieldErrorMessage: (error: unknown) => string;
  onCustomerCreated: (customer: Customer) => void;
  /** The new customer's e-mail was already known: that customer is booked instead. */
  onExistingCustomerChosen: (customerId: string) => void;
  /** The new-customer dialog opened (analytics). */
  onNewCustomerOpened: () => void;
}

/**
 * « Pour qui » : find the customer, or create one in a dialog with the
 * new-customer page's fields (customer-create-dialog.tsx), selected once made.
 * The picker's own « create » from a typed query opens the same dialog.
 */
export function NewReservationStepCustomer({
  form,
  customers,
  clearStepFieldError,
  getFieldErrorMessage,
  onCustomerCreated,
  onExistingCustomerChosen,
  onNewCustomerOpened,
}: NewReservationStepCustomerProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { dismissFeature } = useWhatsNew();
  // The dialog opens with what the search had typed.
  const [newCustomer, setNewCustomer] = useState<{ open: boolean; query: string }>({
    open: false,
    query: "",
  });

  // The new-customer form is long (address, the store's own fields): it is
  // rendered, hidden, once the page is idle, so opening it is instant.
  const [warmDialog, setWarmDialog] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => setWarmDialog(true), { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => setWarmDialog(true), 1000);
    return () => window.clearTimeout(id);
  }, []);
  const prefill = useMemo(() => parseCustomerQuery(newCustomer.query), [newCustomer.query]);

  const openNewCustomer = (query: string) => {
    dismissFeature("reservation-creation-simplified");
    setNewCustomer({ open: true, query });
    onNewCustomerOpened();
  };

  return (
    <ReservationBlock id="section-customer" title={t("sections.who")}>
      <form.Field name="customerId">
        {(field) => (
          <Field invalid={field.state.meta.errors.length > 0}>
            {/* The picker across the row and, at its far end, the way to a new
                customer. */}
            <div className="flex flex-wrap items-center gap-m">
              <div data-attr="reservation-customer-search" className="min-w-0 flex-1 basis-64">
                <CustomerCombobox
                  customers={customers}
                  value={field.state.value}
                  onValueChange={(value) => {
                    field.handleChange(value);
                    clearStepFieldError("customerId");
                  }}
                  onCreateRequest={openNewCustomer}
                  // Empty, as tall as the button beside it; a chosen customer's
                  // avatar keeps its taller row.
                  className={field.state.value ? undefined : "min-h-9 py-zero"}
                />
              </div>
              {!field.state.value && (
                <Button
                  type="button"
                  variant="outline"
                  data-attr="reservation-new-customer-open"
                  className="shrink-0"
                  onClick={() => openNewCustomer("")}
                >
                  <Plus data-slot="icon" className="size-4" />
                  {t("addNewCustomer")}
                </Button>
              )}
            </div>
            <CustomerNotePreview
              key={field.state.value}
              note={customers.find((customer) => customer.id === field.state.value)?.notes}
            />
            <FieldError className="font-medium">
              {field.state.meta.errors.length > 0
                ? getFieldErrorMessage(field.state.meta.errors[0])
                : null}
            </FieldError>
          </Field>
        )}
      </form.Field>
      <CustomerCreateDialog
        open={newCustomer.open}
        onOpenChange={(open) => setNewCustomer((current) => ({ ...current, open }))}
        prefill={prefill}
        onCreated={onCustomerCreated}
        onUseExisting={onExistingCustomerChosen}
        keepMounted={warmDialog}
      />
    </ReservationBlock>
  );
}
