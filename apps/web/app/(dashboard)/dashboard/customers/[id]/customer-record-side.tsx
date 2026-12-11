"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import { Button } from "@louez/ui";
import { DescriptionList } from "@louez/ui/components/description-list";
import { type CustomerFormLayoutItem, selectCustomerFormItems } from "@louez/validations";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

import { isCustomerRecordItemFilled, listCustomerRecordItems } from "../util.customer-form";
import { CustomerRecordItemLabel } from "./customer-record-item-label";
import { CustomerRecordItemValue } from "./customer-record-item-value";
import { CustomerRecordRow } from "./customer-record-row";
import { CustomerRecordSheet } from "./customer-record-sheet";
import type { CustomerRecord } from "./customer-record.types";

interface CustomerRecordSideProps {
  customer: CustomerRecord;
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  customFields: CustomerFieldValues;
  storeCountry: string;
  locale: string;
  /** "Modifier le client" is open: the record holds it, so its header's "Modifier" opens it too. */
  editOpen: boolean;
  onEditOpenChange: (open: boolean) => void;
  /** Landing demos: the record is shown, never edited. */
  readOnly?: boolean;
}

/** `?edit=1` (an old /edit link) opened the Sheet: closing it leaves a plain record URL. */
const dropEditParam = () => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("edit")) return;
  url.searchParams.delete("edit");
  window.history.replaceState(null, "", url);
};

/**
 * "Informations": everything filled in on the record, in the owner's layout
 * (the header already names the customer). Its pencil and "Compléter N
 * champs" open "Modifier le client", the whole record in one Sheet.
 */
export const CustomerRecordSide = ({
  customer,
  items,
  customFields,
  storeCountry,
  locale,
  editOpen,
  onEditOpenChange,
  readOnly = false,
}: CustomerRecordSideProps) => {
  const t = useTranslations("dashboard.customers");

  const recordItems = listCustomerRecordItems(
    selectCustomerFormItems(items, { customerType: customer.customerType }),
  );
  const filled = recordItems.filter((item) =>
    isCustomerRecordItemFilled(item, customer, customFields),
  );
  const missing = recordItems.length - filled.length;
  const title = t("detail.infoCard");

  const closeEdit = () => {
    onEditOpenChange(false);
    dropEditParam();
  };

  return (
    <div className="min-w-0 space-y-xl">
      <DashboardSectionCard
        title={title}
        action={
          readOnly ? undefined : (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              // A 44 px target on phones, without growing the card's header.
              className="max-md:after:absolute max-md:after:-inset-1.5 relative"
              aria-label={t("detail.editSection", { section: title })}
              onClick={() => onEditOpenChange(true)}
            >
              <Pencil className="size-3.5" />
            </Button>
          )
        }
      >
        <div className="space-y-l">
          {filled.length > 0 ? (
            // Each row puts its value at the end of the line (`CustomerRecordRow`).
            <DescriptionList layout="inline" className="gap-l">
              {filled.map((item) => (
                <CustomerRecordRow
                  key={item.key}
                  label={<CustomerRecordItemLabel item={item} country={customer.country} />}
                >
                  <CustomerRecordItemValue
                    item={item}
                    customer={customer}
                    customFields={customFields}
                    storeCountry={storeCountry}
                    locale={locale}
                    readOnly={readOnly}
                  />
                </CustomerRecordRow>
              ))}
            </DescriptionList>
          ) : (
            <p className="text-muted-foreground text-body-m">{t("detail.emptyInfo")}</p>
          )}
          {missing > 0 && !readOnly && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="relative h-auto p-zero in-[.theme-lagon]:px-zero max-md:after:absolute max-md:after:-inset-x-2 max-md:after:-inset-y-3.5"
              onClick={() => onEditOpenChange(true)}
            >
              {t("fields.complete", { count: missing })}
            </Button>
          )}
        </div>
      </DashboardSectionCard>

      {editOpen && !readOnly && (
        <CustomerRecordSheet
          customer={customer}
          items={items}
          customFields={customFields}
          onClose={closeEdit}
        />
      )}
    </div>
  );
};
