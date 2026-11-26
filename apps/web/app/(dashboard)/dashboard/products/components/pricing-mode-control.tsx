"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { cn, formatCurrency } from "@louez/utils";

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
}) {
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
      <div className={cn("flex flex-col gap-2", className)}>
        <p id="pricing-mode-question" className="text-sm font-medium">
          {t(hasTiers ? "calculationMode.question" : "calculationMode.questionNoTiers")}
        </p>
        {option ? (
          <div className="bg-muted/50 flex flex-col gap-0.5 rounded-xl px-3 py-2.5">
            <span className="text-sm font-semibold">{t(option.key)}</span>
            <span className="text-muted-foreground text-xs">
              {t(hasTiers ? option.tiersDescription : option.description)}
            </span>
            <span className="text-muted-foreground text-xs tabular-nums">
              {t.rich("calculationMode.exampleLine", {
                duration: exampleDuration,
                price: formatCurrency(draft.priceInMode(minutes, option.prorated), currency),
                b: (chunks) => <span className="text-foreground font-semibold">{chunks}</span>,
              })}
            </span>
            <span className="text-muted-foreground mt-1 text-xs">
              {t("calculationMode.inheritedFromBase")}
            </span>
          </div>
        ) : null}
        {trailing && <div className="mt-1">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {/* The one choice of the card, asked as a question; each answer is named,
          explained, then priced on the same example duration. */}
      <p id="pricing-mode-question" className="text-sm font-medium">
        {t(hasTiers ? "calculationMode.question" : "calculationMode.questionNoTiers")}
      </p>
      <div
        role={readOnly ? undefined : "radiogroup"}
        aria-labelledby="pricing-mode-question"
        className={cn("grid gap-2", !stacked && "sm:grid-cols-2")}
      >
        {options.map((option) => {
          const isActive = option.prorated === draft.isProrated;
          return (
            <button
              data-pricing-mode={option.glyph}
              key={option.key}
              type="button"
              role={readOnly ? undefined : "radio"}
              aria-checked={readOnly ? undefined : isActive}
              onClick={() => !readOnly && draft.setProrated(option.prorated)}
              disabled={disabled || readOnly}
              className={cn(
                // Both options look alike, as two answers to one question.
                "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
                readOnly ? "cursor-default" : "disabled:pointer-events-none disabled:opacity-40",
                isActive
                  ? "border-primary bg-primary/5"
                  : "border-input bg-background hover:bg-accent/50",
              )}
            >
              {!readOnly && (
                <span
                  aria-hidden
                  className={cn(
                    "mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border",
                    isActive ? "border-primary" : "border-input",
                  )}
                >
                  {isActive && <span className="bg-primary size-2 rounded-full" />}
                </span>
              )}
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">{t(option.key)}</span>
                <span className="text-muted-foreground text-xs">
                  {t(hasTiers ? option.tiersDescription : option.description)}
                </span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {t.rich("calculationMode.exampleLine", {
                    duration: exampleDuration,
                    price: formatCurrency(draft.priceInMode(minutes, option.prorated), currency),
                    b: (chunks) => <span className="text-foreground font-semibold">{chunks}</span>,
                  })}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {trailing && <div className="mt-1">{trailing}</div>}
    </div>
  );
}
