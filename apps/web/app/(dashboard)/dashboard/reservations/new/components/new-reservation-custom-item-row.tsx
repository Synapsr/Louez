"use client";

import { PackagePlus, PenLine, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import { InputQuantity } from "@louez/ui/components/input-quantity";
import { cn, formatCurrency } from "@louez/utils";

import type { CustomItem } from "../types";

import { keepEnterFromSubmitting } from "./new-reservation-product-line-row";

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
  const unitLabel = (count: number) => tCommon(`${item.pricingMode}Unit`, { count });

  return (
    <li data-custom-item={item.id} className="bg-muted min-w-0 corner-l p-l">
      {/* One row, as a product with one line: name, quantity, price. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-l gap-y-m">
        {/* The product photos' 4:3 tile, holding what the item is: one added here. */}
        <span
          aria-hidden
          className={cn(
            "flex aspect-4/3 h-10 shrink-0 items-center justify-center",
            "rounded-md",
            "bg-background text-muted-foreground",
          )}
        >
          <PackagePlus className="size-4" />
        </span>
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
            {formatCurrency(item.unitPrice)}/{unitLabel(1)}
            {duration > 0 && ` · ${item.quantity} × ${duration} ${unitLabel(duration)}`}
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
          <span className="ml-auto flex min-w-24 shrink-0 flex-col items-end pr-xs text-body-m font-heavy whitespace-nowrap tabular-nums">
            {duration > 0 ? formatCurrency(total) : null}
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
    </li>
  );
};
