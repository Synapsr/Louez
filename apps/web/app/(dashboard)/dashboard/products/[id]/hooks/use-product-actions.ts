'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { toastManager } from '@louez/ui';

import type { orpcClient } from '@/lib/orpc/client';
import { apiErrorKey } from '@/lib/orpc/errors';
import { orpc } from '@/lib/orpc/react';
import { productsQueries } from '@/lib/queries/products.queries';

import { productCopyName } from '../../utils/util.product-copy-name';

type ProductStatus = 'draft' | 'active' | 'archived' | null;

export interface ActionableProduct {
  id: string;
  status: ProductStatus;
  /** Names the copy a duplicate makes, with the localized copy suffix. */
  name?: string;
}

export type UpcomingReservations = Awaited<
  ReturnType<typeof orpcClient.dashboard.products.listUpcomingReservations>
>;

/** Archiving or deleting a product that upcoming reservations still hold: asked first. */
export interface ReservationsCheck {
  action: 'archive' | 'delete';
  product: ActionableProduct;
  reservations: UpcomingReservations;
}

/**
 * Shared mutation logic for product status/duplicate/archive/delete actions.
 *
 * Used by both `products-table.tsx` (row actions) and the product detail
 * page's header, so the two surfaces stay behaviorally identical. Their
 * dialogs are rendered by `ProductActionDialogs`.
 */
export function useProductActions({
  readOnly = false,
  canDelete = true,
}: {
  readOnly?: boolean;
  /** The member may delete products: otherwise a duplicate offers no « Annuler » (it deletes the copy). */
  canDelete?: boolean;
} = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useTranslations('dashboard.products');
  const tForm = useTranslations('dashboard.products.form');
  const tErrors = useTranslations('errors');
  const tCommon = useTranslations('common');

  /**
   * The list is served by React Query, the surrounding page (limits, banners,
   * the product page itself) by the server: both need refreshing after a
   * mutation. The server render goes first so a status shows at once.
   */
  const refreshProducts = async () => {
    router.refresh();
    await queryClient.invalidateQueries({ queryKey: productsQueries.key() });
  };

  const statusMutation = useMutation(orpc.dashboard.products.updateStatus.mutationOptions());
  const duplicateMutation = useMutation(orpc.dashboard.products.duplicate.mutationOptions());
  const deleteMutation = useMutation(orpc.dashboard.products.delete.mutationOptions());

  const [isLoading, setIsLoading] = useState(false);
  // The product an action runs on: its row shows the wait, not only a grey ⋯.
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [productToDelete, setProductToDelete] =
    useState<ActionableProduct | null>(null);
  const [reservationsDialogOpen, setReservationsDialogOpen] = useState(false);
  // Kept once the dialog closes, so its content stays while it animates out.
  const [reservationsCheck, setReservationsCheck] = useState<ReservationsCheck | null>(null);

  /** The error's message; the units a reservation holds are named after it. */
  const getActionErrorMessage = (error: unknown) => {
    const key = apiErrorKey(error);
    const message = key && tErrors.has(key) ? tErrors(key) : tErrors('generic');
    const details = (error as { data?: { details?: { identifiers?: unknown } } } | null)?.data
      ?.details;
    const identifiers = Array.isArray(details?.identifiers)
      ? details.identifiers.filter((identifier): identifier is string => Boolean(identifier))
      : [];
    return identifiers.length > 0 ? `${message} (${identifiers.join(', ')})` : message;
  };

  /** Resolves to whether the action went through; a failure is toasted here. */
  const runAction = async (action: () => Promise<void>, productId?: string) => {
    setIsLoading(true);
    setPendingProductId(productId ?? null);
    try {
      await action();
      return true;
    } catch (error) {
      toastManager.add({ title: getActionErrorMessage(error), type: 'error' });
      return false;
    } finally {
      setIsLoading(false);
      setPendingProductId(null);
    }
  };

  /**
   * « Annuler » on a status change's toast: the product goes back to the
   * status it had. A product without one reads as a draft everywhere.
   */
  const undoStatusAction = (product: ActionableProduct) => ({
    children: tCommon('richTextEditor.undo'),
    onClick: () =>
      void runAction(async () => {
        await statusMutation.mutateAsync({ id: product.id, status: product.status ?? 'draft' });
        await refreshProducts();
      }, product.id),
  });

  const setStatus = async (product: ActionableProduct, status: 'active' | 'draft') => {
    if (readOnly) return;
    await runAction(async () => {
      await statusMutation.mutateAsync({ id: product.id, status });
      toastManager.add({
        title: status === 'active' ? t('productPublished') : t('productUnpublished'),
        type: 'success',
        actionProps: undoStatusAction(product),
      });
      await refreshProducts();
    }, product.id);
  };

  /** Archives at once: `requestArchive` asks first when reservations hold the product. */
  const handleArchive = async (product: ActionableProduct) => {
    if (readOnly) return;
    await runAction(async () => {
      await statusMutation.mutateAsync({ id: product.id, status: 'archived' });
      toastManager.add({
        title: t('productArchived'),
        type: 'success',
        actionProps: undoStatusAction(product),
      });
      await refreshProducts();
    }, product.id);
  };

  /** The upcoming reservations, or null when they cannot be read: the action then goes on as before. */
  const readUpcomingReservations = async (productId: string) => {
    try {
      return await queryClient.fetchQuery(productsQueries.upcomingReservations(productId));
    } catch {
      return null;
    }
  };

  /** Opens the reservations dialog when upcoming reservations hold the product, else says no. */
  const askAboutReservations = async (
    action: ReservationsCheck['action'],
    product: ActionableProduct,
  ) => {
    setIsLoading(true);
    setPendingProductId(product.id);
    const reservations = await readUpcomingReservations(product.id);
    setIsLoading(false);
    setPendingProductId(null);
    if (!reservations || reservations.total === 0) return false;
    setReservationsCheck({ action, product, reservations });
    setReservationsDialogOpen(true);
    return true;
  };

  const requestArchive = (product: ActionableProduct) => {
    if (readOnly) return;
    void (async () => {
      if (await askAboutReservations('archive', product)) return;
      await handleArchive(product);
    })();
  };

  const handleDuplicate = async (product: ActionableProduct) => {
    if (readOnly) return;
    // Where the duplicate was asked from: « Annuler » comes back here, the
    // copy's own page being about to disappear.
    const origin = `${window.location.pathname}${window.location.search}`;
    await runAction(async () => {
      const copy = await duplicateMutation.mutateAsync({
        id: product.id,
        name: product.name ? productCopyName(product.name, tForm('copySuffix')) : undefined,
      });
      toastManager.add({
        title: t('productDuplicated'),
        type: 'success',
        actionProps: canDelete
          ? {
              children: tCommon('richTextEditor.undo'),
              onClick: () =>
                void deleteProduct({ id: copy.id, status: product.status }, { redirectTo: origin }),
            }
          : undefined,
      });
      // The copy opens in its form, to be renamed and adapted: straight on its
      // page's Produit tab (`/edit` only redirects there, after a blank page).
      router.push(`/dashboard/products/${copy.id}?tab=product`);
      await queryClient.invalidateQueries({ queryKey: productsQueries.key() });
    }, product.id);
  };

  const requestDelete = (product: ActionableProduct) => {
    if (readOnly) return;
    void (async () => {
      if (await askAboutReservations('delete', product)) return;
      setProductToDelete(product);
      setDeleteDialogOpen(true);
    })();
  };

  /**
   * `redirectTo` is used by the product detail page: refreshing the current
   * route after deleting the product being viewed would just 404. The list
   * row actions don't need it (refreshing the list is correct there).
   */
  const deleteProduct = async (product: ActionableProduct, options?: { redirectTo?: string }) =>
    runAction(async () => {
      await deleteMutation.mutateAsync({ id: product.id });
      toastManager.add({ title: t('productDeleted'), type: 'success' });
      if (options?.redirectTo) {
        await queryClient.invalidateQueries({ queryKey: productsQueries.key() });
        router.push(options.redirectTo);
      } else {
        await refreshProducts();
      }
    }, product.id);

  const handleDelete = async (options?: { redirectTo?: string }) => {
    if (readOnly) return;
    if (!productToDelete || isLoading) return;
    // The dialog stays open, its button pending, until the product is gone;
    // a failure leaves it open on its toast.
    if (!(await deleteProduct(productToDelete, options))) return;
    setDeleteDialogOpen(false);
    setProductToDelete(null);
  };

  /** The reservations dialog's answer: archive (its main action) or delete all the same. */
  const confirmReservationsCheck = async (
    choice: ReservationsCheck['action'],
    options?: { redirectTo?: string },
  ) => {
    // A second click while the dialog closes would run the action twice.
    if (readOnly || !reservationsCheck || !reservationsDialogOpen) return;
    setReservationsDialogOpen(false);
    if (choice === 'archive') {
      await handleArchive(reservationsCheck.product);
    } else {
      await deleteProduct(reservationsCheck.product, options);
    }
  };

  return {
    readOnly,
    isLoading,
    pendingProductId,
    deleteDialogOpen,
    setDeleteDialogOpen,
    productToDelete,
    reservationsCheck,
    reservationsDialogOpen,
    setReservationsDialogOpen,
    setStatus,
    requestArchive,
    handleDuplicate,
    requestDelete,
    handleDelete,
    confirmReservationsCheck,
  };
}

export type ProductActions = ReturnType<typeof useProductActions>;
