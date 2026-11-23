"use client";

import type { ComponentType } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  History,
  ImagePlus,
  MessagesSquare,
  Phone,
  PhoneCall,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { Badge, Button, Tabs, TabsList, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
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
}

/** Column names, shown from `sm` where the rows line up as columns. */
const HEADER_ROW =
  "text-muted-foreground hidden items-center gap-3 pb-2 text-xs font-medium sm:flex";

/**
 * The way from a row to what it paid for: visible, not a hidden link, and
 * stretched over the whole row so a thumb never has to aim at it.
 */
const ROW_LINK =
  "text-primary-ink hover:text-primary focus-visible:ring-ring/50 mt-0.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium outline-none after:absolute after:inset-0 focus-visible:ring-[3px]";

const STATUS_VARIANT: Record<AiCreditsPurchaseRow["status"], "success" | "pending" | "failed"> = {
  completed: "success",
  pending: "pending",
  failed: "failed",
};

/**
 * The wallet's two ledgers side by side: what was spent (with a way back into
 * the conversation that spent it) and what was bought. Paging lives in the URL
 * so a shared or reloaded link lands on the same page of the same tab.
 */
export const AiCreditsHistory = ({
  tab,
  usage,
  usageTotal,
  page,
  pageSize,
  purchases,
}: AiCreditsHistoryProps) => {
  const t = useTranslations("dashboard.aiCredits");
  const tReservation = useTranslations("dashboard.reservations.advisor");
  const format = useFormatter();
  const locale = useLocale();
  const credits = (value: number) => formatCredits(value, locale);
  const formatDate = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short" });
  const router = useRouter();
  const pathname = usePathname();

  const totalPages = Math.max(1, Math.ceil(usageTotal / pageSize));

  const hrefFor = (nextTab: AiCreditsHistoryTab, nextPage: number) =>
    `${pathname}?tab=${nextTab}${nextPage > 1 ? `&page=${nextPage}` : ""}`;

  const handleTabChange = (value: unknown) => {
    if (value === "usage" || value === "purchases") {
      router.replace(hrefFor(value, 1), { scroll: false });
    }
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
    <DashboardSectionCard
      title={t("page.historyTitle")}
      description={t("page.historyDescription")}
      icon={History}
      accent="neutral"
      contentClassName="space-y-4"
    >
      <>
        <Tabs value={tab} onValueChange={handleTabChange}>
          <TabsList className="w-full sm:w-auto">
            <TabsTab value="usage" className="flex-1 sm:flex-none">
              {t("page.tabUsage")}
            </TabsTab>
            <TabsTab value="purchases" className="flex-1 sm:flex-none">
              {t("page.tabPurchases")}
            </TabsTab>
          </TabsList>
        </Tabs>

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
                  its own column from `sm`, under the label on a phone. */}
              <ul className="divide-border/70 divide-y">
                <li aria-hidden className={cn(HEADER_ROW, "pt-0")}>
                  <span className="w-36 shrink-0">{t("page.columnDate")}</span>
                  <span className="flex-1">{t("page.columnDetail")}</span>
                  <span className="text-right">{t("page.columnCredits")}</span>
                </li>
                {usage.map((row) => {
                  const { icon: Icon, label, detail } = describeUsage(row);
                  const date = formatDate(row.createdAt);
                  return (
                    <li key={row.id} className="relative flex items-center gap-3 py-3">
                      <span className="text-muted-foreground hidden w-36 shrink-0 text-sm sm:block">
                        {date}
                      </span>
                      {row.kind === "image_enhancement" && row.imageUrl ? (
                        <AiCreditsUsageThumbnail src={row.imageUrl} label={label} />
                      ) : (
                        <span className="bg-muted/60 flex size-10 shrink-0 items-center justify-center rounded-lg">
                          <Icon className="text-muted-foreground size-4" aria-hidden />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{label}</p>
                        <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-xs">
                          <span className="sm:hidden">{date}</span>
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
                      <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                        −{credits(row.credits)}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {usageTotal > pageSize && (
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
                      render={page > 1 ? <Link href={hrefFor("usage", page - 1)} /> : undefined}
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
                        page < totalPages ? <Link href={hrefFor("usage", page + 1)} /> : undefined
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
          <ul className="divide-border/70 divide-y">
            <li aria-hidden className={cn(HEADER_ROW, "pt-0")}>
              <span className="w-36 shrink-0">{t("page.columnDate")}</span>
              <span className="flex-1">{t("page.columnDetail")}</span>
              <span className="w-20 text-right">{t("page.columnCredits")}</span>
              <span className="w-24 text-right">{t("page.columnAmount")}</span>
              <span className="w-24 text-right">{t("page.columnStatus")}</span>
            </li>
            {purchases.map((row) => {
              const date = formatDate(row.createdAt);
              const amount =
                row.amountCents > 0
                  ? format.number(row.amountCents / 100, {
                      style: "currency",
                      currency: row.currency.toUpperCase(),
                    })
                  : null;
              return (
                <li key={row.id} className="flex items-center gap-3 py-3">
                  <span className="text-muted-foreground hidden w-36 shrink-0 text-sm sm:block">
                    {date}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{t(`history.type.${row.type}`)}</p>
                    <p className="text-muted-foreground text-xs sm:hidden">
                      {[date, amount].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-right text-sm font-semibold tabular-nums sm:w-20">
                    +{credits(row.credits)}
                  </span>
                  <span className="text-muted-foreground hidden w-24 shrink-0 text-right text-sm tabular-nums sm:block">
                    {amount ?? "—"}
                  </span>
                  <span className="flex shrink-0 justify-end sm:w-24">
                    <Badge variant={STATUS_VARIANT[row.status]}>
                      {t(`page.status.${row.status}`)}
                    </Badge>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </>
    </DashboardSectionCard>
  );
};
