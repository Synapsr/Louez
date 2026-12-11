"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useStore } from "@tanstack/react-form";
import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import {
  Button,
  Sheet,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  toastManager,
} from "@louez/ui";
import type { CustomerFormLayoutItem } from "@louez/validations";

import { RootError } from "@/components/form/root-error";
import { useStoreHasPermission } from "@/contexts/store-context";
import { useLeaveGuard } from "@/hooks/use-leave-guard";

import { CustomerFormEssentials } from "../customer-form-essentials";
import { CustomerFormFields } from "../customer-form-fields";
import { useCustomerForm } from "../use-customer-form";
import { useCustomerFormGroups } from "../use-customer-form-groups";
import type { CustomerRecord } from "./customer-record.types";

interface CustomerRecordSheetProps {
  customer: CustomerRecord;
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  customFields: CustomerFieldValues;
  onClose: () => void;
}

/**
 * Mounted per opening: "Modifier le client", the whole record (type, names,
 * company, contact, then the rest in the owner's layout) edited without
 * leaving it. The notes are edited on the record itself.
 */
export const CustomerRecordSheet = ({
  customer,
  items,
  customFields,
  onClose,
}: CustomerRecordSheetProps) => {
  const t = useTranslations("dashboard.customers");
  const router = useRouter();
  const canCustomize = useStoreHasPermission("manage_settings");
  const { form, rootError, fieldIssues, emailOwner } = useCustomerForm({
    customer,
    initialCustomFields: customFields,
    items,
    save: { kind: "update", customerId: customer.id },
    onSaved: () => {
      toastManager.add({ title: t("detail.sectionSaved"), type: "success" });
      onClose();
      router.refresh();
    },
  });
  const { essentials, more } = useCustomerFormGroups(form, items);
  // Changed fields are asked about before the sheet closes (Esc, outside
  // click, « Annuler ») or the page is left (« Personnaliser les champs »).
  const isDirty = useStore(form.store, (state) => !state.isDefaultValue);
  const { guard, dialog: leaveDialog } = useLeaveGuard(isDirty);
  const close = () => guard(onClose);

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetPopup className="sm:max-w-xl">
        {/* Inside the popup: the question stacks over the sheet, and a click on
            it is not an outside click that would close the sheet again. */}
        {leaveDialog}
        <form.AppForm>
          <form.Form className="flex h-full min-h-0 flex-col" formName="customer-edit">
            <SheetHeader>
              <SheetTitle>{t("editCustomer")}</SheetTitle>
              <SheetDescription>{t("editCustomerDescription")}</SheetDescription>
            </SheetHeader>
            <SheetPanel className="flex-1 space-y-xxl">
              {/* A taken e-mail is told under its field. */}
              <RootError error={emailOwner ? null : rootError} />
              <CustomerFormEssentials
                form={form}
                groups={essentials}
                fieldIssues={fieldIssues}
                customerId={customer.id}
                emailOwner={emailOwner}
              />
              <CustomerFormFields
                form={form}
                items={more}
                fieldIssues={fieldIssues}
                customerId={customer.id}
              />
            </SheetPanel>
            <SheetFooter>
              <Button data-dismiss type="button" variant="outline" onClick={close}>
                {t("detail.cancel")}
              </Button>
              <form.SubscribeButton>{t("detail.save")}</form.SubscribeButton>
              {/* Last in the DOM: on top on a phone. From `sm`, right after
                  Cancel, which takes the start: the link leads the actions. */}
              {canCustomize && (
                <Link
                  href="/dashboard/settings/customer-fields"
                  className="text-muted-foreground hover:text-foreground flex min-h-11 items-center self-center text-body-m underline underline-offset-2 sm:order-first sm:min-h-0"
                >
                  {t("form.customizeFields")}
                </Link>
              )}
            </SheetFooter>
          </form.Form>
        </form.AppForm>
      </SheetPopup>
    </Sheet>
  );
};
