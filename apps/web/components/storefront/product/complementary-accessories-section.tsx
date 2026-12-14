"use client";

import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn, isFixedPriceProduct, pricingModeToMinutes } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/storefront/ui/price";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { usePeriodLabel } from "@/hooks/use-period-label";
import type { AccessoryLink } from "@/lib/storefront/storefront.types";
import { parseStorefrontDecimal } from "@/lib/utils/util.storefront-product-pricing";

interface ComplementaryAccessoriesSectionProps {
  accessories: AccessoryLink[];
  selectedIds: ReadonlySet<string>;
  onToggle: (id: string) => void;
  getAccessoryHref?: (accessory: AccessoryLink) => string;
  className?: string;
}

const CARD_IMAGE_SIZES = "(max-width: 639px) 50vw, (max-width: 1023px) 33vw, 25vw";

/**
 * Dedicated optional accessories grid placed right above Related Products.
 * Visitors can toggle extras in 1 click without leaving the product page,
 * while still being able to click the photo or title to view details.
 */
export const ComplementaryAccessoriesSection = ({
  accessories,
  selectedIds,
  onToggle,
  getAccessoryHref,
  className,
}: ComplementaryAccessoriesSectionProps) => {
  const t = useTranslations("storefront.product");
  const formatPeriodLabel = usePeriodLabel();

  if (accessories.length === 0) {
    return null;
  }

  const priceSuffix = (accessory: AccessoryLink) =>
    isFixedPriceProduct(accessory)
      ? { label: t("fixedPricingLabel") }
      : {
          per: formatPeriodLabel(
            accessory.basePeriodMinutes && accessory.basePeriodMinutes > 0
              ? accessory.basePeriodMinutes
              : pricingModeToMinutes(accessory.pricingMode ?? "day"),
          ),
        };

  return (
    <section
      id="complementary-accessories"
      aria-labelledby="complementary-accessories-heading"
      className={cn("scroll-mt-24", className)}
    >
      <SectionHeader
        id="complementary-accessories-heading"
        level="h2"
        title={t("complementaryAccessories.title")}
        description={t("complementaryAccessories.description")}
      />

      <div className="grid grid-cols-2 gap-l sm:grid-cols-3 md:gap-xl lg:grid-cols-4">
        {accessories.map((accessory) => {
          const selected = selectedIds.has(accessory.id);
          const href =
            getAccessoryHref?.(accessory) ?? `/product/${accessory.slug ?? accessory.id}`;
          const amount = parseStorefrontDecimal(accessory.price) ?? 0;

          return (
            <article
              key={accessory.id}
              data-slot="complementary-accessory-card"
              data-product-id={accessory.id}
              className={cn(
                // The product card's shell: a hairline that darkens under the pointer, no elevation.
                "group relative flex h-full flex-col gap-m corner-xl bg-card p-xs transition-shadow duration-200",
                selected
                  ? "ring-2 ring-primary"
                  : "ring-1 ring-border hover:ring-foreground/16",
              )}
            >
              <StorefrontLink
                href={href}
                aria-label={accessory.name}
                className="relative block aspect-4/3 overflow-hidden corner-l bg-muted shadow-hairline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ProductImage
                  src={accessory.images?.[0] ?? null}
                  alt={accessory.name}
                  sizes={CARD_IMAGE_SIZES}
                  inset={false}
                  containerClassName="absolute inset-0 rounded-none"
                  className="motion-safe:transition-[opacity,scale] motion-safe:duration-400 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
                />
              </StorefrontLink>

              <div className="flex flex-1 flex-col gap-m px-s pb-s">
                <div className="flex flex-1 flex-col gap-xs">
                  <h3 className="line-clamp-2 text-body-m font-medium">
                    <StorefrontLink
                      href={href}
                      className="hover:underline focus-visible:underline focus-visible:outline-none"
                    >
                      {accessory.name}
                    </StorefrontLink>
                  </h3>
                  <Price amount={amount} size="sm" showFreeBadge {...priceSuffix(accessory)} />
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant={selected ? "default" : "outline"}
                  aria-pressed={selected}
                  onClick={() => onToggle(accessory.id)}
                  className="w-full"
                >
                  {selected ? (
                    <>
                      <Check aria-hidden="true" className="size-4" />
                      {t("complementaryAccessories.selected")}
                    </>
                  ) : (
                    <>
                      <Plus aria-hidden="true" className="size-4" />
                      {t("complementaryAccessories.add")}
                    </>
                  )}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
