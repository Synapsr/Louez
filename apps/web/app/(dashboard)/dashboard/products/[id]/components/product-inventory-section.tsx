import { ProductInventorySectionView, type ProductInventorySectionProps } from './product-inventory-section-view';

export const ProductInventorySection = ({
  productId,
  inventoryDetail,
  stockKind,
  variantAxes,
}: ProductInventorySectionProps) => (
  <ProductInventorySectionView
    productId={productId}
    inventoryDetail={inventoryDetail}
    stockKind={stockKind}
    variantAxes={variantAxes}
  />
);
