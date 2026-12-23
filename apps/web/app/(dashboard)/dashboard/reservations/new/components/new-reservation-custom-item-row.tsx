"use client";

import { PenLine, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { InputQuantity } from "@louez/ui/components/input-quantity";

import { useFormatMoney } from "@/hooks/use-format-money";

import type { CustomItem } from "../types";

import { ReservationCustomItemTile, ReservationLineCard } from "./new-reservation-line-card";
import { keepEnterFromSubmitting, PriceStack } from "./new-reservation-product-line-row";

interface NewReservationCustomItemRowProps {
  item: CustomItem;
  /** Billed periods in the item's own pricing mode; 0 before a period is chosen. */
  duration: number;
  total: number;
  onQuantityChange: (delta: number) => void;
  /** Opens the item's dialog with what it holds, to change it in place. */
  onEdit: () => void;
  onRemove: () => void;
}

/**
 * A made-to-measure item, the full width of the list like a product: its
 * whole name, its rate and how many periods it is billed, then the same
 * quantity, price and remove controls as a product line, with the small
 * pen that opens it again where a product line has its discount.
 */
export const NewReservationCustomItemRow = ({
  item,
  duration,
  total,
  onQuantityChange,
  onEdit,
  onRemove,
}: NewReservationCustomItemRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tCommon = useTranslations("common");
  const tCart = useTranslations("storefront.cart");
  const formatMoney = useFormatMoney();
  const unitLabel = (count: number) => tCommon(`${item.pricingMode}Unit`, { count });

  return (
    <ReservationLineCard data-custom-item={item.id}>
      {/* One row, as a product with one line: name, quantity, price. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-l gap-y-m">
        <ReservationCustomItemTile />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-m gap-y-xs">
            <p className="text-body-m font-medium wrap-break-word sm:text-body-l">{item.name}</p>
            <Badge variant="secondary" className="shrink-0 text-body-s">
              {t("customItem.badge")}
            </Badge>
          </div>
          {item.description && (
            <p className="text-muted-foreground mt-xxs line-clamp-2 text-body-s">
              {item.description}
            </p>
          )}
          <p className="text-muted-foreground mt-xxs text-body-s tabular-nums">
            {item.pricingKind === "fixed" ? (
              `${t("customItem.priceFixed")} · ${formatMoney(item.unitPrice)}`
            ) : (
              <>
                {formatMoney(item.unitPrice)}/{unitLabel(1)}
                {duration > 0 && ` · ${item.quantity} × ${duration} ${unitLabel(duration)}`}
              </>
            )}
          </p>
        </div>
        <div className="flex basis-full items-center sm:basis-auto">
          {/* Enter settles the typed figure; it never sends the whole form. */}
          <div
            className="contents"
            data-attr="reservation-line-quantity"
            onKeyDown={keepEnterFromSubmitting}
          >
            <InputQuantity
              variant="split"
              bare
              editable
              touch
              min={1}
              max={null}
              value={item.quantity}
              onChange={(quantity) => onQuantityChange(quantity - item.quantity)}
              ariaLabel={tCart("quantityOf", { name: item.name })}
            />
          </div>
          <span className="ml-auto">
            <PriceStack price={duration > 0 ? formatMoney(total) : null} />
          </span>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  touch
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t("customItem.editLabel", { name: item.name })}
                  onClick={onEdit}
                />
              }
            >
              <PenLine className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent>{tCommon("edit")}</TooltipContent>
          </Tooltip>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            touch
            className="text-muted-foreground hover:text-destructive"
            aria-label={`${tCommon("remove")} ${item.name}`}
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
    </ReservationLineCard>
  );
};
