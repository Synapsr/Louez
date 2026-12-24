import {
  apiEffects,
  apiHandoffs,
  apiJobs,
  apiOperations,
  customers,
  db,
  excludeTestReservations,
  inboxAcknowledgements,
  isPaymentReceiptSql,
  lockStoreRow,
  invoicePayments,
  invoices,
  isStripeRefundPaymentSql,
  paymentDisputes,
  paymentRefundOperations,
  payments,
  productUnits,
  products,
  readReservationGateSince,
  receivedInvoices,
  reservationActivity,
  reservations,
  storeIntegrations,
  storeInvitations,
  users,
  type ReservationGateReason,
} from "@louez/db";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  notExists,
  notInArray,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";

import {
  INBOX_ACKNOWLEDGE_MAX,
  INBOX_ITEM_TYPES,
  INBOX_PAGE_DEFAULT,
  inboxErrors,
  type InboxItem,
  type InboxItemType,
  type ListInboxInput,
} from "../contracts/inbox";
import { isProcessorKey, PROCESSOR_MANIFESTS } from "@louez/payments/manifests";

import type { ResourceLinks } from "../contracts/links";
import { databaseNow } from "../platform/database-clock";
import { creditNoteStillOwedSql } from "../platform/effects";
import { platformErrors } from "../platform/errors";
import { sanitizeError } from "../platform/sanitize-error";
import { OPERATION_LEASE_SECONDS } from "../platform/operations";
import { API_DOMAINS, type ApiDomain } from "../platform/permissions";
import {
  dashboardPageLinks,
  productLinks,
  reservationLinks,
  storeLinks,
  type LinkStore,
} from "../platform/links";
import type { LogPort, ProductImageOperation, UrlsPort } from "../platform/ports";
import { STEP_KINDS, type StepKind } from "../contracts/handoffs";
import { CAPACITY_VERDICT_ACTIVITY_TYPES } from "../contracts/reservations";
import {
  HANDOFF_KIND_DOMAINS,
  HANDOFF_WAIT_MS,
  approvalPayloadOf,
  connectionReadsApproval,
  liveConnections,
  handoffUrl,
  handoffView,
} from "./handoffs";
import { depositReturnDeadlineOf, listOverdueDepositReturns } from "./deposit-returns";
import { IMAGE_JOB_KINDS, imageOperationOf } from "./product-images";
import { getLaunchChecklist } from "./launch";
import { readDuePartnerMonths } from "./partner-space";
import { findConflictingAssignments, loadStoreUnitWindows } from "./unit-conflicts";

/**
 * The inbox: what needs the store's attention, read from where each thing
 * already lives (reservations, their history, disputes, invoices, the
 * outbox, the API's operations, the billing gate, the launch checklist).
 * Nothing is copied: an item leaves the inbox as soon as what it is about is
 * handled, and a store can mark an item as handled (`inbox_acknowledgements`).
 *
 * Items come in one order, by when they entered the inbox, then type, then
 * record. The cursor holds the last position read, so a caller that polls
 * gets only what entered since. Each item's `occurredAt` is never earlier
 * than the moment it could first be read, and an item shows only once it is
 * HOLD_BACK_MS old, so a row committed late is not passed over.
 */

/** How long an item waits before it shows: longer than a write's transaction. */
export const INBOX_HOLD_BACK_MS = 30_000;
const DAY_MS = 86_400_000;
/** Payment failures older than this are left out. */
const PAYMENT_FAILURE_DAYS = 30;
/** Pickups late on a rental that ended longer ago than this are left out. */
const STALE_PICKUP_DAYS = 30;
/** A deposit hold shows this long before it expires. */
const DEPOSIT_NOTICE_HOURS = 48;
/**
 * A deposit authorization Stripe has not confirmed shows once it is this old: a
 * request and its webhook settle one within seconds. It never leaves by age.
 */
const DEPOSIT_UNCONFIRMED_MINUTES = 15;
/**
 * A release Louez owes shows once it is this old: the outbox asks Stripe at once, and
 * again after 1, 2, 4… minutes. It never leaves by age.
 */
const DEPOSIT_RELEASE_GRACE_MINUTES = 30;
/**
 * A refund of an online payment still open shows once it is this old: past its key's
 * life, only Stripe's account of the charge settles it (apps/web
 * lib/reservations/stripe-refund.ts). It never leaves by age.
 */
const REFUND_UNCONFIRMED_HOURS = 24;
/** Rejected e-invoices older than this are left out. */
const EINVOICE_DAYS = 90;
/** Operations older than this are left out. */
const OPERATION_DAYS = 7;
/** Failed handoffs older than this are left out. */
const HANDOFF_FAILURE_DAYS = 7;
/** Approvals that ended without being carried out (refused, expired, revoked) older than this are left out. */
const APPROVAL_ENDED_DAYS = 7;
/** What makes a pending approval a warning: money, a stock override, a person's access. */
const APPROVAL_WARNINGS: readonly string[] = ["money", "stock_override", "access_removed"];
/** Failed image jobs older than this are left out. */
const IMAGE_JOB_FAILURE_DAYS = 7;

/** The domains a caller must read to see an item of each type; the first one to acknowledge it. */
export const INBOX_ITEM_DOMAINS: Record<InboxItemType, readonly ApiDomain[]> = {
  booking_request: ["reservations"],
  date_change_request: ["reservations"],
  pickup_overdue: ["reservations"],
  return_overdue: ["reservations"],
  deposit_expiring: ["payments", "reservations"],
  payment_failed: ["payments", "reservations"],
  deposit_unconfirmed: ["payments", "reservations"],
  deposit_release_failed: ["payments", "reservations"],
  deposit_return_overdue: ["payments", "reservations"],
  refund_unconfirmed: ["payments", "reservations"],
  refund_undone: ["payments", "reservations"],
  credit_note_not_issued: ["payments", "reservations"],
  dispute_open: ["payments", "reservations"],
  unit_conflict: ["reservations", "products"],
  overbooking: ["reservations"],
  supplier_invoice: ["integrations"],
  einvoice_rejected: ["reservations"],
  billing_gate_closed: ["settings"],
  store_not_live: ["settings"],
  message_not_sent: ["reservations"],
  operation_unknown: [],
  // Each handoff by its kind's domain (HANDOFF_KIND_DOMAINS), in its source and acknowledgement.
  handoff_waiting: [],
  // Each approval to the connection that asked, or by its procedure's domain, in its source and acknowledgement.
  approval_waiting: [],
  invitation_not_sent: ["team"],
  image_job_failed: ["products"],
  partner_payout_due: ["online_store"],
};

export type InboxRights = Partial<Record<ApiDomain, boolean>>;

/** Who reads the inbox, and what they may see. */
export interface InboxReader {
  store: LinkStore & {
    createdAt: Date;
    /** When the turnover buffer or the pending rule last changed (null: never). */
    availabilityRulesChangedAt: Date | null;
    /** When the deposit return deadline last changed (null: never). */
    depositReturnDeadlineChangedAt: Date | null;
    settings: {
      currency?: string;
      timezone?: string;
      pendingBlocksAvailability?: boolean;
      turnoverBufferMinutes?: number;
      depositReturnDeadlineDays?: number | null;
    } | null;
  };
  urls: UrlsPort;
  hostedBy: "lumycloud" | null;
  /** What the caller may read: the member's role cut down to the connection's scopes. */
  reads: InboxRights;
  /** The types the caller lists; absent: every type its reads show. */
  types?: readonly InboxItemType[];
  /**
   * Whose operations show: a connection sees its own (its key), a dashboard
   * session every operation of the store (null).
   */
  operationsOf: string | null;
  /**
   * The key or the token that reads, for a connection; absent for a
   * dashboard session. Its own approvals show to it, in the domains it reads
   * (`connectionReadsApproval`).
   */
  connection?: { kind: string; id: string | null };
  /**
   * Procedures the caller's agent never reaches, by capability id
   * (`ClientWithholding.capabilities`): no item names their tool, and a
   * failed photo job the agent can neither follow nor start again is not
   * shown. Absent: none.
   */
  withheld?: readonly string[];
  /**
   * The same agent's forbidden procedures, by router path
   * (`withheldProcedurePaths`): no unknown operation of theirs shows, as the
   * agent can neither check nor retry it. Absent: none.
   */
  withheldProcedures?: readonly string[];
  /** Where a source that failed is logged (`ApiPorts.log`). Absent: stderr. */
  log?: LogPort;
}

export const mayShow = (reads: InboxRights, type: InboxItemType) =>
  INBOX_ITEM_DOMAINS[type].every((domain) => reads[domain] === true);

// --- Cursor ------------------------------------------------------------------

/** A position in the inbox's order: when, then type, then record. */
interface Position {
  t: number;
  k: string;
  r: string;
}

/** Past every type name: a position at a time with this type covers that whole instant. */
const END_OF_INSTANT = "~";

function comparePositions(a: Position, b: Position) {
  if (a.t !== b.t) return a.t < b.t ? -1 : 1;
  if (a.k !== b.k) return a.k < b.k ? -1 : 1;
  if (a.r !== b.r) return a.r < b.r ? -1 : 1;
  return 0;
}

/** Before every item: where a type that never read anything stands. */
const START: Position = { t: 0, k: "", r: "" };

/**
 * Where a poller stands: the last position read, and the types that stand
 * earlier (`behind`) because their source failed, or has not caught up
 * since, so their items still come with a later call.
 */
interface Cursor {
  at: Position;
  behind: Partial<Record<InboxItemType, Position>>;
}

const maxPosition = (a: Position, b: Position) => (comparePositions(a, b) >= 0 ? a : b);

/**
 * `{ t, k, r }`, and `b` when types stand behind: each position once, with
 * its types (`[t, k, r, [types]]`), so a cursor stays short.
 */
function encodeCursor({ at, behind }: Cursor) {
  const groups = new Map<string, [number, string, string, InboxItemType[]]>();
  for (const [type, position] of Object.entries(behind) as [InboxItemType, Position][]) {
    const key = JSON.stringify([position.t, position.k, position.r]);
    const group = groups.get(key) ?? [position.t, position.k, position.r, []];
    group[3].push(type);
    groups.set(key, group);
  }
  const body = groups.size > 0 ? { ...at, b: [...groups.values()] } : at;
  return Buffer.from(JSON.stringify(body)).toString("base64url");
}

function isPosition(value: Partial<Position>): value is Position {
  const { t, k, r } = value;
  return (
    typeof t === "number" &&
    Number.isSafeInteger(t) &&
    t >= 0 &&
    typeof k === "string" &&
    k.length <= 40 &&
    typeof r === "string" &&
    r.length <= 64
  );
}

function decodeCursor(raw: string): Cursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    throw inboxErrors.invalidCursor();
  }
  const { t, k, r, b } = (parsed ?? {}) as Partial<Position> & { b?: unknown };
  const at = { t, k, r };
  if (!isPosition(at)) throw inboxErrors.invalidCursor();
  const behind: Cursor["behind"] = {};
  if (b !== undefined) {
    if (!Array.isArray(b) || b.length > INBOX_ITEM_TYPES.length) throw inboxErrors.invalidCursor();
    for (const group of b) {
      const [gt, gk, gr, types] = Array.isArray(group) ? group : [];
      const position = { t: gt, k: gk, r: gr };
      // A type stands behind the cursor's position, never at it or after, and once.
      if (
        !isPosition(position) ||
        comparePositions(position, at) >= 0 ||
        !Array.isArray(types) ||
        types.length === 0
      ) {
        throw inboxErrors.invalidCursor();
      }
      for (const type of types) {
        if (typeof type !== "string" || !isItemType(type) || behind[type]) {
          throw inboxErrors.invalidCursor();
        }
        behind[type] = position;
      }
    }
  }
  return { at, behind };
}

// --- SQL helpers -------------------------------------------------------------

/** A date as MySQL reads it in a UTC session, to compare with any expression. */
const at = (date: Date) => date.toISOString().slice(0, 23).replace("T", " ");

const binary = (value: SQLWrapper | string) => sql`CAST(${value} AS BINARY)`;

interface Window {
  storeId: string;
  /** The last position read; null from the start. */
  after: Position | null;
  /** Types that read from an earlier position than `after` (`Cursor.behind`). */
  behind?: Cursor["behind"];
  /** Nothing later shows yet. */
  horizon: Date;
  now: Date;
  /** Rows each source reads: one more than the page. */
  take: number;
  /**
   * Only these records, acknowledged ones included: the current occurrences
   * an acknowledgement is checked against.
   */
  records?: readonly string[];
}

/**
 * The rows of a source the page may hold: after the cursor, not later than
 * the horizon, and not acknowledged by the store.
 */
function inWindow(
  window: Window,
  type: InboxItemType,
  occurred: SQLWrapper,
  recordId: SQLWrapper,
): SQL {
  const conditions: SQL[] = [sql`${occurred} <= ${at(window.horizon)}`];
  const { after } = window;
  if (after) {
    const time = at(new Date(after.t));
    if (type > after.k) conditions.push(sql`${occurred} >= ${time}`);
    else if (type < after.k) conditions.push(sql`${occurred} > ${time}`);
    else {
      conditions.push(
        sql`(${occurred} > ${time} OR (${occurred} = ${time} AND ${binary(recordId)} > ${binary(after.r)}))`,
      );
    }
  }
  if (window.records) {
    conditions.push(
      sql`${recordId} IN (${sql.join(
        window.records.map((record) => sql`${record}`),
        sql`, `,
      )})`,
    );
    return sql`(${sql.join(conditions, sql` AND `)})`;
  }
  conditions.push(
    notExists(
      db
        .select({ one: sql`1` })
        .from(inboxAcknowledgements)
        .where(
          and(
            eq(inboxAcknowledgements.storeId, window.storeId),
            eq(inboxAcknowledgements.itemType, type),
            sql`${inboxAcknowledgements.recordId} = ${recordId}`,
            sql`${inboxAcknowledgements.occurredAt} = ${occurred}`,
          ),
        ),
    ),
  );
  return sql`(${sql.join(conditions, sql` AND `)})`;
}

const inOrder = (occurred: SQLWrapper, recordId: SQLWrapper) => [
  asc(sql`${occurred}`),
  asc(binary(recordId)),
];

// --- Shaping -----------------------------------------------------------------

interface Candidate {
  recordId: string;
  item: InboxItem;
}

const customerNameOf = (
  reader: InboxReader,
  row: { firstName: string | null; lastName: string | null; companyName?: string | null },
) => {
  if (!reader.reads.customers) return null;
  const name =
    row.companyName || [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || null;
  return name;
};

function dayFormatter(timeZone: string | undefined) {
  const options = { day: "numeric", month: "short", year: "numeric" } as const;
  try {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: timeZone || "UTC" });
  } catch {
    return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
  }
}

interface Shaper {
  reader: InboxReader;
  day: (date: Date) => string;
  currency: string;
}

const money = (amount: string | number | null | undefined, currency: string) =>
  amount === null || amount === undefined || amount === ""
    ? null
    : `${typeof amount === "number" ? amount.toFixed(2) : amount} ${currency}`;

interface ReservationRow {
  id: string;
  number: string;
  startDate: Date;
  endDate: Date;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

/** The reservation an item is about, and the words that name it in a sentence. */
function aboutReservation(shaper: Shaper, row: ReservationRow) {
  const customerName = customerNameOf(shaper.reader, row);
  const dates = `${shaper.day(row.startDate)} to ${shaper.day(row.endDate)}`;
  return {
    reservation: {
      id: row.id,
      number: row.number,
      startDate: row.startDate,
      endDate: row.endDate,
      customerName,
    },
    name: `reservation ${row.number}${customerName ? ` (${customerName}, ${dates})` : ` (${dates})`}`,
    links: reservationLinks(shaper.reader.urls, shaper.reader.store, row),
  };
}

function candidate(
  type: InboxItemType,
  recordId: string,
  fields: Omit<InboxItem, "id" | "type">,
): Candidate {
  return { recordId, item: { id: `${type}:${recordId}`, type, ...fields } };
}

const reservationColumns = {
  id: reservations.id,
  number: reservations.number,
  startDate: reservations.startDate,
  endDate: reservations.endDate,
  firstName: customers.firstName,
  lastName: customers.lastName,
  companyName: customers.companyName,
};

const RESERVATION_TOOLS = ["reservations_get"];

// --- Sources -----------------------------------------------------------------

type Source = (window: Window, shaper: Shaper) => Promise<Candidate[]>;

/** Pending requests for the store to answer: not a checkout waiting for its payment, not a marketplace hold. */
const bookingRequests: Source = async (window, shaper) => {
  // From its creation, or from when its checkout stopped waiting for payment.
  const checkoutEnded = sql`(SELECT MAX(${payments.updatedAt}) FROM ${payments} WHERE ${payments.reservationId} = ${reservations.id} AND ${payments.type} = 'rental' AND ${payments.method} IN ('stripe', 'online') AND ${payments.checkoutSessionId} IS NOT NULL AND ${payments.status} <> 'pending')`;
  const requestSince =
    sql<Date>`GREATEST(${reservations.createdAt}, COALESCE(${checkoutEnded}, ${reservations.createdAt}))`.mapWith(
      reservations.createdAt,
    );
  const rows = await db
    .select({ ...reservationColumns, occurredAt: requestSince })
    .from(reservations)
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(reservations.status, "pending"),
        sql`COALESCE(${reservations.source}, 'online') <> 'marketplace'`,
        notExists(
          db
            .select({ one: sql`1` })
            .from(payments)
            .where(
              and(
                eq(payments.reservationId, reservations.id),
                eq(payments.type, "rental"),
                inArray(payments.method, ["stripe", "online"]),
                eq(payments.status, "pending"),
                isNotNull(payments.checkoutSessionId),
              ),
            ),
        ),
        inWindow(window, "booking_request", requestSince, reservations.id),
      ),
    )
    .orderBy(...inOrder(requestSince, reservations.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    return candidate("booking_request", row.id, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `The booking request ${about.name} waits for your answer: accept or decline it.`,
      reservation: about.reservation,
      details: { reservationId: row.id, reservationNumber: row.number },
      tools: ["reservations_get", "reservations_update_status"],
      links: about.links,
    });
  });
};

/** A customer's request for another return date, not answered yet. */
const dateChangeRequests: Source = async (window, shaper) => {
  const field = (path: string) =>
    sql`JSON_UNQUOTE(JSON_EXTRACT(${reservationActivity.metadata}, ${path}))`;
  const rows = await db
    .select({
      ...reservationColumns,
      requestId: reservationActivity.id,
      occurredAt: reservationActivity.createdAt,
      metadata: reservationActivity.metadata,
    })
    .from(reservations)
    .innerJoin(reservationActivity, eq(reservationActivity.reservationId, reservations.id))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        inArray(reservations.status, ["confirmed", "ongoing"]),
        eq(reservationActivity.activityType, "note_updated"),
        sql`${field("$.kind")} = 'return_date_request'`,
        sql`${field("$.status")} = 'pending'`,
        inWindow(
          window,
          "date_change_request",
          reservationActivity.createdAt,
          reservationActivity.id,
        ),
      ),
    )
    .orderBy(...inOrder(reservationActivity.createdAt, reservationActivity.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const metadata = row.metadata ?? {};
    const requested =
      typeof metadata.requestedEndDate === "string" ? new Date(metadata.requestedEndDate) : null;
    const reason = typeof metadata.reason === "string" ? metadata.reason : null;
    return candidate("date_change_request", row.requestId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `The customer of ${about.name} asks to return it on ${
        requested && !Number.isNaN(requested.getTime()) ? shaper.day(requested) : "another date"
      }: accept or decline the request in Louez.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        requestId: row.requestId,
        originalEndDate:
          typeof metadata.originalEndDate === "string" ? metadata.originalEndDate : null,
        requestedEndDate:
          typeof metadata.requestedEndDate === "string" ? metadata.requestedEndDate : null,
        // The customer's own words may name them.
        reason: shaper.reader.reads.customers ? reason : null,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/** A confirmed reservation past its start, not marked picked up. */
const latePickups: Source = async (window, shaper) => {
  // Late from its start, or from when it became confirmed or went back to it.
  // Late from its start, or from the change that made it late: confirmed
  // late, sent back to confirmed, or its start moved into the past. A note
  // or a payment changes neither.
  const occurred =
    sql<Date>`GREATEST(${reservations.startDate}, COALESCE(${reservations.scheduleChangedAt}, ${reservations.createdAt}), COALESCE(${reservations.billableAt}, ${reservations.createdAt}), COALESCE(${reservations.pickedUpAt}, ${reservations.createdAt}))`.mapWith(
      reservations.startDate,
    );
  const rows = await db
    .select({ ...reservationColumns, occurredAt: occurred })
    .from(reservations)
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(reservations.status, "confirmed"),
        gt(reservations.endDate, new Date(window.now.getTime() - STALE_PICKUP_DAYS * DAY_MS)),
        inWindow(window, "pickup_overdue", occurred, reservations.id),
      ),
    )
    .orderBy(...inOrder(occurred, reservations.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const hoursLate = Math.max(
      0,
      Math.floor((window.now.getTime() - row.startDate.getTime()) / 3_600_000),
    );
    return candidate("pickup_overdue", row.id, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `${capitalize(about.name)} started on ${shaper.day(row.startDate)} and is not marked picked up: mark it picked up, or cancel it if the customer did not come.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        startDate: row.startDate.toISOString(),
        hoursLate,
      },
      tools: ["reservations_get", "reservations_update_status", "reservations_cancel"],
      links: about.links,
    });
  });
};

/** An ongoing reservation past its end, not marked returned. */
const lateReturns: Source = async (window, shaper) => {
  // Late from its end, or from the change that made it late: picked up late,
  // sent back to ongoing, or its end moved into the past.
  const occurred =
    sql<Date>`GREATEST(${reservations.endDate}, COALESCE(${reservations.scheduleChangedAt}, ${reservations.createdAt}), COALESCE(${reservations.pickedUpAt}, ${reservations.createdAt}), COALESCE(${reservations.returnedAt}, ${reservations.createdAt}))`.mapWith(
      reservations.endDate,
    );
  const rows = await db
    .select({ ...reservationColumns, occurredAt: occurred })
    .from(reservations)
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(reservations.status, "ongoing"),
        inWindow(window, "return_overdue", occurred, reservations.id),
      ),
    )
    .orderBy(...inOrder(occurred, reservations.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const lateMs = window.now.getTime() - row.endDate.getTime();
    return candidate("return_overdue", row.id, {
      severity: lateMs >= DAY_MS ? "critical" : "warning",
      occurredAt: row.occurredAt,
      summary: `${capitalize(about.name)} was due back on ${shaper.day(row.endDate)} and is not marked returned: contact the customer, or mark it returned.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        endDate: row.endDate.toISOString(),
        daysLate: Math.max(0, Math.ceil(lateMs / DAY_MS)),
      },
      tools: ["reservations_get", "reservations_update_status"],
      links: about.links,
    });
  });
};

const DEPOSIT_ACTIVITY = "inbox_deposit_activity";
const depositActivity = alias(reservationActivity, DEPOSIT_ACTIVITY);

/** A deposit hold that expires soon, or has expired, on a reservation still open. */
const expiringDeposits: Source = async (window, shaper) => {
  // Two days before it expires, or when the hold was recorded here if later.
  const authorizedAt = sql`(SELECT MAX(${depositActivity.createdAt}) FROM ${reservationActivity} AS ${sql.identifier(DEPOSIT_ACTIVITY)} WHERE ${depositActivity.reservationId} = ${reservations.id} AND ${depositActivity.activityType} = 'deposit_authorized')`;
  const occurred =
    sql<Date>`GREATEST(${reservations.depositAuthorizationExpiresAt} - INTERVAL ${sql.raw(String(DEPOSIT_NOTICE_HOURS))} HOUR, COALESCE(${authorizedAt}, ${reservations.createdAt}))`.mapWith(
      reservations.startDate,
    );
  const rows = await db
    .select({
      ...reservationColumns,
      occurredAt: occurred,
      expiresAt: reservations.depositAuthorizationExpiresAt,
      depositAmount: reservations.depositAmount,
      currency: reservations.currency,
    })
    .from(reservations)
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        inArray(reservations.status, ["pending", "confirmed", "ongoing"]),
        eq(reservations.depositStatus, "authorized"),
        isNotNull(reservations.depositAuthorizationExpiresAt),
        inWindow(window, "deposit_expiring", occurred, reservations.id),
      ),
    )
    .orderBy(...inOrder(occurred, reservations.id))
    .limit(window.take);

  return rows.flatMap((row) => {
    if (!row.expiresAt) return [];
    const about = aboutReservation(shaper, row);
    const expired = row.expiresAt.getTime() <= window.now.getTime();
    const amount = money(row.depositAmount, row.currency ?? shaper.currency);
    return [
      candidate("deposit_expiring", row.id, {
        severity: expired ? "critical" : "warning",
        occurredAt: row.occurredAt,
        summary: expired
          ? `The deposit hold${amount ? ` of ${amount}` : ""} on ${about.name} expired on ${shaper.day(row.expiresAt)}: the card is no longer held.`
          : `The deposit hold${amount ? ` of ${amount}` : ""} on ${about.name} expires on ${shaper.day(row.expiresAt)}: capture or release it in Louez before then.`,
        reservation: about.reservation,
        details: {
          reservationId: row.id,
          reservationNumber: row.number,
          expiresAt: row.expiresAt.toISOString(),
          amount: row.depositAmount,
          currency: row.currency ?? shaper.currency,
          expired,
        },
        tools: RESERVATION_TOOLS,
        links: about.links,
      }),
    ];
  });
};

const UNMATCHED_ACTIVITY = "inbox_unmatched_activity";
const unmatchedActivity = alias(reservationActivity, UNMATCHED_ACTIVITY);

/**
 * A deposit authorization the store asked for, which Stripe has neither confirmed nor
 * refused (apps/web lib/reservations/deposit-hold.ts): its attempt is still pending.
 * Louez takes no other authorization for the reservation until Stripe settles this
 * one, so the store is told to look at it, whatever the reservation's status: the
 * card may be held. When Louez found a PaymentIntent for it that does not match the
 * request (the activity line `recordUnmatchedIntent` writes, apps/web
 * lib/reservations/deposit-hold-writes.ts), the item says so, and names it.
 */
const unconfirmedDeposits: Source = async (window, shaper) => {
  const unmatchedIntent = sql<
    string | null
  >`(SELECT JSON_UNQUOTE(JSON_EXTRACT(${unmatchedActivity.metadata}, '$.unmatchedPaymentIntentId')) FROM ${reservationActivity} AS ${sql.identifier(UNMATCHED_ACTIVITY)} WHERE ${unmatchedActivity.reservationId} = ${payments.reservationId} AND ${unmatchedActivity.activityType} = 'payment_updated' AND JSON_UNQUOTE(JSON_EXTRACT(${unmatchedActivity.metadata}, '$.kind')) = 'deposit_unmatched' AND JSON_UNQUOTE(JSON_EXTRACT(${unmatchedActivity.metadata}, '$.attemptId')) = ${payments.id} ORDER BY ${unmatchedActivity.createdAt} DESC LIMIT 1)`;
  const occurred =
    sql<Date>`(${payments.createdAt} + INTERVAL ${sql.raw(String(DEPOSIT_UNCONFIRMED_MINUTES))} MINUTE)`.mapWith(
      payments.createdAt,
    );
  const rows = await db
    .select({
      ...reservationColumns,
      paymentId: payments.id,
      occurredAt: occurred,
      askedAt: payments.createdAt,
      amount: payments.amount,
      currency: payments.currency,
      unmatchedPaymentIntentId: unmatchedIntent,
    })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(payments.type, "deposit_hold"),
        eq(payments.status, "pending"),
        inWindow(window, "deposit_unconfirmed", occurred, payments.id),
      ),
    )
    .orderBy(...inOrder(occurred, payments.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const amount = money(row.amount, row.currency ?? shaper.currency);
    const asked = `the deposit hold${amount ? ` of ${amount}` : ""} asked on ${shaper.day(row.askedAt)} for ${about.name}`;
    return candidate("deposit_unconfirmed", row.paymentId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: row.unmatchedPaymentIntentId
        ? `Louez found an authorization at Stripe (${row.unmatchedPaymentIntentId}) for ${asked}, but it does not match the request (its amount, card or reference changed), so Louez did not record it: cancel it in Stripe, then close the request in the reservation's deposit section. No other hold is taken until then. If it is captured in Stripe instead, Louez does not record that amount and the request stays open: contact Louez support.`
        : `Stripe has not confirmed ${asked}: check the payment in Stripe. Asking again in Louez asks for the same hold, never a second one, and no other hold is taken until Stripe settles this one or the store, in the reservation's deposit section, says what Stripe shows.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        paymentId: row.paymentId,
        amount: row.amount,
        currency: row.currency ?? shaper.currency,
        askedAt: row.askedAt.toISOString(),
        unmatchedPaymentIntentId: row.unmatchedPaymentIntentId,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/**
 * A second deposit authorization Louez decided against (apps/web
 * lib/reservations/deposit-hold-writes.ts), whose release Stripe has not confirmed
 * this long after it became owed. The debt on the hold's row
 * (`payments.release_owed_at`) is what is read, not the outbox row that works on it:
 * that row may be abandoned, or deleted by the outbox's retention, while the debt
 * stands, and the cron then adds another (deposit-hold-debts.ts). It leaves once
 * Stripe says the authorization is cancelled or captured.
 */
const unreleasedDeposits: Source = async (window, shaper) => {
  const occurred =
    sql<Date>`(${payments.releaseOwedAt} + INTERVAL ${sql.raw(String(DEPOSIT_RELEASE_GRACE_MINUTES))} MINUTE)`.mapWith(
      payments.createdAt,
    );
  const rows = await db
    .select({
      ...reservationColumns,
      paymentId: payments.id,
      occurredAt: occurred,
      owedSince: payments.releaseOwedAt,
      paymentIntentId: payments.stripePaymentIntentId,
      amount: payments.amount,
      currency: payments.currency,
    })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(payments.type, "deposit_hold"),
        isNotNull(payments.releaseOwedAt),
        inWindow(window, "deposit_release_failed", occurred, payments.id),
      ),
    )
    .orderBy(...inOrder(occurred, payments.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const amount = money(row.amount, row.currency ?? shaper.currency);
    return candidate("deposit_release_failed", row.paymentId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `Stripe has not confirmed the release of a second deposit hold${amount ? ` of ${amount}` : ""} on ${about.name}, which is not the reservation's hold: the customer's card may still carry it. Louez keeps asking Stripe to cancel it; check the payment${row.paymentIntentId ? ` ${row.paymentIntentId}` : ""} in Stripe and cancel it there if it is still held.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        paymentId: row.paymentId,
        paymentIntentId: row.paymentIntentId,
        amount: row.amount,
        currency: row.currency ?? shaper.currency,
        owedSince: row.owedSince?.toISOString() ?? null,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/**
 * A deposit collected on a returned rental, by hand or by capturing a card
 * hold, and not given back past the store's deadline
 * (`settings.depositReturnDeadlineDays`, calendar days after the return in
 * the store's time zone), as the reservation's follow-up counts it from its
 * payments (services/deposit-returns.ts): what is left to give back is at
 * most what `record_deposit_return` takes, and a card hold not captured is
 * never in it. Nothing without a deadline. Read whole for the store,
 * then put in the inbox's order here. It shows from its due date, or from the
 * store's last change of its deadline, or from the last payment that raised
 * what is owed, whichever is last; it leaves once nothing is left to give back.
 */
const overdueDepositReturns: Source = async (window, shaper) => {
  const { store } = shaper.reader;
  const deadline = depositReturnDeadlineOf(store.settings);
  if (!deadline) return [];
  const records = window.records ? new Set(window.records) : null;
  const overdue = await listOverdueDepositReturns(
    {
      id: window.storeId,
      deadline,
      deadlineChangedAt: store.depositReturnDeadlineChangedAt,
      currency: shaper.currency,
    },
    { now: window.now, reservationIds: window.records },
  );
  const placed = overdue
    .filter((entry) => !records || records.has(entry.reservation.id))
    .map((entry) => ({
      entry,
      position: {
        t: entry.overdueSince.getTime(),
        k: "deposit_return_overdue",
        r: entry.reservation.id,
      },
    }))
    .filter(
      ({ position }) =>
        position.t <= window.horizon.getTime() &&
        (!window.after || comparePositions(position, window.after) > 0),
    )
    .sort((a, b) => comparePositions(a.position, b.position));
  const shown = records
    ? placed
    : await withoutAcknowledged(window.storeId, placed, (placement) => ({
        type: "deposit_return_overdue",
        recordId: placement.entry.reservation.id,
        occurredAt: placement.entry.overdueSince,
      }));

  return shown.slice(0, window.take).map(({ entry }) => {
    const { followUp } = entry;
    const about = aboutReservation(shaper, entry.reservation);
    const owed = money(followUp.remaining, followUp.currency);
    return candidate("deposit_return_overdue", entry.reservation.id, {
      severity: "warning",
      occurredAt: entry.overdueSince,
      summary: `The deposit of ${about.name} was due back on ${shaper.day(followUp.dueAt)}, ${followUp.deadlineDays} days after its return: ${owed} is still to give back to the customer. Give it back, then record the return in Louez.`,
      reservation: about.reservation,
      details: {
        reservationId: entry.reservation.id,
        reservationNumber: entry.reservation.number,
        returnedAt: followUp.returnedAt.toISOString(),
        dueAt: followUp.dueAt.toISOString(),
        daysOverdue: followUp.daysOverdue,
        deadlineDays: followUp.deadlineDays,
        amount: followUp.remaining,
        currency: followUp.currency,
        heldOnCard: followUp.heldOnCard,
        collected: followUp.collected,
        retained: followUp.retained,
        returned: followUp.returned,
      },
      tools: ["reservations_get", "record_deposit_return"],
      links: about.links,
    });
  });
};

/**
 * A refund of an online payment the store asked for, still open a day after it was
 * asked (apps/web lib/reservations/stripe-refund.ts): Stripe has not said whether it
 * made it. Its amount stays held back from what the payment can give back, and no age
 * closes it: only Stripe's account of the charge does, or its refund when it is heard.
 */
const unconfirmedRefunds: Source = async (window, shaper) => {
  const o = paymentRefundOperations;
  const occurred =
    sql<Date>`(${o.createdAt} + INTERVAL ${sql.raw(String(REFUND_UNCONFIRMED_HOURS))} HOUR)`.mapWith(
      o.createdAt,
    );
  const rows = await db
    .select({
      ...reservationColumns,
      operationId: o.id,
      occurredAt: occurred,
      askedAt: o.createdAt,
      paymentId: o.paymentId,
      chargeId: o.stripeChargeId,
      amountMinor: o.amountMinor,
      currency: o.currency,
      status: o.status,
    })
    .from(o)
    .innerJoin(reservations, eq(reservations.id, o.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(o.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        inArray(o.status, ["requested", "unresolved"]),
        inWindow(window, "refund_unconfirmed", occurred, o.id),
      ),
    )
    .orderBy(...inOrder(occurred, o.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const amount = minorToDecimal(row.amountMinor, row.currency);
    const shown = money(amount, row.currency);
    return candidate("refund_unconfirmed", row.operationId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `Stripe has not confirmed the refund${shown ? ` of ${shown}` : ""} asked on ${shaper.day(row.askedAt)} for ${about.name}: check the charge ${row.chargeId} in Stripe. Louez never sends it again once its request is a day old; it keeps the amount held back until Stripe shows the refund or shows it was never made.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        operationId: row.operationId,
        paymentId: row.paymentId,
        chargeId: row.chargeId,
        amount,
        currency: row.currency,
        status: row.status,
        askedAt: row.askedAt.toISOString(),
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

const UNDONE_LISTED_ACTIVITY = "inbox_undone_listed_activity";
const undoneListedActivity = alias(reservationActivity, UNDONE_LISTED_ACTIVITY);
const CREDIT_NOTE_LINK = "inbox_credit_note_link";
const creditNoteLink = alias(invoicePayments, CREDIT_NOTE_LINK);
const CREDIT_NOTE = "inbox_credit_note";
const UNDONE_ORIGINAL = "inbox_undone_original";
const undoneOriginal = alias(payments, UNDONE_ORIGINAL);
const creditNote = alias(invoices, CREDIT_NOTE);

/**
 * Every Stripe refund row that is `failed` (apps/web
 * lib/reservations/stripe-refund-writes.ts): Stripe reported the refund failed or
 * canceled, so the customer was not refunded and the payment counts it for nothing.
 * The store checks it in Stripe and refunds again if needed. A credit note issued for
 * it stands (invoicing has no document that cancels one): the store corrects it by
 * hand. A refund Stripe listed as moving money after reporting it failed stays failed
 * in Louez, and the store checks in Stripe whether the customer was refunded. A deposit's
 * refund that failed on the store's own processor (apps/web lib/payments/deposit-refund.ts)
 * is told the same way.
 */
const undoneRefunds: Source = async (window, shaper) => {
  const creditNoteNumber = sql<
    string | null
  >`(SELECT ${creditNote.number} FROM ${invoicePayments} AS ${sql.identifier(CREDIT_NOTE_LINK)} INNER JOIN ${invoices} AS ${sql.identifier(CREDIT_NOTE)} ON ${creditNote.id} = ${creditNoteLink.invoiceId} WHERE ${creditNoteLink.paymentId} = ${payments.id} AND ${creditNote.type} = 'credit_note' LIMIT 1)`;
  const listedAfterFailure = sql<number>`EXISTS (SELECT 1 FROM ${reservationActivity} AS ${sql.identifier(UNDONE_LISTED_ACTIVITY)} WHERE ${undoneListedActivity.reservationId} = ${payments.reservationId} AND JSON_UNQUOTE(JSON_EXTRACT(${undoneListedActivity.metadata}, '$.kind')) = 'refund_failed_listed' AND JSON_UNQUOTE(JSON_EXTRACT(${undoneListedActivity.metadata}, '$.paymentId')) = ${payments.id})`;
  const occurred = sql<Date>`${payments.updatedAt}`.mapWith(payments.updatedAt);
  const rows = await db
    .select({
      ...reservationColumns,
      listedAfterFailure,
      refundPaymentId: payments.id,
      occurredAt: occurred,
      refundId: sql<
        string | null
      >`COALESCE(${payments.stripeRefundId}, ${payments.processorPaymentId})`,
      processor: payments.processor,
      amount: payments.amount,
      currency: payments.currency,
      creditNoteNumber,
    })
    .from(payments)
    .innerJoin(reservations, eq(reservations.id, payments.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(payments.status, "failed"),
        // Stripe's, or a deposit's on the store's own processor, which names its payment.
        or(isStripeRefundPaymentSql(), eq(payments.method, "online")),
        // The payment it gives back: by its link, or, for an older refund row with none,
        // the payment of its reservation that holds the same charge, as the writer
        // found it. The legacy row is not relinked.
        sql`(${payments.refundOfPaymentId} IS NOT NULL OR EXISTS (SELECT 1 FROM ${payments} AS ${sql.identifier(UNDONE_ORIGINAL)} WHERE ${undoneOriginal.reservationId} = ${payments.reservationId} AND ${undoneOriginal.stripeChargeId} = ${payments.stripeChargeId} AND ${undoneOriginal.id} <> ${payments.id} AND ${undoneOriginal.refundOfPaymentId} IS NULL AND (${undoneOriginal.stripePaymentIntentId} IS NOT NULL OR ${undoneOriginal.checkoutSessionId} IS NOT NULL)))`,
        inWindow(window, "refund_undone", occurred, payments.id),
      ),
    )
    .orderBy(...inOrder(occurred, payments.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const currency = row.currency ?? shaper.currency;
    const shown = money(row.amount, currency);
    const listed = Number(row.listedAfterFailure) === 1;
    const processor = isProcessorKey(row.processor)
      ? PROCESSOR_MANIFESTS[row.processor].name
      : "Stripe";
    const refund = `the refund${row.refundId ? ` ${row.refundId}` : ""}${shown ? ` of ${shown}` : ""} on ${about.name}`;
    return candidate("refund_undone", row.refundPaymentId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: [
        listed
          ? `Stripe reported ${refund} failed, then listed it as moving money: Louez keeps it failed. Check in Stripe whether the customer was refunded, and refund again if needed.`
          : `${processor} reported ${refund} failed: the customer was not refunded, and Louez counts the refund for nothing. Check it in ${processor} and refund again if needed.`,
        row.creditNoteNumber
          ? `The credit note ${row.creditNoteNumber} issued for it stands: correct it by hand in your accounting.`
          : null,
      ]
        .filter(Boolean)
        .join(" "),
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        refundPaymentId: row.refundPaymentId,
        refundId: row.refundId,
        processor,
        amount: row.amount,
        currency,
        creditNoteNumber: row.creditNoteNumber,
        listedAfterFailure: listed,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/**
 * The latest failed online payment or deposit hold of an open reservation,
 * when nothing made it good since: a rental payment completed after the
 * failure (money received, not a refund; a payment request only sends a
 * link), a deposit that is no longer failed.
 */
const failedPayments: Source = async (window, shaper) => {
  const later = alias(reservationActivity, "inbox_later_activity");
  const rows = await db
    .select({
      ...reservationColumns,
      activityId: reservationActivity.id,
      activityType: reservationActivity.activityType,
      occurredAt: reservationActivity.createdAt,
      metadata: reservationActivity.metadata,
      currency: reservations.currency,
    })
    .from(reservations)
    .innerJoin(reservationActivity, eq(reservationActivity.reservationId, reservations.id))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        inArray(reservations.status, ["pending", "quote", "confirmed", "ongoing"]),
        inArray(reservationActivity.activityType, ["payment_failed", "deposit_failed"]),
        gt(
          reservationActivity.createdAt,
          new Date(window.now.getTime() - PAYMENT_FAILURE_DAYS * DAY_MS),
        ),
        // The latest failure of its kind only: a customer who tried three times is one item.
        notExists(
          db
            .select({ one: sql`1` })
            .from(later)
            .where(
              and(
                eq(later.reservationId, reservations.id),
                eq(later.activityType, reservationActivity.activityType),
                or(
                  gt(later.createdAt, reservationActivity.createdAt),
                  and(
                    eq(later.createdAt, reservationActivity.createdAt),
                    gt(binary(later.id), binary(reservationActivity.id)),
                  ),
                ),
              ),
            ),
        ),
        or(
          and(
            eq(reservationActivity.activityType, "payment_failed"),
            notExists(
              db
                .select({ one: sql`1` })
                .from(payments)
                .where(
                  and(
                    eq(payments.reservationId, reservations.id),
                    eq(payments.type, "rental"),
                    eq(payments.status, "completed"),
                    isPaymentReceiptSql(),
                    // Recorded or paid after the failure: a checkout row made
                    // before it counts once paid, a payment typed in later with
                    // an earlier date counts from when it was recorded.
                    sql`GREATEST(${payments.createdAt}, COALESCE(${payments.paidAt}, ${payments.createdAt})) >= ${reservationActivity.createdAt}`,
                  ),
                ),
            ),
          ),
          and(
            eq(reservationActivity.activityType, "deposit_failed"),
            eq(reservations.depositStatus, "failed"),
          ),
        ),
        inWindow(window, "payment_failed", reservationActivity.createdAt, reservationActivity.id),
      ),
    )
    .orderBy(...inOrder(reservationActivity.createdAt, reservationActivity.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const metadata = row.metadata ?? {};
    const deposit = row.activityType === "deposit_failed";
    const currency =
      typeof metadata.currency === "string" ? metadata.currency : (row.currency ?? shaper.currency);
    const rawAmount = metadata.amount;
    const decimal =
      typeof rawAmount === "number"
        ? rawAmount.toFixed(2)
        : typeof rawAmount === "string"
          ? rawAmount
          : null;
    const amount = money(decimal, currency);
    const reason = typeof metadata.error === "string" ? metadata.error : null;
    return candidate("payment_failed", row.activityId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: deposit
        ? `The deposit hold${amount ? ` of ${amount}` : ""} on ${about.name} failed: no deposit is secured.`
        : `An online payment${amount ? ` of ${amount}` : ""} for ${about.name} failed and nothing was paid since.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        kind: deposit ? "deposit" : "rental",
        amount: decimal,
        currency,
        reason,
        declineCode: typeof metadata.declineCode === "string" ? metadata.declineCode : null,
      },
      tools: deposit ? RESERVATION_TOOLS : ["reservations_get", "record_payment"],
      links: about.links,
    });
  });
};

const DISPUTE_NEEDS_RESPONSE = ["needs_response", "warning_needs_response"];

/**
 * A Stripe dispute that is not closed, from when its row was written here:
 * Stripe's own date (`openedAt`) may be earlier than the webhook that brought it.
 */
const openDisputes: Source = async (window, shaper) => {
  const occurred = paymentDisputes.createdAt;
  const rows = await db
    .select({
      ...reservationColumns,
      disputeId: paymentDisputes.id,
      occurredAt: occurred,
      amountMinor: paymentDisputes.amountMinor,
      disputeCurrency: paymentDisputes.currency,
      stripeStatus: paymentDisputes.stripeStatus,
      openedAt: paymentDisputes.openedAt,
    })
    .from(paymentDisputes)
    .innerJoin(reservations, eq(reservations.id, paymentDisputes.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        eq(paymentDisputes.status, "open"),
        inWindow(window, "dispute_open", occurred, paymentDisputes.id),
      ),
    )
    .orderBy(...inOrder(occurred, paymentDisputes.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const currency = row.disputeCurrency.toUpperCase();
    const amount = minorToDecimal(row.amountMinor, currency);
    const needsResponse = DISPUTE_NEEDS_RESPONSE.includes(row.stripeStatus);
    return candidate("dispute_open", row.disputeId, {
      severity: needsResponse ? "critical" : "warning",
      occurredAt: row.occurredAt,
      summary: needsResponse
        ? `The customer of ${about.name} disputed a payment of ${amount} ${currency}: answer the dispute in your Stripe dashboard before Stripe's deadline.`
        : `A dispute of ${amount} ${currency} on ${about.name} is open: Stripe is reviewing it.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        disputeId: row.disputeId,
        amount,
        currency,
        stripeStatus: row.stripeStatus,
        openedAt: row.openedAt?.toISOString() ?? null,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/**
 * A booking that holds a unit retired, or out of service over its dates with
 * the store's turnover buffer, as the product page flags it (the same check,
 * services/unit-conflicts.ts): the booking needs another unit. Read whole for
 * the store, then put in the inbox's order here.
 */
const unitConflicts: Source = async (window, shaper) => {
  const { settings, availabilityRulesChangedAt } = shaper.reader.store;
  const conflicts = await findConflictingAssignments(
    await loadStoreUnitWindows(window.storeId, window.now, {
      turnoverBufferMinutes: settings?.turnoverBufferMinutes,
    }),
    {
      storeId: window.storeId,
      pendingBlocksAvailability: settings?.pendingBlocksAvailability,
      turnoverBufferMinutes: settings?.turnoverBufferMinutes,
    },
  );
  const records = window.records ? new Set(window.records) : null;
  const placed = conflicts
    .filter((conflict) => !records || records.has(conflict.assignmentId))
    .map((conflict) => {
      // From the first cause still there: a conflict is in the inbox once the
      // assignment, the booking's dates and status, that cause and, when they
      // make it, the store's availability rules were all as they are.
      const causeAt = Math.min(...conflict.causes.map((cause) => cause.changedAt.getTime()));
      const rulesAt =
        conflict.madeByRules && availabilityRulesChangedAt
          ? availabilityRulesChangedAt.getTime()
          : 0;
      const occurredAt = new Date(
        Math.max(
          conflict.assignedAt.getTime(),
          conflict.scheduleChangedAt.getTime(),
          causeAt,
          rulesAt,
        ),
      );
      return {
        conflict,
        occurredAt,
        position: { t: occurredAt.getTime(), k: "unit_conflict", r: conflict.assignmentId },
      };
    })
    .filter(
      ({ position }) =>
        position.t <= window.horizon.getTime() &&
        (!window.after || comparePositions(position, window.after) > 0),
    )
    .sort((a, b) => comparePositions(a.position, b.position));
  const shown = records
    ? placed
    : await withoutAcknowledged(window.storeId, placed, (entry) => ({
        type: "unit_conflict",
        recordId: entry.conflict.assignmentId,
        occurredAt: entry.occurredAt,
      }));
  const page = shown.slice(0, window.take);
  if (page.length === 0) return [];

  const [bookings, units] = await Promise.all([
    db
      .select(reservationColumns)
      .from(reservations)
      .leftJoin(customers, eq(customers.id, reservations.customerId))
      .where(
        and(
          eq(reservations.storeId, window.storeId),
          // Test reservations stay out of the inbox.
          excludeTestReservations(),
          inArray(
            reservations.id,
            page.map((entry) => entry.conflict.reservationId),
          ),
        ),
      ),
    db
      .select({
        id: productUnits.id,
        identifier: productUnits.identifier,
        productId: products.id,
        productName: products.name,
      })
      .from(productUnits)
      .innerJoin(products, eq(products.id, productUnits.productId))
      .where(
        and(
          eq(products.storeId, window.storeId),
          inArray(
            productUnits.id,
            page.map((entry) => entry.conflict.productUnitId),
          ),
        ),
      ),
  ]);
  const bookingById = new Map(bookings.map((row) => [row.id, row]));
  const unitById = new Map(units.map((row) => [row.id, row]));

  return page.flatMap(({ conflict, occurredAt }) => {
    const booking = bookingById.get(conflict.reservationId);
    const unit = unitById.get(conflict.productUnitId);
    if (!booking || !unit) return [];
    const about = aboutReservation(shaper, booking);
    const isRetired = conflict.causes.some((cause) => cause.kind === "retired");
    return [
      candidate("unit_conflict", conflict.assignmentId, {
        severity: "warning",
        occurredAt,
        summary: `${capitalize(about.name)} holds unit ${unit.identifier} of ${unit.productName}, which is ${
          isRetired ? "retired" : "out of service over its dates"
        }: move the booking to another unit in Louez${isRetired ? "" : ", or shorten the downtime"}.`,
        reservation: about.reservation,
        details: {
          reservationId: booking.id,
          reservationNumber: booking.number,
          productId: unit.productId,
          unitId: unit.id,
          unitIdentifier: unit.identifier,
          reason: isRetired ? "retired" : "downtime",
        },
        tools: isRetired
          ? ["reservations_get", "products_get_unit_history", "products_reinstate_unit"]
          : [
              "reservations_get",
              "products_get_unit_history",
              "products_update_downtime",
              "products_close_downtime",
            ],
        links: about.links,
      }),
    ];
  });
};

/**
 * A booking the team created or edited over the available stock, not over
 * yet. A reservation's latest capacity verdict decides (services/
 * capacity-verdict.ts): the item leaves once a later edit or confirmation
 * fits the stock.
 */
const overbookings: Source = async (window, shaper) => {
  const later = alias(reservationActivity, "inbox_later_verdict");
  const rows = await db
    .select({
      ...reservationColumns,
      occurredAt: reservationActivity.createdAt,
      metadata: reservationActivity.metadata,
    })
    .from(reservations)
    .innerJoin(reservationActivity, eq(reservationActivity.reservationId, reservations.id))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        inArray(reservations.status, ["pending", "quote", "confirmed", "ongoing"]),
        gt(reservations.endDate, window.now),
        inArray(reservationActivity.activityType, CAPACITY_VERDICT_ACTIVITY_TYPES),
        sql`JSON_EXTRACT(${reservationActivity.metadata}, '$.overbooked') = CAST('true' AS JSON)`,
        notExists(
          db
            .select({ id: later.id })
            .from(later)
            .where(
              and(
                eq(later.reservationId, reservations.id),
                inArray(later.activityType, CAPACITY_VERDICT_ACTIVITY_TYPES),
                sql`JSON_CONTAINS_PATH(${later.metadata}, 'one', '$.overbooked')`,
                gt(later.createdAt, reservationActivity.createdAt),
              ),
            ),
        ),
        inWindow(window, "overbooking", reservationActivity.createdAt, reservations.id),
      ),
    )
    .orderBy(...inOrder(reservationActivity.createdAt, reservations.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const shortfalls = row.metadata?.overbookingShortfalls;
    return candidate("overbooking", row.id, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `${capitalize(about.name)} was booked over the available stock: free up stock or change the booking before it starts.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        productsShort: Array.isArray(shortfalls) ? shortfalls.length : null,
      },
      tools: ["reservations_get", "reservations_get_planning_timeline"],
      links: about.links,
    });
  });
};

/** A supplier invoice received through electronic invoicing, not handled yet. */
const supplierInvoices: Source = async (window, shaper) => {
  const rows = await db
    .select({
      id: receivedInvoices.id,
      occurredAt: receivedInvoices.createdAt,
      sellerName: receivedInvoices.sellerName,
      number: receivedInvoices.number,
      issueDate: receivedInvoices.issueDate,
      totalInclTax: receivedInvoices.totalInclTax,
      currency: receivedInvoices.currency,
    })
    .from(receivedInvoices)
    .where(
      and(
        eq(receivedInvoices.storeId, window.storeId),
        eq(receivedInvoices.ourAction, "none"),
        exists(
          db
            .select({ one: sql`1` })
            .from(storeIntegrations)
            .where(
              and(
                eq(storeIntegrations.storeId, window.storeId),
                eq(storeIntegrations.providerKey, "superpdp"),
              ),
            ),
        ),
        inWindow(window, "supplier_invoice", receivedInvoices.createdAt, receivedInvoices.id),
      ),
    )
    .orderBy(...inOrder(receivedInvoices.createdAt, receivedInvoices.id))
    .limit(window.take);

  return rows.map((row) => {
    const currency = row.currency ?? shaper.currency;
    const amount = money(row.totalInclTax, currency);
    return candidate("supplier_invoice", row.id, {
      severity: "info",
      occurredAt: row.occurredAt,
      summary: `Supplier invoice${row.number ? ` ${row.number}` : ""}${row.sellerName ? ` from ${row.sellerName}` : ""}${amount ? ` (${amount})` : ""} arrived: accept, refuse or acknowledge it in Louez.`,
      reservation: null,
      details: {
        invoiceId: row.id,
        number: row.number,
        sellerName: row.sellerName,
        issueDate: row.issueDate,
        totalInclTax: row.totalInclTax,
        currency,
      },
      tools: [],
      links: dashboardPageLinks(
        shaper.reader.urls,
        shaper.reader.store,
        "/dashboard/purchase-invoices",
      ),
    });
  });
};

/** A customer invoice the e-invoicing network rejected, or that never reached it. */
const rejectedEinvoices: Source = async (window, shaper) => {
  const rows = await db
    .select({
      invoiceId: invoices.id,
      invoiceNumber: invoices.number,
      occurredAt: invoices.updatedAt,
      transmissionStatus: invoices.transmissionStatus,
      ...reservationColumns,
    })
    .from(invoices)
    .innerJoin(reservations, eq(reservations.id, invoices.reservationId))
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(invoices.storeId, window.storeId),
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
        or(
          eq(invoices.transmissionStatus, "rejected"),
          and(eq(invoices.transmissionStatus, "failed"), isNull(invoices.nextAttemptAt)),
        ),
        gt(invoices.updatedAt, new Date(window.now.getTime() - EINVOICE_DAYS * DAY_MS)),
        inWindow(window, "einvoice_rejected", invoices.updatedAt, invoices.id),
      ),
    )
    .orderBy(...inOrder(invoices.updatedAt, invoices.id))
    .limit(window.take);

  return rows.map((row) => {
    const about = aboutReservation(shaper, row);
    const rejected = row.transmissionStatus === "rejected";
    return candidate("einvoice_rejected", row.invoiceId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: rejected
        ? `Invoice ${row.invoiceNumber} for ${about.name} was rejected by the e-invoicing network: check it in Louez.`
        : `Invoice ${row.invoiceNumber} for ${about.name} could not be sent to the e-invoicing network after every try: check it in Louez.`,
      reservation: about.reservation,
      details: {
        reservationId: row.id,
        reservationNumber: row.number,
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber,
        transmissionStatus: row.transmissionStatus,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/** The customer e-mails whose type names their message: their payload has no channel nor notification. */
const CUSTOMER_EMAIL_NOTIFICATION: Record<string, string> = {
  "reservation.modifiedEmail": "customer_reservation_modified",
  "reservation.quoteEmail": "customer_quote_sent",
  "reservation.confirmationEmail": "customer_reservation_confirmed",
};

const MESSAGE_TYPES = [
  "reservation.customerMessage",
  "reservation.storeNotification",
  ...Object.keys(CUSTOMER_EMAIL_NOTIFICATION),
];

const MESSAGE_LABELS: Record<string, string> = {
  customer_request_accepted: "acceptance message",
  customer_request_rejected: "rejection message",
  customer_reservation_cancelled: "cancellation message",
  customer_reservation_modified: "modification message",
  customer_quote_sent: "quote",
  customer_reservation_confirmed: "confirmation message",
};

/**
 * Why a row was given up at once, by the code its reason starts with
 * (platform/effects.ts `EffectSendOutcome`); a row given up after every try
 * has none of these.
 */
const GIVEN_UP_AT_ONCE: Record<string, string> = {
  recipient_changed: "the customer's address changed after it was written",
  email_not_configured: "no e-mail service is set up",
  sms_not_configured: "no SMS service is set up",
  invalid_payload: "it was written wrong",
  row_mismatch: "it was written wrong",
};
const givenUpReason = (lastError: string | null) =>
  /^Abandoned: ([a-z_]+)/.exec(lastError ?? "")?.[1] ?? null;

/** A message to a customer, or a store notification, the outbox gave up on. */
const unsentMessages: Source = async (window, shaper) => {
  const rows = await db
    .select({
      effectId: apiEffects.id,
      type: apiEffects.type,
      payload: apiEffects.payload,
      lastError: apiEffects.lastError,
      // An abandoned row's next attempt is the time it was abandoned (platform/effects.ts).
      occurredAt: apiEffects.nextAttemptAt,
      reservationId: reservations.id,
      number: reservations.number,
      startDate: reservations.startDate,
      endDate: reservations.endDate,
      firstName: customers.firstName,
      lastName: customers.lastName,
      companyName: customers.companyName,
    })
    .from(apiEffects)
    .leftJoin(
      reservations,
      and(eq(reservations.id, apiEffects.reservationId), eq(reservations.storeId, window.storeId)),
    )
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(apiEffects.storeId, window.storeId),
        eq(apiEffects.status, "abandoned"),
        inArray(apiEffects.type, [...MESSAGE_TYPES]),
        // Test reservations stay out of the inbox; a message of none stays in.
        or(isNull(reservations.id), excludeTestReservations()),
        inWindow(window, "message_not_sent", apiEffects.nextAttemptAt, apiEffects.id),
      ),
    )
    .orderBy(...inOrder(apiEffects.nextAttemptAt, apiEffects.id))
    .limit(window.take);

  return rows.map((row) => {
    const payload = row.payload ?? {};
    const email = CUSTOMER_EMAIL_NOTIFICATION[row.type];
    const channel = email ? "email" : typeof payload.channel === "string" ? payload.channel : null;
    const toCustomer = row.type === "reservation.customerMessage" || Boolean(email);
    const notification =
      email ?? (typeof payload.notification === "string" ? payload.notification : null);
    const about =
      row.reservationId && row.number && row.startDate && row.endDate
        ? aboutReservation(shaper, {
            id: row.reservationId,
            number: row.number,
            startDate: row.startDate,
            endDate: row.endDate,
            firstName: row.firstName,
            lastName: row.lastName,
            companyName: row.companyName,
          })
        : null;
    const reason = givenUpReason(row.lastError);
    const why = reason ? GIVEN_UP_AT_ONCE[reason] : undefined;
    const what = toCustomer
      ? `The ${(notification && MESSAGE_LABELS[notification]) ?? "message"}${channel ? ` (${channel})` : ""} to the customer`
      : `The store notification${channel ? ` (${channel})` : ""}`;
    return candidate("message_not_sent", row.effectId, {
      severity: toCustomer ? "warning" : "info",
      occurredAt: row.occurredAt,
      summary: `${what}${about ? ` of ${about.name}` : ""} ${
        why ? `was not sent (${why})` : "never went out after every try"
      }${toCustomer ? ": contact the customer yourself" : ""}.`,
      reservation: about?.reservation ?? null,
      details: {
        effectId: row.effectId,
        audience: toCustomer ? "customer" : "store",
        channel,
        notification: toCustomer
          ? notification
          : typeof payload.event === "string"
            ? payload.event
            : null,
        reservationId: row.reservationId,
        reservationNumber: row.number,
        reason: why ? reason : null,
      },
      tools: about ? RESERVATION_TOOLS : [],
      links: about?.links ?? storeLinks(shaper.reader.urls, shaper.reader.store),
    });
  });
};

/**
 * A refund's credit note the outbox gave up on after its tries
 * (`payment.refundCreditNote`, abandoned): the refund is recorded and has no credit
 * note. It stays owed: the cron arms the row again once a day (apps/web
 * lib/reservations/stripe-refund-cron.ts), and the item leaves once the note is issued
 * or turns out not to apply.
 */
const unissuedCreditNotes: Source = async (window, shaper) => {
  const rows = await db
    .select({
      effectId: apiEffects.id,
      payload: apiEffects.payload,
      lastError: apiEffects.lastError,
      // An abandoned row's next attempt is the time it was abandoned (platform/effects.ts).
      occurredAt: apiEffects.nextAttemptAt,
      ...reservationColumns,
      // The refund row's own currency: a refund is in its payment's.
      currency: sql<
        string | null
      >`(SELECT ${payments.currency} FROM ${payments} WHERE ${payments.id} = JSON_UNQUOTE(JSON_EXTRACT(${apiEffects.payload}, '$.refundId')))`,
    })
    .from(apiEffects)
    .innerJoin(
      reservations,
      and(
        eq(reservations.id, apiEffects.reservationId),
        eq(reservations.storeId, window.storeId),
        // Test reservations stay out of the inbox.
        excludeTestReservations(),
      ),
    )
    .leftJoin(customers, eq(customers.id, reservations.customerId))
    .where(
      and(
        eq(apiEffects.storeId, window.storeId),
        eq(apiEffects.status, "abandoned"),
        eq(apiEffects.type, "payment.refundCreditNote"),
        // Its refund row is completed and still has no note: one whose refund failed
        // owes none, and one that names no refund row was never owed.
        creditNoteStillOwedSql(),
        inWindow(window, "credit_note_not_issued", apiEffects.nextAttemptAt, apiEffects.id),
      ),
    )
    .orderBy(...inOrder(apiEffects.nextAttemptAt, apiEffects.id))
    .limit(window.take);

  return rows.map((row) => {
    const payload = row.payload ?? {};
    const about = aboutReservation(shaper, row);
    const amount = typeof payload.amount === "string" ? payload.amount : null;
    const shown = amount ? money(amount, row.currency ?? shaper.currency) : null;
    return candidate("credit_note_not_issued", row.effectId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `The credit note was not issued for the refund${shown ? ` of ${shown}` : ""} on ${about.name}, after every try. Louez tries again once a day; if your invoicing settings changed, check them.`,
      reservation: about.reservation,
      details: {
        effectId: row.effectId,
        reservationId: row.id,
        reservationNumber: row.number,
        paymentId: typeof payload.paymentId === "string" ? payload.paymentId : null,
        refundId: typeof payload.refundId === "string" ? payload.refundId : null,
        amount,
        currency: row.currency ?? shaper.currency,
        lastError: row.lastError,
      },
      tools: RESERVATION_TOOLS,
      links: about.links,
    });
  });
};

/**
 * A write whose outcome is unknown: it went through but could not be
 * recorded, or it stayed running past its lease (platform/operations.ts).
 * None of a procedure the caller's agent may no longer reach (a ChatGPT
 * photo enhancement from before it was withheld): read in the query, so a
 * hidden one takes no room in the page.
 */
const unknownOperations: Source = async (window, shaper) => {
  const lease = sql.raw(String(OPERATION_LEASE_SECONDS));
  const occurred =
    sql<Date>`CASE WHEN ${apiOperations.status} = 'unknown' THEN ${apiOperations.updatedAt} ELSE ${apiOperations.updatedAt} + INTERVAL ${lease} SECOND END`.mapWith(
      apiOperations.updatedAt,
    );
  const { operationsOf, withheldProcedures } = shaper.reader;
  const rows = await db
    .select({
      id: apiOperations.id,
      occurredAt: occurred,
      procedure: apiOperations.procedure,
      clientName: apiOperations.clientName,
      transport: apiOperations.transport,
      targetId: apiOperations.targetId,
      createdAt: apiOperations.createdAt,
    })
    .from(apiOperations)
    .where(
      and(
        eq(apiOperations.storeId, window.storeId),
        gt(apiOperations.createdAt, new Date(window.now.getTime() - OPERATION_DAYS * DAY_MS)),
        or(
          eq(apiOperations.status, "unknown"),
          and(
            eq(apiOperations.status, "running"),
            lt(
              apiOperations.updatedAt,
              new Date(window.now.getTime() - OPERATION_LEASE_SECONDS * 1000),
            ),
          ),
        ),
        operationsOf === null ? undefined : eq(apiOperations.actorKey, operationsOf),
        withheldProcedures?.length
          ? notInArray(apiOperations.procedure, [...withheldProcedures])
          : undefined,
        inWindow(window, "operation_unknown", occurred, apiOperations.id),
      ),
    )
    .orderBy(...inOrder(occurred, apiOperations.id))
    .limit(window.take);

  return rows.map((row) =>
    candidate("operation_unknown", row.id, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `A call to ${row.procedure}${row.clientName ? ` by ${row.clientName}` : ""} on ${shaper.day(row.createdAt)} may or may not have gone through: check the record before you try again.`,
      reservation: null,
      details: {
        operationId: row.id,
        procedure: row.procedure,
        clientName: row.clientName,
        transport: row.transport,
        targetId: row.targetId,
      },
      tools: [],
      links: operationLinks(shaper, row.procedure, row.targetId),
    }),
  );
};

/** The page of the record an operation touched, when it names one. */
function operationLinks(shaper: Shaper, procedure: string, targetId: string | null): ResourceLinks {
  const { urls, store } = shaper.reader;
  if (targetId && procedure.startsWith("dashboard.reservations.")) {
    return reservationLinks(urls, store, { id: targetId });
  }
  if (targetId && procedure.startsWith("dashboard.products.")) {
    return productLinks(urls, store, { id: targetId });
  }
  return storeLinks(urls, store);
}

const GATE_SUMMARIES: Record<ReservationGateReason, string> = {
  payment_method_required:
    "Louez billing stops new bookings until you add a payment card in the billing page.",
  payment_overdue:
    "Louez billing stops new bookings until the overdue fees are paid in the billing page.",
  suspended: "The store is suspended: new bookings are stopped. See the billing page.",
  balance_limit_reached:
    "Louez billing stops new bookings: the unpaid fees reached their limit. Pay them in the billing page.",
};

/** Louez billing refuses new bookings (the card gate): only the owner fixes it, in Louez. */
const closedGate = async (window: Window, shaper: Shaper): Promise<Candidate[]> => {
  const gate = await readReservationGateSince(db, window.storeId, window.now);
  if (gate.accepts || !gate.since) return [];
  const { store, urls } = shaper.reader;
  return [
    candidate("billing_gate_closed", store.id, {
      severity: "critical",
      occurredAt: gate.since,
      summary: GATE_SUMMARIES[gate.reason],
      reservation: null,
      details: { reason: gate.reason, effectiveFrom: gate.effectiveFrom?.toISOString() ?? null },
      // Only the owner adds the card, on Stripe's page: the agent hands them the link.
      // A caller who may not read billing (an agent whose directory forbids it
      // included) gets the page's link alone.
      tools: !shaper.reader.reads.billing
        ? []
        : gate.reason === "suspended"
          ? ["billing_get_status"]
          : ["billing_get_status", "billing_start_card_setup"],
      links: dashboardPageLinks(urls, store, "/dashboard/settings/billing"),
    }),
  ];
};

/** The store is not online yet, with what its launch still requires. */
const offlineStore = async (window: Window, shaper: Shaper): Promise<Candidate[]> => {
  const { store, urls, hostedBy } = shaper.reader;
  if (store.onboardingCompleted === true) return [];
  const checklist = await getLaunchChecklist(window.storeId, {
    urls,
    withMilestones: false,
    hostedBy,
  });
  if (checklist.online) return [];
  const blocking = checklist.items.filter((item) => checklist.blocking.includes(item.key));
  return [
    candidate("store_not_live", store.id, {
      severity: blocking.length > 0 ? "warning" : "info",
      occurredAt: store.createdAt,
      summary:
        blocking.length > 0
          ? `The store is not online yet, and its launch still requires: ${blocking.map((item) => item.title).join(", ")}.`
          : "The store is not online yet: customers cannot book. Read its launch checklist, then put it online.",
      reservation: null,
      details: {
        canGoLive: checklist.canGoLive,
        blocking: checklist.blocking.join(",") || null,
      },
      tools: ["stores_get_launch_checklist", "stores_go_live"],
      links: checklist.links,
    }),
  ];
};

/** The tool that starts each kind of handoff again, or gives an expired one another day. */
const HANDOFF_START_TOOLS: Record<StepKind, string> = {
  stripe_connect_onboarding: "payments_start_stripe_onboarding",
  stripe_dashboard: "payments_open_stripe_dashboard",
  billing_card_setup: "billing_start_card_setup",
  team_invitation: "team_invite_member",
} as const;

/**
 * A step handed to the user that waits: active for an hour since its link
 * (pending or opened), expired, or failed in the last days and not started
 * again since. Each shows to who may read its kind's domain: settings for
 * Stripe, billing for the billing card, the team for an invitation's
 * approval; an approval is started again by a later one for the same address.
 * Its link is the step's page, where the user takes it or reads how it ended.
 */
const waitingHandoffs: Source = async (window, shaper) => {
  const kinds = STEP_KINDS.filter((kind) => shaper.reader.reads[HANDOFF_KIND_DOMAINS[kind]]);
  if (kinds.length === 0) return [];
  const hold = sql.raw(String(HANDOFF_WAIT_MS / 1000));
  const occurred = sql<Date>`CASE
      WHEN ${apiHandoffs.status} = 'failed' THEN ${apiHandoffs.failedAt}
      WHEN ${apiHandoffs.expiresAt} <= ${at(window.now)} THEN ${apiHandoffs.expiresAt}
      ELSE ${apiHandoffs.linkIssuedAt} + INTERVAL ${hold} SECOND END`.mapWith(
    apiHandoffs.linkIssuedAt,
  );
  const later = alias(apiHandoffs, "later_handoff");
  const rows = await db
    .select({ row: apiHandoffs, occurredAt: occurred })
    .from(apiHandoffs)
    .where(
      and(
        eq(apiHandoffs.storeId, window.storeId),
        inArray(apiHandoffs.kind, kinds),
        or(
          eq(apiHandoffs.activeSlot, 1),
          and(
            eq(apiHandoffs.status, "failed"),
            gt(
              apiHandoffs.failedAt,
              new Date(window.now.getTime() - HANDOFF_FAILURE_DAYS * DAY_MS),
            ),
            notExists(
              db
                .select({ one: sql`1` })
                .from(later)
                .where(
                  and(
                    eq(later.storeId, apiHandoffs.storeId),
                    eq(later.kind, apiHandoffs.kind),
                    eq(later.subject, apiHandoffs.subject),
                    gt(later.createdAt, apiHandoffs.createdAt),
                  ),
                ),
            ),
          ),
        ),
        inWindow(window, "handoff_waiting", occurred, apiHandoffs.id),
      ),
    )
    .orderBy(...inOrder(occurred, apiHandoffs.id))
    .limit(window.take);

  const { urls, store } = shaper.reader;
  return rows.map(({ row, occurredAt }) => {
    const view = handoffView(row, { now: window.now, urls, store });
    const waiting = view.status === "pending" || view.status === "opened";
    // Read among the step kinds alone (`kinds`).
    const kind = row.kind as StepKind;
    return candidate("handoff_waiting", row.id, {
      severity: row.kind === "billing_card_setup" || !waiting ? "warning" : "info",
      occurredAt,
      summary: waiting
        ? `${view.summary} The link went out more than an hour ago: remind the user, or check handoffs_get.`
        : view.summary,
      reservation: null,
      details: {
        handoffId: row.id,
        kind: row.kind,
        status: view.status,
        expiresAt: row.expiresAt.toISOString(),
        failureCode: view.failure?.code ?? null,
      },
      // A card Stripe had not confirmed on the return: asking it again may finish it.
      tools: view.confirming
        ? ["handoffs_refresh", "handoffs_get", HANDOFF_START_TOOLS[kind]]
        : ["handoffs_get", HANDOFF_START_TOOLS[kind]],
      links: { dashboard: handoffUrl(urls, row.id) },
    });
  });
};

/**
 * An agent's request for a person's approval: pending at once (a warning for
 * money, an override or a person's access), or ended without being carried
 * out (refused, expired, approved and not carried out within its hour, its
 * connection revoked) for 7 days, unless the same request was asked again
 * since. It shows to the connection that asked, and to a dashboard session
 * that reads its procedure's domain; another connection sees none, as it
 * reads none (`handoffs_get`). It names the request (its preview's summary)
 * and who may approve it, and links to its page.
 */
const waitingApprovals: Source = async (window, shaper) => {
  const { reader } = shaper;
  const reads = (domain: ApiDomain) => reader.reads[domain] === true;
  const domains = API_DOMAINS.filter(reads);
  const { connection } = reader;
  // A connection reads its own, in the domains it reads; a session, any in those domains.
  if (domains.length === 0 || (reader.operationsOf !== null && !connection)) return [];
  const inDomains = inArray(
    sql<string>`JSON_UNQUOTE(JSON_EXTRACT(${apiHandoffs.payload}, '$.scope.domain'))`,
    domains,
  );
  const whose = connection
    ? and(
        eq(apiHandoffs.credentialKind, connection.kind),
        connection.id === null
          ? isNull(apiHandoffs.credentialId)
          : eq(apiHandoffs.credentialId, connection.id),
        inDomains,
      )
    : inDomains;
  const now = at(window.now);
  const occurred = sql<Date>`CASE
      WHEN ${apiHandoffs.status} = 'failed' THEN ${apiHandoffs.failedAt}
      WHEN ${apiHandoffs.expiresAt} <= ${now} THEN ${apiHandoffs.expiresAt}
      ELSE ${apiHandoffs.createdAt} END`.mapWith(apiHandoffs.createdAt);
  const since = new Date(window.now.getTime() - APPROVAL_ENDED_DAYS * DAY_MS);
  const later = alias(apiHandoffs, "later_approval");
  const ofReader = and(
    eq(apiHandoffs.storeId, window.storeId),
    eq(apiHandoffs.kind, "operation_approval"),
    whose,
  );
  const inTime = and(eq(apiHandoffs.status, "pending"), sql`${apiHandoffs.expiresAt} > ${now}`);
  // An approval waits only while the connection that asked still exists
  // (`liveConnections`): the connections that are gone are found first, so
  // that their rows are left out before the window is cut, not after.
  const asking = await db
    .selectDistinct({
      credentialKind: apiHandoffs.credentialKind,
      credentialId: apiHandoffs.credentialId,
    })
    .from(apiHandoffs)
    .where(and(ofReader, inTime));
  const isLive = await liveConnections(asking);
  const gone = asking.flatMap((row) =>
    row.credentialId && !isLive(row) ? [row.credentialId] : [],
  );
  const waiting =
    gone.length === 0
      ? inTime
      : and(
          inTime,
          or(isNull(apiHandoffs.credentialId), notInArray(apiHandoffs.credentialId, gone)),
        );
  const rows = await db
    .select({ row: apiHandoffs, occurredAt: occurred, approver: users.name, email: users.email })
    .from(apiHandoffs)
    .leftJoin(users, eq(users.id, apiHandoffs.userId))
    .where(
      and(
        ofReader,
        or(
          waiting,
          and(
            or(
              and(eq(apiHandoffs.status, "failed"), gt(apiHandoffs.failedAt, since)),
              and(
                inArray(apiHandoffs.status, ["pending", "approved"]),
                sql`${apiHandoffs.expiresAt} <= ${now}`,
                gt(apiHandoffs.expiresAt, since),
              ),
            ),
            notExists(
              db
                .select({ one: sql`1` })
                .from(later)
                .where(
                  and(
                    eq(later.storeId, apiHandoffs.storeId),
                    eq(later.kind, apiHandoffs.kind),
                    eq(later.subject, apiHandoffs.subject),
                    gt(later.createdAt, apiHandoffs.createdAt),
                  ),
                ),
            ),
          ),
        ),
        inWindow(window, "approval_waiting", occurred, apiHandoffs.id),
      ),
    )
    .orderBy(...inOrder(occurred, apiHandoffs.id))
    .limit(window.take);

  const { urls, store } = reader;
  return rows.flatMap(({ row, occurredAt, approver, email }) => {
    const payload = approvalPayloadOf(row);
    if (!payload || (connection && !connectionReadsApproval(connection, row, reads))) return [];
    const view = handoffView(row, { now: window.now, urls, store });
    const waiting = view.status === "pending";
    const who = approver || email || "the user this connection acts for";
    return [
      candidate("approval_waiting", row.id, {
        severity:
          !waiting ||
          payload.consequences.some((consequence) => APPROVAL_WARNINGS.includes(consequence))
            ? "warning"
            : "info",
        occurredAt,
        summary: waiting
          ? `${payload.preview.summary} It waits for ${who} to approve it in Louez, from its link.`
          : `${payload.preview.summary} ${view.summary}`,
        reservation: null,
        details: {
          handoffId: row.id,
          procedure: row.procedure,
          domain: payload.scope.domain,
          status: view.status,
          expiresAt: row.expiresAt.toISOString(),
          failureCode: view.failure?.code ?? null,
        },
        // The connection that asked reads it; a session decides it on its page.
        tools: connection ? ["handoffs_get"] : [],
        links: { dashboard: handoffUrl(urls, row.id) },
      }),
    ];
  });
};

/**
 * A team invitation's e-mail the outbox gave up on, for an invitation still
 * pending: the person never heard of it. Names the address, never the link,
 * and why when it was given up at once (no e-mail service).
 */
const unsentInvitations: Source = async (window, shaper) => {
  const rows = await db
    .select({
      effectId: apiEffects.id,
      lastError: apiEffects.lastError,
      occurredAt: apiEffects.nextAttemptAt,
      invitationId: storeInvitations.id,
      email: storeInvitations.email,
    })
    .from(apiEffects)
    .innerJoin(
      storeInvitations,
      and(
        eq(
          storeInvitations.id,
          sql`JSON_UNQUOTE(JSON_EXTRACT(${apiEffects.payload}, '$.invitationId'))`,
        ),
        eq(storeInvitations.storeId, window.storeId),
        eq(storeInvitations.status, "pending"),
      ),
    )
    .where(
      and(
        eq(apiEffects.storeId, window.storeId),
        eq(apiEffects.status, "abandoned"),
        eq(apiEffects.type, "team.invitationEmail"),
        inWindow(window, "invitation_not_sent", apiEffects.nextAttemptAt, apiEffects.id),
      ),
    )
    .orderBy(...inOrder(apiEffects.nextAttemptAt, apiEffects.id))
    .limit(window.take);

  const links = dashboardPageLinks(shaper.reader.urls, shaper.reader.store, "/dashboard/team");
  return rows.map((row) => {
    const why = GIVEN_UP_AT_ONCE[givenUpReason(row.lastError) ?? ""];
    return candidate("invitation_not_sent", row.effectId, {
      severity: "warning",
      occurredAt: row.occurredAt,
      summary: `The invitation e-mail to ${row.email} ${
        why ? `was not sent (${why})` : "never went out after every try"
      }: the user sends it again, or shares its link, from the team page.`,
      reservation: null,
      details: { effectId: row.effectId, invitationId: row.invitationId, email: row.email },
      tools: ["team_list_invitations"],
      links,
    });
  });
};

/** The tool that starts each kind of image job again, and its capability. */
const IMAGE_JOB_STARTS = {
  enhance: { tool: "products_enhance_image", capability: "products.enhanceImage" },
  "remove-background": {
    tool: "products_remove_image_background",
    capability: "products.removeImageBackground",
  },
} as const satisfies Record<ProductImageOperation, { tool: string; capability: string }>;

/**
 * An AI photo job that failed for good in the last days, and that no later
 * job on the same photo replaced. Nothing was charged for it. An agent whose
 * directory forbids both following the job and starting it again (ChatGPT:
 * `ClientWithholding.capabilities`) never sees it: it could only point at a
 * paid tool it lacks, and the photo on the product did not change.
 */
const failedImageJobs: Source = async (window, shaper) => {
  const { urls, store, withheld } = shaper.reader;
  const reaches = (capability: string) => !withheld?.includes(capability);
  const followsJobs = reaches("jobs.get");
  const kinds = Object.values(IMAGE_JOB_KINDS).filter((kind) => {
    const operation = imageOperationOf(kind);
    return operation !== null && (followsJobs || reaches(IMAGE_JOB_STARTS[operation].capability));
  });
  if (kinds.length === 0) return [];

  const later = alias(apiJobs, "later_job");
  const rows = await db
    .select({
      id: apiJobs.id,
      kind: apiJobs.kind,
      targetId: apiJobs.targetId,
      error: apiJobs.error,
      occurredAt: apiJobs.finishedAt,
      productName: products.name,
      productSlug: products.slug,
      productStatus: products.status,
    })
    .from(apiJobs)
    .leftJoin(
      products,
      and(eq(products.id, apiJobs.targetId), eq(products.storeId, apiJobs.storeId)),
    )
    .where(
      and(
        eq(apiJobs.storeId, window.storeId),
        eq(apiJobs.status, "failed"),
        inArray(apiJobs.kind, kinds),
        gt(apiJobs.finishedAt, new Date(window.now.getTime() - IMAGE_JOB_FAILURE_DAYS * DAY_MS)),
        notExists(
          db
            .select({ one: sql`1` })
            .from(later)
            .where(
              and(
                eq(later.storeId, apiJobs.storeId),
                eq(later.slotKey, apiJobs.slotKey),
                gt(later.createdAt, apiJobs.createdAt),
              ),
            ),
        ),
        inWindow(window, "image_job_failed", apiJobs.finishedAt, apiJobs.id),
      ),
    )
    .orderBy(...inOrder(apiJobs.finishedAt, apiJobs.id))
    .limit(window.take);

  return rows.flatMap((row) => {
    const operation = imageOperationOf(row.kind);
    if (!operation || !row.occurredAt) return [];
    // No item names a tool the agent's directory forbids (Claude: the AI enhancement).
    const start = IMAGE_JOB_STARTS[operation];
    const tools = [
      ...(followsJobs ? ["jobs_get"] : []),
      ...(reaches(start.capability) ? [start.tool] : []),
    ];
    const what = operation === "enhance" ? "The AI enhancement" : "The background removal";
    const product = row.productName ? ` of "${row.productName}"` : "";
    return [
      candidate("image_job_failed", row.id, {
        severity: "info",
        occurredAt: row.occurredAt,
        summary: `${what} of a photo${product} failed${row.error ? `: ${row.error.message}` : "."} Nothing was charged.`,
        reservation: null,
        details: {
          jobId: row.id,
          productId: row.targetId,
          kind: row.kind,
          errorCode: row.error?.code ?? null,
        },
        tools,
        links: productLinks(urls, store, {
          id: row.targetId,
          slug: row.productSlug,
          status: row.productStatus,
        }),
      }),
    ];
  });
};

/**
 * A month that ended with commissions due to a partner and not marked paid
 * (services/partner-space.ts): the store pays its partners itself, Louez
 * only reminds it. Dated when the month ended, in the store's time zone.
 */
const duePartnerPayouts: Source = async (window, shaper) => {
  const { store, urls } = shaper.reader;
  const due = await readDuePartnerMonths(window.storeId, window.now);
  return due.map((month) =>
    candidate("partner_payout_due", `${month.partnerId}:${month.month}`, {
      severity: "info",
      occurredAt: month.endedAt,
      summary: `${month.partnerName} is owed ${month.remaining.toFixed(2)} ${month.currency} in commissions for ${month.month}. The store pays its partners itself, then marks the month paid.`,
      reservation: null,
      details: {
        partnerId: month.partnerId,
        partnerName: month.partnerName,
        month: month.month,
        amount: month.remaining,
        currency: month.currency,
      },
      tools: ["partners_get_statement"],
      links: dashboardPageLinks(
        urls,
        store,
        `/dashboard/visibility/partners/${encodeURIComponent(month.partnerId)}`,
      ),
    }),
  );
};

const SOURCES: Record<InboxItemType, Source> = {
  booking_request: bookingRequests,
  date_change_request: dateChangeRequests,
  pickup_overdue: latePickups,
  return_overdue: lateReturns,
  deposit_expiring: expiringDeposits,
  payment_failed: failedPayments,
  deposit_unconfirmed: unconfirmedDeposits,
  deposit_release_failed: unreleasedDeposits,
  deposit_return_overdue: overdueDepositReturns,
  refund_unconfirmed: unconfirmedRefunds,
  refund_undone: undoneRefunds,
  credit_note_not_issued: unissuedCreditNotes,
  dispute_open: openDisputes,
  unit_conflict: unitConflicts,
  overbooking: overbookings,
  supplier_invoice: supplierInvoices,
  einvoice_rejected: rejectedEinvoices,
  billing_gate_closed: closedGate,
  store_not_live: offlineStore,
  message_not_sent: unsentMessages,
  operation_unknown: unknownOperations,
  handoff_waiting: waitingHandoffs,
  approval_waiting: waitingApprovals,
  invitation_not_sent: unsentInvitations,
  image_job_failed: failedImageJobs,
  partner_payout_due: duePartnerPayouts,
};

/** Sources computed in code, filtered on the window here rather than in SQL. */
const COMPUTED: ReadonlySet<InboxItemType> = new Set([
  "billing_gate_closed",
  "store_not_live",
  "partner_payout_due",
]);

// --- Reading -----------------------------------------------------------------

const positionOf = (entry: Candidate): Position => ({
  t: entry.item.occurredAt.getTime(),
  k: entry.item.type,
  r: entry.recordId,
});

interface Occurrence {
  type: InboxItemType;
  recordId: string;
  occurredAt: Date;
}

const occurrenceKey = (entry: { type: string; recordId: string; occurredAt: Date }) =>
  `${entry.type}:${entry.recordId}@${entry.occurredAt.getTime()}`;

/** `entries` without the occurrences the store acknowledged, for the items read in code. */
async function withoutAcknowledged<T>(
  storeId: string,
  entries: T[],
  occurrenceOf: (entry: T) => Occurrence,
): Promise<T[]> {
  if (entries.length === 0) return entries;
  const occurrences = entries.map(occurrenceOf);
  const acknowledged = await db
    .select({
      type: inboxAcknowledgements.itemType,
      recordId: inboxAcknowledgements.recordId,
      occurredAt: inboxAcknowledgements.occurredAt,
    })
    .from(inboxAcknowledgements)
    .where(
      and(
        eq(inboxAcknowledgements.storeId, storeId),
        inArray(inboxAcknowledgements.itemType, [
          ...new Set(occurrences.map((entry) => entry.type)),
        ]),
        inArray(inboxAcknowledgements.recordId, [
          ...new Set(occurrences.map((entry) => entry.recordId)),
        ]),
      ),
    );
  const keys = new Set(acknowledged.map(occurrenceKey));
  return entries.filter((_, index) => {
    const occurrence = occurrences[index];
    return !occurrence || !keys.has(occurrenceKey(occurrence));
  });
}

const occurrenceOfCandidate = (entry: Candidate): Occurrence => ({
  type: entry.item.type,
  recordId: entry.recordId,
  occurredAt: entry.item.occurredAt,
});

function shaperOf(reader: InboxReader): Shaper {
  const format = dayFormatter(reader.store.settings?.timezone);
  return {
    reader,
    day: (date: Date) => format.format(date),
    currency: reader.store.settings?.currency ?? "EUR",
  };
}

interface SourceFailure {
  type: InboxItemType;
  error: unknown;
}

/**
 * The items of `types` in the window, in the inbox's order, and the sources
 * that failed: each source is read on its own, so one that throws costs only
 * its own items. The items read in code are put in the window here; the
 * others already are.
 */
async function readWindow(
  reader: InboxReader,
  types: readonly InboxItemType[],
  window: Window,
): Promise<{ entries: Candidate[]; failures: SourceFailure[] }> {
  const shaper = shaperOf(reader);
  const afterOf = (type: InboxItemType) => window.behind?.[type] ?? window.after;
  const read = await Promise.allSettled(
    types.map((type) => SOURCES[type]({ ...window, after: afterOf(type) }, shaper)),
  );
  const inSqlWindow: Candidate[] = [];
  const computed: Candidate[] = [];
  const failures: SourceFailure[] = [];
  types.forEach((type, index) => {
    const result = read[index];
    if (result?.status === "rejected") failures.push({ type, error: result.reason });
    else (COMPUTED.has(type) ? computed : inSqlWindow).push(...(result?.value ?? []));
  });
  const horizon = window.horizon.getTime();
  const { records } = window;
  const computedInWindow = computed.filter((entry) => {
    const position = positionOf(entry);
    const after = afterOf(entry.item.type);
    return (
      position.t <= horizon &&
      (!after || comparePositions(position, after) > 0) &&
      (!records || records.includes(entry.recordId))
    );
  });
  const shown = records
    ? computedInWindow
    : await withoutAcknowledged(window.storeId, computedInWindow, occurrenceOfCandidate);
  const entries = [...inSqlWindow, ...shown].sort((a, b) =>
    comparePositions(positionOf(a), positionOf(b)),
  );
  return { entries, failures };
}

/**
 * Logs a source that failed: the store, the type, and the error's
 * sanitized facts (`sanitizeError`), never the error object.
 */
function logSourceFailure(reader: InboxReader, { type, error }: SourceFailure) {
  const event = {
    event: "inbox.source_failed",
    storeId: reader.store.id,
    itemType: type,
    error: sanitizeError(error),
  };
  if (reader.log) reader.log.error(event);
  else console.error(JSON.stringify(event));
}

/**
 * One page of the inbox after the cursor, oldest first. Each source reads at
 * most a page and one row, in the inbox's order, so the merged page is exact.
 * Without more to read, the next cursor stands at the horizon: everything up
 * to it was read, and the next call returns only what entered after.
 *
 * Each type moves on only through what it gave: a source that fails stays
 * where it stood, in the cursor's `behind`, and reads from there once it
 * works again, so its items come late rather than never, and the other
 * types' items are not given twice.
 */
export async function listInbox(
  reader: InboxReader,
  input: ListInboxInput,
  /** `now`: a clock for tests, in place of the database's. */
  options: { now?: Date } = {},
) {
  const limit = input.limit ?? INBOX_PAGE_DEFAULT;
  const cursor = input.cursor ? decodeCursor(input.cursor) : null;
  const after = cursor?.at ?? null;
  const now = options.now ?? (await databaseNow());
  const window: Window = {
    storeId: reader.store.id,
    after,
    behind: cursor?.behind,
    horizon: new Date(now.getTime() - INBOX_HOLD_BACK_MS),
    now,
    take: limit + 1,
  };
  const types = INBOX_ITEM_TYPES.filter(
    (type) => mayShow(reader.reads, type) && (reader.types?.includes(type) ?? true),
  );
  const { entries: merged, failures } = await readWindow(reader, types, window);
  for (const failure of failures) logSourceFailure(reader, failure);
  const page = merged.slice(0, limit);
  const hasMore = merged.length > limit;
  const last = page.at(-1);

  // Where each type stands now: through the page's last item, or the
  // horizon when every source gave all it had; a failed one where it stood.
  const failed = new Set(failures.map((failure) => failure.type));
  const atHorizon: Position = { t: window.horizon.getTime(), k: END_OF_INSTANT, r: "" };
  const through = hasMore && last ? positionOf(last) : atHorizon;
  const reached = new Map<InboxItemType, Position>();
  for (const type of types) {
    const from = window.behind?.[type] ?? after ?? START;
    reached.set(type, failed.has(type) ? from : maxPosition(from, through));
  }
  let next = after ?? START;
  for (const [type, position] of reached) {
    if (!failed.has(type)) next = maxPosition(next, position);
  }
  const behind: Cursor["behind"] = {};
  for (const [type, position] of reached) {
    if (comparePositions(position, next) < 0) behind[type] = position;
  }
  return {
    items: page.map((entry) => entry.item),
    nextCursor: encodeCursor({ at: next, behind }),
    hasMore,
    ...(failures.length > 0 ? { unavailable: failures.map((failure) => failure.type) } : {}),
  };
}

// --- Acknowledging -----------------------------------------------------------

/** How long an acknowledgement is kept: an item still open after it shows again. */
export const INBOX_ACKNOWLEDGEMENT_RETENTION_DAYS = 90;
/** Acknowledgements a store keeps at most; past it, its oldest go first. */
export const INBOX_ACKNOWLEDGEMENTS_PER_STORE = 2_000;

/** Who acknowledges: the actor and what it may write. */
export interface InboxAcknowledger {
  storeId: string;
  userId: string;
  credentialId: string | null;
  clientName: string | null;
  /** May the caller see this type, and change its first domain? */
  may: (type: InboxItemType) => boolean;
  /**
   * May the caller change this item's own domain, for a type whose items
   * belong to different domains (a handoff, by its kind)? The domain to name
   * when it may not; null when it may.
   */
  refusedFor?: (item: InboxItem) => ApiDomain | null;
}

const isItemType = (value: string): value is InboxItemType =>
  (INBOX_ITEM_TYPES as readonly string[]).includes(value);

function parseItemId(id: string): { type: InboxItemType; recordId: string } {
  const separator = id.indexOf(":");
  const type = separator > 0 ? id.slice(0, separator) : "";
  const recordId = separator > 0 ? id.slice(separator + 1) : "";
  if (!isItemType(type) || recordId.length === 0 || recordId.length > 64) {
    throw inboxErrors.invalidItem(id);
  }
  return { type, recordId };
}

/**
 * Marks items as handled for the whole store: they leave its inbox for every
 * member and agent, until the same record comes back with a new occurredAt.
 * Each item must be one the store's inbox holds now, with the occurredAt it
 * shows, read by the same queries as the list. The call marks those and
 * returns the others in `rejected`, each with the occurrence the inbox holds
 * now for its record, or null when the record left the inbox: a caller
 * working from an old list keeps what still holds, and learns what to drop
 * or send again, rather than losing the whole batch to one item handled
 * meanwhile. Marking an item twice is a no-op. A store keeps its latest
 * INBOX_ACKNOWLEDGEMENTS_PER_STORE marks.
 */
export async function acknowledgeInbox(
  reader: InboxReader,
  actor: InboxAcknowledger,
  input: { items: ReadonlyArray<{ id: string; occurredAt: Date }> },
  /** `now`: a clock for tests, in place of the database's. */
  options: { now?: Date } = {},
) {
  const unique = new Map<string, Occurrence>();
  for (const entry of input.items) {
    const parsed = parseItemId(entry.id);
    if (Number.isNaN(entry.occurredAt.getTime())) throw inboxErrors.invalidItem(entry.id);
    if (!actor.may(parsed.type)) {
      const [first = "reservations"] = INBOX_ITEM_DOMAINS[parsed.type];
      throw platformErrors.permissionDenied(`${first}:write`);
    }
    const occurrence = { ...parsed, occurredAt: entry.occurredAt };
    unique.set(occurrenceKey(occurrence), occurrence);
  }
  const rows = [...unique.values()];

  // The current occurrences of those records, as the list reads them.
  const now = options.now ?? (await databaseNow());
  const types = [...new Set(rows.map((row) => row.type))];
  const { entries: current, failures } = await readWindow(reader, types, {
    storeId: actor.storeId,
    after: null,
    horizon: new Date(now.getTime() - INBOX_HOLD_BACK_MS),
    now,
    take: rows.length + 1,
    records: [...new Set(rows.map((row) => row.recordId))],
  });
  // Without its source, an item cannot be told current: the call fails rather than reject it.
  const [failure] = failures;
  if (failure) throw failure.error;
  const currentKeys = new Set(current.map((entry) => occurrenceKey(occurrenceOfCandidate(entry))));
  const currentOf = new Map(
    current.map((entry) => [`${entry.item.type}:${entry.recordId}`, entry.item.occurredAt]),
  );
  const accepted = rows.filter((row) => currentKeys.has(occurrenceKey(row)));
  for (const entry of current) {
    const refused = actor.refusedFor?.(entry.item);
    if (refused) throw platformErrors.permissionDenied(`${refused}:write`);
  }
  const rejected = rows
    .filter((row) => !currentKeys.has(occurrenceKey(row)))
    .map((row) => ({
      id: `${row.type}:${row.recordId}`,
      occurredAt: row.occurredAt,
      currentOccurredAt: currentOf.get(`${row.type}:${row.recordId}`) ?? null,
    }));
  if (accepted.length === 0) return { acknowledged: 0, alreadyAcknowledged: 0, rejected };

  // One store's marks are written one call at a time, under its row's lock,
  // so two calls never evict the same oldest marks and overshoot the cap.
  const fresh = await db.transaction(async (tx) => {
    await lockStoreRow(tx, actor.storeId);
    const existing = await tx
      .select({
        type: inboxAcknowledgements.itemType,
        recordId: inboxAcknowledgements.recordId,
        occurredAt: inboxAcknowledgements.occurredAt,
      })
      .from(inboxAcknowledgements)
      .where(
        and(
          eq(inboxAcknowledgements.storeId, actor.storeId),
          inArray(
            inboxAcknowledgements.recordId,
            accepted.map((row) => row.recordId),
          ),
        ),
      );
    const done = new Set(existing.map(occurrenceKey));
    const toMark = accepted.filter((row) => !done.has(occurrenceKey(row)));
    if (toMark.length === 0) return toMark;
    await tx.insert(inboxAcknowledgements).values(
      toMark.map((row) => ({
        storeId: actor.storeId,
        itemType: row.type,
        recordId: row.recordId,
        occurredAt: row.occurredAt,
        userId: actor.userId,
        credentialId: actor.credentialId,
        clientName: actor.clientName,
      })),
    );
    const beyond = await tx
      .select({ id: inboxAcknowledgements.id })
      .from(inboxAcknowledgements)
      .where(eq(inboxAcknowledgements.storeId, actor.storeId))
      .orderBy(desc(inboxAcknowledgements.createdAt), desc(inboxAcknowledgements.id))
      .limit(INBOX_ACKNOWLEDGE_MAX)
      .offset(INBOX_ACKNOWLEDGEMENTS_PER_STORE);
    if (beyond.length > 0) {
      await tx.delete(inboxAcknowledgements).where(
        inArray(
          inboxAcknowledgements.id,
          beyond.map((row) => row.id),
        ),
      );
    }
    return toMark;
  });
  return {
    acknowledged: fresh.length,
    alreadyAcknowledged: accepted.length - fresh.length,
    rejected,
  };
}

/**
 * Deletes the acknowledgements past the retention, a batch at a time, for
 * the cron. An item still open after it shows again; one handled since was
 * out of the inbox anyway.
 */
export async function pruneInboxAcknowledgements(limit = 500) {
  const old = await db
    .select({ id: inboxAcknowledgements.id })
    .from(inboxAcknowledgements)
    .where(
      lt(
        inboxAcknowledgements.createdAt,
        sql`NOW(3) - INTERVAL ${sql.raw(String(INBOX_ACKNOWLEDGEMENT_RETENTION_DAYS))} DAY`,
      ),
    )
    .limit(limit);
  if (old.length === 0) return 0;
  await db.delete(inboxAcknowledgements).where(
    inArray(
      inboxAcknowledgements.id,
      old.map((row) => row.id),
    ),
  );
  return old.length;
}

// --- Words -------------------------------------------------------------------

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A minor-unit amount as a decimal string, with the currency's own decimals (none for JPY). */
function minorToDecimal(amountMinor: number | bigint, currency: string) {
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    // An unknown code: two decimals, as most currencies.
  }
  return (Number(amountMinor) / 10 ** digits).toFixed(digits);
}
