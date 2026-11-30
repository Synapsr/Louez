"use client";

import { useState } from "react";

import { BadgePercent, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { usePricingNow } from "@/hooks/use-pricing-now";
import { Badge, Button, Input, Label, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { applyProductPromotion, cn, getProductPromotionStatus } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { ProductPromotionDateChips } from "./product-promotion-dates";

/** The reductions a merchant reaches for; any other is typed. */
const PERCENTAGE_SHORTCUTS = [10, 15, 20, 30, 50] as const;

/** As the product badges: running green, still to come blue, over grey. */
const PROMOTION_STATUS_VARIANTS = {
  active: "success",
  scheduled: "info",
  expired: "expired",
} as const;

interface ProductPromotionFieldProps {
  form: ProductFormComponentApi;
  values: ProductFormValues;
  disabled: boolean;
  currency: string;
  timezone?: string;
  showValidationErrors: boolean;
}

/**
 * The percentage is what gets edited, so it opens the line under the title,
 * next to the price it produces. Dates hide behind a chip and removal behind a
 * faint cross, in order of how rarely each is needed.
 */
export const ProductPromotionField = ({
  form,
  values,
  disabled,
  currency,
  timezone = "Europe/Paris",
  showValidationErrors,
}: ProductPromotionFieldProps) => {
  const t = useTranslations("dashboard.products.form.promotion");
  const formatMoney = useFormatMoney();
  const now = usePricingNow();
  // Focus the percentage only when the offer was just added, not on page load.
  const [justAdded, setJustAdded] = useState(false);
  const promotion = values.promotion;

  if (!promotion)
    // A blue link, as « Ajouter une remise » in the reservation form: an
    // optional extra, set apart from the fields by the rule above it.
    return (
      <div className="border-t pt-2.5">
        <Button
          type="button"
          variant="ghost"
          disabled={disabled}
          onClick={() => {
            setJustAdded(true);
            form.setFieldValue("promotion", { percentage: 0, startsOn: null, endsOn: null });
          }}
          className="text-primary-ink hover:text-primary-ink -ml-2.5 h-7 text-sm max-sm:h-11"
        >
          <Plus data-slot="icon" className="size-4" />
          {t("add")}
        </Button>
      </div>
    );

  const basePrice =
    Number(
      (values.pricingKind === "fixed" ? values.price : values.basePriceDuration.price).replace(
        ",",
        ".",
      ),
    ) || 0;
  const preview = applyProductPromotion(basePrice, { ...promotion, startsOn: null, endsOn: null });
  const invalidPercentage =
    showValidationErrors &&
    (!Number.isInteger(promotion.percentage) ||
      promotion.percentage < 1 ||
      promotion.percentage > 99);
  const invalidDates = Boolean(
    promotion.startsOn && promotion.endsOn && promotion.endsOn < promotion.startsOn,
  );

  const status = getProductPromotionStatus(promotion, timezone, now);

  return (
    // An inset of its own, as an accessory line (tinted, no border inside the
    // card): it reads as one removable thing, the bin in its corner.
    <div
      // The brand's soft blue (as the cards' step numbers): the offer stands out
      // from the plain fields around it, the white inputs pop on it.
      className="bg-primary/5 flex flex-col gap-4 rounded-xl p-4"
      data-slot="product-promotion-field"
    >
      {/* Header, as the card's own (« Tarification »): title, whether it
          applies today, the bin, and what it does as the subtitle. */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-lg"
          >
            <BadgePercent className="size-4" />
          </span>
          <p className="text-lg leading-none font-semibold">{t("title")}</p>
          {(status === "active" || status === "scheduled" || status === "expired") && (
            <Badge variant={PROMOTION_STATUS_VARIANTS[status]} size="sm">
              {t(status)}
            </Badge>
          )}
          {/* Red, as the app's other removals (Lagon: red ink, red wash on hover). */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="destructive"
                  size="icon-sm"
                  className="-me-1.5 ms-auto max-sm:size-11"
                  disabled={disabled}
                  aria-label={t("remove")}
                  onClick={() => {
                    setJustAdded(false);
                    form.setFieldValue("promotion", null);
                  }}
                />
              }
            >
              <Trash2 />
            </TooltipTrigger>
            <TooltipContent>{t("remove")}</TooltipContent>
          </Tooltip>
        </div>
        <p id="promotion-description" className="text-muted-foreground text-sm">
          {t("description")}
        </p>
      </div>

      {/* As « Prix forfaitaire | Caution » above it: the reduction, and what
          the customer pays meanwhile — the current price until one is typed. */}
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="product-promotion-percentage">{t("reduction")}</Label>
          <div className="relative">
            <Input
              id="product-promotion-percentage"
              name="promotion.percentage"
              type="text"
              inputMode="numeric"
              maxLength={2}
              placeholder="20"
              autoFocus={justAdded}
              value={promotion.percentage || ""}
              aria-invalid={invalidPercentage}
              aria-describedby={
                invalidPercentage ? "promotion-percentage-error" : "promotion-description"
              }
              disabled={disabled}
              className="pr-8 tabular-nums"
              onChange={(event) => {
                if (!/^\d*$/.test(event.target.value)) return;
                form.setFieldValue("promotion", {
                  ...promotion,
                  percentage: Number(event.target.value),
                });
              }}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 z-10 flex items-center text-muted-foreground">
              %
            </span>
          </div>
          {/* Shortcuts under the field: one click fills it, the one in force stays marked. */}
          <div className="flex flex-wrap gap-1.5">
            {PERCENTAGE_SHORTCUTS.map((value) => (
              <button
                key={value}
                type="button"
                disabled={disabled}
                aria-pressed={promotion.percentage === value}
                onClick={() => form.setFieldValue("promotion", { ...promotion, percentage: value })}
                className={cn(
                  "h-7 rounded-full border px-2.5 text-xs font-medium tabular-nums transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24 disabled:pointer-events-none disabled:opacity-64 max-sm:h-9 max-sm:px-3 max-sm:text-sm",
                  promotion.percentage === value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-input bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {value} %
              </button>
            ))}
          </div>
          {invalidPercentage && (
            <p id="promotion-percentage-error" className="text-sm text-destructive">
              {t("invalidPercentage")}
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          {/* Same label look as « Réduction »; it names a read-out, not a field. */}
          <Label render={<span />}>{t("discountedPrice")}</Label>
          <p
            aria-live="polite"
            className={cn(
              "flex min-h-9 items-center gap-2 text-sm tabular-nums",
              // An ended offer no longer changes the price: keep the figure, drop its weight.
              status === "expired" && "opacity-50",
            )}
          >
            {preview.promotion ? (
              <>
                <s className="text-muted-foreground">{formatMoney(basePrice, { currency })}</s>
                <span aria-hidden className="text-muted-foreground">→</span>
                <span className="text-base font-semibold">
                  {formatMoney(preview.subtotal, { currency })}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">
                {basePrice > 0 ? formatMoney(basePrice, { currency }) : "—"}
              </span>
            )}
          </p>
        </div>
      </div>

      {/* When it runs, as a sentence: « Début · Immédiatement », « Fin · Sans
          date de fin » until changed. */}
      <div className="flex flex-col gap-2">
        <ProductPromotionDateChips
          promotion={promotion}
          timezone={timezone}
          disabled={disabled}
          invalid={invalidDates}
          onChange={(next) => form.setFieldValue("promotion", next)}
        />
        {invalidDates && <p className="text-sm text-destructive">{t("invalidDates")}</p>}
      </div>

    </div>
  );
};
