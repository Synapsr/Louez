import { getTranslations } from "next-intl/server";

import { formatMinor, formatPeriod } from "@/lib/billing/billing-format";
import type { BillingStatementView } from "@/lib/billing-sync/pages";

/**
 * One statement's content, for its drawer (statement-sheet.tsx; fees.md §10.4): the
 * totals, then the lines by group, each with its reservation's number and the earlier
 * month a late line corrects.
 */
export const StatementDetail = async ({
  statement,
  locale,
}: {
  statement: BillingStatementView;
  locale: string;
}) => {
  const t = await getTranslations("dashboard.settings.billing");
  const { currency, owedMinor, atSourceMinor, dueMinor, groups } = statement;
  const money = (amountMinor: number) => formatMinor(amountMinor, currency, locale);
  const total = (label: string, amount: number, strong = false) => (
    <div className="flex items-baseline justify-between gap-xl text-body-m">
      <span className={strong ? "font-medium" : "text-muted-foreground"}>{label}</span>
      <span className={strong ? "font-heavy tabular-nums" : "tabular-nums"}>{money(amount)}</span>
    </div>
  );

  return (
    <>
      <section className="bg-muted space-y-s corner-xl p-l">
        {total(t("statement.owed"), owedMinor)}
        {total(t("statement.atSource"), atSourceMinor)}
        <div className="border-border/70 border-t pt-s">
          {total(
            dueMinor < 0 ? t("statement.credit") : t("statement.due"),
            Math.abs(dueMinor),
            true,
          )}
        </div>
      </section>

      {groups.map(({ group, totalMinor, lines }) => (
        <section key={group} className="space-y-s">
          <div className="flex items-baseline justify-between gap-xl">
            <h3 className="text-body-m font-medium">{t(`statement.groups.${group}`)}</h3>
            <span className="text-body-m font-medium tabular-nums">{money(totalMinor)}</span>
          </div>
          <ul className="divide-border/70 divide-y">
            {lines.map((line) => (
              <li key={line.key} className="flex items-start justify-between gap-xl py-s">
                <div className="min-w-0">
                  <p className="text-body-m">{t(`statement.lines.${line.kind}`)}</p>
                  <p className="text-muted-foreground text-body-s">
                    {[
                      line.reservationNumber &&
                        t("statement.reservation", { number: line.reservationNumber }),
                      line.adjustsPeriod &&
                        t("statement.adjusts", {
                          period: formatPeriod(line.adjustsPeriod, locale),
                        }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <span className="text-body-m shrink-0 tabular-nums">{money(line.amountMinor)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
};
