"use client";
import type { MouseEventHandler } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@louez/ui";
import { cn, type CartDeliveryPolicy } from "@louez/utils";
import type {
  CartDeliveryProduct,
  CartItem,
  CartPeriod,
  CartResolutionStatus,
} from "@/contexts/cart-context";
import { cartBilledWindow } from "@/lib/utils/cart-pricing";
import {
  getCartLineAvailableMaximumQuantity,
  groupCartLinesByParent,
} from "@/lib/utils/cart-required-accessories";
import { CartDeliveryPolicyAlert } from "./cart-delivery-policy-alert";
import { CartLineItem } from "./cart-line-item";
import { CartPeriodSummary } from "./cart-period-summary";
import { CartUnavailableBanner } from "./cart-unavailable-banner";

export interface CartPanelViewProps {
  className?: string;
  items: CartItem[];
  period: CartPeriod | null;
  resolutionStatus: CartResolutionStatus;
  /**
   * The cart's delivery policy: a conflict or a delivery the store cannot make
   * is shown; nothing while it is still read.
   */
  deliveryPolicy?: CartDeliveryPolicy<CartDeliveryProduct> | null;
  onRemove: (lineId: string) => void;
  onQuantityChange: (lineId: string, quantity: number) => void;
  onNavigate?: MouseEventHandler<HTMLAnchorElement>;
  getProductHref?: (item: CartItem) => string;
}
export const CartPanelView = ({
  className,
  items,
  period,
  resolutionStatus,
  deliveryPolicy,
  onRemove,
  onQuantityChange,
  onNavigate,
  getProductHref,
}: CartPanelViewProps) => {
  const t = useTranslations("storefront.cart");
  const unavailableItems = items.filter((item) => Boolean(item.unavailableReason));
  const groups = groupCartLinesByParent(items);

  return (
    <div className={cn("flex flex-col gap-xl", className)} data-slot="cart-panel">
      <CartPeriodSummary
        period={period}
        billedDays={
          cartBilledWindow(items, period?.startDate ?? null, period?.endDate ?? null)?.days ?? null
        }
      />

      {resolutionStatus === "error" ? (
        <Alert variant="warning" role="status">
          <TriangleAlertIcon />
          <AlertDescription>{t("resolveError")}</AlertDescription>
        </Alert>
      ) : null}

      <CartUnavailableBanner
        items={unavailableItems}
        onAdjust={onQuantityChange}
        onRemove={onRemove}
      />

      {deliveryPolicy ? <CartDeliveryPolicyAlert policy={deliveryPolicy} /> : null}

      <ul className="divide-y">
        {groups.map((group) => (
          <li key={group.line.lineId}>
            <CartLineItem
              productHref={getProductHref?.(group.line)}
              onNavigate={onNavigate}
              item={group.line}
              maximumQuantity={getCartLineAvailableMaximumQuantity(items, group.line)}
              onQuantityChange={onQuantityChange}
              onRemove={onRemove}
            />
            {group.children.length > 0 ? (
              <ul className="mb-m ml-xl edge-l-s pl-l">
                {group.children.map((child) => (
                  <li key={child.lineId}>
                    <CartLineItem
                      productHref={getProductHref?.(child)}
                      onNavigate={onNavigate}
                      item={child}
                      maximumQuantity={getCartLineAvailableMaximumQuantity(items, child)}
                      parent={{ name: group.line.productName, quantity: group.line.quantity }}
                      onQuantityChange={onQuantityChange}
                      onRemove={onRemove}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
};
