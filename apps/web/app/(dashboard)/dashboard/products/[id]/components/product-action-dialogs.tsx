'use client';

import { useTranslations } from 'next-intl';

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
} from '@louez/ui';

import type { ProductActions } from '../hooks/use-product-actions';
import { ProductReservationsCheckDialog } from './product-reservations-check-dialog';

interface ProductActionDialogsProps {
  actions: ProductActions;
  /** Where to go once the product is deleted: the product page passes the list, which it leaves. */
  deleteRedirectTo?: string;
}

/**
 * Every dialog `useProductActions` opens: the delete confirmation, and the
 * one that names the upcoming reservations before archiving or deleting.
 * Rendered by the products list and the product page alike.
 */
export const ProductActionDialogs = ({ actions, deleteRedirectTo }: ProductActionDialogsProps) => {
  const t = useTranslations('dashboard.products');
  const tCommon = useTranslations('common');

  if (actions.readOnly) return null;

  const redirect = deleteRedirectTo ? { redirectTo: deleteRedirectTo } : undefined;

  return (
    <>
      <AlertDialog open={actions.deleteDialogOpen} onOpenChange={actions.setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteConfirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteConfirm.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>
              {tCommon('cancel')}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" />}
              onClick={() => actions.handleDelete(redirect)}
            >
              {tCommon('delete')}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {actions.reservationsCheck && (
        <ProductReservationsCheckDialog
          check={actions.reservationsCheck}
          open={actions.reservationsDialogOpen}
          onOpenChange={actions.setReservationsDialogOpen}
          onConfirm={(choice) => void actions.confirmReservationsCheck(choice, redirect)}
        />
      )}
    </>
  );
};
