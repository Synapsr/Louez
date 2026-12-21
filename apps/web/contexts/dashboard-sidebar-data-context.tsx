"use client";

import { createContext, type ReactNode, useContext } from "react";

import type { DashboardSidebarProps } from "@/components/dashboard/sidebar";

const DashboardSidebarDataContext = createContext<DashboardSidebarProps | null>(null);

/**
 * What the layout loads for the sidebar (stores, plan, account, AI wallet,
 * setup), handed to the pages too: the Menu page (/dashboard/menu) lists the
 * sidebar's content from the same load, with no query of its own.
 */
export const DashboardSidebarDataProvider = ({
  value,
  children,
}: {
  value: DashboardSidebarProps;
  children: ReactNode;
}) => <DashboardSidebarDataContext value={value}>{children}</DashboardSidebarDataContext>;

export const useDashboardSidebarData = () => {
  const value = useContext(DashboardSidebarDataContext);
  if (!value) {
    throw new Error("useDashboardSidebarData must be used inside DashboardSidebarDataProvider");
  }
  return value;
};
