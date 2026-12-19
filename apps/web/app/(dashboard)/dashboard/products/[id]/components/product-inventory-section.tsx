import {
  ProductInventorySectionView,
  type ProductInventorySectionProps,
} from "./product-inventory-section-view";

export const ProductInventorySection = ({
  productId,
  inventoryDetail,
  stockKind,
  variantAxes,
  embedded,
}: ProductInventorySectionProps) => (
  <ProductInventorySectionView
    productId={productId}
    inventoryDetail={inventoryDetail}
    stockKind={stockKind}
    variantAxes={variantAxes}
    embedded={embedded}
  />
);
