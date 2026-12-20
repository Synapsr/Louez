/**
 * What an answer of the dashboard copilot did, read from the tool parts the
 * browser already received with it: the topics it looked up, and each change
 * it made. Pure: the chat's messages draw one quiet line per kind from it.
 * A tool that failed, or a payment still waiting for the person's approval
 * (its card says so), leaves no trace.
 */

/** What a read tool looked up, as the line names it. */
export type ReadTopic =
  | "products"
  | "availability"
  | "reservations"
  | "customers"
  | "payments"
  | "stats"
  | "upcoming"
  | "overdue"
  | "categories"
  | "settings";

/** Each read tool of `createAITools` (lib/ai/tools.ts), by the topic it reads. */
const READ_TOOLS: Readonly<Record<string, ReadTopic>> = {
  list_products: "products",
  get_product: "products",
  check_availability: "availability",
  list_reservations: "reservations",
  get_reservation: "reservations",
  get_reservation_counters: "reservations",
  list_customers: "customers",
  get_customer: "customers",
  list_payments: "payments",
  get_dashboard_stats: "stats",
  get_product_performance: "stats",
  get_revenue_report: "stats",
  calendar_upcoming: "upcoming",
  calendar_overdue: "overdue",
  list_categories: "categories",
  get_store_settings: "settings",
};

/** A change, as the line names it. */
export type WriteKind =
  | "reservationStatus"
  | "reservationNotes"
  | "productCreated"
  | "productUpdated"
  | "productArchived"
  | "customerCreated"
  | "customerUpdated"
  | "categoryCreated"
  | "categoryUpdated"
  | "categoryDeleted"
  | "storeInfo"
  | "paymentRecorded"
  | "paymentDeleted"
  | "depositReturned";

/** Each write tool of `createAITools`, by the change it makes. */
const WRITE_TOOLS: Readonly<Record<string, WriteKind>> = {
  update_reservation_status: "reservationStatus",
  update_reservation_notes: "reservationNotes",
  create_product: "productCreated",
  update_product: "productUpdated",
  archive_product: "productArchived",
  create_customer: "customerCreated",
  update_customer: "customerUpdated",
  create_category: "categoryCreated",
  update_category: "categoryUpdated",
  delete_category: "categoryDeleted",
  update_store_info: "storeInfo",
  record_payment: "paymentRecorded",
  delete_payment: "paymentDeleted",
  return_deposit: "depositReturned",
};

/** The reservation statuses `update_reservation_status` sets. */
export const TRACE_RESERVATION_STATUSES = [
  "confirmed",
  "ongoing",
  "completed",
  "cancelled",
  "rejected",
] as const;
export type TraceReservationStatus = (typeof TRACE_RESERVATION_STATUSES)[number];

export interface WriteTrace {
  kind: WriteKind;
  /** The reservation's number, without "#". */
  number?: string;
  /** The record's name (a product, a customer, a category). */
  name?: string;
  /** The reservation's new status. */
  status?: TraceReservationStatus;
  /** The record's dashboard page, as the tool returned it (absolute). */
  href?: string;
}

export interface ToolTrace {
  /** Each topic once, in the order first read. */
  reads: ReadTopic[];
  writes: WriteTrace[];
}

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const text = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const isTraceStatus = (value: unknown): value is TraceReservationStatus =>
  (TRACE_RESERVATION_STATUSES as readonly unknown[]).includes(value);

/** The write a successful tool output describes, or null when it changed nothing. */
function writeOf(kind: WriteKind, output: Record<string, unknown>): WriteTrace | null {
  const isPayment =
    kind === "paymentRecorded" || kind === "paymentDeleted" || kind === "depositReturned";
  // A payment tool changes money only once approved: its other answers
  // (approval_required, pending, declined…) changed nothing.
  if (isPayment && output.status !== "done") return null;
  // An existing category handed back is not a creation.
  if (kind === "categoryCreated" && output.created === false) return null;

  const trace: WriteTrace = { kind };
  const number = text(output.number) ?? text(output.reservationNumber);
  if (number) trace.number = number.replace(/^#/, "");
  const fullName = [text(output.firstName), text(output.lastName)].filter(Boolean).join(" ");
  const name = text(output.name) ?? (fullName || undefined);
  if (name) trace.name = name;
  if (kind === "reservationStatus" && isTraceStatus(output.to)) trace.status = output.to;
  const href = text(record(output.links)?.dashboard);
  if (href) trace.href = href;
  return trace;
}

/** The trace of a message's parts (`UIMessage["parts"]`). */
export function toolTraceOf(
  parts: readonly { type: string; state?: string; output?: unknown }[],
): ToolTrace {
  const reads: ReadTopic[] = [];
  const writes: WriteTrace[] = [];
  for (const part of parts) {
    if (!part.type.startsWith("tool-") || part.state !== "output-available") continue;
    const output = record(part.output);
    // A tool's own refusal comes back as `{ error }`: nothing was read or changed.
    if (!output || "error" in output) continue;
    const tool = part.type.slice("tool-".length);
    const topic = READ_TOOLS[tool];
    if (topic) {
      if (!reads.includes(topic)) reads.push(topic);
      continue;
    }
    const kind = WRITE_TOOLS[tool];
    const write = kind ? writeOf(kind, output) : null;
    if (write) writes.push(write);
  }
  return { reads, writes };
}
