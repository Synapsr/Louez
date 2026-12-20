"use client";

import { useOptimistic, useTransition } from "react";

import type { ProductActions } from "../hooks/use-product-actions";
import type { ProductStatus } from "./product-status-select";

/**
 * The status the header shows, and how to change it. The new status shows at
 * once: the server page refreshes seconds later, and the badge used to keep
 * the old status until then. The router refresh started by the action joins
 * the transition, so the optimistic status holds until the page catches up,
 * and falls back to the stored one if the change failed.
 */
export const useProductStatusChange = (
  actions: ProductActions,
  product: { id: string; status: ProductStatus | null },
) => {
  const [isPending, startTransition] = useTransition();
  const [status, setOptimisticStatus] = useOptimistic<ProductStatus>(product.status ?? "draft");

  const changeStatus = (next: ProductStatus) => {
    // Archiving may first ask about the upcoming reservations.
    if (next === "archived") {
      actions.requestArchive(product);
      return;
    }
    startTransition(async () => {
      setOptimisticStatus(next);
      await actions.setStatus(product, next);
    });
  };

  // One change at a time: a second pick while the first is under way would
  // race it, and the last one picked might not be the one kept.
  const isChanging = isPending || actions.isLoading;

  return { status, changeStatus, isChanging };
};
