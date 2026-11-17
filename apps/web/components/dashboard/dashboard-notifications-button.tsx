"use client";

import { useEffect, useId, useState } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Clock, FileText, TriangleAlert } from "lucide-react";
import { useFormatter, useNow, useTranslations } from "next-intl";

import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tabs,
  TabsList,
  TabsTab,
} from "@louez/ui";
import { NotificationsGlassIcon } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

import { DASHBOARD_ACCENT_SURFACE } from "@/components/dashboard/shared/dashboard-accent";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { getCustomerNameInitials } from "@/components/dashboard/util.customer-initials";
import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStore } from "@/contexts/store-context";
import { useNeedsALookFormat } from "@/hooks/use-needs-a-look-format";
import { needsALookQueries } from "@/lib/queries/needs-a-look.queries";

import {
  NEEDS_A_LOOK_PAGE,
  needsALookInBell,
  notificationsBadge,
} from "./util.dashboard-notifications";

const ROW_CLASS_NAME = "cursor-pointer items-center gap-3 rounded-lg px-2 py-2";

/** The bell's tabs: everything, what waits on the owner, what Louez could not settle alone. */
type NotificationsTab = "all" | "pending" | "toCheck";

const isNotificationsTab = (value: unknown): value is NotificationsTab =>
  value === "all" || value === "pending" || value === "toCheck";

export const DashboardNotificationsButton = () => {
  const { pendingCount, pendingReservations, pendingSupplierInvoices } = useReservationPolling();
  const t = useTranslations("dashboard.notificationsCenter");
  const tToCheck = useTranslations("dashboard.needsALook");
  const format = useFormatter();
  // Re-renders every minute so "il y a 2 min" stays true while the menu is open.
  const now = useNow({ updateInterval: 60_000 });
  const illustrationId = useId();
  const [tab, setTab] = useState<NotificationsTab>("all");

  // What needs a look: read after paint, outside the 30-second poll, for this store only.
  const { storeId } = useStore();
  const queryClient = useQueryClient();
  const needsALookQuery = useQuery(needsALookQueries.summary(storeId));
  // Other screens settle items without telling the bell: each page reads them again.
  const pathname = usePathname();
  useEffect(() => {
    void needsALookQueries.readAgain(queryClient, storeId);
  }, [pathname, queryClient, storeId]);
  const toCheck = needsALookInBell(needsALookQuery, useNeedsALookFormat());

  const toCheckCount = toCheck?.count ?? 0;
  const waitingCount = pendingCount + pendingSupplierInvoices;
  const badge = notificationsBadge({ polled: waitingCount, toCheck: toCheckCount });
  const hasReservations = pendingReservations.length > 0;
  const hasSupplierInvoices = pendingSupplierInvoices > 0;
  const nothingAtAll = waitingCount === 0 && toCheckCount === 0;

  const showWaiting = tab !== "toCheck";
  const showToCheck = tab !== "pending";
  const tabIsEmpty =
    (tab === "pending" && waitingCount === 0) || (tab === "toCheck" && toCheckCount === 0);

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) void needsALookQueries.readAgain(queryClient, storeId, { always: true });
      }}
    >
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="in-[.theme-lagon]:bg-muted in-[.theme-lagon]:hover:bg-accent relative in-[.theme-lagon]:shadow-none in-[.theme-lagon]:hover:shadow-none"
            aria-label={t("title")}
          />
        }
      >
        <Bell className="h-4 w-4" />
        {badge && (
          <span className="bg-primary text-primary-foreground absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold">
            {badge}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        <p className="px-2 pt-1.5 pb-2 font-semibold tracking-tight">{t("title")}</p>

        {nothingAtAll ? (
          <div className="flex flex-col items-center gap-3 px-4 pt-2 pb-6 text-center">
            <NotificationsGlassIcon
              uniqueId={`${illustrationId}-empty`}
              size={56}
              className="animate-enter"
            />
            <div className="flex flex-col items-center gap-1">
              <p className="font-bold tracking-tight text-balance">{t("emptyTitle")}</p>
              <p className="text-muted-foreground text-sm text-balance">
                {t("emptyDescription")}
              </p>
            </div>
          </div>
        ) : (
          <>
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(isNotificationsTab(value) ? value : "all")}
              className="px-1 pb-1.5"
            >
              {/* "Tout" takes its own width; the two tabs with a count share the rest. */}
              <TabsList className="grid w-full grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
                <TabsTab value="all" className="min-w-0 gap-1 px-3 text-xs sm:text-xs">
                  <span className="truncate">{t("tabs.all")}</span>
                </TabsTab>
                <TabsTab value="pending" className="min-w-0 gap-1 px-1.5 text-xs sm:text-xs">
                  <span className="truncate">{t("tabs.pending")}</span>
                  {waitingCount > 0 && (
                    <Badge variant="pending" size="sm">
                      {waitingCount}
                    </Badge>
                  )}
                </TabsTab>
                <TabsTab value="toCheck" className="min-w-0 gap-1 px-1.5 text-xs sm:text-xs">
                  <span className="truncate">{t("tabs.toCheck")}</span>
                  {toCheckCount > 0 && (
                    <Badge variant="review" size="sm">
                      {toCheckCount}
                    </Badge>
                  )}
                </TabsTab>
              </TabsList>
            </Tabs>

            {tabIsEmpty ? (
              <div className="flex flex-col items-center gap-1 px-4 pt-4 pb-6 text-center">
                <p className="font-bold tracking-tight text-balance">
                  {tab === "pending" ? t("pendingEmptyTitle") : tToCheck("empty.title")}
                </p>
                <p className="text-muted-foreground text-sm text-balance">
                  {tab === "pending" ? t("emptyDescription") : tToCheck("description")}
                </p>
              </div>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                {showWaiting && hasReservations && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex items-center gap-2">
                      {t("pendingReservations")}
                      <Badge variant="pending" size="sm">
                        {pendingCount}
                      </Badge>
                    </DropdownMenuLabel>
                    {pendingReservations.map((reservation) => (
                      <DropdownMenuItem
                        key={reservation.id}
                        render={<Link href={`/dashboard/reservations/${reservation.id}`} />}
                        className={ROW_CLASS_NAME}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "relative flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                            DASHBOARD_ACCENT_SURFACE.pending,
                          )}
                        >
                          {getCustomerNameInitials(reservation.customerName ?? "")}
                          <span className="bg-badge-pending-foreground ring-popover absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2" />
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex min-w-0 items-baseline justify-between gap-2">
                            <span className="truncate text-sm font-semibold">
                              {reservation.customerName}
                            </span>
                            <span className="text-muted-foreground shrink-0 text-xs">
                              {format.relativeTime(new Date(reservation.createdAt), now)}
                            </span>
                          </span>
                          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
                            <span className="text-foreground/70 shrink-0 font-medium tabular-nums">
                              #{reservation.number}
                            </span>
                            <span aria-hidden="true">·</span>
                            <Clock className="size-3 shrink-0" />
                            <span className="truncate">
                              {format.dateTime(new Date(reservation.startDate), {
                                day: "numeric",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </span>
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                )}

                {showWaiting && hasSupplierInvoices && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{t("supplierInvoices")}</DropdownMenuLabel>
                    <DropdownMenuItem
                      render={<Link href="/dashboard/purchase-invoices" />}
                      className={ROW_CLASS_NAME}
                    >
                      <DashboardIconTile icon={FileText} accent="submitted" />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                        {t("pendingSupplierInvoices", { count: pendingSupplierInvoices })}
                      </span>
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                )}

                {showToCheck && toCheck && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex items-center gap-2">
                      {tToCheck("title")}
                      <Badge variant="review" size="sm">
                        {toCheck.count}
                      </Badge>
                    </DropdownMenuLabel>
                    {toCheck.rows.map((row) => (
                      <DropdownMenuItem
                        key={row.id}
                        render={<Link href={row.href} />}
                        className={ROW_CLASS_NAME}
                      >
                        <DashboardIconTile icon={TriangleAlert} accent="review" />
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block truncate text-sm font-semibold">
                            {tToCheck(row.title.key, row.title.values)}
                          </span>
                          {row.line.length > 0 && (
                            <span className="text-muted-foreground line-clamp-2 block text-xs break-words">
                              {row.line.join(" · ")}
                            </span>
                          )}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                )}
              </div>
            )}
          </>
        )}

        {/* The way to the full list of what the tab shows. */}
        {tab === "toCheck"
          ? toCheckCount > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  render={<Link href={NEEDS_A_LOOK_PAGE} />}
                  className="text-primary cursor-pointer justify-center font-medium"
                >
                  {tToCheck("viewAll")}
                </DropdownMenuItem>
              </>
            )
          : pendingCount > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  render={<Link href="/dashboard/reservations?status=pending" />}
                  className="text-primary cursor-pointer justify-center font-medium"
                >
                  {t("viewAllPending")}
                </DropdownMenuItem>
              </>
            )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
