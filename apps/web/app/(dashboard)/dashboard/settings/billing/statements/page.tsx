import { getLocale, getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@louez/ui";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { formatDay, formatPeriod } from "@/lib/billing/billing-format";
import { BILLING_SETTINGS_PATH, BILLING_STATEMENTS_PATH } from "@/lib/billing/billing-routes";
import { requireBillingPages } from "@/lib/billing/require-billing-pages";
import { getBillingStatement, getBillingStatements } from "@/lib/billing-sync/pages";

import { BillingEmpty } from "@/app/(dashboard)/dashboard/settings/billing/billing-empty";
import { BillingStatementsDrawing } from "@/app/(dashboard)/dashboard/settings/billing/billing-illustrations";
import { BillingNotLoaded } from "@/app/(dashboard)/dashboard/settings/billing/billing-not-loaded";
import { StatementDetail } from "@/app/(dashboard)/dashboard/settings/billing/statement-detail";
import { StatementRow } from "@/app/(dashboard)/dashboard/settings/billing/statement-row";
import { StatementSheet } from "@/app/(dashboard)/dashboard/settings/billing/statement-sheet";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * The statements (louez-billing docs/api, README §10; fees.md §10.4): one per month and
 * currency, newest first, as the service's ledger stands, each opening in a drawer
 * (`?statement=`). Not final before M3, with no invoice yet. A store Louez still bills
 * sees until when.
 */
export default async function BillingStatementsPage({
  searchParams,
}: {
  searchParams: Promise<{ statement?: string }>;
}) {
  const { store } = await requireBillingPages();
  const params = await searchParams;
  const locale = await getLocale();
  const [t, statements, statementRead] = await Promise.all([
    getTranslations("dashboard.settings.billing"),
    getBillingStatements(store.id),
    params.statement ? getBillingStatement(store.id, params.statement) : null,
  ]);
  const back = { href: BILLING_SETTINGS_PATH, label: t("label") };
  // An unknown or stale `?statement=` opens nothing, rather than a drawer claiming the service failed.
  const openStatement =
    statementRead && !statementRead.ok && statementRead.reason === "not_found"
      ? null
      : statementRead;

  if (!statements.ok) {
    return (
      <SettingsPageShell title={t("statements.title")} back={back}>
        <BillingNotLoaded failure={statements} />
      </SettingsPageShell>
    );
  }

  const { legacy, timeZone } = statements.value;
  return (
    <SettingsPageShell
      title={t("statements.title")}
      description={t("statements.description")}
      back={back}
    >
      {legacy && (
        <Alert variant="info">
          <AlertDescription>
            {legacy.until
              ? t("statements.legacyUntil", { date: formatDay(legacy.until, timeZone, locale) })
              : t("statements.legacy")}
          </AlertDescription>
        </Alert>
      )}

      {/* No card title: it would repeat the page's. */}
      {statements.value.statements.length === 0 ? (
        <BillingEmpty
          media={<BillingStatementsDrawing />}
          title={t("statements.emptyTitle")}
          description={t("statements.emptyDescription")}
        />
      ) : (
        <SettingsSection contentClassName="space-y-1 p-2 sm:p-3">
          <p className="text-muted-foreground px-m pt-m pb-m text-body-m sm:px-l sm:pt-l">
            {t("statements.notFinal")}
          </p>
          {statements.value.statements.map((statement) => (
            <StatementRow
              key={statement.id}
              statement={statement}
              href={`${BILLING_STATEMENTS_PATH}?statement=${encodeURIComponent(statement.id)}`}
              locale={locale}
            />
          ))}
        </SettingsSection>
      )}

      {openStatement && (
        <StatementSheet
          key={params.statement}
          title={
            openStatement.ok
              ? formatPeriod(openStatement.value.period, locale)
              : t("statements.title")
          }
          description={t("statements.notFinal")}
          closeHref={BILLING_STATEMENTS_PATH}
        >
          {openStatement.ok ? (
            <StatementDetail statement={openStatement.value} locale={locale} />
          ) : (
            <BillingNotLoaded failure={openStatement} />
          )}
        </StatementSheet>
      )}
    </SettingsPageShell>
  );
}
