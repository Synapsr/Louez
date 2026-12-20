"use client";

import { HelpCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { Card, Popover, PopoverContent, PopoverTrigger } from "@louez/ui";

import { formatCurrency } from "@/lib/utils";
import { useFormatLocale } from "@/hooks/use-format-locale";

interface ReferralHowItWorksProps {
  referrerReward: number;
  referrerRewardKind: "free_reservations" | "invoice_credit";
  minQualifyingAmountCents: number;
  currency: string;
}

/**
 * A "?" help affordance that opens a popover explaining how the referral program works —
 * notably that only online (Stripe) payments unlock the Referrer Reward, not manual ones.
 */
export function ReferralHowItWorks({
  referrerReward,
  referrerRewardKind,
  minQualifyingAmountCents,
  currency,
}: ReferralHowItWorksProps) {
  const t = useTranslations("dashboard.referrals.howItWorks");
  const { intl: formatLocale } = useFormatLocale();
  const minAmount = formatCurrency(
    minQualifyingAmountCents / 100,
    currency.toUpperCase(),
    formatLocale,
  );

  const steps = [
    t("step1"),
    t("step2"),
    referrerRewardKind === "invoice_credit"
      ? t("step3InvoiceCredit", { minAmount })
      : t("step3", { count: referrerReward, minAmount }),
  ];

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("open")}
            className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-6 w-6 items-center justify-center corner-full transition-colors"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        }
      />
      <PopoverContent align="start" className="w-80">
        <div className="space-y-l text-body-m">
          <p className="text-body-l font-heavy">{t("title")}</p>
          <ol className="space-y-l">
            {steps.map((step, i) => (
              <li key={i} className="flex gap-l">
                <span className="bg-muted text-foreground flex h-5 w-5 shrink-0 items-center justify-center corner-full text-body-s font-heavy">
                  {i + 1}
                </span>
                <span className="text-muted-foreground">{step}</span>
              </li>
            ))}
          </ol>
          <Card
            variant="inset"
            render={<p />}
            className="corner-s px-l py-m text-body-s text-foreground"
          >
            {t("note")}
          </Card>
        </div>
      </PopoverContent>
    </Popover>
  );
}
