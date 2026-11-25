"use client";

import { useState } from "react";

import { CalendarClock, CalendarX, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { usePricingNow } from "@/hooks/use-pricing-now";
import { Badge, Button, Input, Label } from "@louez/ui";
import { applyProductPromotion, cn, getProductPromotionStatus } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { ProductPromotionPeriod, type PromotionEdge } from "./product-promotion-dates";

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
  // « Programmer » opens the period calendar; once closed with a date, the
  // period reads as two fields under the reduction.
  const [isScheduling, setIsScheduling] = useState(false);
  const [calendarEdge, setCalendarEdge] = useState<PromotionEdge | null>(null);
  const hasDates = Boolean(promotion?.startsOn || promotion?.endsOn);
  const showDates = isScheduling || hasDates;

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
          className="text-primary hover:text-primary -ml-2.5 h-7 text-sm max-sm:h-11"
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
    <div className="flex flex-col gap-4 border-t pt-3" data-slot="product-promotion-field">
      {/* Header, as the card's own (« Tarification »): title, whether it
          applies today, and what it does as the subtitle. */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Label
            htmlFor="product-promotion-percentage"
            // `sm:` too: the Label sets `sm:text-sm/4`, which would win from tablets up.
            className="text-lg leading-none font-semibold sm:text-lg sm:leading-none"
          >
            {t("title")}
          </Label>
          {(status === "active" || status === "scheduled" || status === "expired") && (
            <Badge variant={PROMOTION_STATUS_VARIANTS[status]} size="sm">
              {t(status)}
            </Badge>
          )}
        </div>
        <p id="promotion-description" className="text-muted-foreground text-sm">
          {t("description")}
        </p>
      </div>

      {/* The reduction, and the price it gives right beside it. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-20">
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

      {/* When it runs: from now and with no end, unless days are picked. */}
      {showDates && (
        <div className="flex flex-col gap-2">
          <ProductPromotionPeriod
            promotion={promotion}
            timezone={timezone}
            disabled={disabled}
            invalid={invalidDates}
            onChange={(next) => form.setFieldValue("promotion", next)}
            calendarEdge={calendarEdge}
            onCalendarEdgeChange={(edge) => {
              setCalendarEdge(edge);
              // Closed without a single date: nothing is programmed after all.
              if (edge === null && !hasDates) setIsScheduling(false);
            }}
          />
          {invalidDates && <p className="text-sm text-destructive">{t("invalidDates")}</p>}
        </div>
      )}

      {/* The block's actions, together at its end: dates on or off, then the
          offer itself. Most offers run from now with no end, so the dates
          wait behind « Programmer ». */}
      <div className="-ms-2.5 flex flex-wrap items-center gap-x-1 gap-y-1">
        {showDates ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            // Taking the dates off stays quiet, as a step back.
            className="text-muted-foreground max-sm:h-11"
            disabled={disabled}
            onClick={() => {
              setIsScheduling(false);
              setCalendarEdge(null);
              form.setFieldValue("promotion", { ...promotion, startsOn: null, endsOn: null });
            }}
          >
            <CalendarX data-slot="icon" className="size-4" />
            {t("clearDates")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            // A blue link, as the card's other additions.
            className="text-primary hover:text-primary max-sm:h-11"
            disabled={disabled}
            onClick={() => {
              setIsScheduling(true);
              setCalendarEdge("start");
            }}
          >
            <CalendarClock data-slot="icon" className="size-4" />
            {t("schedule")}
          </Button>
        )}
        {/* Red, as the app's other removals (Lagon: red ink, red wash on hover). */}
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="max-sm:h-11"
          disabled={disabled}
          onClick={() => {
            setJustAdded(false);
            setIsScheduling(false);
            setCalendarEdge(null);
            form.setFieldValue("promotion", null);
          }}
        >
          <Trash2 data-slot="icon" className="size-4" />
          {t("remove")}
        </Button>
      </div>
    </div>
  );
};
