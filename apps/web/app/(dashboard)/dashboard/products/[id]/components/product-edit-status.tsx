'use client';

import { useProductActions } from '../hooks/use-product-actions';
import { ProductActionDialogs } from './product-action-dialogs';
import { type ProductStatus, ProductStatusSelect } from './product-status-select';
import { useProductStatusChange } from './use-product-status-change';

interface ProductEditStatusProps {
  product: { id: string; status: ProductStatus | null };
}

/** The status selector of the edit page header, with the dialogs it may open. */
export const ProductEditStatus = ({ product }: ProductEditStatusProps) => {
  const actions = useProductActions();
  const { status, changeStatus, isChanging } = useProductStatusChange(actions, product);

  return (
    <>
      <ProductStatusSelect
        status={status}
        onStatusChange={changeStatus}
        disabled={isChanging}
        className="max-sm:w-full sm:max-w-72"
      />
      <ProductActionDialogs actions={actions} deleteRedirectTo="/dashboard/products" />
    </>
  );
};
