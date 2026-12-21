import type { ReactNode } from "react";

import Link from "next/link";

import { PurchaseEntry } from "@/components/native/purchase-entry";
import { getTranslations } from "next-intl/server";

import { cn } from "@louez/utils";

import type { BillingOverview } from "@/lib/billing/billing-overview";
import { formatDay, formatMinor, formatPeriod } from "@/lib/billing/billing-format";
import type { BillingOverviewView } from "@/lib/billing-sync/pages";

/** One figure of the summary, flat: its label, the value, a line of context. */
const Figure = ({
  label,
  value,
  muted = false,
  children,
}: {
  label: string;
  value: ReactNode;
  /** A value that says nothing is there yet. */
  muted?: boolean;
  children?: ReactNode;
}) => (
  <div className="min-w-0 space-y-xxs">
    <p className="text-muted-foreground text-body-s">{label}</p>
    <p className={cn("text-body-l font-medium tabular-nums", muted && "text-muted-foreground")}>
      {value}
    </p>
    {children}
  </div>
);

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-muted-foreground text-body-s">{children}</p>
);

/**
 * The billing page at a glance, as three figures in a row, no cards: the offer (the
 * cached policy's), what this month already took on the online payments, and what
 * the next statement leaves to pay. The month comes from the billing service and
 * shows "—" when it gave nothing.
 */
export const BillingSummary = async ({
  policy,
  view,
  locale,
}: {
  policy: BillingOverview;
  view: BillingOverviewView | null;
  locale: string;
}) => {
  const t = await getTranslations("dashboard.settings.billing");
  const month = view?.month ?? null;
  const currencies = month?.currencies ?? [];
  const statementDay = month && view ? formatDay(month.statementAt, view.timeZone, locale) : null;
  const money = (minor: number, currency: string) => formatMinor(minor, currency, locale);

  return (
    <section aria-label={t("summary.label")} className="grid gap-x-xl gap-y-l sm:grid-cols-3">
      <Figure
        label={t("summary.offer")}
        value={policy.offer ?? t("summary.offerPending")}
        muted={!policy.offer}
      >
        {!policy.offer && <Hint>{t("summary.offerPendingHint")}</Hint>}
        {/* The offer is the plan's: changed on the subscription page (never inside the Louez app). */}
        <PurchaseEntry>
          <Link
            href="/dashboard/settings/subscription"
            className="decoration-border hover:decoration-foreground inline-block text-body-s underline underline-offset-4"
          >
            {t("summary.changeOffer")}
          </Link>
        </PurchaseEntry>
      </Figure>

      <Figure
        label={month ? formatPeriod(month.period, locale) : t("month.title")}
        value={
          currencies.length > 0
            ? currencies.map((c) => money(c.atSourceMinor, c.currency)).join(" · ")
            : "—"
        }
        muted={currencies.length === 0}
      >
        <Hint>{currencies.length > 0 ? t("month.atSource") : t("summary.monthEmpty")}</Hint>
      </Figure>

      <Figure
        label={t("summary.next")}
        value={
          currencies.length > 0
            ? currencies
                .map((c) =>
                  c.dueMinor < 0
                    ? t("summary.credit", { amount: money(-c.dueMinor, c.currency) })
                    : money(c.dueMinor, c.currency),
                )
                .join(" · ")
            : "—"
        }
        muted={currencies.length === 0}
      >
        <Hint>
          {statementDay ? t("summary.nextOn", { date: statementDay }) : t("summary.nextNone")}
        </Hint>
      </Figure>
    </section>
  );
};
