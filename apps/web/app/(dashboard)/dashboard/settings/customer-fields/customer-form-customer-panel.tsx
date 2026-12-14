"use client";

import { Building2, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";

import { useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { CustomerFormItemGrid } from "./customer-form-item-grid";
import { splitBusinessItems } from "./util.customer-form-builder";

/**
 * "Fiche client": the customer form as the checkout asks it. Every field for
 * anyone first; then, folded at the end like "Je réserve pour une entreprise"
 * on the store, the company's fields. Each part is reordered within itself.
 */
export const CustomerFormCustomerPanel = () => {
  const t = useTranslations("dashboard.settings.customerFields.builder.businessGroup");
  const tCustomers = useTranslations("dashboard.customers");
  const { items } = useCustomerFieldsBuilder();
  const { everyone, business } = splitBusinessItems(items.customer);

  return (
    <div className="flex flex-col gap-l">
      <CustomerFormItemGrid scope="customer" items={everyone} showAdd />
      {business.length > 0 && (
        <Collapsible className="edge-t-s pt-l">
          <CollapsibleTrigger className="group focus-visible:ring-ring flex w-full items-center justify-between gap-l corner-m py-xs text-left outline-none focus-visible:ring-2">
            <span className="flex min-w-0 items-center gap-m">
              <Building2 aria-hidden className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block text-body-m font-heavy">
                  {tCustomers("customerType.business")}
                  <span className="text-muted-foreground font-regular"> · {business.length}</span>
                </span>
                <span className="text-muted-foreground block text-body-s">{t("hint")}</span>
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-transform duration-200 group-data-panel-open:rotate-180 motion-reduce:transition-none"
            />
          </CollapsibleTrigger>
          <CollapsiblePanel keepMounted>
            <div className="pt-l">
              <CustomerFormItemGrid
                scope="customer"
                items={business}
                showAdd={false}
                showDraft={false}
              />
            </div>
          </CollapsiblePanel>
        </Collapsible>
      )}
    </div>
  );
};
