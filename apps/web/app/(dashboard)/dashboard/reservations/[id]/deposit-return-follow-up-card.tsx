"use client";

import { useTranslations } from "next-intl";

import type {
  DepositReturnFollowUp,
  DepositReturnStatus,
} from "@louez/api/contracts/deposit-returns";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { WalletIcon } from "@louez/ui/icons";
import { cn, formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { depositReturnRows } from "./util.deposit-return";

const BADGE_VARIANT = {
  due: "progress",
  overdue: "error",
  settled: "success",
} as const satisfies Record<DepositReturnStatus, string>;

interface DepositReturnFollowUpCardProps {
  /** The reservation's `depositReturn`, as `reservations.get` answers it. */
  followUp: DepositReturnFollowUp;
  timezone?: string;
}

/**
 * Where a returned rental's deposit stands against the store's deadline:
 * by when it is due back, whether it is late, and what of it was held on a
 * card, collected, kept, given back and is left to give back. It shows the
 * API's figures as they are and records nothing.
 */
export const DepositReturnFollowUpCard = ({
  followUp,
  timezone,
}: DepositReturnFollowUpCardProps) => {
  const t = useTranslations("dashboard.reservations.depositReturn");
  const { intl } = useFormatLocale();
  const money = (amount: string) => formatCurrency(Number(amount), followUp.currency, intl);
  const day = (date: Date | string) => formatStoreDate(date, timezone, "SHORT_DATE", intl);
  const overdue = followUp.status === "overdue";

  return (
    <Card data-deposit-return={followUp.status}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base flex items-center gap-2">
            <WalletIcon className="h-4 w-4 shrink-0" />
            {t("title")}
          </CardTitle>
          <Badge variant={BADGE_VARIANT[followUp.status]}>
            {t(`status.${followUp.status}`, {
              days: followUp.daysOverdue,
              date: day(followUp.dueAt),
            })}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {t("dueOn", {
            date: day(followUp.dueAt),
            days: followUp.deadlineDays,
            returnedAt: day(followUp.returnedAt),
          })}
        </p>
        <dl className="space-y-1.5 text-sm">
          {depositReturnRows(followUp).map((row) => {
            const last = row.key === "remaining";
            return (
              <div
                key={row.key}
                className={cn(
                  "flex items-baseline justify-between gap-3",
                  last && "border-t pt-2 font-medium",
                  last && overdue && "text-destructive",
                )}
              >
                <dt className={cn(!last && "text-muted-foreground")}>{t(`rows.${row.key}`)}</dt>
                <dd className="tabular-nums whitespace-nowrap">
                  {row.deducted ? "-" : ""}
                  {money(row.amount)}
                </dd>
              </div>
            );
          })}
        </dl>
        {followUp.status !== "settled" && (
          <p className="text-xs text-muted-foreground">{t("hint")}</p>
        )}
      </CardContent>
    </Card>
  );
};
