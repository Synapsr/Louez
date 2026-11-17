import { getTranslations } from "next-intl/server";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { formatDay, formatMinor } from "@/lib/billing/billing-format";
import type { BillingOverviewView } from "@/lib/billing-sync/pages";

type BillingMonthCardProps = {
  month: NonNullable<BillingOverviewView["month"]>;
  timeZone: string;
  locale: string;
};

/**
 * This month's figures while the service bills the store: the fees taken at source,
 * and what the month's statement should leave to pay, or to credit, per currency.
 */
export const BillingMonthCard = async ({ month, timeZone, locale }: BillingMonthCardProps) => {
  const t = await getTranslations("dashboard.settings.billing.month");

  return (
    <SettingsSection title={t("title")}>
      {month.currencies.flatMap(({ currency, atSourceMinor, dueMinor }, index) => [
        <SettingsRow
          key={`${currency}-at-source`}
          layout="inline"
          label={t("atSource")}
          control={
            <span className="font-medium tabular-nums">
              {formatMinor(atSourceMinor, currency, locale)}
            </span>
          }
        />,
        <SettingsRow
          key={`${currency}-due`}
          layout="inline"
          label={dueMinor < 0 ? t("credit") : t("due")}
          description={
            // Said once, under the last amount: one statement date for all currencies.
            index === month.currencies.length - 1
              ? t("statementAt", { date: formatDay(month.statementAt, timeZone, locale) })
              : undefined
          }
          control={
            <span className="font-medium tabular-nums">
              {formatMinor(Math.abs(dueMinor), currency, locale)}
            </span>
          }
        />,
      ])}
    </SettingsSection>
  );
};
