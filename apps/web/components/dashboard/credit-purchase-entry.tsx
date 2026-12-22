"use client";

import type { ReactNode } from "react";

import { useCreditPurchasesAllowed } from "@/hooks/use-credit-purchases-allowed";

/** A button or link that buys credits, for those who may (`useCreditPurchasesAllowed`). */
export const CreditPurchaseEntry = ({ children }: { children: ReactNode }) =>
  useCreditPurchasesAllowed() ? children : null;
