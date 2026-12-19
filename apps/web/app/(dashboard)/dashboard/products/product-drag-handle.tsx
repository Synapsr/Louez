"use client";

import type { Ref } from "react";
import { KeyboardSensor, PointerSensor } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

/** Only the grip picks a row up, by pointer or keyboard: the rest of the row stays a link. */
const PRODUCT_ROW_SENSORS = [PointerSensor, KeyboardSensor];

export const useProductSortable = (id: string, index: number, disabled: boolean) =>
  useSortable({
    id,
    index,
    disabled,
    sensors: PRODUCT_ROW_SENSORS,
    transition: { duration: 160, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)", idle: false },
  });

/** Why a grip cannot move its row: a column sorts the list, or it is grouped by category. */
export type ProductReorderBlock = "sorted" | "grouped";

/**
 * The grip at the start of a product row. Faint until the row is hovered, so
 * the table reads as before; the tooltip says what the order is for.
 */
export const ProductDragHandle = ({
  handleRef,
  blocked,
  onBlockedClick,
  className,
}: {
  handleRef: Ref<HTMLButtonElement>;
  /**
   * The list is sorted by a column or grouped by category: the grip stays in
   * its place, faint, and says why (the order it moves is the catalogue's).
   * A click or a tap on it brings the catalogue order back, ready to drag.
   */
  blocked?: ProductReorderBlock;
  onBlockedClick?: () => void;
  className?: string;
}) => {
  const t = useTranslations("dashboard.products");
  const title =
    blocked === "grouped"
      ? t("grouping.reorderGrouped")
      : blocked === "sorted"
        ? t("performance.reorderSorted")
        : t("orderDialog.description");

  return (
    <button
      // Held, it is a plain button: no drag handle, so dnd-kit marks it
      // neither disabled nor draggable (a click on it does something).
      ref={blocked ? undefined : handleRef}
      type="button"
      aria-label={blocked ? title : t("reorder")}
      title={title}
      onClick={blocked ? onBlockedClick : undefined}
      className={cn(
        "flex size-7 items-center justify-center",
        "corner-s",
        "text-muted-foreground/85 cursor-grab touch-none outline-none",
        "group-hover/row:text-muted-foreground",
        "hover:bg-well-hover hover:text-foreground",
        "focus-visible:text-foreground focus-visible:ring-ring focus-visible:ring-2",
        "active:cursor-grabbing",
        blocked &&
          "cursor-pointer text-muted-foreground/40 group-hover/row:text-muted-foreground/60 active:cursor-pointer",
        className,
      )}
    >
      <GripVertical className="size-4" />
    </button>
  );
};
