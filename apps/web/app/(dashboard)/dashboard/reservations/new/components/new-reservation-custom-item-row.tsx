"use client";

import { Minus, PenLine, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn, formatCurrency } from "@louez/utils";

import type { CustomItem } from "../types";

import { ReservationQuantityInput } from "./reservation-quantity-input";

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
 * quantity, price and remove controls as a product line. Under its price,
 * the link that opens it again, where a product line has its discount's.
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
  const iconButtonClass = "size-11 sm:size-8";
  const unitLabel = (count: number) => tCommon(`${item.pricingMode}Unit`, { count });

  return (
    <li data-custom-item={item.id} className="bg-muted min-w-0 rounded-xl p-3">
      {/* One row, as a product with one line: name, quantity, price. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <span className="bg-background text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-md">
          <PenLine className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm leading-tight font-medium wrap-break-word sm:text-base">
              {item.name}
            </p>
            <Badge variant="expired" className="shrink-0 text-xs">
              {t("customItem.badge")}
            </Badge>
          </div>
          {item.description && (
            <p className="text-muted-foreground mt-0.5 line-clamp-2 text-xs">{item.description}</p>
          )}
          <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
            {formatCurrency(item.unitPrice)}/{unitLabel(1)}
            {duration > 0 && ` · ${item.quantity} × ${duration} ${unitLabel(duration)}`}
          </p>
        </div>
        <div className="flex basis-full items-center sm:basis-auto">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className={iconButtonClass}
            aria-label={tCart("decreaseQuantity", { name: item.name })}
            onClick={() => onQuantityChange(-1)}
          >
            <Minus className="size-3.5" />
          </Button>
          <ReservationQuantityInput
            value={item.quantity}
            max={null}
            onChange={(quantity) => onQuantityChange(quantity - item.quantity)}
            ariaLabel={tCart("quantityOf", { name: item.name })}
          />
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className={iconButtonClass}
            aria-label={tCart("increaseQuantity", { name: item.name })}
            onClick={() => onQuantityChange(1)}
          >
            <Plus className="size-3.5" />
          </Button>
          <span className="ml-auto flex min-w-20 flex-col items-end pr-1 text-sm font-semibold tabular-nums sm:w-24">
            {duration > 0 ? formatCurrency(total) : null}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(iconButtonClass, "text-muted-foreground hover:text-destructive")}
            aria-label={`${tCommon("remove")} ${item.name}`}
            onClick={onRemove}
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>
      <div className="flex justify-end pr-11 sm:pr-8">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-primary hover:text-primary -mr-2.5 max-sm:h-11"
          aria-label={t("customItem.editLabel", { name: item.name })}
          onClick={onEdit}
        >
          <PenLine data-slot="icon" className="size-4" />
          {tCommon("edit")}
        </Button>
      </div>
    </li>
  );
};
