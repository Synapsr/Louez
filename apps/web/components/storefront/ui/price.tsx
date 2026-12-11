"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatMoney } from "@/hooks/use-format-money";

type PriceSize = "sm" | "md" | "lg" | "xl";
type PriceTone = "default" | "primary";

interface PriceProps {
  amount: number;
  /**
   * Price before discount, struck through. The caller applies the store's
   * display cap (`useDiscountVisibility`) before passing it: above the cap
   * only the discounted price shows.
   */
  compareAt?: number | null;
  /** Billing period label ("jour", "3 jours"); rendered as "/ jour". */
  per?: string | null;
  /** Plain suffix without the slash ("Forfait", "TTC"). */
  label?: string | null;
  size?: PriceSize;
  /** `primary` is for the one total that matters on the screen. */
  tone?: PriceTone;
  /** An amount held in another currency than the store's (`useFormatMoney`). */
  currency?: string;
  /** Render a "Free" badge instead of "€0.00" when `amount === 0`. */
  showFreeBadge?: boolean;
  /** Custom badge text when `showFreeBadge` is active (e.g. "Included"). */
  freeLabel?: string;
  className?: string;
}

const AMOUNT_CLASS_NAMES: Record<PriceSize, string> = {
  sm: "text-body-m",
  md: "text-body-l",
  lg: "text-body-xl",
  xl: "text-body-xxl",
};

const SUFFIX_CLASS_NAMES: Record<PriceSize, string> = {
  sm: "text-body-s",
  md: "text-body-s",
  lg: "text-body-m",
  xl: "text-body-m",
};

/**
 * The one way a price is written on the storefront: store currency, visitor
 * locale, tabular digits, muted suffix. Cards use `md`, the product summary
 * `xl`, cart lines `sm`.
 */
export const Price = ({
  amount,
  compareAt,
  per,
  label,
  size = "md",
  tone = "default",
  currency,
  showFreeBadge = false,
  freeLabel,
  className,
}: PriceProps) => {
  const formatMoney = useFormatMoney();
  const t = useTranslations("storefront.product");
  const suffix = per ? `/ ${per}` : label;

  if (showFreeBadge && amount === 0) {
    return (
      <span className={cn("inline-flex items-center", className)} data-slot="price">
        <Badge variant="tertiary">{freeLabel ?? t("free")}</Badge>
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-baseline gap-x-xs tabular-nums",
        tone === "primary" ? "text-primary" : "text-foreground",
        className,
      )}
      data-slot="price"
    >
      {compareAt != null && compareAt > amount ? (
        <s className={cn("font-regular text-muted-foreground", SUFFIX_CLASS_NAMES[size])}>
          {formatMoney(compareAt, { currency })}
        </s>
      ) : null}
      <data value={amount} className={cn("font-heavy", AMOUNT_CLASS_NAMES[size])}>
        {formatMoney(amount, { currency })}
      </data>
      {suffix ? (
        <span className={cn("font-regular text-muted-foreground", SUFFIX_CLASS_NAMES[size])}>
          {suffix}
        </span>
      ) : null}
    </span>
  );
};
