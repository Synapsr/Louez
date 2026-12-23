import type { ReservationListColumn, ReservationListSettings } from "@louez/types";
import {
  isSameReservationListSettings,
  normalizeReservationListSettings,
} from "@louez/validations";

/** Where a member keeps their own layout of a store's reservation table, on this browser. */
export const reservationTableLayoutKey = (userId: string, storeId: string): string =>
  `louez:reservations-table:v1:${userId}:${storeId}`;

/**
 * The layout a member's browser kept (`raw`, as stored), checked as any layout
 * read back is (`normalizeReservationListSettings`): nothing kept, or nothing
 * usable in it, reads as the store's default.
 */
export function readReservationTableLayout(
  raw: string | null,
  storeDefault: ReservationListSettings,
): ReservationListSettings {
  if (raw === null) return storeDefault;
  try {
    return normalizeReservationListSettings(JSON.parse(raw), storeDefault);
  } catch {
    return storeDefault;
  }
}

/** A store's default saved from the page, before the server reads it. */
export interface SavedStoreDefault {
  storeId: string;
  /** The server's default it replaced. */
  replaced: ReservationListSettings;
  settings: ReservationListSettings;
}

/**
 * The store's default the table follows: one saved from the page while the
 * server still reads the default it replaced, for that store only; else the
 * server's.
 */
export const currentStoreDefault = (
  storeId: string,
  serverDefault: ReservationListSettings,
  saved: SavedStoreDefault | null,
): ReservationListSettings =>
  saved?.storeId === storeId && isSameReservationListSettings(saved.replaced, serverDefault)
    ? saved.settings
    : serverDefault;

/**
 * Whether the member's kept layout (`raw`) follows the store's default just
 * saved: nothing kept, or that very layout. One changed while it was saved
 * stays theirs.
 */
export const followsSavedDefault = (raw: string | null, saved: ReservationListSettings): boolean =>
  raw === null || isSameReservationListSettings(readReservationTableLayout(raw, saved), saved);

/** Which columns the table shows (`columnVisibility`), by column id. */
export const toColumnVisibility = (layout: ReservationListSettings): Record<string, boolean> =>
  Object.fromEntries(layout.columns.map((column) => [column.id, column.visible]));

/** The columns in the table's order (`columnOrder`). */
export const toColumnOrder = (layout: ReservationListSettings): ReservationListColumn[] =>
  layout.columns.map((column) => column.id);

/** Whether a column is the one the table still shows: it cannot be hidden. */
export const isOnlyVisibleColumn = (
  layout: ReservationListSettings,
  id: ReservationListColumn,
): boolean => {
  const visible = layout.columns.filter((column) => column.visible);
  return visible.length === 1 && visible[0]?.id === id;
};

/** The layout with a column shown or hidden; the last column shown stays. */
export function setColumnVisible(
  layout: ReservationListSettings,
  id: ReservationListColumn,
  visible: boolean,
): ReservationListSettings {
  if (!visible && isOnlyVisibleColumn(layout, id)) return layout;
  return {
    columns: layout.columns.map((column) => (column.id === id ? { ...column, visible } : column)),
  };
}

/** The layout with a column one place earlier (-1) or later (1); at an end, unchanged. */
export function moveColumn(
  layout: ReservationListSettings,
  id: ReservationListColumn,
  by: -1 | 1,
): ReservationListSettings {
  const moving = layout.columns.find((column) => column.id === id);
  if (!moving) return layout;
  const to = layout.columns.indexOf(moving) + by;
  if (to < 0 || to >= layout.columns.length) return layout;
  const columns = layout.columns.filter((column) => column !== moving);
  columns.splice(to, 0, moving);
  return { columns };
}
