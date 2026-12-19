"use client";

import { createContext, type ReactNode, useContext, useState } from "react";

const MetricSelectionContext = createContext<{
  selected: string;
  select: (key: string) => void;
} | null>(null);

/**
 * Which figure of the strip the curve draws: the strip's charted figures are
 * tabs, the curve below draws the chosen one. Shared by both.
 */
export const MetricSelectionProvider = ({
  initial,
  children,
}: {
  initial: string;
  children: ReactNode;
}) => {
  const [selected, select] = useState(initial);
  return (
    <MetricSelectionContext.Provider value={{ selected, select }}>
      {children}
    </MetricSelectionContext.Provider>
  );
};

export const useMetricSelection = () => useContext(MetricSelectionContext);
