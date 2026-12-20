"use client";

import { useTranslations } from "next-intl";

import type { CustomerFieldValues } from "@louez/types";
import { DescriptionList } from "@louez/ui/components/description-list";
import { type CustomerFormLayoutItem, selectCustomerFormItems } from "@louez/validations";

import { ReadingSection } from "../../reservations/[id]/reservation-reading-sections";
import { isCustomerRecordItemFilled, listCustomerRecordItems } from "../util.customer-form";
import { CustomerRecordItemLabel } from "./customer-record-item-label";
import { CustomerRecordItemValue } from "./customer-record-item-value";
import { CustomerRecordRow } from "./customer-record-row";
import type { CustomerRecord } from "./customer-record.types";

interface CustomerRecordSideProps {
  customer: CustomerRecord;
  /** The customer form's layout, hidden items left out, both customer types. */
  items: CustomerFormLayoutItem[];
  customFields: CustomerFieldValues;
  storeCountry: string;
  locale: string;
}

/**
 * « Informations » read only: everything filled in on the record, in the
 * owner's layout. For the landing demos, which never edit; the dashboard
 * shows the record as its own form (`CustomerRecordEditor`).
 */
export const CustomerRecordSide = ({
  customer,
  items,
  customFields,
  storeCountry,
  locale,
}: CustomerRecordSideProps) => {
  const t = useTranslations("dashboard.customers");

  const filled = listCustomerRecordItems(
    selectCustomerFormItems(items, { customerType: customer.customerType }),
  ).filter((item) => isCustomerRecordItemFilled(item, customer, customFields));

  return (
    <ReadingSection id="customer-info" title={t("detail.infoCard")}>
      {filled.length > 0 ? (
        // Each row puts its value at the end of the line (`CustomerRecordRow`).
        <DescriptionList layout="inline" className="max-w-2xl gap-l">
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
                readOnly
              />
            </CustomerRecordRow>
          ))}
        </DescriptionList>
      ) : (
        <p className="text-muted-foreground text-body-m">{t("detail.emptyInfo")}</p>
      )}
    </ReadingSection>
  );
};
