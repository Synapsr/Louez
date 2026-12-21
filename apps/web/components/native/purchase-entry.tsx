"use client";

import type { ReactNode } from "react";

import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

/**
 * A button or link that starts a purchase: shown in a browser, replaced by
 * `fallback` (nothing by default) inside the Louez app (lib/native/purchases.ts).
 */
export const PurchaseEntry = ({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) => <>{usePurchasesAllowed() ? children : fallback}</>;
