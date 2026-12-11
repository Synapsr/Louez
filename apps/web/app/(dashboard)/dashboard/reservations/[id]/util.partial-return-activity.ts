import {
  RETURN_EMAIL_STATUSES,
  type ReturnEmailStatus,
} from "@louez/api/contracts/reservation-returns";

/**
 * The history lines of partial returns, read from the activity rows the
 * service writes (packages/api services/reservation-returns.ts): a return
 * (`partial_return`) and a return undone (`partial_return_cancelled`). Rows
 * are free JSON: anything not of the expected shape is left out.
 */

export interface PartialReturnActivityView {
  kind: "returned";
  /** What came back, each "2 × Chair (C-01, C-02)". */
  returned: string[];
  /** What is still out after it, each "3 × Chair". */
  stillOut: string[];
  /** The units that went into maintenance. */
  maintenance: string[];
  email: ReturnEmailStatus | null;
}

export interface PartialReturnCancelledView {
  kind: "cancelled";
  line: string;
  returnedAt: Date | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
    : [];

/** "2 × Chair (C-01, C-02)", or null when the entry is not one. */
function describeLine(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const { product, quantity } = value;
  if (typeof product !== "string" || typeof quantity !== "number" || quantity <= 0) return null;
  const units = strings(value.units);
  return `${quantity} × ${product}${units.length > 0 ? ` (${units.join(", ")})` : ""}`;
}

const describeLines = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((entry) => {
        const line = describeLine(entry);
        return line ? [line] : [];
      })
    : [];

export function partialReturnActivityView(
  activityType: string,
  metadata: Record<string, unknown> | null,
): PartialReturnActivityView | PartialReturnCancelledView | null {
  if (!metadata) return null;
  if (activityType === "partial_return") {
    const email = RETURN_EMAIL_STATUSES.find((status) => status === metadata.customerEmail);
    return {
      kind: "returned",
      returned: describeLines(metadata.lines),
      stillOut: describeLines(metadata.stillOut),
      maintenance: isRecord(metadata.maintenance) ? strings(metadata.maintenance.units) : [],
      email: email ?? null,
    };
  }
  if (activityType === "partial_return_cancelled") {
    const line = describeLine(metadata);
    if (!line) return null;
    const returnedAt =
      typeof metadata.returnedAt === "string" ? new Date(metadata.returnedAt) : null;
    return {
      kind: "cancelled",
      line,
      returnedAt: returnedAt && !Number.isNaN(returnedAt.getTime()) ? returnedAt : null,
    };
  }
  return null;
}
