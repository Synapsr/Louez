"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import {
  RadioCard,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";
import { cn, formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { useDurationFormat } from "./use-duration-format";
import type { PricingDraft } from "./use-pricing-draft";

const DAY_MINUTES = 1440;
const WEEK_MINUTES = 10080;

const MODE_OPTIONS = [
  {
    prorated: false,
    glyph: "whole",
    key: "calculationMode.whole.label",
    description: "calculationMode.whole.description",
    tiersDescription: "calculationMode.whole.tiersDescription",
  },
  {
    prorated: true,
    glyph: "prorated",
    key: "calculationMode.prorated.label",
    description: "calculationMode.prorated.description",
    tiersDescription: "calculationMode.prorated.tiersDescription",
  },
] as const;

/**
 * How a duration falling between two rates is billed. On screen from the first
 * rate on purpose: a lone base rate already bills differently in each mode (see
 * PRICING_METHOD.md, "Single-rate behavior"). Each option is named *and* priced,
 * because the gap between the two prices explains the choice better than prose.
 */
export function PricingModeControl({
  draft,
  currency,
  disabled,
  className,
  trailing,
  readOnly = false,
  stacked = false,
  compact = false,
}: {
  draft: PricingDraft;
  currency: string;
  disabled: boolean;
  className?: string;
  /** Sits on its own full-width line under the options: it helps read the choice,
   *  so it must not look like a third option. */
  trailing?: ReactNode;
  /** In a season the mode is the product's, so show which one applies and offer
   *  no choice — a disabled pair of options would only look broken. */
  readOnly?: boolean;
  /** One answer per line: in a narrow column. */
  stacked?: boolean;
  /** A new product's form: no priced example (the simulator shows it), the
   *  radio at the end of each answer, after its words. */
  compact?: boolean;
}) {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.form");
  const { short, long } = useDurationFormat();

  if (!draft.hasBaseRate) return null;
  const options = MODE_OPTIONS;
  // With tiers the modes differ between two of them; with the base rate alone,
  // on a period begun but not finished.
  const hasTiers = draft.validRates.length > 0;
  const minutes = draft.exampleMinutes;
  // « 2 jours », spelled out, reads as a stay; « 1 j 12 h » only when it must.
  const exampleDuration =
    minutes >= WEEK_MINUTES && minutes % WEEK_MINUTES === 0
      ? long(minutes / WEEK_MINUTES, "week")
      : minutes >= DAY_MINUTES && minutes % DAY_MINUTES === 0
        ? long(minutes / DAY_MINUTES, "day")
        : short(minutes);

  // A season bills as the base rates do: the choice is made there, for every
  // season. Said as a statement, not as a lone card that reads like a choice
  // with one answer.
  if (readOnly) {
    const option = MODE_OPTIONS.find((candidate) => candidate.prorated === draft.isProrated);
    return (
      <div className={cn("flex flex-col gap-m", className)}>
        <p id="pricing-mode-question" className="text-body-m font-medium">
          {t(hasTiers ? "calculationMode.question" : "calculationMode.questionNoTiers")}
        </p>
        {option ? (
          <div className="bg-muted flex flex-col gap-xxs corner-l px-l py-l">
            <span className="text-body-m font-heavy">{t(option.key)}</span>
            <span className="text-muted-foreground text-body-s">
              {t(hasTiers ? option.tiersDescription : option.description)}
            </span>
            <span className="text-muted-foreground text-body-s tabular-nums">
              {t.rich("calculationMode.exampleLine", {
                duration: exampleDuration,
                price: formatCurrency(
                  draft.priceInMode(minutes, option.prorated),
                  currency,
                  formatLocale,
                ),
                b: (chunks) => <span className="text-foreground font-heavy">{chunks}</span>,
              })}
            </span>
            <span className="text-muted-foreground mt-xs text-body-s">
              {t("calculationMode.inheritedFromBase")}
            </span>
          </div>
        ) : null}
        {trailing && <div className="mt-xs">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-m", className)}>
      {/* The one choice of the card, asked as a question; each answer is named,
          explained, then priced on the same example duration. */}
      <p id="pricing-mode-question" className="text-body-m font-medium">
        {t(hasTiers ? "calculationMode.question" : "calculationMode.questionNoTiers")}
      </p>
      <RadioCardGroup<boolean>
        aria-labelledby="pricing-mode-question"
        value={draft.isProrated}
        onValueChange={(prorated) => draft.setProrated(prorated)}
        disabled={disabled}
        columns={stacked ? 1 : 2}
        className="gap-m"
      >
        {options.map((option) => (
          // Both options look alike, as two answers to one question.
          <RadioCard
            data-pricing-mode={option.glyph}
            key={option.key}
            value={option.prorated}
            className={cn(compact && "[&>[data-slot=radio-card-indicator]]:order-last")}
          >
            <RadioCardContent className="gap-xxs">
              <RadioCardTitle>{t(option.key)}</RadioCardTitle>
              <RadioCardDescription className="text-body-s">
                {t(hasTiers ? option.tiersDescription : option.description)}
              </RadioCardDescription>
              {compact ? null : (
                <span className="text-muted-foreground text-body-s tabular-nums">
                  {t.rich("calculationMode.exampleLine", {
                    duration: exampleDuration,
                    price: formatCurrency(
                      draft.priceInMode(minutes, option.prorated),
                      currency,
                      formatLocale,
                    ),
                    b: (chunks) => <span className="text-foreground font-heavy">{chunks}</span>,
                  })}
                </span>
              )}
            </RadioCardContent>
          </RadioCard>
        ))}
      </RadioCardGroup>
      {trailing && <div className="mt-xs">{trailing}</div>}
    </div>
  );
}
