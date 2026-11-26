"use client";

import {
  useId,
  useOptimistic,
  useState,
  useTransition,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  History,
  ImagePlus,
  MessagesSquare,
  Phone,
  PhoneCall,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardPanel,
  CardTitle,
  Tabs,
  TabsList,
  TabsTab,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { AI_FOCUS, AI_LINK } from "@/components/dashboard/ai-credits/ai-tone";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { formatCredits, secondsToMinutes } from "@/components/dashboard/ai-credits/util.ai-credits";

import { AiCreditsUsageThumbnail } from "./ai-credits-usage-thumbnail";

export type AiCreditsUsageRow = {
  id: string;
  kind: "usage" | "number_rental" | "image_enhancement";
  conversationId: string | null;
  imageUrl: string | null;
  credits: number;
  audioSeconds: number;
  createdAt: string;
};

export type AiCreditsPurchaseRow = {
  id: string;
  type: "grant" | "topup" | "auto_topup" | "adjustment";
  credits: number;
  amountCents: number;
  currency: string;
  status: "pending" | "completed" | "failed";
  createdAt: string;
};

export type AiCreditsHistoryTab = "usage" | "purchases";

interface AiCreditsHistoryProps {
  tab: AiCreditsHistoryTab;
  usage: AiCreditsUsageRow[];
  usageTotal: number;
  page: number;
  pageSize: number;
  purchases: AiCreditsPurchaseRow[];
  /** This month's summary, at the head of the card (hidden for a newcomer). */
  recap?: ReactNode;
}

/** Rows a tab shows before "Show more" unrolls the rest of its page. */
const PREVIEW_ROWS = 5;

/**
 * The ledgers are grids whose rows share their columns (subgrid): the date
 * column is as narrow as its longest date, like a table's `w-px` column.
 */
const ROW = "col-span-full grid grid-cols-subgrid items-center";

/** Column names, shown from `sm` where the rows line up as columns. */
const HEADER_ROW = cn(ROW, "text-muted-foreground hidden pb-2 text-xs font-medium sm:grid");

/**
 * The way from a row to what it paid for: visible, not a hidden link, and
 * stretched over the whole row so a thumb never has to aim at it.
 */
const ROW_LINK = cn(
  "mt-0.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium outline-none after:absolute after:inset-0 focus-visible:ring-[3px]",
  AI_LINK,
  AI_FOCUS,
);

const STATUS_VARIANT: Record<AiCreditsPurchaseRow["status"], "success" | "pending" | "failed"> = {
  completed: "success",
  pending: "pending",
  failed: "failed",
};

/**
 * The wallet's two ledgers side by side: what was spent (with a way back into
 * the conversation that spent it) and what was bought. Each tab opens on its
 * last few rows; "Show more" unrolls the rest of the page, and only then does
 * the paging show. Paging lives in the URL so a shared or reloaded link lands
 * on the same page of the same tab (unrolled from page 2 on).
 */
export const AiCreditsHistory = ({
  tab,
  usage,
  usageTotal,
  page,
  pageSize,
  purchases,
  recap,
}: AiCreditsHistoryProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tReservation = useTranslations("dashboard.reservations.advisor");
  const format = useFormatter();
  const locale = useLocale();
  const credits = (value: number) => formatCredits(value, locale);
  const formatDay = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });
  const formatTime = (value: string) => format.dateTime(new Date(value), { timeStyle: "short" });

  /** Day over time from `sm`, in its own column. */
  const dateCell = (value: string) => (
    <span className="hidden whitespace-nowrap sm:block">
      <span className="block text-sm">{formatDay(value)}</span>
      <span className="text-muted-foreground block text-xs tabular-nums">{formatTime(value)}</span>
    </span>
  );

  /** On a phone, under the label: the day, then the time, quieter. */
  const inlineDate = (value: string) => (
    <span className="whitespace-nowrap sm:hidden">
      {formatDay(value)}
      <span className="text-muted-foreground"> · {formatTime(value)}</span>
    </span>
  );
  const router = useRouter();
  const pathname = usePathname();

  const totalPages = Math.max(1, Math.ceil(usageTotal / pageSize));

  // The tab whose list was unrolled; any page past the first comes unrolled.
  const [expandedTab, setExpandedTab] = useState<AiCreditsHistoryTab | null>(null);
  const expanded = page > 1 || expandedTab === tab;
  const listId = useId();
  const firstMoreId = `${listId}-more`;
  const preview = <Row,>(rows: Row[]) => (expanded ? rows : rows.slice(0, PREVIEW_ROWS));

  const handleShowMore = () => {
    setExpandedTab(tab);
    // The button goes away: the reader lands on the first row it revealed.
    requestAnimationFrame(() => document.getElementById(firstMoreId)?.focus());
  };

  const showMore = (rows: unknown[]) =>
    !expanded &&
    rows.length > PREVIEW_ROWS && (
      <Button
        type="button"
        variant="outline"
        className="w-full max-sm:h-11"
        aria-expanded={false}
        aria-controls={listId}
        onClick={handleShowMore}
      >
        {t("page.showMore")}
        <ChevronDown aria-hidden />
      </Button>
    );

  /** On the first revealed row: where focus goes once the list unrolls. */
  const revealedRowProps = (index: number) =>
    index === PREVIEW_ROWS ? { id: firstMoreId, tabIndex: -1 } : {};

  const hrefFor = (nextTab: AiCreditsHistoryTab, nextPage: number) =>
    `${pathname}?tab=${nextTab}${nextPage > 1 ? `&page=${nextPage}` : ""}`;

  // Tab and page are read on the server: the whole page renders again. Inside
  // a transition the old list stays, dimmed, and the tab shows as chosen at
  // once instead of the click seeming to do nothing.
  const [isNavigating, startNavigation] = useTransition();
  const [shownTab, setShownTab] = useOptimistic(tab);

  const handleTabChange = (value: unknown) => {
    if (value === "usage" || value === "purchases") {
      startNavigation(() => {
        setShownTab(value);
        router.replace(hrefFor(value, 1), { scroll: false });
      });
    }
  };

  /** The paging stays real links (new tab, copy link); a plain click goes through the transition. */
  const handlePageClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    startNavigation(() => router.push(href));
  };

  const describeUsage = (
    row: AiCreditsUsageRow,
  ): { icon: ComponentType<{ className?: string }>; label: string; detail?: string } => {
    if (row.kind === "number_rental") {
      return { icon: Phone, label: t("page.usageNumberRental") };
    }
    if (row.kind === "image_enhancement") {
      return { icon: ImagePlus, label: t("page.usageImageEnhancement") };
    }
    if (row.audioSeconds > 0) {
      return {
        icon: PhoneCall,
        label: t("page.usageVoiceCall"),
        detail: t("page.usageCallDuration", { minutes: secondsToMinutes(row.audioSeconds) }),
      };
    }
    return { icon: MessagesSquare, label: t("page.usageConversation") };
  };

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle render={<h2 />}>{t("page.historyTitle")}</CardTitle>
        <CardDescription>{t("page.historyDescription")}</CardDescription>
      </CardHeader>
      <CardPanel className="space-y-4">
        {recap}

        {/* Underlined, like the app's other ledgers: the line runs the card's
            width, the tabs sit at its start. */}
        <Tabs value={shownTab} onValueChange={handleTabChange} className={cn(recap && "pt-4")}>
          <TabsList
            variant="underline"
            className="border-border/70 w-full justify-start gap-x-5 border-b"
          >
            <TabsTab value="usage" className="grow-0 px-0">
              {t("page.tabUsage")}
            </TabsTab>
            <TabsTab value="purchases" className="grow-0 px-0">
              {t("page.tabPurchases")}
            </TabsTab>
          </TabsList>
        </Tabs>

        <div
          aria-busy={isNavigating}
          className={cn(
            "space-y-4 transition-opacity",
            isNavigating && "pointer-events-none opacity-60",
          )}
        >
          {tab === "usage" ? (
            usage.length === 0 ? (
              <DashboardEmptyState
                icon={MessagesSquare}
                title={t("page.usageEmpty")}
                description={t("page.usageEmptyDescription")}
              />
            ) : (
              <>
                {/* A statement, not a table: rows split by hairlines, the date in
                    its own narrow column from `sm` (day over time), under the
                    label on a phone. */}
                <ul
                  id={listId}
                  className="divide-border/70 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 divide-y sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-5"
                >
                  <li aria-hidden className={cn(HEADER_ROW, "pt-0")}>
                    <span>{t("page.columnDate")}</span>
                    <span>{t("page.columnDetail")}</span>
                    <span className="text-right">{t("page.columnCredits")}</span>
                  </li>
                  {preview(usage).map((row, index) => {
                    const { icon: Icon, label, detail } = describeUsage(row);
                    return (
                      <li
                        key={row.id}
                        {...revealedRowProps(index)}
                        className={cn(ROW, "relative py-3 outline-none")}
                      >
                        {dateCell(row.createdAt)}
                        <div className="flex min-w-0 items-center gap-3">
                          {row.kind === "image_enhancement" && row.imageUrl ? (
                            <AiCreditsUsageThumbnail src={row.imageUrl} label={label} />
                          ) : (
                            <DashboardIconTile icon={Icon} accent="neutral" className="size-10" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{label}</p>
                            <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-xs">
                              {inlineDate(row.createdAt)}
                              {detail && (
                                <>
                                  <span aria-hidden className="sm:hidden">
                                    ·
                                  </span>
                                  <span className="tabular-nums">{detail}</span>
                                </>
                              )}
                            </p>
                            {row.conversationId ? (
                              <Link
                                href={`/dashboard/ai-assistant/conversations?conversation=${row.conversationId}`}
                                className={ROW_LINK}
                              >
                                {tReservation("viewConversation")}
                                <ArrowRight className="size-3" aria-hidden />
                              </Link>
                            ) : row.kind === "image_enhancement" && row.imageUrl ? (
                              <a
                                href={row.imageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className={ROW_LINK}
                              >
                                {t("page.viewImage")}
                                <ArrowUpRight className="size-3" aria-hidden />
                              </a>
                            ) : null}
                          </div>
                        </div>
                        <span className="text-right text-sm font-semibold tabular-nums">
                          −{credits(row.credits)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                {showMore(usage)}

                {expanded && usageTotal > pageSize && (
                  <div className="flex items-center justify-between">
                    <p className="text-muted-foreground text-sm">
                      {t("page.pagination", { page, totalPages })}
                    </p>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11 sm:size-8"
                        aria-label={t("page.previousPage")}
                        disabled={page <= 1}
                        render={
                          page > 1 ? (
                            <Link
                              href={hrefFor("usage", page - 1)}
                              onClick={(event) =>
                                handlePageClick(event, hrefFor("usage", page - 1))
                              }
                            />
                          ) : undefined
                        }
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11 sm:size-8"
                        aria-label={t("page.nextPage")}
                        disabled={page >= totalPages}
                        render={
                          page < totalPages ? (
                            <Link
                              href={hrefFor("usage", page + 1)}
                              onClick={(event) =>
                                handlePageClick(event, hrefFor("usage", page + 1))
                              }
                            />
                          ) : undefined
                        }
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )
          ) : purchases.length === 0 ? (
            <DashboardEmptyState
              icon={History}
              title={t("page.purchasesEmpty")}
              description={t("page.purchasesEmptyDescription")}
            />
          ) : (
            <>
              <ul
                id={listId}
                className="divide-border/70 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3 divide-y sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto] sm:gap-x-5"
              >
                <li aria-hidden className={cn(HEADER_ROW, "pt-0")}>
                  <span>{t("page.columnDate")}</span>
                  <span>{t("page.columnDetail")}</span>
                  <span className="text-right">{t("page.columnCredits")}</span>
                  <span className="text-right">{t("page.columnAmount")}</span>
                  <span className="text-right">{t("page.columnStatus")}</span>
                </li>
                {preview(purchases).map((row, index) => {
                  const amount =
                    row.amountCents > 0
                      ? format.number(row.amountCents / 100, {
                          style: "currency",
                          currency: row.currency.toUpperCase(),
                        })
                      : null;
                  return (
                    <li
                      key={row.id}
                      {...revealedRowProps(index)}
                      className={cn(ROW, "py-3 outline-none")}
                    >
                      {dateCell(row.createdAt)}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {t(`history.type.${row.type}`)}
                        </p>
                        <p className="text-muted-foreground text-xs sm:hidden">
                          {inlineDate(row.createdAt)}
                          {amount && <span className="tabular-nums"> · {amount}</span>}
                        </p>
                      </div>
                      <span className="text-right text-sm font-semibold tabular-nums">
                        {/* An adjustment can take credits back: its sign is its own. */}
                        {row.credits < 0 ? `−${credits(-row.credits)}` : `+${credits(row.credits)}`}
                      </span>
                      <span className="text-muted-foreground hidden text-right text-sm tabular-nums sm:block">
                        {amount ?? "—"}
                      </span>
                      <span className="flex justify-end">
                        <Badge variant={STATUS_VARIANT[row.status]}>
                          {t(`page.status.${row.status}`)}
                        </Badge>
                      </span>
                    </li>
                  );
                })}
              </ul>
              {showMore(purchases)}
            </>
          )}
        </div>
      </CardPanel>
    </Card>
  );
};
