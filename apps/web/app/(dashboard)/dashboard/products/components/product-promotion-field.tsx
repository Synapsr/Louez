"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { usePricingNow } from "@/hooks/use-pricing-now";
import { Badge, Input, Switch } from "@louez/ui";
import { applyProductPromotion, cn, getProductPromotionStatus } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { ProductPromotionDateChips } from "./product-promotion-dates";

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
 * A promotion is switched on and off from its title, as « Requis » on an
 * accessory: one gesture to add it and to take it off. On, the percentage
 * comes first, next to the price it produces, then when it runs.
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

  // Switched off then on again before saving, the offer comes back as it was.
  const [lastPromotion, setLastPromotion] = useState(promotion);

  const toggle = (on: boolean) => {
    if (on) {
      setJustAdded(true);
      form.setFieldValue(
        "promotion",
        lastPromotion ?? { percentage: 0, startsOn: null, endsOn: null },
      );
    } else {
      setJustAdded(false);
      setLastPromotion(promotion);
      form.setFieldValue("promotion", null);
    }
  };

  // Header, as the card's own (« Tarification »): title, whether it applies
  // today, the switch, and what it does as the subtitle.
  const header = (status?: "active" | "scheduled" | "expired") => (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <p id="promotion-title" className="text-lg leading-none font-semibold">
          {t("title")}
        </p>
        {status && (
          <Badge variant={PROMOTION_STATUS_VARIANTS[status]} size="sm">
            {t(status)}
          </Badge>
        )}
        <Switch
          aria-labelledby="promotion-title"
          aria-describedby="promotion-description"
          checked={promotion !== null}
          onCheckedChange={toggle}
          disabled={disabled}
          className="ms-auto"
        />
      </div>
      <p id="promotion-description" className="text-muted-foreground text-sm">
        {t("description")}
      </p>
    </div>
  );

  if (!promotion) {
    return <div className="border-t pt-3">{header()}</div>;
  }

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
    <div className="flex flex-col gap-4 border-t pt-3" data-slot="product-promotion-field">
      {header(status === "active" || status === "scheduled" || status === "expired" ? status : undefined)}

      {/* The reduction, and the price it gives right beside it. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-20">
            <Input
              id="product-promotion-percentage"
              name="promotion.percentage"
              aria-label={t("reduction")}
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
              className="pr-7 tabular-nums"
              onChange={(event) => {
                if (!/^\d*$/.test(event.target.value)) return;
                form.setFieldValue("promotion", {
                  ...promotion,
                  percentage: Number(event.target.value),
                });
              }}
            />
            <span className="pointer-events-none absolute inset-y-0 right-2.5 z-10 flex items-center text-xs text-muted-foreground">
              %
            </span>
          </div>
          {preview.promotion && (
            <p
              className={cn(
                "flex items-baseline gap-1.5 text-sm tabular-nums",
                // An ended offer no longer changes the price: keep the figure, drop its weight.
                status === "expired" && "opacity-50",
              )}
              aria-live="polite"
            >
              <s className="text-muted-foreground">{formatMoney(basePrice, { currency })}</s>
              <span className="font-semibold">{formatMoney(preview.subtotal, { currency })}</span>
            </p>
          )}
        </div>
        {invalidPercentage && (
          <p id="promotion-percentage-error" className="text-sm text-destructive">
            {t("invalidPercentage")}
          </p>
        )}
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
