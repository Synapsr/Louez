'use client';

import { Trash2Icon } from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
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
  const isDeleting =
    actions.productToDelete !== null && actions.pendingProductId === actions.productToDelete.id;

  return (
    <>
      {/* Held open while the delete runs: closing it would hide whether it went through. */}
      <AlertDialog
        open={actions.deleteDialogOpen}
        onOpenChange={(next) => (next || !isDeleting) && actions.setDeleteDialogOpen(next)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Trash2Icon />
            </AlertDialogIcon>
            <AlertDialogTitle>
              {actions.productToDelete?.name
                ? t('deleteConfirm.titleWithName', { name: actions.productToDelete.name })
                : t('deleteConfirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('deleteConfirm.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />} disabled={isDeleting}>
              {tCommon('cancel')}
            </AlertDialogClose>
            <Button
              variant="destructive"
              size="xl"
              isPending={isDeleting}
              pendingContent={tCommon('loading')}
              onClick={() => void actions.handleDelete(redirect)}
            >
              {tCommon('delete')}
            </Button>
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
