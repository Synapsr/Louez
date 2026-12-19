"use client";

import { AlertCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, AlertTitle, Button } from "@louez/ui";

import type { CartItem } from "@/contexts/cart-context";

interface CartUnavailableBannerProps {
  /** Lines the last resolution refused, in cart order. */
  items: CartItem[];
  onAdjust: (lineId: string, quantity: number) => void;
  onRemove: (lineId: string) => void;
  className?: string;
}

/**
 * Lists the lines that cannot be booked as they are, each with the one or
 * two ways out: take what is left, or drop the line. Required accessories
 * follow their parent, so they only get the adjust action.
 */
export const CartUnavailableBanner = ({
  items,
  onAdjust,
  onRemove,
  className,
}: CartUnavailableBannerProps) => {
  const t = useTranslations("storefront.cart");

  if (items.length === 0) {
    return null;
  }

  return (
    <Alert variant="error" className={className} data-slot="cart-unavailable-banner">
      <AlertCircleIcon />
      <AlertTitle>{t("unavailableTitle", { count: items.length })}</AlertTitle>
      {/* min-w-0: without it the grid's 1fr column widens to a long product
          name and the line's truncate never applies. */}
      <AlertDescription className="min-w-0">
        <ul className="flex flex-col gap-m">
          {items.map((item) => {
            const remaining =
              typeof item.maxQuantity === "number" && item.maxQuantity >= 1
                ? item.maxQuantity
                : null;

            return (
              <li
                key={item.lineId}
                className="flex flex-wrap items-center justify-between gap-x-l gap-y-xs"
              >
                <span className="min-w-0 flex-1 truncate text-body-m text-foreground">
                  {item.productName}
                  <span className="ml-xs text-body-s text-muted-foreground">
                    {item.unavailableReason ? t(`unavailable.${item.unavailableReason}`) : null}
                  </span>
                </span>
                <span className="flex shrink-0 gap-xs">
                  {remaining !== null && remaining < item.quantity ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-9 bg-background text-foreground"
                      onClick={() => onAdjust(item.lineId, remaining)}
                    >
                      {t("adjustTo", { count: remaining })}
                    </Button>
                  ) : null}
                  {!item.parentLineId ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-9 text-destructive hover:text-destructive"
                      onClick={() => onRemove(item.lineId)}
                    >
                      {t("remove")}
                    </Button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </AlertDescription>
    </Alert>
  );
};
