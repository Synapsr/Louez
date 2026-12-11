"use client";

import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";

import { DisabledControlsProvider, Label } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";

/**
 * "Particulier | Professionnel", on top of the list as on the form: it
 * previews which fields each customer gets (a business adds the company
 * ones). It changes nothing, so read-only members may switch it too.
 */
export const CustomerFormTypePreview = () => {
  const t = useTranslations("dashboard.customers");
  const { customerType, setCustomerType } = useCustomerFieldsBuilder();

  return (
    <DisabledControlsProvider disabled={false}>
      <div className="flex flex-col gap-m px-l pt-xs sm:max-w-sm">
        <Label render={<p />}>{t("form.customerKind")}</Label>
        <SegmentedControl
          fullWidth
          aria-label={t("form.customerKind")}
          value={customerType}
          onValueChange={(next) => setCustomerType(next)}
        >
          <SegmentedControlItem value="individual">
            <User aria-hidden />
            {t("customerType.individual")}
          </SegmentedControlItem>
          <SegmentedControlItem value="business">
            <Building2 aria-hidden />
            {t("customerType.business")}
          </SegmentedControlItem>
        </SegmentedControl>
      </div>
    </DisabledControlsProvider>
  );
};
