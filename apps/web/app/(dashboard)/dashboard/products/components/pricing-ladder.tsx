"use client";

import { useRef, useState } from "react";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Input, Popover, PopoverPopup, PopoverTrigger, Slider } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { formatCurrency } from "@louez/utils";
import { PRODUCT_LIST_LIMITS } from "@louez/validations";

import { PriceDurationInput } from "@/components/ui/price-duration-input";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { PricingDepositField } from "./pricing-deposit-field";
import { PricingModeControl } from "./pricing-mode-control";
import { PricingSecondaryOptions } from "./pricing-secondary-options";
import { PricingSimulator } from "./pricing-curve";
import type { PricingSectionProps } from "./pricing.types";
import { useDurationFormat } from "./use-duration-format";

/** Slider and typed input share one ceiling so they can never disagree. */
const MAX_DISCOUNT_PERCENT = 95;

/**
 * One continuous table: the base rate is simply the first rung, so there is no
 * "base rate" heading and no "additional rates" heading to read. Under it, how a
 * duration falling between two rates is billed, and the simulation on demand.
 *
 * Covers all three shapes a product's pricing can take — base rates, one season's
 * rates, and a flat fee.
 */
export function PricingLadder({
  draft,
  form,
  watchedValues,
  currency,
  currencySymbol,
  storeTaxSettings,
  disabled,
  scope = "base",
  onSwitchToBase,
  showValidationErrors = false,
  duplicateRateTierIndexes,
  autoFocus,
  layout = "stack",
}: PricingSectionProps) {
  const t = useTranslations("dashboard.products.form");
  const tValidation = useTranslations("validation");
  const { short } = useDurationFormat();
  const hasTiers = draft.tiers.length > 0;
  const isSeason = scope === "season";
  const duplicateRows = new Set(duplicateRateTierIndexes ?? []);
  // A season is saved on its own and has no form field to read errors from.
  const missingBaseRate = !isSeason && showValidationErrors && !draft.hasBaseRate;
  const ratesOnly = layout !== "stack";

  const secondaryOptions = (
    <PricingSecondaryOptions
      form={form}
      watchedValues={watchedValues}
      storeTaxEnabled={Boolean(storeTaxSettings?.enabled)}
      storeTaxRate={storeTaxSettings?.defaultRate}
    />
  );

  // A flat fee has no duration, so the ladder, the mode and the curve all have
  // nothing to say — only the amount, and what is charged alongside it.
  if (scope === "fixed" && ratesOnly) {
    // The deposit sits beside it, the VAT under them; labelled like the
    // deposit, so the two fields of the row read alike.
    return (
      <form.AppField name="price">
        {(field) => (
          <field.Input
            label={t("fixedPrice")}
            suffix={currencySymbol}
            placeholder={t("pricePlaceholder")}
          />
        )}
      </form.AppField>
    );
  }

  if (scope === "fixed") {
    return (
      <div className="space-y-xxl">
        {/* Price and deposit side by side, each half the card, one field
            style; stacked full width on a phone. */}
        <div className="grid items-start gap-xl sm:grid-cols-2">
          <form.AppField name="price">
            {(field) => (
              <field.Input
                label={t("fixedPrice")}
                suffix={currencySymbol}
                placeholder={t("pricePlaceholder")}
              />
            )}
          </form.AppField>
          <PricingDepositField form={form} currencySymbol={currencySymbol} />
        </div>
        {secondaryOptions}
      </div>
    );
  }

  return (
    <div className="space-y-xxl">
      <div className="divide-y overflow-hidden corner-l edge-s">
        {/* Once tiers exist, the base row stands out as the reference they discount. */}
        <LadderRow invalid={missingBaseRate} highlighted={hasTiers}>
          <div className="flex min-w-0 flex-col gap-xs">
            <PriceDurationInput
              value={draft.baseRate}
              onChange={draft.setBaseRate}
              currency={currency}
              disabled={disabled}
              invalid={missingBaseRate}
            />
            {missingBaseRate && (
              <FieldError className="text-body-s font-medium">{tValidation("positive")}</FieldError>
            )}
          </div>
          {/* « minimum facturé » as a blue pill, tiers or not; the row's tint comes with tiers. */}
          <span className="bg-primary/10 text-primary-ink ml-auto shrink-0 corner-full px-m py-xxs text-body-s font-medium">
            {isSeason ? t("seasonReplacesBase") : t("minimumCharged")}
          </span>
        </LadderRow>

        {draft.tiers.map((tier, index) => {
          const economics = draft.tierEconomics(tier);
          const isDuplicate = duplicateRows.has(index);
          return (
            <LadderRow key={tier.id ?? `rate-${index}`} invalid={isDuplicate}>
              <div className="flex min-w-0 flex-col gap-xs">
                <PriceDurationInput
                  value={{ price: tier.price, duration: tier.duration, unit: tier.unit }}
                  onChange={(next) =>
                    draft.updateTier(index, { ...tier, ...next, discountPercent: undefined })
                  }
                  currency={currency}
                  disabled={disabled}
                  invalid={isDuplicate}
                />
                {isDuplicate && (
                  <FieldError className="text-body-s font-medium">
                    {t("pricingTiers.duplicateDurationError")}
                  </FieldError>
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-xs">
                <DiscountChip
                  autoFocus={autoFocus}
                  value={Math.round(economics.discountPercent)}
                  reference={economics.reference}
                  currency={currency}
                  disabled={disabled || !draft.hasBaseRate}
                  onChange={(percent) => draft.setTierDiscount(index, percent)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-destructive h-7 w-7"
                  onClick={() => draft.removeTier(index)}
                  disabled={disabled}
                  aria-label={`${t("deleteSeason")} — ${short(economics.period)}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </LadderRow>
          );
        })}

        {/* A blue text link, as « Ajouter une remise » in the reservation
            form; one label before and after the first rate, the word the
            table uses. No hover pill: pulled back by its padding so the
            glyph sits on the rows' text edge, a ghost pill hung 12px out of
            it; the link underlines the words instead. */}
        <div className="px-l py-s">
          <Button
            data-demo-target="pricing-add-tier"
            type="button"
            variant="link"
            onClick={() => draft.addTier()}
            disabled={disabled || !draft.hasBaseRate || !draft.canAddTier}
            touch
            className="text-primary-ink -ml-l h-7 text-body-m"
          >
            <Plus data-slot="icon" className="size-4" />
            {isSeason && !hasTiers ? t("addSeasonRate") : t("addRate")}
          </Button>
        </div>
        {!draft.canAddTier && (
          <p className="text-muted-foreground px-l pb-l text-body-s">
            {t("pricingTiers.limitReached", { max: PRODUCT_LIST_LIMITS.rateTiers })}
          </p>
        )}
      </div>

      {layout === "ladder" ? null : ratesOnly ? (
        // How the rates shown come out on real durations: it follows the tab.
        // How a duration between two rates is billed is set beside, for all.
        draft.hasBaseRate ? (
          <PricingSimulator
            autoFocus={autoFocus}
            draft={draft}
            currency={currency}
            disabled={disabled}
            className="w-full"
          />
        ) : null
      ) : (
        <PricingModeControl
          draft={draft}
          currency={currency}
          disabled={disabled}
          readOnly={isSeason}
          trailing={
            <PricingSimulator
              autoFocus={autoFocus}
              draft={draft}
              currency={currency}
              disabled={disabled}
              className="w-full"
            />
          }
        />
      )}

      {ratesOnly ? null : (
        <>
          {/* After the rates and how they are charged, which belong together: the
          deposit is a condition of the rental, not a rate. A season shares the
          base deposit (see seasonalSettingsHint below). Alone here, it keeps the
          half width it has beside a flat price. */}
          {isSeason ? null : (
            <div className="grid gap-xl sm:grid-cols-2">
              <PricingDepositField form={form} currencySymbol={currencySymbol} />
            </div>
          )}

          {isSeason ? (
            <p className="text-muted-foreground edge-t-s pt-l text-body-s">
              {t("seasonalSettingsHint")}{" "}
              <button
                type="button"
                className="text-primary-ink font-medium underline-offset-2 hover:underline"
                onClick={onSwitchToBase}
              >
                {t("switchToBasePricing")}
              </button>
            </p>
          ) : (
            secondaryOptions
          )}
        </>
      )}
    </div>
  );
}

function LadderRow({
  children,
  invalid,
  highlighted,
}: {
  children: React.ReactNode;
  invalid?: boolean;
  /** The base row among tiers: a soft brand tint marks it as the reference. */
  highlighted?: boolean;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-l px-l py-l transition-colors ${
        invalid ? "bg-destructive/5" : highlighted ? "bg-primary/5" : "hover:bg-accent/20"
      }`}
    >
      {children}
    </div>
  );
}

/** The discount is a consequence of the price, so it stays a chip you can pull on. */
function DiscountChip({
  autoFocus,
  value,
  reference,
  currency,
  disabled,
  onChange,
}: {
  autoFocus?: boolean;
  value: number;
  reference: number;
  currency: string;
  disabled?: boolean;
  onChange: (percent: number) => void;
}) {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.form");

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        className={`h-7 corner-full px-l text-body-s font-medium tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-40 ${
          value > 0
            ? "bg-success/12 text-success hover:bg-success/20"
            : "text-muted-foreground hover:bg-accent"
        }`}
      >
        {value > 0 ? `−${value} %` : t("pricingTiers.discount")}
      </PopoverTrigger>
      <PopoverPopup className="w-72" align="end" initialFocus={autoFocus} finalFocus={autoFocus}>
        <div className="space-y-l p-m">
          <div className="flex items-center justify-between gap-l">
            <span className="text-muted-foreground text-body-s">{t("rateReduction")}</span>
            <PercentInput
              value={value}
              onCommit={onChange}
              disabled={disabled}
              label={t("rateReduction")}
            />
          </div>
          <Slider
            value={value}
            min={0}
            max={MAX_DISCOUNT_PERCENT}
            step={1}
            onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
          />
          {reference > 0 && (
            <p className="text-muted-foreground text-body-s">
              {t("pricingTiers.insteadOf")}{" "}
              <span className="line-through">
                {formatCurrency(reference, currency, formatLocale)}
              </span>
            </p>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/**
 * Dragging is fine for exploring, useless for hitting 32 exactly — so the readout
 * is the input. Typing wins over the slider; both clamp to the same range.
 */
function PercentInput({
  value,
  onCommit,
  disabled,
  label,
}: {
  value: number;
  onCommit: (percent: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);

  function commit() {
    if (draft === null) return;
    const parsed = Number.parseFloat(draft.replace(",", "."));
    if (Number.isFinite(parsed)) {
      onCommit(Math.max(0, Math.min(MAX_DISCOUNT_PERCENT, Math.round(parsed))));
    }
    setDraft(null);
  }

  return (
    <div className="relative w-24 shrink-0">
      <Input
        ref={ref}
        type="number"
        inputMode="numeric"
        min={0}
        max={MAX_DISCOUNT_PERCENT}
        step={1}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
            ref.current?.blur();
          }
          if (event.key === "Escape") {
            setDraft(null);
            ref.current?.blur();
          }
        }}
        disabled={disabled}
        aria-label={label}
        className="pr-[calc(var(--space-xxl)*1.25)] text-body-m [&_input]:[-moz-appearance:textfield] [&_input::-webkit-inner-spin-button]:appearance-none [&_input::-webkit-outer-spin-button]:appearance-none"
      />
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-2.5 z-10 flex items-center text-body-s">
        %
      </span>
    </div>
  );
}
