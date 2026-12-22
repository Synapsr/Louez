"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

import Link from "next/link";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Clock, FileText, TriangleAlert } from "lucide-react";
import { useFormatter, useLocale, useNow, useTranslations } from "next-intl";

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
  Drawer,
  DrawerPopup,
  DrawerTitle,
  ScrollArea,
  Spinner,
  Tabs,
  TabsList,
  TabsTab,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { NotificationsLineIcon, SettingsLineIcon } from "@louez/ui/icons";
// The glass bell stays for the empty panel's illustration only.
import { NotificationsGlassIcon } from "@louez/ui/icons/glass";
import { POPUP_GROUP_LABEL, POPUP_ITEM, POPUP_SEPARATOR } from "@louez/ui/lib/popup-styles";
import { cn } from "@louez/utils";

import { aiCreditsAlert } from "@/components/dashboard/ai-credits/util.ai-credits";
import { AiMascot } from "@/components/dashboard/ai-mascot/ai-mascot";
import { useDashboardPathname } from "@/components/dashboard/dashboard-local-navigation";
import { ProductPhoto } from "@/components/dashboard/home/product-photo";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { QueryErrorState } from "@/components/dashboard/shared/query-error-state";
import { useReservationPolling } from "@/contexts/reservation-polling-context";
import { useStore } from "@/contexts/store-context";
import { useNeedsALookFormat } from "@/hooks/use-needs-a-look-format";
import { aiCreditsQueries } from "@/lib/queries/ai-credits.queries";
import { clockTimeOptions } from "@/lib/i18n/clock-time";
import { needsALookQueries } from "@/lib/queries/needs-a-look.queries";

import {
  NEEDS_A_LOOK_PAGE,
  needsALookInBell,
  notificationsBadge,
} from "./util.dashboard-notifications";

/** Where the owner chooses what Louez notifies, and how. */
const NOTIFICATION_SETTINGS_PAGE = "/dashboard/settings/notifications";

/** A row pads 6px on every side: 12px between two rows' tiles. */
const ROW_CLASS_NAME = "cursor-pointer items-center gap-l px-s py-s";

/**
 * A request leads with its product's photo, 4:3 like every product image,
 * exactly as tall as its two lines (line-m + line-s): the row pads the same
 * above the photo as to its left. Its corners follow the row's (8px less
 * the 6px inset, held at corner-s).
 */
const ROW_PHOTO = "h-[calc(var(--line-m)+var(--line-s))] w-auto aspect-4/3 shrink-0 corner-s";

/**
 * The other rows' tiles sit in a slot as wide as that photo, so every row's
 * text starts on the same column.
 */
const ROW_LEAD = "flex w-[calc((var(--line-m)+var(--line-s))*4/3)] shrink-0";

/**
 * The icon tiles' tinted ground fades into the row's hover wash: a hairline
 * keeps their shape. Corners as the photo's.
 */
const ROW_ICON_TILE = "corner-s shadow-hairline";

/** A row's two lines: what, in the foreground; the details, quieter, below. */
const ROW_TITLE = "text-foreground block truncate text-body-m font-heavy";
const ROW_DETAILS = "text-muted-foreground block truncate text-body-s font-regular";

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
  // On the rows' content column, 14px from the panel's edge.
  Label: ({ className, children }) => (
    <DropdownMenuLabel className={cn("px-s", className)}>{children}</DropdownMenuLabel>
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

export const DashboardNotificationsButton = () => {
  const { pendingCount, pendingReservations, pendingSupplierInvoices } = useReservationPolling();
  const t = useTranslations("dashboard.notificationsCenter");
  const tToCheck = useTranslations("dashboard.needsALook");
  const tNav = useTranslations("dashboard.navigation");
  const tProduct = useTranslations("dashboard.products.form");
  const format = useFormatter();
  const locale = useLocale();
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
  const pathname = useDashboardPathname();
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
    <div className="flex justify-center px-xl py-xxl">
      <Spinner className="text-muted-foreground size-5" />
    </div>
  ) : toCheckFailed ? (
    // The rows' bounds exactly (the alert is full width: a side margin
    // pushed it past the right edge), 12px inside on every side, and the
    // rows' highlight corners (8px), since it shares their bounds.
    <QueryErrorState
      variant="inline"
      className="my-xs corner-m p-l"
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
      surface === "menu" && "corner-b-xl",
    );
    return (
      <>
        {/* The sheet names itself with its DrawerTitle. At the end of the
          title's row, the way to choose what Louez notifies. The panel's
          content column is 14px from its edges (the menu's own 4px, then
          10px): the title starts on it, the gear's glyph ends on it. */}
        {surface === "menu" && (
          <div className="flex items-center justify-between gap-m ps-[calc(var(--space-s)+var(--space-xs))] pe-xxs pt-[calc(var(--space-s)+var(--space-xs))] pb-m">
            <p className="text-body-l font-heavy">{t("title")}</p>
            <Tooltip>
              <TooltipTrigger
                render={
                  <DropdownMenuItem
                    render={<Link href={NOTIFICATION_SETTINGS_PAGE} />}
                    aria-label={tToCheck("actions.notificationSettings")}
                    className="-my-xs size-8 shrink-0 cursor-pointer justify-center p-zero"
                  />
                }
              >
                <SettingsLineIcon aria-hidden className="size-4.5" />
              </TooltipTrigger>
              <TooltipContent>{tToCheck("actions.notificationSettings")}</TooltipContent>
            </Tooltip>
          </div>
        )}

        {nothingElse && toCheckUnsettled ? (
          // Only the read of what to check is left to answer: its state stands
          // where the calm state would be, on the rows' bounds in the menu
          // (8px from its edges, like the list's rows).
          <div className={surface === "menu" ? "px-xs" : undefined}>{toCheckStatus}</div>
        ) : nothingAtAll ? (
          <>
            {/* Nothing to see: a light sky (the Lagon Ciel, still, under a pale
              veil by day) rises from the bottom, under the text, the calm the
              empty list stands for. It reaches the panel's own edges (see
              emptySky). */}
            <div
              aria-hidden
              className={cn(
                "sky sky-ciel-lagon h-24 [mask-image:linear-gradient(0deg,#000_25%,transparent)] [--sky-veil:oklch(1_0_0/42%)] dark:[--sky-veil:oklch(0.16_0.01_75/28%)]",
                emptySky,
              )}
            />
            <div
              className={cn(
                "relative z-10 flex flex-col items-center gap-l",
                // The band at the bottom where the sky shows under the text.
                "[--sky-clearance:calc(var(--space-xxl)*10/3)]",
                "px-xl pt-m pb-(--sky-clearance)",
                "text-center",
              )}
            >
              <NotificationsGlassIcon
                uniqueId={`${illustrationId}-${surface}-empty`}
                size={56}
                className="animate-enter"
              />
              <div className="flex flex-col items-center gap-xs">
                <p className="font-medium tracking-xs text-balance">{t("emptyTitle")}</p>
                <p className="text-muted-foreground text-body-m text-balance">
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
              className="gap-zero"
            >
              {/* The pill tabs of Réservations' status filters: the tabs
                narrow the list, they do not switch views. The line runs from
                edge to edge of the panel, under the title; the first pill
                starts on the rows' column. 4px apart, with the panel's
                denser 12px inset (the theme gives tabs 16px,
                hence the `!`), so the three fit inside the panel.
                The chosen pill sits 14px from the divider, as from the
                panel's edge. On a phone the labels keep the 14px they have
                from `sm` up. */}
              <TabsList
                variant="underline"
                className={cn(
                  "border-border/70 w-auto justify-start gap-x-xs edge-b-s max-sm:[&>[data-slot=tabs-tab]]:text-body-m",
                  surface === "menu"
                    ? "-mx-xs px-[calc(var(--space-s)+var(--space-m))] data-[orientation=horizontal]:pb-[calc(var(--space-s)+var(--space-m))]"
                    : "-mx-m px-xl",
                )}
              >
                <TabsTab value="all" className="grow-0 px-l!">
                  {t("tabs.all")}
                </TabsTab>
                <TabsTab value="pending" className="grow-0 px-l!">
                  {t("tabs.pending")}
                  {waitingCount > 0 && (
                    <Badge size="count" variant="notification">
                      {waitingCount}
                    </Badge>
                  )}
                </TabsTab>
                <TabsTab value="toCheck" className="grow-0 px-l!">
                  {t("tabs.toCheck")}
                  {/* A counter, round and 18px like the one beside it. */}
                  {toCheckCount > 0 && (
                    <Badge variant="review" size="count">
                      {toCheckCount}
                    </Badge>
                  )}
                </TabsTab>
              </TabsList>
            </Tabs>

            {tabIsEmpty ? (
              // The dashboard's one empty state, with the texts of the pages these
              // tabs lead to (the requests, Boîte de réception). Under it, the
              // clouds of the brand's sky (the Lagon Ciel, still) rise from the
              // bottom in grey: tall enough for the light to show, quiet in
              // colour so the tab stays calm.
              <>
                <div
                  aria-hidden
                  className={cn(
                    "sky sky-ciel-lagon h-32 [mask-image:linear-gradient(0deg,#000_25%,transparent)] contrast-125 grayscale",
                    emptySky,
                  )}
                />
                <DashboardEmptyState
                  icon={CircleCheck}
                  title={tab === "pending" ? t("pendingEmptyTitle") : tToCheck("empty.title")}
                  description={
                    tab === "pending" ? t("emptyDescription") : tToCheck("empty.description")
                  }
                  // The band at the bottom where the grey sky shows under the text.
                  className="relative z-10 [--sky-clearance:calc(var(--space-xxl)*4)] pt-[calc(var(--space-xxl)*1.25)] pb-(--sky-clearance)"
                />
              </>
            ) : (
              // In the menu the list spans the panel's full width and pads
              // its rows inside: the scrollbar, 4px and shown only on hover
              // or scroll, runs in the 8px gutter at the panel's right edge,
              // not over the rows.
              <ScrollArea
                orientation="vertical"
                scrollFade
                className={
                  surface === "menu"
                    ? "-mx-xs h-auto w-[calc(100%+var(--space-m))]"
                    : "min-h-0 flex-1"
                }
                scrollbarClassName={
                  surface === "menu" ? "me-xxs data-[orientation=vertical]:w-1" : undefined
                }
                viewportClassName={cn("pt-m", listClassName)}
              >
                {tab === "all" && creditsAlert && (
                  <parts.Group>
                    <parts.Label>{tNav("aiCredits")}</parts.Label>
                    <parts.Item href="/dashboard/ai-credits" className={ROW_CLASS_NAME}>
                      {/* The AI's face, on its own in the tile's 40px and in its
                        pink: the title says the credits run low, the orb need
                        not grey out to say it again. */}
                      <span className={ROW_LEAD}>
                        <AiMascot state="idle" role="assistant" size={40} />
                      </span>
                      <span className="min-w-0 flex-1 space-y-xxs">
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
                    <parts.Label className="flex items-center gap-m">
                      {t("pendingReservations")}
                      <Badge size="count" variant="notification">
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
                        <ProductPhoto src={reservation.photo} sizes="51px" className={ROW_PHOTO} />
                        {/* Who, and when it came in, on the first line (the
                          marker dot: still unanswered); the number and the
                          pickup below. No gap between the lines: they make
                          the photo's height. */}
                        <span className="flex min-w-0 flex-1 flex-col">
                          {/* Held to line-m: the time's smaller line, set on the
                            name's baseline, hung half a pixel below it. */}
                          <span className="flex h-(--line-m) min-w-0 items-baseline gap-m">
                            <span className={cn(ROW_TITLE, "min-w-0 flex-1")}>
                              {reservation.customerName}
                            </span>
                            <span className="text-muted-foreground flex shrink-0 items-center gap-s text-body-s font-regular">
                              <Badge
                                aria-hidden
                                dot
                                size="count"
                                variant="notification"
                                className="size-1.5 self-center"
                              />
                              {format.relativeTime(new Date(reservation.createdAt), now)}
                            </span>
                          </span>
                          <span className="text-muted-foreground flex min-w-0 items-center gap-s text-body-s font-regular">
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
                                ...clockTimeOptions(locale),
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
                      <span className={ROW_LEAD}>
                        <IconTile size="lg" tone="submitted" className={ROW_ICON_TILE}>
                          <FileText className="size-4.5" />
                        </IconTile>
                      </span>
                      <span className={cn(ROW_TITLE, "min-w-0 flex-1")}>
                        {t("pendingSupplierInvoices", { count: pendingSupplierInvoices })}
                      </span>
                    </parts.Item>
                  </parts.Group>
                )}

                {showToCheck && toCheck && (
                  <parts.Group>
                    <parts.Label className="flex items-center gap-m">
                      {tToCheck("title")}
                      <Badge variant="review" size="count">
                        {toCheck.count}
                      </Badge>
                    </parts.Label>
                    {toCheck.rows.map((row) => (
                      <parts.Item key={row.id} href={row.href} className={ROW_CLASS_NAME}>
                        {/* Tinted as on Boîte de réception: orange to settle, grey
                          when it only informs, "Urgent" when it presses. */}
                        <span className={ROW_LEAD}>
                          <IconTile
                            size="lg"
                            tone={row.severity === "info" ? "neutral" : "pending"}
                            className={ROW_ICON_TILE}
                          >
                            <TriangleAlert className="size-4.5" />
                          </IconTile>
                        </span>
                        <span className="min-w-0 flex-1 space-y-xxs">
                          <span className="flex min-w-0 items-center gap-m">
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
                            <span className="text-muted-foreground line-clamp-2 block text-body-s font-regular break-words">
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

        {/* The way to the full list of what the tab shows, always there as in
            prod, even with nothing waiting. */}
        <parts.Separator />
        {tab === "toCheck" ? (
          <parts.Item
            href={NEEDS_A_LOOK_PAGE}
            className="text-primary cursor-pointer justify-center font-medium"
          >
            {tToCheck("viewAll")}
          </parts.Item>
        ) : (
          <parts.Item
            href="/dashboard/reservations?status=pending"
            className="text-primary cursor-pointer justify-center font-medium"
          >
            {t("viewAllPending")}
          </parts.Item>
        )}
      </>
    );
  };

  /* The bell is the nav's line icon: stone at rest, ink on hover and while
     the panel is open, on the ghost button's stone hover. */
  const triggerClassName =
    "relative text-muted-foreground hover:text-foreground aria-expanded:text-foreground";
  const bellIcon = <NotificationsLineIcon aria-hidden className="size-5.5" />;

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (!open) return;
          // Always opens on everything, never on a tab left from last time
          // that would hide the pending requests.
          setTab("all");
          readAgainNow();
        }}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    className={cn(triggerClassName, "max-md:hidden")}
                    aria-label={t("title")}
                  />
                }
              />
            }
          >
            {bellIcon}
            {badge && (
              /* The dashboard's one marker colour (see dashboard-navigation),
                 with the count as in prod (« 9+ » past nine). The ring cuts it
                 out of the bell's stroke. */
              <Badge
                size="count"
                variant="notification"
                className="ring-background absolute top-1 right-1 ring-2"
              >
                {badge}
              </Badge>
            )}
          </TooltipTrigger>
          <TooltipContent>{t("title")}</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] p-zero">
          {renderList(MENU_PARTS, "menu", "max-h-[26rem] px-m")}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Phones: the bell opens a bottom sheet, within the thumb's reach like
          the rest of the navigation, its count as on desktop. */}
      <Button
        variant="ghost"
        size="icon-lg"
        className={cn(triggerClassName, "md:hidden")}
        aria-label={t("title")}
        aria-haspopup="dialog"
        aria-expanded={sheetOpen}
        onClick={() => {
          setTab("all");
          setSheetOpen(true);
          readAgainNow();
        }}
      >
        {bellIcon}
        {badge && (
          <Badge
            aria-hidden
            size="count"
            variant="notification"
            className="ring-background absolute top-1 right-1 ring-2"
          >
            {badge}
          </Badge>
        )}
      </Button>
      {/* A drawer: swiped down from anywhere once the list is at its top. */}
      <Drawer open={sheetOpen} onOpenChange={setSheetOpen} position="bottom">
        <DrawerPopup
          showHandle={false}
          className="max-h-[85svh] corner-t-xl edge-t-none px-m pt-m pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(3))] md:hidden"
        >
          <span aria-hidden className="bg-border mx-auto mb-xs h-1.5 w-9 shrink-0 corner-full" />
          <DrawerTitle className="px-l pt-s pb-m font-heavy tracking-xs">{t("title")}</DrawerTitle>
          {renderList(
            sheetParts(() => setSheetOpen(false)),
            "sheet",
            "overscroll-contain touch-auto",
          )}
        </DrawerPopup>
      </Drawer>
    </>
  );
};
