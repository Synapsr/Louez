import type { ExportFormat, ExportType } from "@/lib/export/types";
import { shiftDay, type DayRange } from "@/lib/utils/util.day-range";

/** What the page exports: the contracts' PDFs, or one of the tables. */
export type ExportKind = "contracts" | ExportType;

/**
 * The exports in the order the page lists them, with the files each one
 * downloads. Contracts come as a ZIP of PDFs; the products ignore the period.
 */
export const EXPORT_ROWS = [
  { kind: "payments", formats: ["csv", "json"] },
  { kind: "contracts", formats: ["zip"] },
  { kind: "reservations", formats: ["csv", "json"] },
  { kind: "customers", formats: ["csv", "json"] },
  { kind: "products", formats: ["csv", "json"] },
] as const satisfies readonly { kind: ExportKind; formats: readonly (ExportFormat | "zip")[] }[];

/** Both days inclusive: the server allows a year between them, so 366 days. */
export const EXPORT_MAX_DAYS = 366;

export const PERIOD_PRESETS = ["lastMonth", "thisMonth", "lastQuarter", "thisYear"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

/** The first day of a month, `months` away from the month of `day`. */
const monthStart = (day: string, months: number): string => {
  const index = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
};

/** A preset's days in the store's calendar, `today` being the store's day. */
export const presetRange = (preset: PeriodPreset, today: string): DayRange => {
  switch (preset) {
    case "lastMonth":
      return { from: monthStart(today, -1), to: shiftDay(monthStart(today, 0), -1) };
    case "thisMonth":
      return { from: monthStart(today, 0), to: today };
    case "lastQuarter": {
      // The quarter before the current one, whole.
      const quarterOffset = (Number(today.slice(5, 7)) - 1) % 3;
      const start = monthStart(today, -quarterOffset - 3);
      return { from: start, to: shiftDay(monthStart(start, 3), -1) };
    }
    case "thisYear":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
  }
};
