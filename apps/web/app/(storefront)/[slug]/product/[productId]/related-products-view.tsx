"use client";

import { useTranslations } from "next-intl";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@louez/ui/components/carousel";
import { ProductCard } from "@/components/storefront/product/product-card";
import {
  buildProductHref,
  getQuickAddLimit,
} from "@/components/storefront/product/util.product-card";
import { SectionHeader } from "@/components/storefront/ui/section-header";

import type { StorefrontCatalogProduct } from "@/lib/storefront/storefront.types";

import type { ProductCardPeriod } from "@/components/storefront/product/util.product-card";

interface RelatedProductsProps {
  products: StorefrontCatalogProduct[];
  className?: string;
  period: ProductCardPeriod | null;
  onQuickAdd: (product: StorefrontCatalogProduct, limit: number | null) => void;
  getProductHref?: (product: StorefrontCatalogProduct) => string;
}

export const RelatedProductsView = ({
  products,
  className,
  period,
  onQuickAdd,
  getProductHref,
}: RelatedProductsProps) => {
  const t = useTranslations();

  if (products.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="related-products" className={className}>
      {/* Embla only takes over from `sm` up: phones get a plain two-column grid,
          so nothing is cropped at the edge and the page never scrolls sideways. */}
      <Carousel
        opts={{
          align: "start",
          containScroll: "trimSnaps",
          slidesToScroll: "auto",
          active: false,
          breakpoints: { "(min-width: 640px)": { active: true } },
        }}
        aria-labelledby="related-products"
      >
        <div className="mb-xxl flex items-center justify-between gap-xl">
          <SectionHeader
            id="related-products"
            level="h2"
            title={t("storefront.product.relatedProducts")}
            className="mb-zero sm:mb-zero"
          />
          <div className="hidden shrink-0 gap-m has-[button:not(:disabled)]:sm:flex">
            <CarouselPrevious
              aria-label={t("common.previous")}
              className="static size-10 translate-y-0"
            />
            <CarouselNext aria-label={t("common.next")} className="static size-10 translate-y-0" />
          </div>
        </div>
        <CarouselContent className="-ml-xl py-xs max-sm:flex-wrap max-sm:gap-y-xl">
          {products.map((product) => {
            const limit = getQuickAddLimit(product, null);
            return (
              <CarouselItem
                key={product.id}
                // Past the fourth card the mobile grid would outgrow the page it
                // belongs to; the carousel still holds them all from `sm` up.
                className="flex basis-1/2 pl-xl max-sm:nth-[n+5]:hidden lg:basis-1/4"
              >
                <ProductCard
                  product={product}
                  href={getProductHref?.(product) ?? buildProductHref(product, period)}
                  period={period}
                  onQuickAdd={limit !== undefined ? () => onQuickAdd(product, limit) : undefined}
                  className="w-full"
                />
              </CarouselItem>
            );
          })}
        </CarouselContent>
      </Carousel>
    </section>
  );
};
