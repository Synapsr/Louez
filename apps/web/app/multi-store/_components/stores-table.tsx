"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toastManager,
} from "@louez/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { StoreIcon } from "@louez/ui/icons";
import { formatCurrency } from "@louez/utils";
import { ExternalLink, Crown, Sparkles, AlertTriangle, Zap } from "lucide-react";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { DashboardTrendBadge } from "@/components/dashboard/shared/dashboard-trend-badge";
import { useInstanceConfig } from "@/components/instance-provider";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { StorePerformance } from "@/lib/dashboard/multi-store-metrics";
import { formatCount } from "./format";
import { openStore } from "./util.open-store";

interface StoresTableProps {
  stores: StorePerformance[];
  translations: {
    title: string;
    store: string;
    plan: string;
    revenue: string;
    change: string;
    reservations: string;
    pending: string;
    customers: string;
    goToStore: string;
  };
  limitsMap?: Record<string, boolean>;
  readOnly?: boolean;
}

/** Plan pills in the dashboard's badge palette; never wraps. */
const PLAN_BADGES: Record<
  string,
  { variant: "progress" | "review" | "success"; icon: React.ReactNode }
> = {
  pro: { variant: "progress", icon: <Sparkles /> },
  ultra: { variant: "review", icon: <Crown /> },
  pay_as_you_go: { variant: "success", icon: <Zap /> },
};

function PlanBadge({ planSlug, planName }: { planSlug: string; planName: string }) {
  const config = PLAN_BADGES[planSlug] || PLAN_BADGES.pay_as_you_go;

  return (
    <Badge variant={config.variant} className="max-w-full max-sm:text-body-s">
      {config.icon}
      <span className="truncate">{planName}</span>
    </Badge>
  );
}

export function StoresTable({
  stores,
  translations,
  limitsMap = {},
  readOnly = false,
}: StoresTableProps) {
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();
  // Plans only exist on an instance that bills its stores.
  const { billingEnabled } = useInstanceConfig();
  const tErrors = useTranslations("errors");

  const handleStoreClick = async (storeId: string) => {
    if (readOnly) return;
    if (!(await openStore(storeId))) {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    }
  };

  return (
    <DashboardSectionCard title={translations.title} icon={StoreIcon} accent="primary">
      {/* Phones: the plan moves under the store name and the amounts tighten,
          so every remaining column fits without sideways scrolling. */}
      <div className="-mx-xs overflow-x-auto px-xs">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{translations.store}</TableHead>
              {billingEnabled && (
                <TableHead className="hidden sm:table-cell">{translations.plan}</TableHead>
              )}
              <TableHead className="text-right">{translations.revenue}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">
                {translations.reservations}
              </TableHead>
              <TableHead className="hidden text-right md:table-cell">
                {translations.customers}
              </TableHead>
              <TableHead className="text-right"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {stores.map((store) => (
              <TableRow key={store.storeId} data-demo-store={store.storeId}>
                <TableCell className="w-full max-w-0">
                  <div className="flex items-center gap-l sm:gap-l">
                    <Avatar className="size-8 shrink-0 sm:size-9">
                      <AvatarImage src={store.logoUrl || undefined} alt={store.storeName} />
                      <AvatarFallback className="bg-primary/10 text-primary-ink text-body-s font-heavy">
                        {store.storeName.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 space-y-xs">
                      <div className="flex min-w-0 items-center gap-s">
                        <span className="truncate font-medium" title={store.storeName}>
                          {store.storeName}
                        </span>
                        {limitsMap[store.storeId] && (
                          <AlertTriangle className="text-reservation-pending-text size-4 shrink-0" />
                        )}
                      </div>
                      {billingEnabled && (
                        <div className="flex min-w-0 sm:hidden">
                          <PlanBadge planSlug={store.planSlug} planName={store.planName} />
                        </div>
                      )}
                    </div>
                  </div>
                </TableCell>
                {billingEnabled && (
                  <TableCell className="hidden sm:table-cell">
                    <PlanBadge planSlug={store.planSlug} planName={store.planName} />
                  </TableCell>
                )}
                <TableCell className="text-right">
                  <div className="flex flex-col items-end gap-xs">
                    <span className="font-medium whitespace-nowrap tabular-nums">
                      {formatCurrency(store.revenue, store.currency, formatLocale)}
                    </span>
                    <DashboardTrendBadge trend={store.revenueChange} />
                  </div>
                </TableCell>
                <TableCell className="hidden text-right sm:table-cell">
                  <div className="space-y-xxs">
                    <span className="font-medium tabular-nums">
                      {formatCount(store.reservations, locale)}
                    </span>
                    {store.pendingReservations > 0 && (
                      <p className="text-muted-foreground text-body-s whitespace-nowrap">
                        ({formatCount(store.pendingReservations, locale)} {translations.pending})
                      </p>
                    )}
                  </div>
                </TableCell>
                <TableCell className="hidden text-right md:table-cell">
                  <span className="font-medium tabular-nums">
                    {formatCount(store.customers, locale)}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="outline"
                    disabled={readOnly}
                    onClick={() => handleStoreClick(store.storeId)}
                    className="group/btn text-primary-ink max-sm:px-l"
                  >
                    {translations.goToStore}
                    <ExternalLink className="hidden h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5 sm:block" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </DashboardSectionCard>
  );
}
