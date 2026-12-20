"use client";

import { useState } from "react";
import type { DragEndEvent } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toastManager } from "@louez/ui";

import { apiErrorKey } from "@/lib/orpc/errors";
import { invalidateProductsList } from "@/lib/orpc/invalidation";
import { orpc } from "@/lib/orpc/react";

/**
 * The products list reordered in place: a drop saves at once. The list shows
 * the new order right away and goes back to the server's if saving fails.
 *
 * Only the listed products are sent: in a filtered list they swap the places
 * they already held in the catalog, the others keep theirs (server rule).
 * `trailingIds` are listed products shown out of reach (behind the plan's
 * limit): sent after the moved ones, in their order, as the whole list was.
 */
export function useProductsReorder<T extends { id: string }>(
  products: T[],
  trailingIds: string[] = [],
) {
  const t = useTranslations("dashboard.products");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const reorderMutation = useMutation(orpc.dashboard.products.reorder.mutationOptions());
  // Ids in the order just dropped, until the list comes back from the server
  const [pendingOrder, setPendingOrder] = useState<string[] | null>(null);

  const byId = new Map(products.map((product) => [product.id, product]));
  const ordered =
    pendingOrder &&
    pendingOrder.length === products.length &&
    pendingOrder.every((id) => byId.has(id))
      ? pendingOrder.map((id) => byId.get(id)!)
      : products;

  const finishMove = (event: DragEndEvent) => {
    if (event.canceled) return;
    const { source } = event.operation;
    if (!isSortable(source) || source.initialIndex === source.index) return;

    const ids = ordered.map((product) => product.id);
    const [moved] = ids.splice(source.initialIndex, 1);
    if (!moved) return;
    ids.splice(source.index, 0, moved);
    setPendingOrder(ids);

    reorderMutation.mutate(
      { ids: [...ids, ...trailingIds.filter((id) => !byId.has(id))] },
      {
        onSuccess: async () => {
          toastManager.add({ title: t("orderUpdated"), type: "success" });
          await invalidateProductsList(queryClient);
          setPendingOrder((current) => (current === ids ? null : current));
        },
        onError: (error) => {
          setPendingOrder((current) => (current === ids ? null : current));
          const key = apiErrorKey(error);
          toastManager.add({
            title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
            type: "error",
          });
        },
      },
    );
  };

  return { products: ordered, finishMove };
}
