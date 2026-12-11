"use client";

import { CircleHelp } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Tooltip, TooltipPopup, TooltipTrigger } from "@louez/ui";
import { isFixedPriceProduct, pricingModeToMinutes } from "@louez/utils";

import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/storefront/ui/price";

import type { AccessoryLink } from "@/lib/storefront/storefront.types";
import {
  getRequiredAccessoryUnitQuantity,
  selectRequiredAccessories,
} from "@/lib/utils/cart-required-accessories";
import { parseStorefrontDecimal } from "@/lib/utils/util.storefront-product-pricing";

import { usePeriodLabel } from "@/hooks/use-period-label";

interface ExtrasListProps {
  accessories: AccessoryLink[];
  /** Units of the parent product, to size the required rows. */
  quantity: number;
  /** Show the "Included with this rental" label above the list (default true). */
  showHeading?: boolean;
}

/**
 * Read-only list of required accessories shown inside the booking card:
 * never toggleable, with a clear label that they are included with the rental,
 * their price (or an "Included" badge at 0 €), and a shortage badge if stock
 * runs short for the requested quantity.
 */
export const ExtrasList = ({
  accessories,
  quantity,
  showHeading = true,
}: ExtrasListProps) => {
  const t = useTranslations("storefront.product");
  const formatPeriodLabel = usePeriodLabel();
  const required = selectRequiredAccessories(accessories);

  if (required.length === 0) {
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
    <div className="flex flex-col gap-s">
      {showHeading ? (
        <p className="text-body-s font-medium text-muted-foreground">
          {t("booking.includedWithRental")}
        </p>
      ) : null}
      <ul className="flex flex-col gap-s" aria-label={t("booking.includedWithRental")}>
        {required.map((accessory) => {
          const units = getRequiredAccessoryUnitQuantity(accessory) * quantity;
          const isShort = accessory.quantity !== null && accessory.quantity < units;
          const unitPrice = parseStorefrontDecimal(accessory.price) ?? 0;
          return (
            <li key={accessory.id} className="flex min-h-9 items-center gap-l text-body-m">
              <ProductImage
                src={accessory.images?.[0] ?? null}
                alt=""
                sizes="40px"
                containerClassName="size-10 shrink-0 rounded-lg"
              />
              <span className="flex min-w-0 flex-1 items-center gap-xs">
                <span className="min-w-0 truncate">
                  {accessory.name}
                  {units > 1 ? <span className="text-muted-foreground"> ×{units}</span> : null}
                </span>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={t("booking.requiredHelp")}
                    className="inline-flex size-6 shrink-0 items-center justify-center corner-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CircleHelp aria-hidden="true" className="size-3.5" />
                  </TooltipTrigger>
                  <TooltipPopup className="max-w-64">{t("booking.requiredHelp")}</TooltipPopup>
                </Tooltip>
              </span>
              {isShort ? (
                <Badge variant="failed">{t("booking.shortage")}</Badge>
              ) : unitPrice > 0 ? (
                <Price amount={unitPrice} size="sm" {...priceSuffix(accessory)} />
              ) : (
                <Badge variant="tertiary">{t("booking.included")}</Badge>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};
