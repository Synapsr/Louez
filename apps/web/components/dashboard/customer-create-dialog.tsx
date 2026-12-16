"use client";

import { useEffect } from "react";

import { useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
} from "@louez/ui";
import { resolveStoreCustomerFormLayout, selectCustomerFormItems } from "@louez/validations";

import { CustomerFormEssentials } from "@/app/(dashboard)/dashboard/customers/customer-form-essentials";
import { CustomerFormFields } from "@/app/(dashboard)/dashboard/customers/customer-form-fields";
import { useCustomerForm } from "@/app/(dashboard)/dashboard/customers/use-customer-form";
import { useCustomerFormGroups } from "@/app/(dashboard)/dashboard/customers/use-customer-form-groups";
import { getCustomerType } from "@/app/(dashboard)/dashboard/customers/util.customer-form";

import { RootError } from "@/components/form/root-error";

import { orpc } from "@/lib/orpc/react";

import type { DashboardCustomer } from "./customer.types";
import type { CustomerQueryPrefill } from "./util.customer-query";

interface CustomerCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Values guessed from the search query the user already typed. */
  prefill: CustomerQueryPrefill;
  onCreated: (customer: DashboardCustomer) => void;
  /** The e-mail already belongs to a customer: book them instead (by id). */
  onUseExisting: (customerId: string) => void;
  /** Rendered, hidden, while closed: the long form then opens at once. */
  keepMounted?: boolean;
}

/** Until the store's layout loads: the Louez fields in their default order. */
const DEFAULT_ITEMS = resolveStoreCustomerFormLayout({
  settings: null,
  scope: "customer",
  definitions: [],
});

/**
 * A new customer without leaving the reservation, with the same fields as the
 * new-customer page (customers/customer-form.tsx), in its order: the
 * essentials and the company, then the store's other fields, then the
 * internal note. A taken e-mail offers to book its owner instead. Once
 * created, the reservation selects the customer.
 */
export const CustomerCreateDialog = ({
  open,
  onOpenChange,
  prefill,
  onCreated,
  onUseExisting,
  keepMounted = false,
}: CustomerCreateDialogProps) => {
  const t = useTranslations("dashboard.customers");
  const tCommon = useTranslations("common");
  const { data: layout } = useQuery(
    orpc.dashboard.customerFields.layout.queryOptions({ input: { scope: "customer" } }),
  );
  const items = layout ? selectCustomerFormItems(layout) : DEFAULT_ITEMS;

  const { form, rootError, fieldIssues, emailOwner, reset } = useCustomerForm({
    initialCustomFields: {},
    // Also the form's defaults: re-rendered without it, an untouched form would
    // fall back to blank defaults and drop what the search had typed.
    prefill,
    items,
    save: { kind: "create" },
    onSaved: (customerId, values) => {
      onCreated({
        id: customerId,
        email: values.email,
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        phone: values.phone.trim() || null,
        customerType: getCustomerType(values.companyName),
        companyName: values.companyName.trim() || null,
      });
      onOpenChange(false);
    },
  });
  const { essentials, company, more } = useCustomerFormGroups(form, items);
  // The e-mail as refused: once changed, the existing customer is no longer the point.
  const email = useStore(form.store, (state) => state.values.email);
  const existingCustomer = emailOwner?.email === email ? emailOwner : null;

  // The dialog stays mounted between openings: restart from the current prefill
  // each time, unless there is nothing to restart (an untouched form opened
  // without a search): resetting every field is what made it slow to open.
  useEffect(() => {
    if (!open) return;
    const hasPrefill = Object.values(prefill).some(Boolean);
    const { isDirty, isSubmitted } = form.state;
    if (!hasPrefill && !isDirty && !isSubmitted && !rootError) return;

    reset(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-seed when the dialog opens
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-2xl" keepMounted={keepMounted}>
        <form.AppForm>
          <form.Form className="flex min-h-0 flex-col" formName="customer-quick-create">
            <DialogHeader>
              <DialogTitle>{t("quickCreate.title")}</DialogTitle>
              <DialogDescription>{t("newCustomerDescription")}</DialogDescription>
            </DialogHeader>

            <DialogPanel className="space-y-xxl">
              {existingCustomer ? (
                <Alert variant="error">
                  <AlertCircle />
                  <AlertDescription>
                    <p>
                      {rootError} · <span className="font-heavy">{existingCustomer.name}</span>
                    </p>
                  </AlertDescription>
                  <AlertAction>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      touch
                      onClick={() => {
                        onUseExisting(existingCustomer.id);
                        onOpenChange(false);
                      }}
                    >
                      {t("quickCreate.useExisting")}
                    </Button>
                  </AlertAction>
                </Alert>
              ) : (
                <RootError error={rootError} />
              )}
              <CustomerFormEssentials
                form={form}
                groups={essentials}
                company={company}
                fieldIssues={fieldIssues}
              />
              {more.length > 0 && (
                <CustomerFormFields form={form} items={more} fieldIssues={fieldIssues} />
              )}
              <form.AppField name="notes">
                {(field) => (
                  <div className="space-y-s">
                    <div className="space-y-xxs">
                      <Label htmlFor={field.name}>{t("form.internalNotes")}</Label>
                      <p className="text-muted-foreground text-body-s">
                        {t("form.internalNotesDescription")}
                      </p>
                    </div>
                    <field.Textarea
                      id={field.name}
                      rows={3}
                      placeholder={t("form.notesPlaceholder")}
                    />
                  </div>
                )}
              </form.AppField>
            </DialogPanel>

            <DialogFooter>
              <Button
                data-dismiss
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                {tCommon("cancel")}
              </Button>
              <form.SubscribeButton data-attr="reservation-new-customer-create">
                {t("form.createCustomer")}
              </form.SubscribeButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogPopup>
    </Dialog>
  );
};
