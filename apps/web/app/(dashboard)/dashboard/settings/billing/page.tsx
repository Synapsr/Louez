import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { instanceStoreRegions } from "@louez/api/services/store-regions";
import { Button } from "@louez/ui";

import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { PlanManagedOutsideNotice } from "@/components/native/plan-managed-outside-notice";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { describeBillingOverview } from "@/lib/billing/billing-overview";
import { withBillingReturnOutcome } from "@/lib/billing/billing-return";
import { formatDay, formatPeriod } from "@/lib/billing/billing-format";
import { BILLING_SETTINGS_PATH, BILLING_STATEMENTS_PATH } from "@/lib/billing/billing-routes";
import { finishCardReturn, readCheckoutSessionId } from "@/lib/billing/card-return";
import { requireBillingPages } from "@/lib/billing/require-billing-pages";
import {
  getBillingDetails,
  getBillingOverview,
  getBillingStatement,
  getBillingStatements,
} from "@/lib/billing-sync/pages";

import { BillingAttention } from "./billing-attention";
import { BillingCardSection } from "./billing-card-section";
import { BillingDetailsFormView } from "./billing-details-form";
import { BillingEmpty } from "./billing-empty";
import {
  BillingDetailsDrawing,
  BillingSetupDrawing,
  BillingStatementsDrawing,
} from "./billing-illustrations";
import { BillingNotLoaded } from "./billing-not-loaded";
import { BillingSummary } from "./billing-summary";
import { StatementDetail } from "./statement-detail";
import { StatementRow } from "./statement-row";
import { StatementSheet } from "./statement-sheet";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/** The latest statements the page shows; the rest are on the statements page. */
const RECENT_STATEMENTS = 3;

/**
 * "Facturation" (louez-billing docs/api, README §10; design §6.1): what needs doing now
 * first (reservations paused, a balance near its limit), the summary (the offer from
 * the cached policy, this month from the billing service), then the billing card with
 * its balance, the billing details and the latest statements, each opening in a drawer
 * (`?statement=`). While the service does not know the store yet, the card's place
 * says billing is being set up; the rest of the page stays. Stripe Checkout comes back here with `?checkout=`: the card is saved,
 * then the page shows once more with the toast.
 */
export default async function BillingSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; statement?: string }>;
}) {
  const { store, access } = await requireBillingPages();
  const params = await searchParams;
  const readOnly = access.role !== "owner";

  const checkoutSessionId = readCheckoutSessionId(params.checkout);
  if (checkoutSessionId && !readOnly) {
    const outcome = await finishCardReturn({ storeId: store.id, checkoutSessionId, after });
    redirect(withBillingReturnOutcome(BILLING_SETTINGS_PATH, outcome));
  }

  const locale = await getLocale();
  const [t, overview, details, statements, statementRead] = await Promise.all([
    getTranslations("dashboard.settings.billing"),
    getBillingOverview(store.id, locale),
    getBillingDetails(store.id),
    getBillingStatements(store.id),
    params.statement ? getBillingStatement(store.id, params.statement) : null,
  ]);
  // An unknown or stale `?statement=` opens nothing, rather than a drawer claiming the service failed.
  const openStatement =
    statementRead && !statementRead.ok && statementRead.reason === "not_found"
      ? null
      : statementRead;
  const policy = describeBillingOverview(access, locale);
  const month = overview.ok ? overview.value.month : null;

  // A statement's drawer, on this page.
  const statementHref = (id: string) =>
    `${BILLING_SETTINGS_PATH}?statement=${encodeURIComponent(id)}`;

  // The service does not know the store yet: the card's place says billing is
  // being set up, but the policy (reservations paused, a platform admin's
  // notice), the details and the statements stay on the page, as in prod.
  const storeUnknown = !overview.ok && overview.reason === "store_unknown";

  // Inside the Louez app: what the store pays, and no card to add (lib/native/purchases.ts).
  if ((await getNativeAppContext()).isNativeApp) {
    return (
      <SettingsPageShell title={t("label")}>
        <BillingSummary
          policy={policy}
          view={overview.ok ? overview.value : null}
          locale={locale}
        />
        <PlanManagedOutsideNotice />
      </SettingsPageShell>
    );
  }

  return (
    <SettingsPageShell title={t("label")} description={t("description")}>
      <BillingAttention
        policy={policy}
        card={overview.ok ? overview.value.card : null}
        balance={overview.ok ? overview.value.balance : null}
        canAddCard={!readOnly && overview.ok && overview.value.cardSetupUnavailable === null}
      />
      <BillingSummary policy={policy} view={overview.ok ? overview.value : null} locale={locale} />

      {overview.ok ? (
        <BillingCardSection
          card={overview.value.card}
          savedCard={overview.value.savedCard}
          balance={overview.value.balance}
          unavailable={overview.value.cardSetupUnavailable}
          readOnly={readOnly}
        />
      ) : storeUnknown ? (
        <BillingEmpty
          media={<BillingSetupDrawing />}
          title={t("settingUpTitle")}
          description={t("settingUpHint")}
        />
      ) : (
        <BillingNotLoaded failure={overview} />
      )}

      {details.ok && details.value.kind === "ready" ? (
        // Open on arrival; folded once the owner is done with it.
        <SettingsSection
          collapsible
          defaultOpen
          title={t("details.title")}
          description={t("details.description")}
        >
          <BillingDetailsFormView
            details={details.value}
            countries={instanceStoreRegions().countries}
            readOnly={readOnly}
          />
        </SettingsSection>
      ) : (
        <SettingsSection title={t("details.title")} description={t("details.description")}>
          {/* In their own block: the section's rows set their own padding on its children. */}
          <div>
            {details.ok ? (
              <BillingEmpty
                media={<BillingDetailsDrawing />}
                title={
                  details.value.kind === "no_customer"
                    ? t("details.emptyLabel")
                    : t("details.unavailableLabel")
                }
                description={
                  details.value.kind === "no_customer"
                    ? t("details.noCustomer")
                    : t("details.unavailable")
                }
              />
            ) : (
              <BillingNotLoaded failure={details} />
            )}
          </div>
        </SettingsSection>
      )}

      <SettingsSection
        title={t("statements.title")}
        description={t("statements.description")}
        // Always the way to the statements page, as in prod (its own empty and
        // legacy states say the rest).
        action={
          <Button variant="outline" size="sm" render={<Link href={BILLING_STATEMENTS_PATH} />}>
            {t("statements.seeAll")}
          </Button>
        }
      >
        <div>
          {!statements.ok ? (
            <BillingNotLoaded failure={statements} />
          ) : statements.value.statements.length === 0 ? (
            <BillingEmpty
              media={<BillingStatementsDrawing />}
              title={
                month && overview.ok
                  ? t("statements.firstOn", {
                      date: formatDay(month.statementAt, overview.value.timeZone, locale),
                    })
                  : t("statements.emptyTitle")
              }
              description={
                statements.value.legacy
                  ? statements.value.legacy.until
                    ? t("statements.legacyUntil", {
                        date: formatDay(
                          statements.value.legacy.until,
                          statements.value.timeZone,
                          locale,
                        ),
                      })
                    : t("statements.legacy")
                  : t("statements.emptyDescription")
              }
            />
          ) : (
            <div className="-mx-m space-y-1">
              {statements.value.statements.slice(0, RECENT_STATEMENTS).map((statement) => (
                <StatementRow
                  key={statement.id}
                  statement={statement}
                  href={statementHref(statement.id)}
                  locale={locale}
                />
              ))}
            </div>
          )}
        </div>
      </SettingsSection>

      {openStatement && (
        <StatementSheet
          key={params.statement}
          title={
            openStatement.ok
              ? formatPeriod(openStatement.value.period, locale)
              : t("statements.title")
          }
          description={t("statements.notFinal")}
          closeHref={BILLING_SETTINGS_PATH}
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
