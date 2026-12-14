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
} from "@louez/ui";
import { NewCustomerFillIcon } from "@louez/ui/icons/fill";
import { resolveStoreCustomerFormLayout, selectCustomerFormItems } from "@louez/validations";

import { CustomerFormCompany } from "@/app/(dashboard)/dashboard/customers/customer-form-company";
import { CustomerFormFields } from "@/app/(dashboard)/dashboard/customers/customer-form-fields";
import { useCustomerForm } from "@/app/(dashboard)/dashboard/customers/use-customer-form";
import { useCustomerFormGroups } from "@/app/(dashboard)/dashboard/customers/use-customer-form-groups";
import { getCustomerType } from "@/app/(dashboard)/dashboard/customers/util.customer-form";

import { RootError } from "@/components/form/root-error";

import { orpc } from "@/lib/orpc/react";

import type { DashboardCustomer } from "./customer.types";
import type { CustomerQueryPrefill } from "./util.customer-query";
import { selectQuickCreateItems } from "./util.customer-quick-create";

interface CustomerCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Values guessed from the search query the user already typed. */
  prefill: CustomerQueryPrefill;
  onCreated: (customer: DashboardCustomer) => void;
  /** The e-mail already belongs to a customer: book them instead (by id). */
  onUseExisting: (customerId: string) => void;
}

/** Until the store's layout loads: the Louez fields in their default order. */
const DEFAULT_ITEMS = resolveStoreCustomerFormLayout({
  settings: null,
  scope: "customer",
  definitions: [],
});

/**
 * A new customer without leaving the reservation, in seconds: identity, contact
 * and whatever the store made required, in the customer form's order and widths.
 * Everything else is completed later on the record.
 */
export const CustomerCreateDialog = ({
  open,
  onOpenChange,
  prefill,
  onCreated,
  onUseExisting,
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

  // The dialog stays mounted between openings: restart from the current prefill each time.
  useEffect(() => {
    if (!open) return;

    reset(prefill);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-seed when the dialog opens
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-2xl">
        <form.AppForm>
          <form.Form className="flex min-h-0 flex-col" formName="customer-quick-create">
            <DialogHeader sky="lagon" layout="hero" heroKey={<NewCustomerFillIcon />}>
              <DialogTitle>{t("quickCreate.title")}</DialogTitle>
              <DialogDescription>{t("quickCreate.description")}</DialogDescription>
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
              <CustomerFormFields
                form={form}
                items={selectQuickCreateItems([...essentials.flat(), ...more])}
                fieldIssues={fieldIssues}
              />
              {/* A business is booked under its name: the rest of the company waits for the record. */}
              <CustomerFormCompany
                form={form}
                items={company.filter((item) => item.key === "companyName")}
                fieldIssues={fieldIssues}
              />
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
              <form.SubscribeButton>{t("form.createCustomer")}</form.SubscribeButton>
            </DialogFooter>
          </form.Form>
        </form.AppForm>
      </DialogPopup>
    </Dialog>
  );
};
