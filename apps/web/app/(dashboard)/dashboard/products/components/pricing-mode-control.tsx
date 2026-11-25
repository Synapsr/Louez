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
}) {
  const t = useTranslations("dashboard.products.form");
  const { short, long } = useDurationFormat();

  if (!draft.hasBaseRate) return null;
  const options = readOnly
    ? MODE_OPTIONS.filter((option) => option.prorated === draft.isProrated)
    : MODE_OPTIONS;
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

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {/* The one choice of the card, asked as a question, then an example
          that every option answers with its own price. */}
      <div className="flex flex-col gap-0.5">
        <p id="pricing-mode-question" className="text-sm font-medium">
          {t(hasTiers ? "calculationMode.question" : "calculationMode.questionNoTiers")}
        </p>
        <p className="text-muted-foreground text-xs">
          {t("calculationMode.exampleIntro", { duration: exampleDuration })}
        </p>
      </div>
      <div
        role={readOnly ? undefined : "radiogroup"}
        aria-labelledby="pricing-mode-question"
        className="grid gap-2 sm:grid-cols-2"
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
              <span className="min-w-0">
                {/* The price first: it is what the merchant compares. */}
                <span className="block text-base font-semibold tabular-nums">
                  {exampleDuration} = {formatCurrency(draft.priceInMode(minutes, option.prorated), currency)}
                </span>
                <span className="block text-sm">{t(option.key)}</span>
                <span className="text-muted-foreground block text-xs">
                  {t(hasTiers ? option.tiersDescription : option.description)}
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
