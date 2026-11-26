"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Clock, FileText, Sparkles, TriangleAlert } from "lucide-react";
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
  Sheet,
  SheetContent,
  SheetTitle,
  Spinner,
  Tabs,
  TabsList,
  TabsTab,
} from "@louez/ui";
import { NotificationsGlassIcon } from "@louez/ui/icons/glass";
import { POPUP_GROUP_LABEL, POPUP_ITEM, POPUP_SEPARATOR } from "@louez/ui/lib/popup-styles";
import { cn } from "@louez/utils";

import { aiCreditsAlert } from "@/components/dashboard/ai-credits/util.ai-credits";
import { DASHBOARD_ACCENT_SURFACE } from "@/components/dashboard/shared/dashboard-accent";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { getCustomerNameInitials } from "@/components/dashboard/util.customer-initials";
import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStore } from "@/contexts/store-context";
import { useNeedsALookFormat } from "@/hooks/use-needs-a-look-format";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";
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

/**
 * The bell's list is drawn once and shown in two surfaces: the desktop
 * dropdown, and on phones a bottom sheet (like "Créer" and "Menu" in the tab
 * bar). The sheet has no menu around it, so it gets plain twins of the menu
 * parts, styled with the very same popup classes.
 */
type ListParts = {
  Group: (props: { children: ReactNode }) => ReactNode;
  Label: (props: { className?: string; children: ReactNode }) => ReactNode;
  Item: (props: { href: string; className?: string; children: ReactNode }) => ReactNode;
  Separator: () => ReactNode;
};

const MENU_PARTS: ListParts = {
  Group: ({ children }) => <DropdownMenuGroup>{children}</DropdownMenuGroup>,
  Label: ({ className, children }) => (
    <DropdownMenuLabel className={className}>{children}</DropdownMenuLabel>
  ),
  Item: ({ href, className, children }) => (
    <DropdownMenuItem render={<Link href={href} />} className={className}>
      {children}
    </DropdownMenuItem>
  ),
  Separator: () => <DropdownMenuSeparator />,
};

const sheetParts = (close: () => void): ListParts => ({
  Group: ({ children }) => <div role="group">{children}</div>,
  Label: ({ className, children }) => (
    <div className={cn(POPUP_GROUP_LABEL, className)}>{children}</div>
  ),
  Item: ({ href, className, children }) => (
    <Link
      href={href}
      onClick={close}
      // Thumb-sized rows; the press wash is the menu's highlight.
      className={cn(
        POPUP_ITEM,
        "focus-visible:bg-accent active:bg-accent min-h-14 w-full",
        className,
      )}
    >
      {children}
    </Link>
  ),
  Separator: () => <div aria-hidden className={POPUP_SEPARATOR} />,
});

/**
 * The count of requests waiting for an answer: the dashboard's notification
 * raspberry (see dashboard-navigation), round like the bell's count, not the
 * orange of the status chip.
 */
const PENDING_COUNT = "bg-notification text-notification-foreground rounded-full tabular-nums";

export const DashboardNotificationsButton = () => {
  const { pendingCount, pendingReservations, pendingSupplierInvoices } = useReservationPolling();
  const t = useTranslations("dashboard.notificationsCenter");
  const tToCheck = useTranslations("dashboard.needsALook");
  const tNav = useTranslations("dashboard.navigation");
  const tProduct = useTranslations("dashboard.products.form");
  const format = useFormatter();
  // Re-renders every minute so "il y a 2 min" stays true while the menu is open.
  const now = useNow({ updateInterval: 60_000 });
  const illustrationId = useId();
  const [tab, setTab] = useState<NotificationsTab>("all");
  const [sheetOpen, setSheetOpen] = useState(false);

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
  // Until the read has answered, "nothing to check" is not known: a read still
  // on its way or failed must not pass for the calm "Vous êtes à jour".
  const toCheckLoading = needsALookQuery.isPending;
  const toCheckFailed = needsALookQuery.isError;
  const toCheckUnsettled = toCheckLoading || toCheckFailed;

  // AI credits running low or used up: computed from the balance the sidebar
  // already reads, listed first, and counted in the badge while it lasts.
  const { data: aiCredits } = useQuery(aiCreditsQueries.balance());
  const creditsAlert = aiCreditsAlert(aiCredits);

  const toCheckCount = toCheck?.count ?? 0;
  const waitingCount = pendingCount + pendingSupplierInvoices;
  const badge = notificationsBadge({
    polled: waitingCount,
    toCheck: toCheckCount,
    alerts: creditsAlert ? 1 : 0,
  });
  const hasReservations = pendingReservations.length > 0;
  const hasSupplierInvoices = pendingSupplierInvoices > 0;
  const nothingElse = waitingCount === 0 && !creditsAlert;
  const nothingAtAll = nothingElse && toCheckCount === 0 && !toCheckUnsettled;

  const showWaiting = tab !== "toCheck";
  const showToCheck = tab !== "pending";
  const tabIsEmpty =
    (tab === "pending" && waitingCount === 0) ||
    (tab === "toCheck" && toCheckCount === 0 && !toCheckUnsettled);

  const toCheckStatus = toCheckLoading ? (
    <div className="flex justify-center px-4 py-6">
      <Spinner className="text-muted-foreground size-5" />
    </div>
  ) : toCheckFailed ? (
    <QueryErrorState
      variant="inline"
      className="m-1"
      onRetry={() => void needsALookQuery.refetch()}
      isRetrying={needsALookQuery.isFetching}
    />
  ) : null;

  const readAgainNow = () => void needsALookQueries.readAgain(queryClient, storeId, { always: true });

  const renderList = (parts: ListParts, surface: "menu" | "sheet", listClassName: string) => (
    <>
      {/* The sheet names itself with its SheetTitle. */}
      {surface === "menu" && (
        <p className="px-2 pt-1.5 pb-2 font-semibold tracking-tight">{t("title")}</p>
      )}

      {nothingElse && toCheckUnsettled ? (
        // Only the read of what to check is left to answer: its state stands
        // where the calm state would be.
        toCheckStatus
      ) : nothingAtAll ? (
        <div className="flex flex-col items-center gap-3 px-4 pt-2 pb-6 text-center">
          <NotificationsGlassIcon
            uniqueId={`${illustrationId}-${surface}-empty`}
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
                  <Badge variant="pending" size="sm" className={PENDING_COUNT}>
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
            <div className={listClassName}>
              {tab === "all" && creditsAlert && (
                <parts.Group>
                  <parts.Label>{tNav("aiCredits")}</parts.Label>
                  <parts.Item href="/dashboard/ai-credits" className={ROW_CLASS_NAME}>
                    <DashboardIconTile
                      icon={Sparkles}
                      accent="failed"
                      className={cn(
                        creditsAlert === "low" &&
                          "bg-badge-warning-background text-badge-warning-foreground",
                      )}
                    />
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="block truncate text-sm font-semibold">
                        {creditsAlert === "empty" ? t("aiCreditsEmpty") : t("aiCreditsLow")}
                      </span>
                      <span className="text-muted-foreground block truncate text-xs">
                        {tProduct("aiCreditsBalance", {
                          count: Math.round((aiCredits?.totalCredits ?? 0) * 10) / 10,
                        })}
                      </span>
                    </span>
                  </parts.Item>
                </parts.Group>
              )}

              {showWaiting && hasReservations && (
                <parts.Group>
                  <parts.Label className="flex items-center gap-2">
                    {t("pendingReservations")}
                    <Badge variant="pending" size="sm" className={PENDING_COUNT}>
                      {pendingCount}
                    </Badge>
                  </parts.Label>
                  {pendingReservations.map((reservation) => (
                    <parts.Item
                      key={reservation.id}
                      href={`/dashboard/reservations/${reservation.id}`}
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
                        <span className="bg-notification absolute -top-0.5 -right-0.5 size-2.5 rounded-full" />
                      </span>
                      {/* The name on its own line, so two requests never read the same;
                          the number and the pickup below. */}
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="block truncate text-sm font-semibold">
                          {reservation.customerName}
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
                        <span className="text-muted-foreground block truncate text-xs">
                          {format.relativeTime(new Date(reservation.createdAt), now)}
                        </span>
                      </span>
                    </parts.Item>
                  ))}
                </parts.Group>
              )}

              {showWaiting && hasSupplierInvoices && (
                <parts.Group>
                  <parts.Label>{t("supplierInvoices")}</parts.Label>
                  <parts.Item
                    href="/dashboard/purchase-invoices"
                    className={ROW_CLASS_NAME}
                  >
                    <DashboardIconTile icon={FileText} accent="submitted" />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {t("pendingSupplierInvoices", { count: pendingSupplierInvoices })}
                    </span>
                  </parts.Item>
                </parts.Group>
              )}

              {showToCheck && toCheck && (
                <parts.Group>
                  <parts.Label className="flex items-center gap-2">
                    {tToCheck("title")}
                    <Badge variant="review" size="sm">
                      {toCheck.count}
                    </Badge>
                  </parts.Label>
                  {toCheck.rows.map((row) => (
                    <parts.Item
                      key={row.id}
                      href={row.href}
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
                    </parts.Item>
                  ))}
                </parts.Group>
              )}

              {showToCheck && toCheckStatus}
            </div>
          )}
        </>
      )}

      {/* The way to the full list of what the tab shows. */}
      {tab === "toCheck"
        ? toCheckCount > 0 && (
            <>
              <parts.Separator />
              <parts.Item
                href={NEEDS_A_LOOK_PAGE}
                className="text-primary cursor-pointer justify-center font-medium"
              >
                {tToCheck("viewAll")}
              </parts.Item>
            </>
          )
        : pendingCount > 0 && (
            <>
              <parts.Separator />
              <parts.Item
                href="/dashboard/reservations?status=pending"
                className="text-primary cursor-pointer justify-center font-medium"
              >
                {t("viewAllPending")}
              </parts.Item>
            </>
          )}
    </>
  );

  const triggerClassName =
    "in-[.theme-lagon]:bg-muted in-[.theme-lagon]:hover:bg-accent relative in-[.theme-lagon]:shadow-none in-[.theme-lagon]:hover:shadow-none";

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) readAgainNow();
        }}
      >
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              className={cn(triggerClassName, "max-md:hidden")}
              aria-label={t("title")}
            />
          }
        >
          <Bell className="h-4 w-4" />
          {badge && (
            /* The dashboard's one marker raspberry (see dashboard-navigation), on
               the bell's corner. */
            <span className="bg-notification text-notification-foreground absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums">
              {badge}
            </span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80 p-1.5">
          {renderList(MENU_PARTS, "menu", "max-h-96 overflow-y-auto")}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Phones: the bell opens a bottom sheet, within the thumb's reach like
          the rest of the navigation. Its marker is a dot: the count of
          requests already sits on the Réservations tab. */}
      <Button
        variant="outline"
        size="icon"
        className={cn(triggerClassName, "md:hidden")}
        aria-label={t("title")}
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        onClick={() => {
          setSheetOpen(true);
          readAgainNow();
        }}
      >
        <Bell className="h-4 w-4" />
        {badge && (
          <span
            aria-hidden
            className="bg-notification absolute top-1.5 right-1.5 size-2 rounded-full"
          />
        )}
      </Button>
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="max-h-[85svh] rounded-t-3xl border-t-0 px-2 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(3))] md:hidden"
        >
          <span aria-hidden className="bg-border mx-auto mb-1 h-1.5 w-9 shrink-0 rounded-full" />
          <SheetTitle className="px-2.5 pt-1.5 pb-2 font-semibold tracking-tight">
            {t("title")}
          </SheetTitle>
          {renderList(
            sheetParts(() => setSheetOpen(false)),
            "sheet",
            "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          )}
        </SheetContent>
      </Sheet>
    </>
  );
};
