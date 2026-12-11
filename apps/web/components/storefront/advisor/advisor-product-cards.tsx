"use client";

import Image from "next/image";

import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PricingKind } from "@louez/types";
import { isFixedPriceProduct } from "@louez/utils";

import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { useFormatMoney } from "@/hooks/use-format-money";
import { canOptimizeImage } from "@/lib/storage/image-optimizer";

export interface AdvisorRecommendedProduct {
  id: string;
  name: string;
  price: string;
  pricingKind?: PricingKind | null;
  pricingMode: "hour" | "day" | "week" | null;
  image: string | null;
}

interface AdvisorProductCardsProps {
  products: AdvisorRecommendedProduct[];
}

/** Renders a recommend_products tool result as tappable product cards. */
export const AdvisorProductCards = ({ products }: AdvisorProductCardsProps) => {
  const t = useTranslations("storefront.product");
  const formatMoney = useFormatMoney();

  if (products.length === 0) return null;

  return (
    <div className="my-m flex flex-col gap-m">
      {products.map((product) => (
        <StorefrontLink
          key={product.id}
          href={`/product/${product.id}`}
          className="flex min-h-11 items-center gap-l corner-m edge-s bg-background p-m transition-colors hover:bg-muted"
        >
          <div className="relative size-14 shrink-0 overflow-hidden corner-m bg-muted">
            {product.image ? (
              <Image
                src={product.image}
                unoptimized={!canOptimizeImage(product.image)}
                alt=""
                fill
                sizes="56px"
                className="object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center">
                <ImageIcon aria-hidden className="size-5 text-muted-foreground" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-body-m font-medium text-foreground">{product.name}</p>
            <p className="text-body-s text-muted-foreground tabular-nums">
              {formatMoney(Number(product.price))}
              {isFixedPriceProduct(product)
                ? ` · ${t("fixedPricingLabel")}`
                : product.pricingMode
                  ? ` / ${t(`pricingUnit.${product.pricingMode}.singular`)}`
                  : null}
            </p>
          </div>
        </StorefrontLink>
      ))}
    </div>
  );
};
