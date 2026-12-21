"use client";

import { useFormatter, useTranslations } from "next-intl";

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

import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

import type { TopupTransaction } from "./actions";

const STATUS_VARIANT: Record<
  Exclude<TopupTransaction["status"], "completed">,
  "pending" | "failed" | "expired"
> = {
  pending: "pending",
  failed: "failed",
  refunded: "expired",
};

/** Rows sharing their columns (subgrid): the date column as narrow as its longest date. */
const ROW = "col-span-full grid grid-cols-subgrid items-center";

/**
 * The SMS credits the store bought, in a side drawer opened from the SMS
 * page's gauge: looked up now and then, not every visit. A completed top-up
 * says nothing more than its amount; the others carry their status. Inside
 * the Louez app the credits are listed as received, with no price.
 */
export function TopupHistorySheet({
  open,
  onOpenChange,
  transactions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transactions: TopupTransaction[];
}) {
  const t = useTranslations("dashboard.sms.topupHistory");
  const tList = useTranslations("dashboard.sms.topupList");
  const format = useFormatter();
  const purchasesAllowed = usePurchasesAllowed();

  const money = (cents: number, currency: string) =>
    format.number(cents / 100, { style: "currency", currency: currency.toUpperCase() });
  const day = (date: Date) => format.dateTime(new Date(date), { dateStyle: "medium" });
  const time = (date: Date) => format.dateTime(new Date(date), { timeStyle: "short" });

  const completed = transactions.filter((transaction) => transaction.status === "completed");
  const totalSms = completed.reduce((sum, transaction) => sum + transaction.quantity, 0);
  const totalSpent = completed.reduce((sum, transaction) => sum + transaction.totalAmountCents, 0);
  const currency = transactions[0]?.currency ?? "eur";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" variant="inset" className="sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{t(purchasesAllowed ? "title" : "titleInApp")}</SheetTitle>
          <SheetDescription>
            {t(purchasesAllowed ? "description" : "descriptionInApp")}
          </SheetDescription>
        </SheetHeader>
        <SheetPanel className="space-y-xl">
          <ul className="divide-border/70 grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-xl divide-y">
            <li
              aria-hidden
              className={cn(ROW, "text-muted-foreground pb-m text-body-s font-medium")}
            >
              <span>{t("date")}</span>
              <span>{t("quantity")}</span>
              <span className="text-end">{purchasesAllowed && t("total")}</span>
            </li>
            {transactions.map((transaction) => (
              <li key={transaction.id} className={cn(ROW, "py-l")}>
                <span className="whitespace-nowrap">
                  <span className="block text-body-m">{day(transaction.createdAt)}</span>
                  <span className="text-muted-foreground block text-body-s tabular-nums">
                    {time(transaction.createdAt)}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block text-body-m font-medium tabular-nums">
                    {tList("quantity", { count: transaction.quantity })}
                  </span>
                  {purchasesAllowed && (
                    <span className="text-muted-foreground block text-body-s tabular-nums">
                      {tList("unitPrice", {
                        price: money(transaction.unitPriceCents, transaction.currency),
                      })}
                    </span>
                  )}
                </span>
                <span className="flex flex-col items-end gap-xs">
                  {purchasesAllowed && (
                    <span className="text-body-m font-heavy tabular-nums">
                      {money(transaction.totalAmountCents, transaction.currency)}
                    </span>
                  )}
                  {transaction.status !== "completed" && (
                    <Badge variant={STATUS_VARIANT[transaction.status]}>
                      {t(`status.${transaction.status}`)}
                    </Badge>
                  )}
                </span>
              </li>
            ))}
          </ul>

          {completed.length > 0 && (
            <p className="text-muted-foreground flex flex-wrap justify-end gap-x-xl text-body-m">
              <span>
                {t(purchasesAllowed ? "totalPurchased" : "totalReceivedInApp")}{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {tList("quantity", { count: totalSms })}
                </span>
              </span>
              {purchasesAllowed && (
                <span>
                  {t("totalSpent")}{" "}
                  <span className="text-foreground font-medium tabular-nums">
                    {money(totalSpent, currency)}
                  </span>
                </span>
              )}
            </p>
          )}
        </SheetPanel>
      </SheetContent>
    </Sheet>
  );
}
