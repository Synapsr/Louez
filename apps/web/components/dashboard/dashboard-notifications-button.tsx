"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Clock, FileText, TriangleAlert } from "lucide-react";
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
  ScrollArea,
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
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { ProductPhoto } from "@/components/dashboard/home/product-photo";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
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

const ROW_CLASS_NAME = "cursor-pointer items-center gap-3 px-2 py-2";

/**
 * Every row leads with the same 40px tile, the home's: a product photo for a
 * request, an icon for the rest, so the list reads as one column.
 */
const ROW_TILE = "size-10 rounded-[10px]";

/** A row's two lines: what, in the foreground; the details, quieter, below. */
const ROW_TITLE = "text-foreground block truncate text-sm font-semibold";
const ROW_DETAILS = "text-muted-foreground block truncate text-xs font-normal";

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

  const readAgainNow = () =>
    void needsALookQueries.readAgain(queryClient, storeId, { always: true });

  const renderList = (parts: ListParts, surface: "menu" | "sheet", listClassName: string) => {
    // An empty state's sky reaches the panel's very edges, with no white rim:
    // placed against the panel itself (the menu popup and the sheet are the
    // positioned boxes), past the list's padding, and rounded like the popup's
    // bottom corners (the sheet's bottom is the screen's edge). The text above
    // it sits on its own layer.
    const emptySky = cn(
      "pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden",
      surface === "menu" && "rounded-b-[14px]",
    );
    return (
      <>
        {/* The sheet names itself with its SheetTitle. */}
        {surface === "menu" && (
          <p className="px-2 pt-2 pb-2.5 text-base font-semibold tracking-tight">{t("title")}</p>
        )}

        {nothingElse && toCheckUnsettled ? (
          // Only the read of what to check is left to answer: its state stands
          // where the calm state would be.
          toCheckStatus
        ) : nothingAtAll ? (
          <>
            {/* Nothing to see: a light sky rises from the bottom, under the text
              (globals.css, Ciel), the calm the empty list stands for. It
              reaches the panel's own edges (see emptySky). */}
            <div
              aria-hidden
              className={cn("sky sky-blue sky-soft sky-drift sky-fade-up h-24", emptySky)}
            />
            <div className="relative z-10 flex flex-col items-center gap-3 px-4 pt-2 pb-20 text-center">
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
          </>
        ) : (
          <>
            <Tabs
              value={tab}
              onValueChange={(value) => setTab(isNotificationsTab(value) ? value : "all")}
              className="gap-0"
            >
              {/* Underlined, like the status filters of Réservations: the tabs
                narrow the list, they do not switch views. The line runs from
                edge to edge of the panel, under the title. */}
              <TabsList
                variant="underline"
                className={cn(
                  "border-border/70 w-auto justify-start gap-x-4 border-b",
                  surface === "menu" ? "-mx-1.5 px-3.5" : "-mx-2 px-4.5",
                )}
              >
                <TabsTab value="all" className="grow-0 px-0">
                  {t("tabs.all")}
                </TabsTab>
                <TabsTab value="pending" className="grow-0 px-0">
                  {t("tabs.pending")}
                  {waitingCount > 0 && (
                    <Badge variant="pending" size="sm" className={PENDING_COUNT}>
                      {waitingCount}
                    </Badge>
                  )}
                </TabsTab>
                <TabsTab value="toCheck" className="grow-0 px-0">
                  {t("tabs.toCheck")}
                  {toCheckCount > 0 && (
                    <Badge variant="review" size="sm">
                      {toCheckCount}
                    </Badge>
                  )}
                </TabsTab>
              </TabsList>
            </Tabs>

            {tabIsEmpty ? (
              // The dashboard's one empty state, with the texts of the pages these
              // tabs lead to (the requests, Boîte de réception). Under it, the
              // streaked clouds of the brand's sky (globals.css, Ciel) rise from
              // the bottom in grey: tall enough for the streaks to show, quiet
              // in colour so the tab stays calm.
              <>
                <div
                  aria-hidden
                  className={cn(
                    "sky sky-blue sky-drift sky-fade-up h-32 contrast-125 grayscale",
                    emptySky,
                  )}
                />
                <DashboardEmptyState
                  icon={CircleCheck}
                  title={tab === "pending" ? t("pendingEmptyTitle") : tToCheck("empty.title")}
                  description={
                    tab === "pending" ? t("emptyDescription") : tToCheck("empty.description")
                  }
                  className="relative z-10 pt-7 pb-24"
                />
              </>
            ) : (
              <ScrollArea
                orientation="vertical"
                scrollFade
                className={surface === "menu" ? "h-auto" : "min-h-0 flex-1"}
                viewportClassName={cn("pt-1", listClassName)}
              >
                {tab === "all" && creditsAlert && (
                  <parts.Group>
                    <parts.Label>{tNav("aiCredits")}</parts.Label>
                    <parts.Item href="/dashboard/ai-credits" className={ROW_CLASS_NAME}>
                      {/* The AI's face, on its own in the tile's 40px and in its
                        pink: the title says the credits run low, the orb need
                        not grey out to say it again. */}
                      <AiMascot state="idle" role="assistant" size={40} />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className={ROW_TITLE}>
                          {creditsAlert === "empty" ? t("aiCreditsEmpty") : t("aiCreditsLow")}
                        </span>
                        <span className={ROW_DETAILS}>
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
                        {/* What the request takes, before a word is read: the
                          photo of its first product, as on the home. */}
                        <ProductPhoto
                          src={reservation.photo}
                          sizes="40px"
                          className={cn(ROW_TILE, "shrink-0")}
                        />
                        {/* Who, and when it came in, on the first line (the
                          raspberry dot: still unanswered); the number and the
                          pickup below. */}
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex min-w-0 items-baseline gap-2">
                            <span className={cn(ROW_TITLE, "min-w-0 flex-1")}>
                              {reservation.customerName}
                            </span>
                            <span className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs font-normal">
                              <span
                                aria-hidden
                                className="bg-notification size-1.5 shrink-0 self-center rounded-full"
                              />
                              {format.relativeTime(new Date(reservation.createdAt), now)}
                            </span>
                          </span>
                          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs font-normal">
                            <span className="text-foreground/70 shrink-0 font-medium tabular-nums">
                              #{reservation.number}
                            </span>
                            <span aria-hidden="true" className="text-muted-foreground/60">
                              ·
                            </span>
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
                      </parts.Item>
                    ))}
                  </parts.Group>
                )}

                {showWaiting && hasSupplierInvoices && (
                  <parts.Group>
                    <parts.Label>{t("supplierInvoices")}</parts.Label>
                    <parts.Item href="/dashboard/purchase-invoices" className={ROW_CLASS_NAME}>
                      <DashboardIconTile icon={FileText} accent="submitted" className={ROW_TILE} />
                      <span className={cn(ROW_TITLE, "min-w-0 flex-1")}>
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
                      <parts.Item key={row.id} href={row.href} className={ROW_CLASS_NAME}>
                        {/* Tinted as on Boîte de réception: orange to settle, grey
                          when it only informs, "Urgent" when it presses. */}
                        <DashboardIconTile
                          icon={TriangleAlert}
                          accent={row.severity === "info" ? "neutral" : "pending"}
                          className={ROW_TILE}
                        />
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={cn(ROW_TITLE, "min-w-0")}>
                              {tToCheck(row.title.key, row.title.values)}
                            </span>
                            {row.severity === "critical" && (
                              <Badge variant="failed" size="sm" className="shrink-0">
                                {tToCheck("urgent")}
                              </Badge>
                            )}
                          </span>
                          {row.line.length > 0 && (
                            <span className="text-muted-foreground line-clamp-2 block text-xs font-normal break-words">
                              {row.line.join(" · ")}
                            </span>
                          )}
                        </span>
                      </parts.Item>
                    ))}
                  </parts.Group>
                )}

                {showToCheck && toCheckStatus}
              </ScrollArea>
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
  };

  /* The bell is the nav's glass (same pane and ink as the sidebar), like
     the assistant's orb beside it: the resting tone, lit on hover and while
     the panel is open. A ghost button:
     the grey tile behind the glass read as a stain next to the search. */
  const triggerClassName =
    "relative [--nc-gradient-1-color-1:var(--nav-icon-rest-1)] [--nc-gradient-1-color-2:var(--nav-icon-rest-2)] [--nc-gradient-2-color-1:var(--nav-pane-1)] [--nc-gradient-2-color-2:var(--nav-pane-2)] hover:[--nc-gradient-1-color-1:var(--nav-icon-lit-1)] hover:[--nc-gradient-1-color-2:var(--nav-icon-lit-2)] hover:[--nc-gradient-2-color-2:var(--nav-pane-lit-2)] aria-expanded:[--nc-gradient-1-color-1:var(--nav-icon-lit-1)] aria-expanded:[--nc-gradient-1-color-2:var(--nav-icon-lit-2)] aria-expanded:[--nc-gradient-2-color-2:var(--nav-pane-lit-2)] transition-[background-color,--nc-gradient-1-color-1,--nc-gradient-1-color-2,--nc-gradient-2-color-2] duration-200 ease-lagon [&_svg]:drop-shadow-[0_1px_1.5px_rgb(27_44_122/0.18)]";
  const bellIcon = (surface: string) => (
    <NotificationsGlassIcon uniqueId={`${illustrationId}-${surface}-bell`} size={24} className="size-6" />
  );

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
              variant="ghost"
              size="icon"
              className={cn(triggerClassName, "max-md:hidden")}
              aria-label={t("title")}
            />
          }
        >
          {bellIcon("menu")}
          {badge && (
            /* The dashboard's one marker raspberry (see dashboard-navigation),
               as a dot like on phones: the exact count is in the panel, and a
               standing "9+" read as an emergency. Screen readers keep it. */
            <>
              <span
                aria-hidden
                className="bg-notification absolute top-2 right-2 size-2 rounded-full"
              />
              <span className="sr-only">{badge}</span>
            </>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] p-1.5">
          {renderList(MENU_PARTS, "menu", "max-h-[26rem]")}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Phones: the bell opens a bottom sheet, within the thumb's reach like
          the rest of the navigation. Its marker is a dot: the count of
          requests already sits on the Réservations tab. */}
      <Button
        variant="ghost"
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
        {bellIcon("sheet")}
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
            "overscroll-contain",
          )}
        </SheetContent>
      </Sheet>
    </>
  );
};
