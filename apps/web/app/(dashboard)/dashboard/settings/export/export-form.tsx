"use client";

import { useTranslations } from "next-intl";

import { ContractExportCard } from "./contract-export-card";
import { TabularExportCard } from "./tabular-export-card";

interface ExportFormProps {
  timezone?: string;
}

export const ExportForm = ({ timezone }: ExportFormProps) => {
  const t = useTranslations("dashboard.settings.export");

  // Five independent tools: folded by default, the page reads as a list of
  // titles and each one opens on demand.
  return (
    <div className="space-y-xl sm:space-y-xxl">
      <ContractExportCard timezone={timezone} />

      <TabularExportCard
        type="payments"
        title={t("payments.title")}
        description={t("payments.description")}
        buttonLabel={t("payments.button")}
        showDateRange
        dateRangeHint={t("payments.dateRangeHint")}
        timezone={timezone}
      />

      <TabularExportCard
        type="reservations"
        title={t("reservations.title")}
        description={t("reservations.description")}
        buttonLabel={t("reservations.button")}
        showDateRange
        dateRangeHint={t("reservations.dateRangeHint")}
        timezone={timezone}
      />

      <TabularExportCard
        type="products"
        title={t("products.title")}
        description={t("products.description")}
        buttonLabel={t("products.button")}
        showDateRange={false}
        timezone={timezone}
      />

      <TabularExportCard
        type="customers"
        title={t("customers.title")}
        description={t("customers.description")}
        buttonLabel={t("customers.button")}
        showDateRange
        dateRangeOptional
        dateRangeHint={t("customers.dateRangeHint")}
        sensitiveOptIn={{
          label: t("customers.includeSensitive"),
          warning: t("customers.includeSensitiveWarning"),
        }}
        timezone={timezone}
      />
    </div>
  );
};
