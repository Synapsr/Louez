"use client";

import { useTranslations } from "next-intl";

import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "@louez/ui";

import { CustomerFieldQuickCreate } from "./customer-field-quick-create";
import { CustomerFieldTypePicker } from "./customer-field-type-picker";
import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";

/**
 * "Ajouter un champ" to the tab shown, in two short steps. First its type,
 * searched by what it is for (CustomerFieldTypePicker); then only its
 * name, what its type needs and whether the customer is asked
 * (CustomerFieldQuickCreate). The rest is set once it exists, in its drawer.
 */
export const CustomerFieldAddDialog = () => {
  const t = useTranslations("dashboard.settings.customerFields");
  const { tab, draft, pickerOpen, setPickerOpen } = useCustomerFieldsBuilder();

  return (
    <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
      <DialogPopup className={draft ? "sm:max-w-md" : "sm:max-w-2xl"}>
        <DialogHeader>
          <DialogTitle>{t("builder.picker.title")}</DialogTitle>
          <DialogDescription>{t(`dialog.scopes.${tab}Description`)}</DialogDescription>
        </DialogHeader>
        {draft ? <CustomerFieldQuickCreate key={draft.key} /> : <CustomerFieldTypePicker />}
      </DialogPopup>
    </Dialog>
  );
};
