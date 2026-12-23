import {
  RESERVATION_LIST_COLUMNS,
  RESERVATION_LIST_HIDDEN_BY_DEFAULT,
  type ReservationListColumn,
  type ReservationListColumnSetting,
  type ReservationListSettings,
} from "@louez/types";
import { z } from "zod";

export const reservationListColumnSchema = z.enum(RESERVATION_LIST_COLUMNS);

const isReservationListColumn = (value: unknown): value is ReservationListColumn =>
  RESERVATION_LIST_COLUMNS.some((column) => column === value);

/** Louez's own layout: every column in its default order, the hidden-by-default ones hidden. */
export const DEFAULT_RESERVATION_LIST_SETTINGS: ReservationListSettings = {
  columns: RESERVATION_LIST_COLUMNS.map((id) => ({
    id,
    visible: !RESERVATION_LIST_HIDDEN_BY_DEFAULT.includes(id),
  })),
};

/**
 * The columns in the order given, then every column they leave out, in the
 * default order and with its default visibility: a layout saved before a
 * column existed gets it at the end.
 */
export function completeReservationListColumns(
  columns: readonly ReservationListColumnSetting[],
): ReservationListColumnSetting[] {
  const named = new Set(columns.map((column) => column.id));
  return [
    ...columns.map(({ id, visible }) => ({ id, visible })),
    ...DEFAULT_RESERVATION_LIST_SETTINGS.columns.filter((column) => !named.has(column.id)),
  ];
}

/** Whether a layout shows at least one data column. */
export const hasVisibleReservationListColumn = (settings: ReservationListSettings): boolean =>
  settings.columns.some((column) => column.visible);

/**
 * A layout as it is read back from anywhere it was kept (the store's
 * settings, a browser's storage, an older Louez): unknown columns, repeats
 * and malformed entries are dropped, and the columns it leaves out are
 * completed (`completeReservationListColumns`). A value that names no known
 * column, or would show none, reads as `fallback`.
 */
export function normalizeReservationListSettings(
  value: unknown,
  fallback: ReservationListSettings = DEFAULT_RESERVATION_LIST_SETTINGS,
): ReservationListSettings {
  const entries: unknown[] =
    value && typeof value === "object" && "columns" in value && Array.isArray(value.columns)
      ? value.columns
      : [];
  const seen = new Set<ReservationListColumn>();
  const columns: ReservationListColumnSetting[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const id = "id" in entry ? entry.id : undefined;
    const visible = "visible" in entry ? entry.visible : undefined;
    if (!isReservationListColumn(id) || typeof visible !== "boolean" || seen.has(id)) continue;
    seen.add(id);
    columns.push({ id, visible });
  }
  if (columns.length === 0) return fallback;
  const settings = { columns: completeReservationListColumns(columns) };
  return hasVisibleReservationListColumn(settings) ? settings : fallback;
}

/** Whether two layouts show the same columns in the same order. */
export const isSameReservationListSettings = (
  a: ReservationListSettings,
  b: ReservationListSettings,
): boolean =>
  a.columns.length === b.columns.length &&
  a.columns.every(
    (column, index) =>
      column.id === b.columns[index]?.id && column.visible === b.columns[index]?.visible,
  );

/**
 * A layout's columns as a store saves them, checked strictly: known columns
 * only, each at most once, at least one shown once the columns left out are
 * completed.
 */
export const reservationListColumnsSchema = z
  .array(
    z
      .object({
        id: reservationListColumnSchema,
        visible: z.boolean(),
      })
      .strict(),
  )
  .min(1)
  .max(RESERVATION_LIST_COLUMNS.length)
  .superRefine((columns, ctx) => {
    const ids = columns.map((column) => column.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "Each column at most once" });
      return;
    }
    if (!hasVisibleReservationListColumn({ columns: completeReservationListColumns(columns) })) {
      ctx.addIssue({ code: "custom", message: "Show at least one column" });
    }
  });

/** A layout as a store saves it (`reservationListColumnsSchema`), nothing else beside its columns. */
export const reservationListSettingsSchema = z
  .object({ columns: reservationListColumnsSchema })
  .strict();
