"use client";

import { useTranslations } from "next-intl";

import { PopoverDescription } from "@louez/ui";

import { HelpPopover } from "@/components/dashboard/help-popover";
import { useStoreLateFeeRule } from "@/contexts/store-context";
import { useFormatMoney } from "@/hooks/use-format-money";
import { useLateFeeWords } from "@/hooks/use-late-fee-words";

/**
 * What bringing the items back late costs, before booking: one line, its
 * details in the "?". Nothing in a store that charges nothing for it.
 */
export const CheckoutLateFee = ({ className }: { className?: string }) => {
  const t = useTranslations("common.lateFee");
  const formatMoney = useFormatMoney();
  const { terms } = useLateFeeWords();
  const rule = useStoreLateFeeRule();
  if (!rule) return null;

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-l text-body-m">
        <span className="inline-flex items-center gap-xs text-muted-foreground">
          {t("lateReturn")}
          <HelpPopover
            label={t("helpLabel")}
            className="after:absolute after:-inset-2 sm:after:hidden"
          >
            <PopoverDescription>{terms(rule).join(" ")}</PopoverDescription>
          </HelpPopover>
        </span>
        <span className="shrink-0 tabular-nums">
          {rule.method === "fixed_per_day"
            ? t("perDay", { amount: formatMoney(Number(rule.amount ?? 0)) })
            : t("atRentalRate")}
        </span>
      </div>
    </div>
  );
};
