import { StoreIcon, TruckIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";

import type { ProductDeliveryMode } from "@louez/types";
import { Badge } from "@louez/ui";
import { getProductDeliveryBadge } from "@louez/utils";

interface ProductDeliveryBadgeProps {
  deliveryMode: ProductDeliveryMode | null | undefined;
  className?: string;
}

/** "Pickup only" or "Delivery required" on a product that sets its own; nothing otherwise. */
export const ProductDeliveryBadge = ({ deliveryMode, className }: ProductDeliveryBadgeProps) => {
  const t = useTranslations("storefront.product.deliveryBadge");
  const badge = getProductDeliveryBadge(deliveryMode);
  if (!badge) return null;

  const Icon = badge === "pickup_only" ? StoreIcon : TruckIcon;
  return (
    <Badge variant="outline" className={className} data-slot="product-delivery-badge">
      <Icon aria-hidden />
      {badge === "pickup_only" ? t("pickupOnly") : t("deliveryOnly")}
    </Badge>
  );
};
