"use client";

import { useState } from "react";

import { Plus, User } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { Field, FieldError } from "@louez/ui/components/field";

import { CustomerCombobox } from "@/components/dashboard/customer-combobox";
import { CustomerCreateDialog } from "@/components/dashboard/customer-create-dialog";
import { CustomerNotePreview } from "@/components/dashboard/customer-note-preview";
import { NewFeatureBadge } from "@/components/dashboard/new-feature-badge";
import { parseCustomerQuery } from "@/components/dashboard/util.customer-query";
import { useWhatsNew } from "@/hooks/use-whats-new";

import type { Customer, NewReservationFormComponentApi, StepFieldName } from "../types";

interface NewReservationStepCustomerProps {
  form: NewReservationFormComponentApi;
  customers: Customer[];
  clearStepFieldError: (name: StepFieldName) => void;
  getFieldErrorMessage: (error: unknown) => string;
  onCustomerCreated: (customer: Customer) => void;
  /** The new customer's e-mail was already known: that customer is booked instead. */
  onExistingCustomerChosen: (customerId: string) => void;
}

export function NewReservationStepCustomer({
  form,
  customers,
  clearStepFieldError,
  getFieldErrorMessage,
  onCustomerCreated,
  onExistingCustomerChosen,
}: NewReservationStepCustomerProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { dismissFeature } = useWhatsNew();
  const [createDialog, setCreateDialog] = useState({ isOpen: false, query: "" });

  const openCreateDialog = () => {
    dismissFeature("reservation-creation-simplified");
    setCreateDialog({ isOpen: true, query: "" });
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-m">
            <User className="h-5 w-5" />
            {t("customer")}
          </CardTitle>
          <CardDescription>{t("customerStepDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form.Field name="customerId">
            {(field) => (
              <Field invalid={field.state.meta.errors.length > 0}>
                <CustomerCombobox
                  customers={customers}
                  value={field.state.value}
                  onValueChange={(value) => {
                    field.handleChange(value);
                    clearStepFieldError("customerId");
                  }}
                  onCreateRequest={(query) => setCreateDialog({ isOpen: true, query })}
                />
                {/* A text link under the picker, as « Ajouter une remise »: choosing comes first. */}
                <Button
                  type="button"
                  variant="ghost"
                  touch
                  className="text-primary hover:text-primary -ml-l text-body-m"
                  onClick={openCreateDialog}
                >
                  <Plus data-slot="icon" className="size-4" />
                  {t("addNewCustomer")}
                  <NewFeatureBadge
                    className="absolute -top-1 -right-1"
                    featureId="reservation-creation-simplified"
                    mode="dot"
                  />
                </Button>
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
        </CardContent>
      </Card>

      <CustomerCreateDialog
        open={createDialog.isOpen}
        onOpenChange={(isOpen) => setCreateDialog((prev) => ({ ...prev, isOpen }))}
        prefill={parseCustomerQuery(createDialog.query)}
        onCreated={onCustomerCreated}
        onUseExisting={onExistingCustomerChosen}
      />
    </>
  );
}
