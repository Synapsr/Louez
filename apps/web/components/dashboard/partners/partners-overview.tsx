"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { Clock, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import type { PartnerList } from "@louez/api/contracts/partners";
import { Badge, Button, Card } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { useStoreHasPermission } from "@/contexts/store-context";
import { partnersQueries } from "@/lib/queries/partners.queries";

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
  const monthLabel = format.dateTime(new Date(year, month - 1, 1), {
    month: "long",
    year: "numeric",
  });
  const remaining = list.partners.reduce(
    (sum, partner) => sum + Math.max(0, partner.totals.remaining),
    0,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* The title and the page's actions on one row, the description under them at full width. */}
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        {!empty && (
          <Button
            onClick={() => setAdding(true)}
            disabled={!canManage}
            className="max-sm:order-last max-sm:h-11"
          >
            <Plus />
            {t("add")}
          </Button>
        )}
        {/* Before the first partner, the empty state says it. */}
        {!empty && (
          <p className="text-muted-foreground -mt-2 max-w-3xl sm:col-span-2">{t("description")}</p>
        )}
      </div>

      {!canManage && <PartnersReadOnlyNotice />}

      {empty ? (
        <PartnersEmptyState canManage={canManage} onAdd={() => setAdding(true)} />
      ) : (
        <div className="space-y-3">
          {/* The link's duration counts for every partner: it heads the list. */}
          <div className="flex">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen(true)}
              disabled={!canManage}
              className="max-sm:h-10"
            >
              <Clock />
              {t("settings.title")}
              <span className="text-muted-foreground font-normal tabular-nums">
                · {t("settings.days", { count: list.settings.attributionDays })}
              </span>
            </Button>
          </div>
          <Card className="gap-0 overflow-hidden p-0">
            <div className="flex items-end justify-between gap-3 px-4 pt-4 pb-3 sm:px-5 sm:pt-5">
              <div className="min-w-0">
                <p className="text-muted-foreground text-sm">{t("statement.remaining")}</p>
                <p className="text-[28px] leading-tight font-bold tracking-tight tabular-nums">
                  {formatCurrency(remaining, list.currency)}
                </p>
              </div>
              <span className="text-muted-foreground pb-1 text-sm first-letter:uppercase">
                {monthLabel}
              </span>
            </div>
            <ul className="space-y-0.5 px-2 pb-2 sm:px-2.5">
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
                          {formatPartnerRule(partner.commission, list.currency, t)}
                        </span>
                        {/* Phone: the figures come under the rule, the name keeps the width. */}
                        <span className="truncate sm:hidden">
                          {partner.totals.remaining > 0 && (
                            <span className="text-foreground font-semibold tabular-nums">
                              {t("dueAmount", {
                                amount: formatCurrency(partner.totals.remaining, list.currency),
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
                          <p className="font-semibold">
                            {t("dueAmount", {
                              amount: formatCurrency(partner.totals.remaining, list.currency),
                            })}
                          </p>
                        )}
                        <p className="text-muted-foreground font-normal">
                          {t("bookings", { count: partner.totals.bookings })}
                        </p>
                      </div>
                    }
                  />
                </li>
              ))}
            </ul>
          </Card>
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
