"use client";

import {
  ClockSolidIcon,
  RepeatSolidIcon,
  SuccessSolidIcon,
  XCircleSolidIcon,
} from "@louez/ui/icons";
import { useTranslations, useLocale } from "next-intl";
import { format } from "date-fns";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { History } from "lucide-react";
import { formatStoreDate } from "@/lib/utils/store-date";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useStoreTimezone } from "@/contexts/store-context";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";

import type { TopupTransaction } from "./actions";

interface TopupHistoryProps {
  transactions: TopupTransaction[];
}

export function TopupHistory({ transactions }: TopupHistoryProps) {
  const t = useTranslations("dashboard.sms.topupHistory");
  const locale = useLocale();
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const dateLocale = resolveFormatLocale(locale).dateFns;

  const formatPrice = (cents: number) => {
    return (cents / 100).toFixed(2).replace(".", ",") + "€";
  };

  const getStatusBadge = (status: TopupTransaction["status"]) => {
    switch (status) {
      case "completed":
        return (
          <Badge variant="success">
            <SuccessSolidIcon className="mr-xs h-3 w-3" />
            {t("status.completed")}
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="pending">
            <ClockSolidIcon className="mr-xs h-3 w-3" />
            {t("status.pending")}
          </Badge>
        );
      case "failed":
        return (
          <Badge variant="failed">
            <XCircleSolidIcon className="mr-xs h-3 w-3" />
            {t("status.failed")}
          </Badge>
        );
      case "refunded":
        return (
          <Badge variant="expired">
            <RepeatSolidIcon className="mr-xs h-3 w-3" />
            {t("status.refunded")}
          </Badge>
        );
    }
  };

  // Calculate totals for completed transactions
  const completedTransactions = transactions.filter((t) => t.status === "completed");
  const totalSms = completedTransactions.reduce((sum, t) => sum + t.quantity, 0);
  const totalSpent = completedTransactions.reduce((sum, t) => sum + t.totalAmountCents, 0);

  if (transactions.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-l">
          <div className="p-m corner-m bg-muted">
            <History className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <CardTitle className="text-body-l">{t("title")}</CardTitle>
            <CardDescription>{t("description")}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* The card is the frame: no second border inside it. */}
        <div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("date")}</TableHead>
                <TableHead className="text-right">{t("quantity")}</TableHead>
                <TableHead className="text-right">{t("unitPrice")}</TableHead>
                <TableHead className="text-right">{t("total")}</TableHead>
                <TableHead className="text-center">{t("statusColumn")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transactions.map((transaction) => (
                <TableRow key={transaction.id}>
                  <TableCell>
                    <div className="text-body-m">
                      {format(new Date(transaction.createdAt), "dd MMM yyyy", {
                        locale: dateLocale,
                      })}
                    </div>
                    <div className="text-body-s text-muted-foreground">
                      {formatStoreDate(
                        new Date(transaction.createdAt),
                        timezone,
                        "TIME_ONLY",
                        formatLocale,
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {transaction.quantity} SMS
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {formatPrice(transaction.unitPriceCents)}
                  </TableCell>
                  <TableCell className="text-right font-heavy">
                    {formatPrice(transaction.totalAmountCents)}
                  </TableCell>
                  <TableCell className="text-center">
                    {getStatusBadge(transaction.status)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Summary */}
        {completedTransactions.length > 0 && (
          <div className="mt-xl flex items-center justify-end gap-xxl text-body-m">
            <div className="text-muted-foreground">
              {t("totalPurchased")}:{" "}
              <span className="font-medium text-foreground">{totalSms} SMS</span>
            </div>
            <div className="text-muted-foreground">
              {t("totalSpent")}:{" "}
              <span className="font-medium text-foreground">{formatPrice(totalSpent)}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
