"use client";

import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { addMonths, format, startOfMonth } from "date-fns";
import { CalendarDays, Check, ChevronDown, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetPanel,
  SheetTitle,
} from "@louez/ui";
import { Chip } from "@louez/ui/components/chip";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { LIST_TABLE_FRAME, ListToolbar } from "@/components/dashboard/shared/list-toolbar";
import { SearchInput } from "@/components/ui/search-input";
import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import type { SmsQuotaStatus } from "@/lib/plan-limits";
import { formatStoreDate } from "@/lib/utils/store-date";

import type { SmsLog, SmsMonthStats, TopupTransaction } from "./queries";
import { TopupHistorySheet } from "./topup-history";
import { TopupModal } from "./topup-modal";
import { useCreditPurchasesAllowed } from "@/hooks/use-credit-purchases-allowed";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";
import { PlanManagedOutsideNotice } from "@/components/native/plan-managed-outside-notice";

interface SmsContentProps {
  quotaStatus: SmsQuotaStatus;
  smsLogs: SmsLog[];
  monthStats: SmsMonthStats;
  selectedYear: number;
  selectedMonth: number;
  isCurrentMonth: boolean;
  availableMonths: { year: number; month: number }[];
  topupHistory: TopupTransaction[];
  topupSuccess?: boolean;
  topupCancelled?: boolean;
}

const TEMPLATE_TYPE_LABELS: Record<string, string> = {
  instant_access: "instantAccess",
  reservation_confirmation: "reservationConfirmation",
  reminder_pickup: "reminderPickup",
  reminder_return: "reminderReturn",
  request_received: "requestReceived",
  request_accepted: "requestAccepted",
  custom: "custom",
  thank_you_review: "thankYouReview",
};

const typeKey = (templateType: string) => TEMPLATE_TYPE_LABELS[templateType] ?? "custom";

/** What the list shows: every SMS, or the failed ones only. */
type LogFilter = "all" | "failed";

/**
 * The SMS page, flat: what the store can still send this month (one gauge in
 * two parts, the plan's SMS and the bought credits), then the month's SMS,
 * searchable, each opening in a drawer. The top-ups, looked up now and then,
 * open in their own drawer from the gauge's legend.
 */
export function SmsContent({
  quotaStatus,
  smsLogs,
  monthStats,
  selectedYear,
  selectedMonth,
  isCurrentMonth,
  availableMonths,
  topupHistory,
  topupSuccess,
  topupCancelled,
}: SmsContentProps) {
  const t = useTranslations("dashboard.sms");
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();
  const router = useRouter();
  const timezone = useStoreTimezone();
  const dateLocale = resolveFormatLocale(locale).dateFns;

  const [selectedSms, setSelectedSms] = useState<SmsLog | null>(null);
  const [showTopups, setShowTopups] = useState(false);
  const [showTopupModal, setShowTopupModal] = useState(false);
  // No SMS pack nor plan to buy inside the Louez app (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
  // Nor for a member who does not manage the settings.
  const canBuy = useCreditPurchasesAllowed();
  const canTopup = canBuy && quotaStatus.canTopup;
  const tLimits = useTranslations("upgradeModal");
  const [showSuccessAlert, setShowSuccessAlert] = useState(topupSuccess);
  const [showCancelledAlert, setShowCancelledAlert] = useState(topupCancelled);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LogFilter>("all");
  const [type, setType] = useState<string | null>(null);
  // A month change waits on the server: the chosen month shows at once in the
  // selector while the figures below dim until its page arrives.
  const [isMonthPending, startMonthTransition] = useTransition();
  const [shownMonth, setShownMonth] = useOptimistic({ year: selectedYear, month: selectedMonth });

  // Clear URL params after showing alerts
  useEffect(() => {
    if (topupSuccess || topupCancelled) {
      const timer = setTimeout(() => {
        router.replace("/dashboard/sms");
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [topupSuccess, topupCancelled, router]);

  // Auto-hide alerts after 5 seconds
  useEffect(() => {
    if (showSuccessAlert) {
      const timer = setTimeout(() => setShowSuccessAlert(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [showSuccessAlert]);

  useEffect(() => {
    if (showCancelledAlert) {
      const timer = setTimeout(() => setShowCancelledAlert(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [showCancelledAlert]);

  // The live quota (current month only): plan SMS count against the plan, prepaid ones
  // only in the balance (lib/plan-limits.ts).
  const planLimit = quotaStatus.planLimit;
  const planUsed = planLimit === null ? 0 : Math.min(quotaStatus.planUsed, planLimit);
  const planLeft = planLimit === null ? 0 : planLimit - planUsed;
  // What the store can still spend: credits SMS already sent still owe are not (lib/plan-limits.ts).
  const prepaidBalance = quotaStatus.prepaidBalance;
  const showsQuota = isCurrentMonth && planLimit !== null;

  const isAtLimit = isCurrentMonth && !quotaStatus.allowed;
  // Boolean: a plan of 0 SMS otherwise renders a stray "0" under the quota.
  const isNearLimit =
    showsQuota &&
    !isAtLimit &&
    Boolean(planLimit) &&
    planUsed / (planLimit ?? 1) >= 0.8 &&
    prepaidBalance === 0;

  const formatMonthYear = (year: number, month: number) =>
    format(new Date(year, month, 1), "MMMM yyyy", { locale: dateLocale });
  const monthName = format(new Date(selectedYear, selectedMonth, 1), "MMMM", {
    locale: dateLocale,
  });
  // The plan's SMS come back on the 1st of next month.
  const renewsOn = format(startOfMonth(addMonths(new Date(), 1)), "d MMMM", {
    locale: dateLocale,
  });

  const handleMonthChange = (year: number, month: number) => {
    const now = new Date();
    setSearch("");
    setFilter("all");
    setType(null);
    startMonthTransition(() => {
      setShownMonth({ year, month });
      if (year === now.getFullYear() && month === now.getMonth()) {
        router.push("/dashboard/sms");
      } else {
        router.push(`/dashboard/sms?year=${year}&month=${month}`);
      }
    });
  };

  const typeLabel = (templateType: string) => t(`types.${typeKey(templateType)}`);
  const sentDay = (log: SmsLog) =>
    formatStoreDate(new Date(log.sentAt), timezone, "SHORTEST_DATE", formatLocale);
  const sentTime = (log: SmsLog) =>
    formatStoreDate(new Date(log.sentAt), timezone, "TIME_ONLY", formatLocale);

  // The types this month's SMS are of, for the type filter.
  const typesInMonth = useMemo(
    () => [...new Set(smsLogs.map((log) => typeKey(log.templateType)))],
    [smsLogs],
  );

  const shownLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    const digits = query.replace(/\D/g, "");
    return smsLogs.filter((log) => {
      if (filter === "failed" && log.status === "sent") return false;
      if (type && typeKey(log.templateType) !== type) return false;
      if (!query) return true;
      return (
        log.customerName?.toLowerCase().includes(query) ||
        log.message.toLowerCase().includes(query) ||
        (digits.length > 0 && log.to.replace(/\D/g, "").includes(digits))
      );
    });
  }, [smsLogs, search, filter, type]);

  // The gauge's parts, in SMS: the plan's used and left, then the bought credits.
  const gauge = [
    { key: "used", value: planUsed, className: isAtLimit ? "bg-destructive" : "bg-foreground/15" },
    { key: "plan", value: planLeft, className: isNearLimit ? "bg-warning" : "bg-foreground" },
    { key: "prepaid", value: prepaidBalance, className: "bg-brand-outremer" },
  ].filter((part) => part.value > 0);

  return (
    <div className="space-y-xxl">
      {showSuccessAlert && (
        <Alert variant="success">
          <AlertTitle>{t("topup.success")}</AlertTitle>
        </Alert>
      )}
      {showCancelledAlert && (
        <Alert variant="error">
          <AlertTitle>{t("topup.cancelled")}</AlertTitle>
        </Alert>
      )}

      {/* The selector and « Recharger » go under the title when they do not fit
          side by side (a phone). */}
      <PageHeader>
        {/* Wide enough for its title: on a phone the two actions drop under it. */}
        <PageHeaderContent className="min-w-[15rem]">
          <PageHeaderTitle>{t("title")}</PageHeaderTitle>
          <PageHeaderDescription>{t("description")}</PageHeaderDescription>
        </PageHeaderContent>
        <PageHeaderActions>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" className="justify-between" />}>
              <CalendarDays aria-hidden className="size-4" />
              <span className="capitalize">
                {formatMonthYear(shownMonth.year, shownMonth.month)}
              </span>
              <ChevronDown aria-hidden className="size-4 opacity-50" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[180px]">
              {availableMonths.map(({ year, month }) => {
                const isSelected = year === shownMonth.year && month === shownMonth.month;
                return (
                  <DropdownMenuItem
                    key={`${year}-${month}`}
                    onClick={() => handleMonthChange(year, month)}
                    className={cn("capitalize", isSelected && "font-medium")}
                  >
                    {formatMonthYear(year, month)}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          {isCurrentMonth && canTopup && (
            <Button onClick={() => setShowTopupModal(true)}>
              <Plus aria-hidden className="size-4" />
              {t("quota.topup")}
            </Button>
          )}
        </PageHeaderActions>
      </PageHeader>

      {/* The month's figures, dimmed while another month loads. */}
      <div
        aria-busy={isMonthPending}
        className={cn(
          "space-y-xxl transition-opacity duration-200",
          isMonthPending && "pointer-events-none opacity-60",
        )}
      >
        <section aria-label={t("summary.label")} className="space-y-m">
          <div className="flex flex-wrap items-end gap-x-m gap-y-xs">
            <p className="text-display-s font-heavy leading-none tabular-nums">
              {showsQuota ? quotaStatus.remaining : monthStats.sent}
            </p>
            <p className="text-muted-foreground text-body-m">
              {showsQuota ? t("summary.available") : t("summary.sentIn", { month: monthName })}
            </p>
            <p className="text-muted-foreground ms-auto text-body-s">
              {showsQuota && t("summary.sent", { count: monthStats.sent })}
              {monthStats.failed > 0 && (
                <span className="text-destructive-ink">
                  {showsQuota && " · "}
                  {t("quota.failed", { count: monthStats.failed })}
                </span>
              )}
            </p>
          </div>

          {showsQuota && (
            <>
              {/* One gauge in parts, each as wide as its SMS. */}
              <div
                role="img"
                aria-label={t(purchasesAllowed ? "summary.gaugeLabel" : "summary.gaugeLabelInApp", {
                  left: planLeft,
                  limit: planLimit ?? 0,
                  credits: prepaidBalance,
                })}
                className="bg-muted flex h-2 gap-[2px] overflow-hidden corner-full"
              >
                {gauge.map((part) => (
                  <span
                    key={part.key}
                    className={cn("h-full", part.className)}
                    style={{ flexGrow: part.value, flexBasis: 0 }}
                  />
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-xl gap-y-xs text-body-s">
                <span className="flex items-center gap-s">
                  <span aria-hidden className="bg-foreground size-2 shrink-0 corner-full" />
                  {t("summary.plan")}
                  <span className="text-muted-foreground">
                    {t("summary.planDetail", {
                      left: planLeft,
                      limit: planLimit ?? 0,
                      date: renewsOn,
                    })}
                  </span>
                </span>
                {(quotaStatus.canTopup || prepaidBalance > 0) && (
                  <span className="flex items-center gap-s">
                    <span aria-hidden className="bg-brand-outremer size-2 shrink-0 corner-full" />
                    {t(purchasesAllowed ? "summary.prepaid" : "summary.prepaidInApp")}
                    <span className="text-muted-foreground">
                      {t("summary.prepaidDetail", { count: prepaidBalance })}
                    </span>
                  </span>
                )}
                {topupHistory.length > 0 && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setShowTopups(true)}
                    className="decoration-border hover:decoration-foreground focus-visible:ring-ring/50 ms-auto corner-xs underline underline-offset-4 outline-none focus-visible:ring-[3px]"
                  >
                    {purchasesAllowed
                      ? t("summary.topups", { count: topupHistory.length })
                      : t("summary.topupsInApp")}
                  </button>
                )}
              </div>
            </>
          )}

          {isAtLimit && (
            <Alert variant="warning">
              <AlertTitle>
                {!canBuy
                  ? tLimits("sms.bannerAtLimit")
                  : quotaStatus.canTopup
                    ? t("quota.topupMessage")
                    : t("quota.upgradeMessage")}
              </AlertTitle>
              {!purchasesAllowed && (
                <AlertDescription>
                  <PlanManagedOutsideNotice />
                </AlertDescription>
              )}
              {canBuy && (
                <AlertAction>
                  <Button
                    size="sm"
                    className="corner-full!"
                    onClick={() => setShowTopupModal(true)}
                  >
                    {quotaStatus.canTopup ? t("quota.topupNow") : t("quota.upgradePlan")}
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}
          {isNearLimit && (
            <Alert variant="warning">
              <AlertTitle>{t("quota.nearLimit", { count: quotaStatus.remaining })}</AlertTitle>
              {canTopup && (
                <AlertAction>
                  <Button
                    size="sm"
                    variant="outline"
                    className="corner-full!"
                    onClick={() => setShowTopupModal(true)}
                  >
                    {t("quota.topup")}
                  </Button>
                </AlertAction>
              )}
            </Alert>
          )}
        </section>

        <section aria-labelledby="sms-log-title" className="space-y-l">
          <h2 id="sms-log-title" className="text-body-l font-medium">
            {t("log.title")}
          </h2>

          {smsLogs.length === 0 ? (
            <div className={LIST_TABLE_FRAME}>
              <HomeEmptyState
                illustration="list"
                title={isCurrentMonth ? t("history.empty") : t("history.emptyMonth")}
              />
            </div>
          ) : (
            <>
              <ListToolbar>
                <SearchInput
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onClear={() => setSearch("")}
                  placeholder={t("log.search")}
                  aria-label={t("log.search")}
                  clearLabel={t("log.clear")}
                  groupClassName="sm:max-w-sm"
                  showShortcutHint={false}
                />
                <Chip
                  render={<button type="button" />}
                  aria-pressed={filter === "all"}
                  selected={filter === "all"}
                  onClick={() => setFilter("all")}
                >
                  {t("log.all")}
                  <span className="tabular-nums opacity-60">{smsLogs.length}</span>
                </Chip>
                <Chip
                  render={<button type="button" />}
                  aria-pressed={filter === "failed"}
                  selected={filter === "failed"}
                  onClick={() => setFilter("failed")}
                >
                  {t("log.failed")}
                  <span className="tabular-nums opacity-60">{monthStats.failed}</span>
                </Chip>
                {typesInMonth.length > 1 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Chip render={<button type="button" />} selected={type !== null} />}
                    >
                      {type ? t(`types.${type}`) : t("log.type")}
                      <ChevronDown aria-hidden className="size-4 opacity-60" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      {[null, ...typesInMonth].map((key) => (
                        <DropdownMenuItem
                          key={key ?? "all"}
                          onClick={() => setType(key)}
                          className="justify-between gap-l"
                        >
                          {key ? t(`types.${key}`) : t("log.allTypes")}
                          {key === type && <Check aria-hidden className="size-4" />}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </ListToolbar>

              {shownLogs.length === 0 ? (
                <p className="text-muted-foreground py-xl text-center text-body-m">
                  {t("log.noResults")}
                </p>
              ) : (
                <ul className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
                  {shownLogs.map((log) => {
                    const failed = log.status !== "sent";
                    return (
                      <li key={log.id}>
                        <button
                          type="button"
                          aria-haspopup="dialog"
                          onClick={() => setSelectedSms(log)}
                          className="hover:bg-accent/50 focus-visible:ring-ring/50 grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-xl px-xl py-l text-start outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-inset md:grid-cols-[minmax(0,13rem)_9rem_minmax(0,1fr)_auto]"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-body-m font-medium">
                              {log.customerName ?? log.to}
                            </span>
                            <span className="text-muted-foreground block truncate text-body-s tabular-nums">
                              <span className="md:hidden">{typeLabel(log.templateType)}</span>
                              {log.customerName && (
                                <>
                                  <span className="md:hidden"> · </span>
                                  {log.to}
                                </>
                              )}
                            </span>
                          </span>
                          <span className="text-muted-foreground hidden truncate text-body-m md:block">
                            {typeLabel(log.templateType)}
                          </span>
                          <span className="text-muted-foreground hidden truncate text-body-m md:block">
                            {log.message}
                          </span>
                          <span
                            className={cn(
                              "text-end text-body-s whitespace-nowrap tabular-nums",
                              failed ? "text-destructive-ink font-medium" : "text-muted-foreground",
                            )}
                          >
                            {sentDay(log)} · {failed ? t("status.failed") : sentTime(log)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </section>
      </div>

      {/* One SMS: who got it, what it said, as the customer read it. */}
      <Sheet open={selectedSms !== null} onOpenChange={(open) => !open && setSelectedSms(null)}>
        <SheetContent side="right" variant="inset" className="sm:max-w-md">
          {selectedSms && (
            <>
              <SheetHeader>
                <SheetTitle>{selectedSms.customerName ?? selectedSms.to}</SheetTitle>
                <SheetDescription>
                  {formatStoreDate(
                    new Date(selectedSms.sentAt),
                    timezone,
                    "FULL_DATETIME",
                    formatLocale,
                  )}
                </SheetDescription>
              </SheetHeader>
              <SheetPanel className="space-y-xl">
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-xl gap-y-m text-body-m">
                  <dt className="text-muted-foreground">{t("detail.recipient")}</dt>
                  <dd className="tabular-nums">{selectedSms.to}</dd>
                  <dt className="text-muted-foreground">{t("history.type")}</dt>
                  <dd>{typeLabel(selectedSms.templateType)}</dd>
                  <dt className="text-muted-foreground">{t("history.status")}</dt>
                  <dd>
                    <Badge variant={selectedSms.status === "sent" ? "success" : "failed"}>
                      {selectedSms.status === "sent" ? t("status.sent") : t("status.failed")}
                    </Badge>
                  </dd>
                </dl>

                <div className="space-y-s">
                  <p className="text-muted-foreground text-body-s font-medium">
                    {t("detail.message")}
                  </p>
                  <p className="bg-muted max-w-[92%] corner-xl rounded-bl-[4px] px-l py-m text-body-m whitespace-pre-wrap">
                    {selectedSms.message}
                  </p>
                </div>

                {selectedSms.status !== "sent" && selectedSms.error && (
                  <Alert variant="error">
                    <AlertTitle>{t("detail.error")}</AlertTitle>
                    <AlertDescription>{selectedSms.error}</AlertDescription>
                  </Alert>
                )}
              </SheetPanel>
            </>
          )}
        </SheetContent>
      </Sheet>

      <TopupHistorySheet
        open={showTopups}
        onOpenChange={setShowTopups}
        transactions={topupHistory}
      />

      <TopupModal
        open={showTopupModal}
        onOpenChange={setShowTopupModal}
        priceCents={quotaStatus.topupPriceCents ?? 0}
        planSlug={quotaStatus.planSlug}
      />
    </div>
  );
}
