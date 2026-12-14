import { StoreIcon, TruckIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";

import type { ProductDeliveryMode } from "@louez/types";
import { Badge } from "@louez/ui";
import { getProductDeliveryBadge } from "@louez/utils";

import { useStoreDeliveryAvailability } from "@/contexts/store-context";

interface ProductDeliveryBadgeProps {
  deliveryMode: ProductDeliveryMode | null | undefined;
  className?: string;
}

/**
 * "Pickup only" or "Delivery required" on a product that sets its own, in a
 * store that lets it (`getProductDeliveryBadge`); nothing otherwise.
 */
export const ProductDeliveryBadge = ({ deliveryMode, className }: ProductDeliveryBadgeProps) => {
  const t = useTranslations("storefront.product.deliveryBadge");
  const badge = getProductDeliveryBadge(deliveryMode, useStoreDeliveryAvailability());
  if (!badge) return null;

  const Icon = badge === "pickup_only" ? StoreIcon : TruckIcon;
  return (
    <Badge variant="secondary" className={className} data-slot="product-delivery-badge">
      <Icon aria-hidden className="text-muted-foreground" />
      {badge === "pickup_only" ? t("pickupOnly") : t("deliveryOnly")}
    </Badge>
  );
};
