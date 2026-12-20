"use client";

import { PenLine } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn, type StockQuantityLimit } from "@louez/utils";

import {
  ProductAddCombobox,
  type ProductAddComboboxProduct,
} from "@/components/dashboard/product-add-combobox";

interface ReservationAddActionsProps {
  products: ProductAddComboboxProduct[];
  availableQuantityByProduct: Map<string, StockQuantityLimit>;
  onAddProduct: (productId: string) => void;
  onAddCustomItem: () => void;
  /** How many of each product the basket holds, echoed in the catalogue. */
  selectedQuantityByProduct: Map<string, number>;
  /** What one unit costs for the chosen period, per product. */
  priceLabelByProduct?: Map<string, string>;
  /** Asked before the catalogue or the custom item opens: false keeps them shut. */
  onBeforeOpen?: () => boolean;
  /**
   * "primary" in the empty basket, where adding a product is the next thing
   * asked; "outline" under the lines.
   */
  emphasis: "outline" | "primary";
}

/**
 * The two ways to add to a reservation's basket, alike at creation and when
 * editing it: a product from the catalogue (it leads), or an item made to
 * measure (the quiet side door).
 */
export const ReservationAddActions = ({
  products,
  availableQuantityByProduct,
  onAddProduct,
  onAddCustomItem,
  selectedQuantityByProduct,
  priceLabelByProduct,
  onBeforeOpen,
  emphasis,
}: ReservationAddActionsProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const tEdit = useTranslations("dashboard.reservations.edit");
  const tCommon = useTranslations("common");

  return (
    <div
      className={cn(
        "flex items-center justify-center gap-m",
        // In the empty basket the product leads (first, or on top on a phone);
        // under the items two real buttons, side by side, centred under the list.
        emphasis === "primary" ? "flex-col sm:flex-row" : "flex-wrap",
      )}
    >
      {products.length > 0 && (
        <span data-attr="reservation-product-add" className="contents">
          <ProductAddCombobox
            products={products}
            availableQuantityByProduct={availableQuantityByProduct}
            onAddProduct={onAddProduct}
            placeholder={t("addProduct")}
            searchPlaceholder={tEdit("searchProductsPlaceholder", {
              count: products.length,
            })}
            emptyLabel={tEdit("noProductsFound")}
            unavailableLabel={tEdit("unavailableForPeriod")}
            availableLabel={t("available")}
            doneLabel={tCommon("done")}
            selectedQuantityByProduct={selectedQuantityByProduct}
            priceLabelByProduct={priceLabelByProduct}
            onBeforeOpen={onBeforeOpen}
            emphasis={emphasis}
            // The catalogue in a dialog: room to search and add several.
            presentation="dialog"
            // Its trigger is a Button without the touch prop: the same 44px target.
            className="min-w-0 pointer-coarse:h-11"
          />
        </span>
      )}
      <Button
        type="button"
        variant={emphasis === "outline" ? "outline" : "ghost"}
        touch
        data-attr="reservation-custom-item"
        className={cn(
          "min-w-0 shrink",
          emphasis === "primary" && "text-muted-foreground hover:text-foreground",
        )}
        onClick={() => {
          if (onBeforeOpen?.() ?? true) onAddCustomItem();
        }}
      >
        <PenLine data-slot="icon" className="size-4" />
        <span className="truncate">{t("customItem.button")}</span>
      </Button>
    </div>
  );
};
