"use client";

import {
  ReviewSolidIcon,
  SuccessSolidIcon,
  TriangleAlertIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import { useState, useEffect, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { format } from "date-fns";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useStoreTimezone } from "@/contexts/store-context";
import {
  MessageSquare,
  CheckCircle2,
  XCircle,
  Phone,
  User,
  Clock,
  Eye,
  CalendarDays,
  ChevronDown,
  Plus,
  Sparkles,
} from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Progress } from "@louez/ui";
import { Button } from "@louez/ui";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "@louez/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@louez/ui";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { MessageFillIcon } from "@louez/ui/icons/fill";
import { cn } from "@louez/utils";

import type { SmsLog, SmsMonthStats, TopupTransaction } from "./actions";
import type { SmsQuotaStatus } from "@/lib/plan-limits";
import { TopupModal } from "./topup-modal";
import { TopupHistory } from "./topup-history";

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
  const [selectedSms, setSelectedSms] = useState<SmsLog | null>(null);
  // A month change waits on the server: the chosen month shows at once in the
  // selector while the figures below dim until its page arrives.
  const [isMonthPending, startMonthTransition] = useTransition();
  const [shownMonth, setShownMonth] = useOptimistic({ year: selectedYear, month: selectedMonth });
  const [showTopupModal, setShowTopupModal] = useState(false);
  const [showSuccessAlert, setShowSuccessAlert] = useState(topupSuccess);
  const [showCancelledAlert, setShowCancelledAlert] = useState(topupCancelled);

  const dateLocale = resolveFormatLocale(locale).dateFns;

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

  // Every SMS sent in the selected month, from the plan and the prepaid balance alike.
  const sentInMonth = monthStats.sent;
  // The live quota (current month only): plan SMS count against the plan, prepaid ones
  // only in the balance (lib/plan-limits.ts).
  const planUsed = quotaStatus.planUsed;
  const planLimit = quotaStatus.planLimit;
  // What the store can still spend: credits SMS already sent still owe are not (lib/plan-limits.ts).
  const prepaidBalance = quotaStatus.prepaidBalance;
  const prepaidUsedThisMonth = Math.max(0, sentInMonth - planUsed);

  // What this month allows: the SMS sent so far and those the store can still send.
  const monthCapacity = planLimit !== null ? sentInMonth + quotaStatus.remaining : null;

  // Calculate percentage based on plan limit only (prepaid is bonus)
  const percentUsed = planLimit ? Math.min(100, Math.round((planUsed / planLimit) * 100)) : 0;

  // Boolean: a plan of 0 SMS otherwise renders a stray "0" under the quota.
  const isNearLimit =
    isCurrentMonth && Boolean(planLimit) && percentUsed >= 80 && prepaidBalance === 0;
  const isAtLimit = isCurrentMonth && !quotaStatus.allowed;

  // Check if plan limit is exhausted but prepaid credits are available
  const usingPrepaid =
    isCurrentMonth && planLimit !== null && planUsed >= planLimit && prepaidBalance > 0;

  // Format month for display
  const formatMonthYear = (year: number, month: number) => {
    const date = new Date(year, month, 1);
    return format(date, "MMMM yyyy", { locale: dateLocale });
  };

  const handleMonthChange = (year: number, month: number) => {
    const now = new Date();
    startMonthTransition(() => {
      setShownMonth({ year, month });
      if (year === now.getFullYear() && month === now.getMonth()) {
        router.push("/dashboard/sms");
      } else {
        router.push(`/dashboard/sms?year=${year}&month=${month}`);
      }
    });
  };

  return (
    <div className="space-y-xxl">
      {/* Success Alert */}
      {showSuccessAlert && (
        <Alert variant="success">
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription>{t("topup.success")}</AlertDescription>
        </Alert>
      )}

      {/* Cancelled Alert */}
      {showCancelledAlert && (
        <Alert variant="error">
          <XCircle className="h-4 w-4" />
          <AlertDescription>{t("topup.cancelled")}</AlertDescription>
        </Alert>
      )}

      {/* Header with title and month selector. The selector goes under the
          title when they do not fit side by side (a phone). */}
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("title")}</PageHeaderTitle>
          <PageHeaderDescription>{t("description")}</PageHeaderDescription>
        </PageHeaderContent>
        <PageHeaderActions>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" className="min-w-[180px] justify-between" />}
            >
              <div className="flex items-center gap-m">
                <CalendarDays className="h-4 w-4" />
                <span className="capitalize">{formatMonthYear(shownMonth.year, shownMonth.month)}</span>
              </div>
              <ChevronDown className="h-4 w-4 opacity-50" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[180px]">
              {availableMonths.map(({ year, month }) => {
                const isSelected = year === shownMonth.year && month === shownMonth.month;
                return (
                  <DropdownMenuItem
                    key={`${year}-${month}`}
                    onClick={() => handleMonthChange(year, month)}
                    className={cn("capitalize", isSelected && "text-primary font-medium")}
                  >
                    {formatMonthYear(year, month)}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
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
        {/* SMS Quota Card */}
        <Card>
          <CardHeader className="pb-m">
            {/* The badge and the button go under the title on a phone: side
                by side they pushed « Recharger » out of the card. */}
            <div className="flex flex-wrap items-center justify-between gap-l">
              <div className="flex min-w-0 items-center gap-l">
                <div className="p-m corner-m bg-muted">
                  <MessageSquare className="h-5 w-5 text-foreground" />
                </div>
                <div>
                  <CardTitle className="text-body-l">
                    {isCurrentMonth ? t("quota.title") : t("quota.titlePastMonth")}
                  </CardTitle>
                  <CardDescription>
                    {isCurrentMonth
                      ? t("quota.description")
                      : t("quota.descriptionPastMonth", {
                          month: formatMonthYear(selectedYear, selectedMonth),
                        })}
                  </CardDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-m">
                {isAtLimit && (
                  <Badge variant="failed" className="flex items-center gap-xs">
                    <ReviewSolidIcon className="h-3 w-3" />
                    {t("quota.limitReached")}
                  </Badge>
                )}
                {isCurrentMonth && quotaStatus.canTopup && (
                  <Button onClick={() => setShowTopupModal(true)}>
                    <Plus className="mr-s h-4 w-4" />
                    {t("quota.topup")}
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-xl">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-display-s font-heavy">
                  {sentInMonth}
                  {isCurrentMonth && monthCapacity !== null && (
                    <span className="text-body-l font-regular text-muted-foreground">
                      /{monthCapacity}
                    </span>
                  )}
                  {isCurrentMonth && monthCapacity === null && (
                    <span className="text-body-l font-regular text-muted-foreground">/∞</span>
                  )}
                </p>
                <p className="text-body-m text-muted-foreground mt-xs">
                  {isCurrentMonth ? t("quota.smsThisMonth") : t("quota.smsSentThisMonth")}
                </p>
              </div>
              {!isCurrentMonth && monthStats.failed > 0 && (
                <div className="text-right">
                  <p className="text-body-m text-destructive">
                    {t("quota.failed", { count: monthStats.failed })}
                  </p>
                </div>
              )}
            </div>

            {/* Credits breakdown */}
            {isCurrentMonth && planLimit !== null && (
              <div className="flex items-center gap-xl">
                <div className="flex-1 corner-m edge-s bg-muted px-l py-m">
                  <p className="text-body-s text-muted-foreground">{t("quota.planIncluded")}</p>
                  <p className="text-body-m font-medium">
                    {Math.min(planUsed, planLimit)}/{planLimit} SMS
                  </p>
                </div>
                <div className="flex-1 corner-m edge-s bg-muted px-l py-m">
                  <div className="flex items-center gap-xs">
                    <p className="text-body-s text-muted-foreground">{t("quota.prepaidCredits")}</p>
                    {usingPrepaid && <Sparkles className="h-3 w-3 text-primary-ink" />}
                  </div>
                  <p className="text-body-m font-medium">
                    {prepaidBalance} SMS
                    {usingPrepaid && prepaidUsedThisMonth > 0 && (
                      <span className="text-body-s text-muted-foreground ml-xs">
                        (-{prepaidUsedThisMonth} {t("quota.used").toLowerCase()})
                      </span>
                    )}
                  </p>
                </div>
              </div>
            )}

            {isCurrentMonth && planLimit !== null && (
              <div className="space-y-m">
                <Progress
                  value={percentUsed}
                  size="md"
                  tone={isAtLimit ? "error" : isNearLimit ? "warning" : "default"}
                />
                <div className="flex justify-between text-body-s text-muted-foreground">
                  <span>
                    {percentUsed}% {t("quota.used")}
                  </span>
                  <span>{t("quota.resetsMonthly")}</span>
                </div>
              </div>
            )}

            {/* At limit CTA - shows topup modal (top up credits or prompt to upgrade).
                AlertAction puts the button under the text on a phone,
                instead of squeezing the text into a narrow column. */}
            {isAtLimit && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>
                  {quotaStatus.canTopup ? t("quota.topupMessage") : t("quota.upgradeMessage")}
                </AlertTitle>
                <AlertAction>
                  <Button variant="outline" onClick={() => setShowTopupModal(true)}>
                    {quotaStatus.canTopup ? t("quota.topupNow") : t("quota.upgradePlan")}
                    <Plus className="ml-xs h-3 w-3" />
                  </Button>
                </AlertAction>
              </Alert>
            )}

            {/* Near limit warning with top-up option */}
            {isNearLimit && !isAtLimit && (
              <Alert variant="warning">
                <TriangleAlertIcon />
                <AlertTitle>{t("quota.nearLimit", { count: quotaStatus.remaining })}</AlertTitle>
                <AlertAction>
                  <Button variant="ghost" onClick={() => setShowTopupModal(true)}>
                    {t("quota.topup")}
                    <Plus className="ml-xs h-3 w-3" />
                  </Button>
                </AlertAction>
              </Alert>
            )}
          </CardContent>
        </Card>

        {/* Top-up History */}
        {quotaStatus.canTopup && topupHistory.length > 0 && (
          <TopupHistory transactions={topupHistory} />
        )}

        {/* SMS History */}
        <Card>
          <CardHeader>
            <CardTitle className="text-body-l">{t("history.title")}</CardTitle>
            <CardDescription>
              {isCurrentMonth
                ? t("history.description")
                : t("history.descriptionMonth", {
                    month: formatMonthYear(selectedYear, selectedMonth),
                  })}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {smsLogs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-[calc(var(--space-xxl)*2)] text-center">
                <div className="p-l corner-full bg-muted mb-xl">
                  <MessageSquare className="h-6 w-6 text-muted-foreground" />
                </div>
                <p className="text-muted-foreground">
                  {isCurrentMonth ? t("history.empty") : t("history.emptyMonth")}
                </p>
              </div>
            ) : (
              <div className="corner-s edge-s">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[140px]">{t("history.date")}</TableHead>
                      <TableHead>{t("history.recipient")}</TableHead>
                      <TableHead>{t("history.type")}</TableHead>
                      <TableHead className="w-[100px] text-center">{t("history.status")}</TableHead>
                      <TableHead className="w-[80px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {smsLogs.map((log) => (
                      <TableRow
                        key={log.id}
                        className="cursor-pointer hover:bg-muted/50"
                        onClick={() => setSelectedSms(log)}
                      >
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-m text-body-m">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                            {format(new Date(log.sentAt), "dd MMM yyyy", { locale: dateLocale })}
                          </div>
                          <div className="text-body-s text-muted-foreground mt-xxs">
                            {formatStoreDate(
                              new Date(log.sentAt),
                              timezone,
                              "TIME_ONLY",
                              formatLocale,
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-xs">
                            {log.customerName && (
                              <div className="flex items-center gap-m text-body-m">
                                <User className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>{log.customerName}</span>
                              </div>
                            )}
                            <div className="flex items-center gap-m text-body-m text-muted-foreground">
                              <Phone className="h-3.5 w-3.5" />
                              <span className="font-data text-body-s">{log.to}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-regular">
                            {t(`types.${TEMPLATE_TYPE_LABELS[log.templateType] || "custom"}`)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-center">
                          {log.status === "sent" ? (
                            <div className="flex items-center justify-center gap-xs text-success">
                              <CheckCircle2 className="h-4 w-4" />
                              <span className="text-body-s">{t("status.sent")}</span>
                            </div>
                          ) : (
                            <div className="flex items-center justify-center gap-xs text-destructive">
                              <XCircle className="h-4 w-4" />
                              <span className="text-body-s">{t("status.failed")}</span>
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-zero"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSms(log);
                            }}
                          >
                            <Eye className="h-4 w-4" />
                            <span className="sr-only">{t("history.view")}</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* SMS Detail Modal */}
      <Dialog open={!!selectedSms} onOpenChange={() => setSelectedSms(null)}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader sky="lagon" layout="hero" heroKey={<MessageFillIcon />}>
            <DialogTitle>{t("detail.title")}</DialogTitle>
            <DialogDescription>
              {selectedSms &&
                formatStoreDate(
                  new Date(selectedSms.sentAt),
                  timezone,
                  "FULL_DATETIME",
                  formatLocale,
                )}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {selectedSms && (
              <div className="space-y-xl">
                {/* Recipient info */}
                <div className="space-y-m">
                  <p className="text-body-m font-medium text-muted-foreground">
                    {t("detail.recipient")}
                  </p>
                  <div className="corner-m edge-s bg-muted p-l space-y-xs">
                    {selectedSms.customerName && (
                      <div className="flex items-center gap-m text-body-m">
                        <User className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">{selectedSms.customerName}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-m text-body-m text-muted-foreground">
                      <Phone className="h-4 w-4" />
                      <span className="font-data">{selectedSms.to}</span>
                    </div>
                  </div>
                </div>

                {/* Status and Type */}
                <div className="flex items-center gap-l">
                  <Badge variant="secondary">
                    {t(`types.${TEMPLATE_TYPE_LABELS[selectedSms.templateType] || "custom"}`)}
                  </Badge>
                  {selectedSms.status === "sent" ? (
                    <Badge variant="success">
                      <SuccessSolidIcon className="mr-xs h-3 w-3" />
                      {t("status.sent")}
                    </Badge>
                  ) : (
                    <Badge variant="failed">
                      <XCircleSolidIcon className="mr-xs h-3 w-3" />
                      {t("status.failed")}
                    </Badge>
                  )}
                </div>

                {/* Message content */}
                <div className="space-y-m">
                  <p className="text-body-m font-medium text-muted-foreground">{t("detail.message")}</p>
                  <div className="corner-m edge-s bg-muted p-xl">
                    <p className="text-body-m whitespace-pre-wrap">{selectedSms.message}</p>
                  </div>
                </div>

                {/* Error message if failed */}
                {selectedSms.status === "failed" && selectedSms.error && (
                  <div className="space-y-m">
                    <p className="text-body-m font-medium text-destructive">{t("detail.error")}</p>
                    <Alert variant="error">
                      <TriangleAlertIcon />
                      <AlertDescription>{selectedSms.error}</AlertDescription>
                    </Alert>
                  </div>
                )}
              </div>
            )}
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      {/* Top-up Modal */}
      <TopupModal
        open={showTopupModal}
        onOpenChange={setShowTopupModal}
        priceCents={quotaStatus.topupPriceCents ?? 0}
        planSlug={quotaStatus.planSlug}
      />
    </div>
  );
}
