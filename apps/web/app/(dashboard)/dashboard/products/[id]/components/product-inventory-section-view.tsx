"use client";


import { useTranslations } from "next-intl";
import { Boxes } from "lucide-react";

import { Badge, Button, Card, CardAction, CardContent, CardHeader, CardTitle } from "@louez/ui";
import type { StockKind } from "@louez/types";

import type { ProductInventoryDetail } from "../queries";
import { type InventoryVariantAxis, ProductUnitsTable } from "./product-units-table";

export interface ProductInventorySectionProps {
  productId: string;
  inventoryDetail: ProductInventoryDetail;
  stockKind: StockKind;
  readOnly?: boolean;
  /** The product's variants, named as in the stock card. */
  variantAxes?: InventoryVariantAxis[];
  /**
   * In the Stock tab: no card, no title nor « Gérer le stock » — the tab
   * names it and opens the stock dialog, and the table's own frame is the
   * only edge (a card around it drew a second one).
   */
  embedded?: boolean;
}

export const ProductInventorySectionView = ({
  productId,
  inventoryDetail,
  stockKind,
  readOnly = false,
  variantAxes,
  embedded = false,
}: ProductInventorySectionProps) => {
  const t = useTranslations("dashboard.products.detail.inventory");
  const isConsumable = stockKind === "consumable";

  const content =
    inventoryDetail.mode === "simple" ? (
      <div className="flex items-center gap-[calc(var(--space-xxl)*4/3)]">
        <div>
          <p className="text-body-s text-muted-foreground">
            {isConsumable ? t("consumableQuantity") : t("quantity")}
          </p>
          <p className="text-body-xl font-heavy">{inventoryDetail.quantity}</p>
        </div>
        <div>
          <p className="text-body-s text-muted-foreground">{t("available")}</p>
          <p className="text-body-xl font-heavy">{inventoryDetail.effectiveQuantity}</p>
        </div>
      </div>
    ) : (
      <ProductUnitsTable
        units={inventoryDetail.units}
        readOnly={readOnly}
        variantAxes={variantAxes}
      />
    );

  if (embedded) return content;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m text-body-l">
          <Boxes className="h-4 w-4" />
          {t("title")}
          {isConsumable ? (
            <Badge variant="secondary" className="font-regular">
              {t("consumableBadge")}
            </Badge>
          ) : null}
        </CardTitle>
        <CardAction>
          <Button
            disabled={readOnly}
            variant="outline"
            size="sm"
            render={
              readOnly ? undefined : (
                <a href={`/dashboard/products/${productId}#section-stock`} />
              )
            }
          >
            {t("manageStock")}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
};
