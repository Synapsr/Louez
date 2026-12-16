"use client";

import type { CSSProperties, ReactNode } from "react";

import { useTranslations } from "next-intl";

import { Badge, Label } from "@louez/ui";
import { CheckIcon, CircleIcon } from "@louez/ui/icons";
import { cn, priceDurationToMinutes } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/storefront/ui/price";
import { useProductCardPricing } from "@/components/storefront/product/use-product-card-pricing";
import type { StorefrontCatalogProduct } from "@/lib/storefront/storefront.types";
import {
  DEFAULT_STORE_THEME,
  getStoreThemeVariables,
  type StoreThemeInput,
} from "@/lib/theme/util.store-theme";

import type { Category, ProductFormValues } from "../types";

interface ProductFormSummaryPanelProps {
  watchedValues: ProductFormValues;
  imagesPreviews: string[];
  /** Kept for the callers: the catalog card shows no category. */
  selectedCategories?: Category[];
  priceLabel?: string;
  currency?: string;
  /** The store's colour and mode, so the card reads as on the storefront. */
  storeTheme?: StoreThemeInput | null;
  /** What to know about the part being filled, between the card and the progress. */
  help?: ReactNode;
}

interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
  required?: boolean;
}

type ThemeStyle = CSSProperties & Record<`--${string}`, string>;

/** What the Progression marks « Requis »: a name and a base price. The create
 *  button waits for both. */
export function isProductFormReadyToCreate(values: ProductFormValues): boolean {
  const price =
    values.pricingKind === "fixed"
      ? values.price || ""
      : values.basePriceDuration?.price || values.price || "";
  return values.name.trim().length >= 2 && isValidPrice(price);
}

function isValidPrice(raw: string | undefined): boolean {
  const value = (raw ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return false;
  return Number.parseFloat(value) > 0;
}

/**
 * The product as the catalog shows it: the storefront card's own layout
 * (components/storefront/product/product-card.tsx, without its link and
 * quick add) and pricing, in the store's colours. Before a name or a price
 * is typed, a grey bar and « — » stand in, never « 0,00 € ».
 */
function StoreCatalogCardPreview({
  product,
  hasName,
  hasPrice,
}: {
  product: StorefrontCatalogProduct;
  hasName: boolean;
  hasPrice: boolean;
}) {
  const pricing = useProductCardPricing(product);

  return (
    <article className="group relative" data-slot="product-card-preview">
      <div
        className={cn(
          "relative flex h-full flex-col gap-m",
          "corner-xl",
          "text-left",
          "shadow-card bg-card",
        )}
      >
        <div className="p-xs pb-zero">
          <div className="bg-muted relative aspect-4/3 overflow-hidden corner-l shadow-hairline">
            <ProductImage
              src={product.images?.[0]}
              alt={product.name}
              sizes="320px"
              inset={false}
              containerClassName="absolute inset-0 rounded-none"
            />
            {pricing.promoPercent > 0 && hasPrice ? (
              <div className="pointer-events-none absolute top-2 left-2">
                <Badge variant="promo" className="shadow-card">
                  -{pricing.promoPercent}%
                </Badge>
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col gap-xs px-m pb-m">
          {hasName ? (
            <h3 className="line-clamp-1 text-body-m font-medium sm:text-body-l">{product.name}</h3>
          ) : (
            <span aria-hidden className="bg-muted my-xs block h-4 w-2/3 corner-s" />
          )}
          {hasPrice ? (
            <Price
              amount={pricing.amount}
              compareAt={pricing.compareAt}
              per={pricing.per}
              label={pricing.label}
              size="md"
            />
          ) : (
            <span className="text-body-l font-heavy">
              —
              {pricing.per || pricing.label ? (
                <span className="text-muted-foreground ms-xs text-body-s font-regular">
                  {pricing.per ? `/ ${pricing.per}` : pricing.label}
                </span>
              ) : null}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

export function ProductFormSummaryPanel({
  watchedValues,
  imagesPreviews,
  storeTheme,
  help,
}: ProductFormSummaryPanelProps) {
  const t = useTranslations("dashboard.products.form");

  // Fixed pricing owns the flat `price` field; base rate values linger in the
  // form state after a mode switch and must not leak into the preview.
  const isFixedPricing = watchedValues.pricingKind === "fixed";
  const basePrice = isFixedPricing
    ? watchedValues.price || ""
    : watchedValues.basePriceDuration?.price || watchedValues.price || "";
  const descriptionText = (watchedValues.description || "").replace(/<[^>]*>/g, "").trim();
  const name = watchedValues.name.trim();

  // The form's values in the shape the storefront prices a card from.
  const previewProduct: StorefrontCatalogProduct = {
    id: "product-form-preview",
    name,
    images: imagesPreviews.length > 0 ? [imagesPreviews[0]] : null,
    price: basePrice.replace(",", ".") || "0",
    quantity: null,
    pricingKind: watchedValues.pricingKind,
    basePeriodMinutes:
      isFixedPricing || !watchedValues.basePriceDuration
        ? null
        : priceDurationToMinutes(
            watchedValues.basePriceDuration.duration,
            watchedValues.basePriceDuration.unit,
          ),
    pricingTiers: isFixedPricing
      ? []
      : (watchedValues.rateTiers ?? []).map((tier, index) => ({
          id: `preview-tier-${index}`,
          minDuration: null,
          discountPercent: null,
          period: priceDurationToMinutes(tier.duration, tier.unit),
          price: tier.price.replace(",", "."),
          displayOrder: index,
        })),
    promotion: watchedValues.promotion ?? null,
  };

  const theme = storeTheme ?? DEFAULT_STORE_THEME;
  const themeVariables = getStoreThemeVariables(theme);
  // Runtime tenant colour: the storefront shell sets the same variables.
  // `--color-border` is resolved where Tailwind declares it, outside this
  // frame: re-read it here so the hairlines follow the store's mode.
  const themeStyle: ThemeStyle = {
    ...themeVariables,
    "--color-border": "var(--border)",
  };

  const checklist: ChecklistItem[] = [
    { key: "name", label: t("name"), done: name.length >= 2, required: true },
    {
      key: "price",
      label: isFixedPricing ? t("fixedPrice") : t("baseRate"),
      done: isValidPrice(basePrice),
      required: true,
    },
    { key: "photos", label: t("photos"), done: imagesPreviews.length > 0 },
    { key: "description", label: t("description"), done: descriptionText.length > 0 },
    {
      key: "category",
      label: t("categories"),
      done: (watchedValues.categoryIds?.length ?? 0) > 0,
    },
    { key: "deposit", label: t("deposit"), done: isValidPrice(watchedValues.deposit ?? "") },
  ];
  const doneCount = checklist.filter((item) => item.done).length;

  return (
    // Flat on the page, as the form beside it: a title, a line, then the card.
    <section className="space-y-xl">
      <div className="space-y-xxs">
        <h2 className="text-body-l font-heavy">{t("previewTitle")}</h2>
        <p className="text-muted-foreground text-body-m">{t("previewDescription")}</p>
      </div>
      <div className="space-y-xxl">
        {/* The card alone, in the store's palette (`.dark` or `.light`
            re-declares it on this subtree): no frame of its own around it. */}
        <div
          style={themeStyle}
          className={cn("text-foreground", theme.mode === "dark" ? "dark" : "light")}
        >
          <StoreCatalogCardPreview
            product={previewProduct}
            hasName={name.length > 0}
            hasPrice={isValidPrice(basePrice)}
          />
        </div>

        {help}

        {/* Completeness, as one line of pills: the column fits the screen. */}
        <div className="space-y-m">
          <div className="flex items-center justify-between">
            <Label render={<span />}>{t("summary.checklistTitle")}</Label>
            <span className="text-muted-foreground text-body-s tabular-nums">
              {doneCount}/{checklist.length}
            </span>
          </div>
          <ul className="flex flex-wrap gap-s">
            {checklist.map((item) => (
              <li
                key={item.key}
                className={cn(
                  "inline-flex h-6 items-center gap-xs",
                  "corner-full px-m",
                  "text-body-s font-medium",
                  item.done
                    ? "bg-success/10 text-success"
                    : item.required
                      ? "bg-warning/10 text-warning-ink ring-1 ring-warning/30"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {item.done ? (
                  <CheckIcon aria-hidden className="size-3 shrink-0" />
                ) : (
                  <CircleIcon aria-hidden className="size-3 shrink-0 opacity-60" />
                )}
                {item.label}
                {item.required && !item.done ? (
                  <span className="font-heavy">· {t("summary.required")}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
