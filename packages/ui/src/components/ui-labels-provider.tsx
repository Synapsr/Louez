"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

/**
 * Names read by screen readers on the library's own icon buttons (the × of
 * dialogs, sheets and drawers, the × of a combobox chip). The library has no
 * translations of its own: the app passes its words once, near the root, so
 * a French page no longer announces « Close » (audit AA 2026-11-30). Without
 * a provider the English defaults stay.
 */
export interface UiLabels {
  close: string;
  remove: string;
}

const DEFAULT_UI_LABELS: UiLabels = { close: "Close", remove: "Remove" };

const UiLabelsContext = createContext<UiLabels>(DEFAULT_UI_LABELS);

export function UiLabelsProvider({
  labels,
  children,
}: {
  labels: Partial<UiLabels>;
  children: ReactNode;
}) {
  const { close, remove } = labels;
  const value = useMemo(
    () => ({
      close: close ?? DEFAULT_UI_LABELS.close,
      remove: remove ?? DEFAULT_UI_LABELS.remove,
    }),
    [close, remove],
  );
  return <UiLabelsContext.Provider value={value}>{children}</UiLabelsContext.Provider>;
}

export const useUiLabels = (): UiLabels => useContext(UiLabelsContext);
