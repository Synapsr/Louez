"use client";

import { useOptimistic, useTransition, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { ArrowRight, ArrowUpRight, ChevronRight } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import {
  Badge,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@louez/ui";
import { cn } from "@louez/utils";

import { AI_FOCUS, AI_LINK } from "@/components/dashboard/ai-credits/ai-tone";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { formatCredits, secondsToMinutes } from "@/components/dashboard/ai-credits/util.ai-credits";
import { Pagination } from "@/components/ui/pagination";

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
  /** The ledger open in its drawer (`?history=`), none when closed. */
  open: AiCreditsHistoryTab | null;
  usage: AiCreditsUsageRow[];
  usageTotal: number;
  page: number;
  pageSize: number;
  purchases: AiCreditsPurchaseRow[];
  /** Credits spent since the 1st: the "used" row's one line. */
  spentThisMonth: number;
  /** This month's summary, at the head of the "used" drawer (hidden for a newcomer). */
  recap?: ReactNode;
}

/**
 * The ledgers are grids whose rows share their columns (subgrid): the date
 * column is as narrow as its longest date, like a table's `w-px` column.
 */
const ROW = "col-span-full grid grid-cols-subgrid items-center";

/** Column names, shown from `sm` where the rows line up as columns. */
const HEADER_ROW = cn(ROW, "text-muted-foreground hidden pb-m text-body-s font-medium sm:grid");

/**
 * The way from a row to what it paid for: visible, not a hidden link, and
 * stretched over the whole row so a thumb never has to aim at it.
 */
const ROW_LINK = cn(
  "inline-flex items-center gap-xs",
  "mt-xxs corner-s",
  "text-body-s font-medium",
  "outline-none",
  "after:absolute after:inset-0 focus-visible:ring-[3px]",
  AI_LINK,
  AI_FOCUS,
);

const STATUS_VARIANT: Record<AiCreditsPurchaseRow["status"], "success" | "pending" | "failed"> = {
  completed: "success",
  pending: "pending",
  failed: "failed",
};

/**
 * The wallet's history, kept out of the way: what people look up now and
 * then, not every visit. On the page, two lines — the credits used (this
 * month's spend) and the credits added (the last one) — each opening its
 * ledger in a side drawer. The open drawer and its page live in the URL
 * (`?history=usage&page=2`), so a shared or reloaded link lands on it.
 */
export const AiCreditsHistory = ({
  open,
  usage,
  usageTotal,
  page,
  pageSize,
  purchases,
  spentThisMonth,
  recap,
}: AiCreditsHistoryProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tReservation = useTranslations("dashboard.reservations.advisor");
  const format = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const credits = (value: number) => formatCredits(value, locale);
  const formatDay = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });
  const formatTime = (value: string) => format.dateTime(new Date(value), { timeStyle: "short" });

  // The drawer and its page are read on the server: inside a transition the
  // drawer opens (or closes) at once, the old rows dimmed until the new ones land.
  const [isNavigating, startNavigation] = useTransition();
  const [shown, setShown] = useOptimistic(open);

  const openLedger = (ledger: AiCreditsHistoryTab | null) =>
    startNavigation(() => {
      setShown(ledger);
      router.replace(ledger ? `${pathname}?history=${ledger}` : pathname, { scroll: false });
    });

  /** The paging stays real links (new tab, copy link); a plain click goes through the transition. */
  const handlePageClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    startNavigation(() => router.push(href, { scroll: false }));
  };

  /** Day over time from `sm`, in its own column. */
  const dateCell = (value: string) => (
    <span className="hidden whitespace-nowrap sm:block">
      <span className="block text-body-m">{formatDay(value)}</span>
      <span className="text-muted-foreground block text-body-s tabular-nums">
        {formatTime(value)}
      </span>
    </span>
  );

  /** On a phone, under the label: the day, then the time, quieter. */
  const inlineDate = (value: string) => (
    <span className="whitespace-nowrap sm:hidden">
      {formatDay(value)}
      <span className="text-muted-foreground"> · {formatTime(value)}</span>
    </span>
  );

  const describeUsage = (row: AiCreditsUsageRow): { label: string; detail?: string } => {
    if (row.kind === "number_rental") return { label: t("page.usageNumberRental") };
    if (row.kind === "image_enhancement") return { label: t("page.usageImageEnhancement") };
    if (row.audioSeconds > 0) {
      return {
        label: t("page.usageVoiceCall"),
        detail: t("page.usageCallDuration", { minutes: secondsToMinutes(row.audioSeconds) }),
      };
    }
    return { label: t("page.usageConversation") };
  };

  const totalPages = Math.max(1, Math.ceil(usageTotal / pageSize));
  // The last credits actually bought (a top-up, by hand or automatic, that went
  // through): not a pending or failed attempt, nor a grant or an adjustment.
  const lastPurchase = purchases.find(
    (row) => row.status === "completed" && (row.type === "topup" || row.type === "auto_topup"),
  );

  /** One line of the history on the page: its name, one fact, the way in. */
  const entry = (ledger: AiCreditsHistoryTab, label: string, hint: string) => (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => openLedger(ledger)}
        className="hover:bg-accent/50 focus-visible:ring-ring/50 flex w-full items-center gap-l px-xl py-l text-start outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-body-m font-medium">{label}</span>
          <span className="text-muted-foreground block text-body-s">{hint}</span>
        </span>
        <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
      </button>
    </li>
  );

  const usageLedger =
    usage.length === 0 ? (
      <HomeEmptyState
        illustration="list"
        title={t("page.usageEmpty")}
        description={t("page.usageEmptyDescription")}
      />
    ) : (
      <>
        {/* A statement, not a table: rows split by hairlines, the date in its
            own narrow column from `sm` (day over time), under the label on a
            phone. */}
        <ul className="divide-border/70 grid grid-cols-[minmax(0,1fr)_auto] gap-x-l divide-y sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-xl">
          <li aria-hidden className={HEADER_ROW}>
            <span>{t("page.columnDate")}</span>
            <span>{t("page.columnDetail")}</span>
            <span className="text-right">{t("page.columnCredits")}</span>
          </li>
          {usage.map((row) => {
            const { label, detail } = describeUsage(row);
            return (
              <li key={row.id} className={cn(ROW, "relative py-l")}>
                {dateCell(row.createdAt)}
                <div className="flex min-w-0 items-center gap-l">
                  {/* An image shows itself; other rows are their label. */}
                  {row.kind === "image_enhancement" && row.imageUrl && (
                    <AiCreditsUsageThumbnail src={row.imageUrl} label={label} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-m font-medium">{label}</p>
                    <p className="text-muted-foreground flex flex-wrap items-center gap-x-s text-body-s">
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
                      <a href={row.imageUrl} target="_blank" rel="noreferrer" className={ROW_LINK}>
                        {t("page.viewImage")}
                        <ArrowUpRight className="size-3" aria-hidden />
                      </a>
                    ) : null}
                  </div>
                </div>
                <span className="text-right text-body-m font-heavy tabular-nums">
                  −{credits(row.credits)}
                </span>
              </li>
            );
          })}
        </ul>

        {usageTotal > pageSize && (
          <Pagination
            page={page}
            totalPages={totalPages}
            pageHref={{ pathname, searchParams: { history: "usage" } }}
            onLinkClick={handlePageClick}
            className="px-zero"
          />
        )}
      </>
    );

  const purchasesLedger =
    purchases.length === 0 ? (
      <HomeEmptyState
        illustration="list"
        title={t("page.purchasesEmpty")}
        description={t("page.purchasesEmptyDescription")}
      />
    ) : (
      <ul className="divide-border/70 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-l divide-y sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-xl">
        <li aria-hidden className={HEADER_ROW}>
          <span>{t("page.columnDate")}</span>
          <span>{t("page.columnDetail")}</span>
          <span className="text-right">{t("page.columnCredits")}</span>
          <span className="text-right">{t("page.columnStatus")}</span>
        </li>
        {purchases.map((row) => {
          const amount =
            row.amountCents > 0
              ? format.number(row.amountCents / 100, {
                  style: "currency",
                  currency: row.currency.toUpperCase(),
                })
              : null;
          return (
            <li key={row.id} className={cn(ROW, "py-l")}>
              {dateCell(row.createdAt)}
              <div className="min-w-0">
                <p className="truncate text-body-m font-medium">{t(`history.type.${row.type}`)}</p>
                <p className="text-muted-foreground text-body-s">
                  {inlineDate(row.createdAt)}
                  {amount && (
                    <span className="tabular-nums">
                      <span className="sm:hidden"> · </span>
                      {amount}
                    </span>
                  )}
                </p>
              </div>
              <span className="text-right text-body-m font-heavy tabular-nums">
                {/* An adjustment can take credits back: its sign is its own. */}
                {row.credits < 0 ? `−${credits(-row.credits)}` : `+${credits(row.credits)}`}
              </span>
              <span className="flex justify-end">
                <Badge variant={STATUS_VARIANT[row.status]}>{t(`page.status.${row.status}`)}</Badge>
              </span>
            </li>
          );
        })}
      </ul>
    );

  return (
    <section aria-labelledby="ai-credits-history-title" className="min-w-0 space-y-l">
      <div className="space-y-xs">
        <h2 id="ai-credits-history-title" className="text-body-l font-medium">
          {t("page.historyTitle")}
        </h2>
        <p className="text-muted-foreground text-body-m">{t("page.historyDescription")}</p>
      </div>

      <ul className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
        {entry(
          "usage",
          t("page.tabUsage"),
          spentThisMonth > 0
            ? t("page.usageEntryHint", { credits: credits(spentThisMonth) })
            : t("page.recapQuiet"),
        )}
        {entry(
          "purchases",
          t("page.tabPurchases"),
          lastPurchase
            ? t("page.purchasesEntryHint", { date: formatDay(lastPurchase.createdAt) })
            : t("page.purchasesEmpty"),
        )}
      </ul>

      <Sheet
        open={shown !== null}
        onOpenChange={(next) => {
          if (!next) openLedger(null);
        }}
      >
        <SheetContent side="right" variant="inset" className="sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>
              {shown === "purchases" ? t("page.tabPurchases") : t("page.tabUsage")}
            </SheetTitle>
            <SheetDescription>
              {shown === "purchases"
                ? t("page.purchasesDrawerDescription")
                : t("page.recapDescription")}
            </SheetDescription>
          </SheetHeader>
          <SheetPanel
            aria-busy={isNavigating}
            className={cn(
              "space-y-xl transition-opacity",
              isNavigating && "pointer-events-none opacity-60",
            )}
          >
            {shown === "purchases" ? (
              purchasesLedger
            ) : (
              <>
                {recap}
                {usageLedger}
              </>
            )}
          </SheetPanel>
        </SheetContent>
      </Sheet>
    </section>
  );
};
