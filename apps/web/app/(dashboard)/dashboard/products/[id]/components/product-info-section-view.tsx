"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";
import { FileText, Package, Pencil } from "lucide-react";

import { Badge, Card, CardContent, CardHeader, CardTitle, Separator } from "@louez/ui";
import {
  applyProductPromotion,
  formatCurrency,
  getProductPromotionStatus,
  pricingModeToMinutes,
} from "@louez/utils";
import type { PricingKind, ProductPromotion } from "@louez/types";

import { ProductImage } from "@/components/product/product-image";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { formatDate } from "@/lib/utils";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { usePeriodLabel } from "@/hooks/use-period-label";

import { ProductImageGallery } from "./product-image-gallery";
import { ProductPricingTiersTable } from "./product-pricing-tiers-table";

interface ProductInfoSectionPricingTier {
  id: string;
  period: number | null;
  minDuration: number | null;
  discountPercent: string | null;
  price: string | null;
}

interface ProductInfoSectionSeasonalPricing {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  price: string;
}

interface ProductInfoSectionAccessory {
  id: string;
  accessory: {
    id: string;
    name: string;
    price: string;
    images: string[] | null;
  };
}

interface ProductInfoSectionProduct {
  /** Editor HTML, sanitised on the server (`ProductInfoSection`): the parser stays out of the browser. */
  descriptionHtml: string | null;
  price: string;
  pricingKind?: PricingKind;
  basePeriodMinutes?: number | null;
  promotion?: ProductPromotion | null;
  pricingMode: "hour" | "day" | "week";
  images: string[] | null;
  pricingTiers: ProductInfoSectionPricingTier[];
  seasonalPricings: ProductInfoSectionSeasonalPricing[];
  accessories: ProductInfoSectionAccessory[];
}

export interface ProductInfoSectionProps {
  product: ProductInfoSectionProduct;
  currency: string;
  timezone?: string;
  readOnly?: boolean;
  /** Opens the edit form on its pricing card; no link without it. */
  editPricingHref?: string;
}

export const ProductInfoSectionView = ({
  product,
  currency,
  timezone,
  readOnly = false,
  editPricingHref,
}: ProductInfoSectionProps) => {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.detail.info");
  const tForm = useTranslations("dashboard.products.form");
  const periodLabel = usePeriodLabel();
  const basePeriodMinutes =
    product.basePeriodMinutes ?? pricingModeToMinutes(product.pricingMode);
  const now = new Date();
  const promotionStatus = getProductPromotionStatus(product.promotion, timezone, now);
  const activePromotion = promotionStatus === "active" ? product.promotion : null;
  const price = applyProductPromotion(parseFloat(product.price), activePromotion, timezone, now);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m text-body-l">
          <FileText className="h-4 w-4" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-xxl">
        {/* Description */}
        <div>
          {product.descriptionHtml ? (
            <div
              className="prose prose-sm dark:prose-invert prose-headings:text-foreground prose-a:text-primary prose-p:my-m prose-ul:my-m prose-ol:my-m prose-li:my-zero prose-h1:text-body-xl prose-h2:text-body-l prose-h3:text-body-l max-w-none text-body-m text-muted-foreground wrap-break-word [&_a]:break-all **:min-w-0"
              dangerouslySetInnerHTML={{ __html: product.descriptionHtml }}
            />
          ) : (
            <p className="text-body-m text-muted-foreground">{t("noDescription")}</p>
          )}
        </div>

        <Separator />

        {/* Pricing */}
        <div className="space-y-l">
          <div className="flex flex-wrap items-baseline gap-x-m gap-y-xs tabular-nums">
            {price.promotion && (
              <s className="text-body-m text-muted-foreground">
                {formatCurrency(price.promotion.originalSubtotal, currency, formatLocale)}
              </s>
            )}
            <p className="text-body-l font-heavy">
              {formatCurrency(price.subtotal, currency, formatLocale)}
            </p>
            <span className="text-body-m text-muted-foreground">
              {product.pricingKind === "fixed"
                ? tForm("fixedPrice")
                : `/ ${periodLabel(basePeriodMinutes)}`}
            </span>
            {price.promotion && <Badge variant="promo">−{price.promotion.percentage}%</Badge>}
            {editPricingHref && !readOnly && (
              <Link
                href={editPricingHref}
                className="text-primary ms-auto inline-flex items-center gap-s self-center corner-s text-body-m font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none pointer-coarse:min-h-11"
              >
                <Pencil className="size-3.5" />
                {t("editPricing")}
              </Link>
            )}
          </div>
          {product.promotion && (
            <div className="flex flex-wrap items-center gap-x-m gap-y-xs text-body-s text-muted-foreground">
              <span>
                {tForm("promotion.title")}
                {!activePromotion && ` −${product.promotion.percentage}%`}
              </span>
              <Badge variant="secondary" size="sm">
                {tForm(`promotion.${promotionStatus}`)}
              </Badge>
              {(product.promotion.startsOn || product.promotion.endsOn) && (
                <span>
                  {product.promotion.startsOn
                    ? formatDate(product.promotion.startsOn, undefined, formatLocale)
                    : tForm("promotion.immediately")}
                  {" – "}
                  {product.promotion.endsOn
                    ? formatDate(product.promotion.endsOn, undefined, formatLocale)
                    : tForm("promotion.noEnd")}
                </span>
              )}
            </div>
          )}

          <ProductPricingTiersTable
            tiers={product.pricingTiers}
            currency={currency}
            promotion={activePromotion}
            timezone={timezone}
          />

          {product.seasonalPricings.length > 0 && (
            <div className="space-y-s">
              <p className="text-body-s font-medium text-muted-foreground">{t("seasonalPricing")}</p>
              <ul className="space-y-xs text-body-m">
                {product.seasonalPricings.map((season) => {
                  const seasonalPrice = applyProductPromotion(
                    parseFloat(season.price),
                    activePromotion,
                    timezone,
                    now,
                  );
                  return (
                    <li
                      key={season.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-m gap-y-xxs"
                    >
                      <span className="min-w-0">
                        {season.name} · {formatDate(season.startDate, undefined, formatLocale)} –{" "}
                        {formatDate(season.endDate, undefined, formatLocale)}
                      </span>
                      <span className="flex items-baseline gap-m tabular-nums">
                        {seasonalPrice.promotion && (
                          <s className="text-body-s text-muted-foreground">
                            {formatCurrency(
                              seasonalPrice.promotion.originalSubtotal,
                              currency,
                              formatLocale,
                            )}
                          </s>
                        )}
                        <span className="font-medium">
                          {formatCurrency(seasonalPrice.subtotal, currency, formatLocale)}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <Separator />

        {/* Accessories */}
        <div className="space-y-l">
          <p className="text-body-m font-medium">{t("accessories")}</p>
          {product.accessories.length === 0 ? (
            <p className="text-body-m text-muted-foreground">{t("noAccessories")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-l sm:grid-cols-3">
              {product.accessories.map((link) => {
                const accessoryImage = link.accessory.images?.[0];
                return (
                  <Link
                    key={link.id}
                    href={
                      readOnly
                        ? "/demos/landing/products-list"
                        : `/dashboard/products/${link.accessory.id}`
                    }
                    prefetch={readOnly ? false : undefined}
                    onClick={readOnly ? (event) => event.preventDefault() : undefined}
                    className="group overflow-hidden corner-m edge-s transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <ProductImage
                      src={accessoryImage}
                      alt={link.accessory.name}
                      sizes="120px"
                      inset={false}
                      className="transition-transform group-hover:scale-[1.02]"
                      containerClassName="w-full rounded-none"
                    />
                    <div className="p-m">
                      <p className="truncate text-body-s font-medium">{link.accessory.name}</p>
                      <p className="text-body-s text-muted-foreground">
                        {formatCurrency(parseFloat(link.accessory.price), currency, formatLocale)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Image gallery */}
        {product.images && product.images.length > 0 && (
          <>
            <Separator />
            <ProductImageGallery images={product.images} readOnly={readOnly} />
          </>
        )}

        {product.images?.length === 0 && (
          <DashboardEmptyState icon={Package} description={t("noImages")} className="py-xxl" />
        )}
      </CardContent>
    </Card>
  );
};
