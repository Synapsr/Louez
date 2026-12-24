"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Clock, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { PartnerList } from "@louez/api/contracts/partners";
import { Badge, Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { cn, formatCurrency } from "@louez/utils";

import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { useStoreHasPermission } from "@/contexts/store-context";
import { partnersQueries } from "@/lib/queries/partners.queries";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { PartnerFormDialog } from "./partner-form-dialog";
import { PartnerSettingsDialog } from "./partner-settings-dialog";
import { PartnersEmptyState } from "./partners-empty-state";
import { PartnersReadOnlyNotice } from "./partners-read-only-notice";
import { usePartnersAnalytics } from "./use-partners-analytics";
import { formatPartnerRule } from "./util.partner-rule";

interface PartnersOverviewProps {
  storeId: string;
  initialList: PartnerList;
}

/**
 * « Partenaires »: the store's partners, each with what its link brought
 * this month and what the store owes it. A partner opens its own page.
 * The link's duration applies to every partner: it heads the list, not
 * buried under it.
 */
export const PartnersOverview = ({ storeId, initialList }: PartnersOverviewProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.partners");
  const format = useFormatter();
  const analytics = usePartnersAnalytics(storeId);
  const canManage = useStoreHasPermission("manage_settings");
  const { data: list } = useQuery({ ...partnersQueries.list(), initialData: initialList });
  const [adding, setAdding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.viewed("list", initialList.partners.length);
  }, [analytics, initialList.partners.length]);

  const empty = list.partners.length === 0;
  const [year, month] = list.month.split("-").map(Number);
  const monthLabel = format.dateTime(new Date(Date.UTC(year, month - 1, 1)), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const remaining = list.partners.reduce(
    (sum, partner) => sum + Math.max(0, partner.totals.remaining),
    0,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-xxl">
      {/* The title and the page's actions on one row, the description under them at full width. */}
      <PageHeader className="grid grid-cols-1 gap-x-xl gap-y-l sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <PageHeaderTitle>{t("title")}</PageHeaderTitle>
        {!empty && (
          <PageHeaderActions className="max-sm:order-last">
            <Button
              onClick={() => setAdding(true)}
              disabled={!canManage}
              touch
              className="max-sm:w-full"
            >
              <Plus />
              {t("add")}
            </Button>
          </PageHeaderActions>
        )}
        {/* Before the first partner, the empty state says it. */}
        {!empty && (
          <PageHeaderDescription className="-mt-m max-w-3xl sm:col-span-2">
            {t("description")}
          </PageHeaderDescription>
        )}
      </PageHeader>

      {!canManage && <PartnersReadOnlyNotice />}

      {empty ? (
        <PartnersEmptyState canManage={canManage} onAdd={() => setAdding(true)} />
      ) : (
        <div className="space-y-l">
          {/* What the store still owes this month, then the link's duration,
              which counts for every partner: both head the list. */}
          <div className="flex flex-wrap items-end justify-between gap-l">
            <div className="min-w-0">
              <p className="text-muted-foreground text-body-m first-letter:uppercase">
                {t("statement.remaining")} · {monthLabel}
              </p>
              <p className="text-display-xs font-heavy tabular-nums">
                {formatCurrency(remaining, list.currency, formatLocale)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen(true)}
              disabled={!canManage}
              touch
            >
              <Clock />
              {t("settings.title")}
              <span className="text-muted-foreground font-regular tabular-nums">
                · {t("settings.days", { count: list.settings.attributionDays })}
              </span>
            </Button>
          </div>
          <ul className={cn(LIST_TABLE_FRAME, "space-y-xxs p-xs")}>
            {list.partners.map((partner) => (
              <li key={partner.id}>
                <DashboardListRow
                  href={`/dashboard/visibility/partners/${partner.id}`}
                  className={cn(partner.archived && "opacity-85")}
                  leading={null}
                  title={
                    <>
                      <span className="truncate font-medium">{partner.name}</span>
                      {partner.archived && <Badge variant="tertiary">{t("archived")}</Badge>}
                    </>
                  }
                  subtitle={
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">
                        {formatPartnerRule(partner.commission, list.currency, t, formatLocale)}
                      </span>
                      {/* Phone: the figures come under the rule, the name keeps the width. */}
                      <span className="truncate sm:hidden">
                        {partner.totals.remaining > 0 && (
                          <span className="text-foreground font-heavy tabular-nums">
                            {t("dueAmount", {
                              amount: formatCurrency(
                                partner.totals.remaining,
                                list.currency,
                                formatLocale,
                              ),
                            })}
                            {" · "}
                          </span>
                        )}
                        {t("bookings", { count: partner.totals.bookings })}
                      </span>
                    </span>
                  }
                  meta={
                    <div className="text-right max-sm:hidden">
                      {partner.totals.remaining > 0 && (
                        <p className="font-heavy">
                          {t("dueAmount", {
                            amount: formatCurrency(
                              partner.totals.remaining,
                              list.currency,
                              formatLocale,
                            ),
                          })}
                        </p>
                      )}
                      <p className="text-muted-foreground font-regular">
                        {t("bookings", { count: partner.totals.bookings })}
                      </p>
                    </div>
                  }
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      <PartnerFormDialog
        storeId={storeId}
        currency={list.currency}
        open={adding}
        onOpenChange={setAdding}
        partner={null}
        promoCodes={list.promoCodes}
      />
      <PartnerSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        attributionDays={list.settings.attributionDays}
      />
    </div>
  );
};
