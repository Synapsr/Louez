"use client";

import { Building2, LayoutList, User } from "lucide-react";
import { useTranslations } from "next-intl";

import { DisabledControlsProvider } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { CustomerFormItemGrid } from "./customer-form-item-grid";
import { type CustomerFormPreview, selectPreviewItems } from "./util.customer-form-builder";

const PREVIEWS: { value: CustomerFormPreview; icon: typeof User }[] = [
  { value: "all", icon: LayoutList },
  { value: "individual", icon: User },
  { value: "business", icon: Building2 },
];

/**
 * "Fiche client": the customer form as one list, in the order the forms use,
 * a business field placed among the others where the owner wants it (« Pro »
 * marks it, « Particulier » a field only people get). On top, as in prod,
 * the form as a person or a business reads it; it changes nothing, so
 * read-only members may switch it too.
 */
export const CustomerFormCustomerPanel = () => {
  const t = useTranslations("dashboard.settings.customerFields.builder.readAs");
  const { items, preview, setPreview } = useCustomerFieldsBuilder();

  return (
    <div className="flex flex-col gap-l">
      <DisabledControlsProvider disabled={false}>
        <SegmentedControl<CustomerFormPreview>
          size="sm"
          aria-label={t("label")}
          value={preview}
          onValueChange={setPreview}
          className="self-start"
        >
          {PREVIEWS.map(({ value, icon: Icon }) => (
            <SegmentedControlItem key={value} value={value}>
              <Icon aria-hidden />
              {t(value)}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </DisabledControlsProvider>
      <CustomerFormItemGrid
        scope="customer"
        items={selectPreviewItems(items.customer, preview)}
        showAdd
      />
    </div>
  );
};
