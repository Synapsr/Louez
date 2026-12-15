import { getTranslations } from "next-intl/server";

import { Badge } from "@louez/ui";
import { FileTextIcon } from "@louez/ui/icons";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { formatMinor, formatPeriod } from "@/lib/billing/billing-format";
import type { BillingStatementSummary } from "@/lib/billing-sync/pages";

/**
 * One month's statement in a list, what was owed and what is left, opening its drawer
 * on the same page (`href`, with `?statement=`).
 */
export const StatementRow = async ({
  statement,
  href,
  locale,
}: {
  statement: BillingStatementSummary;
  href: string;
  locale: string;
}) => {
  const t = await getTranslations("dashboard.settings.billing.statements");
  return (
    <DashboardListRow
      href={href}
      leading={<DashboardIconTile icon={FileTextIcon} size="sm" />}
      title={
        <>
          <span className="font-medium">{formatPeriod(statement.period, locale)}</span>
          <Badge variant="outline">{t("open")}</Badge>
        </>
      }
      subtitle={t("summary", {
        owed: formatMinor(statement.owedMinor, statement.currency, locale),
        atSource: formatMinor(statement.atSourceMinor, statement.currency, locale),
      })}
      meta={
        statement.dueMinor < 0
          ? t("creditOf", { amount: formatMinor(-statement.dueMinor, statement.currency, locale) })
          : formatMinor(statement.dueMinor, statement.currency, locale)
      }
    />
  );
};
