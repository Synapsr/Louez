import { toStoreInstant } from "@louez/utils";
import type { z } from "zod";

import {
  RESERVATION_AGENT_OFFSET_MAX,
  RESERVATION_PAGE_DEFAULT,
  cancelReservationInput,
  getPlanningTimelineOutput,
  getReservationInput,
  globalSearchInput,
  globalSearchOutput,
  listArchiveYearsInput,
  listArchiveYearsOutput,
  listCalendarPeriodOutput,
  listOverdueInput,
  listOverdueOutput,
  listReservationsInput,
  listReservationsOutput,
  listUpcomingInput,
  listUpcomingOutput,
  pollReservationsInput,
  pollReservationsOutput,
  reservationArchiveInput,
  reservationArchiveOutput,
  reservationErrors,
  reservationOutput,
  reservationWindowInput,
  setReservationPreparedInput,
  setReservationPreparedOutput,
  statusChangeOutput,
  updateReservationInput,
  updateReservationNotesInput,
  updateReservationNotesOutput,
  updateReservationOutput,
  updateReservationStatusInput,
  type CalendarEntry,
  type PlanningEntry,
} from "../../contracts/reservations";
import {
  updateReservationDeliveryFeeInput,
  updateReservationDeliveryFeeOutput,
} from "../../contracts/reservation-delivery-fee";
import {
  getPreparationSheetInput,
  preparationSheetOutput,
} from "../../contracts/reservation-preparation-sheet";
import { ANSWER_PAGE_MCP_DEFAULT, answerPage } from "../../platform/answer-pages";
import { platformErrors } from "../../platform/errors";
import {
  customerLinks,
  productLinks,
  reservationLinks,
  reservationPreparationSheetLinks,
} from "../../platform/links";
import { storeProcedure } from "../../platform/procedures";
import {
  canSeeTestReservations,
  hidesTestReservation,
} from "../../platform/test-reservation-visibility";
import { depositReturnDeadlineOf } from "../../services/deposit-returns";
import {
  archiveReservation,
  restoreReservation,
  type ArchiveCaller,
} from "../../services/reservation-archive";
import { changeReservationDates, type DateChangePreview } from "../../services/reservation-dates";
import {
  changeReservationDeliveryFee,
  type DeliveryFeePreview,
} from "../../services/reservation-delivery-fee";
import { setReservationPrepared } from "../../services/reservation-preparation";
import { getPreparationSheet } from "../../services/reservation-preparation-sheet";
import {
  changeStoreReservationStatus,
  type StatusChangeCaller,
  type StatusChangePreview,
} from "../../services/reservation-status";
import {
  getPlanningTimeline,
  getReservation,
  globalSearch,
  listArchivedReservationYears,
  listCalendarPeriod,
  listOverdue,
  listReservations,
  listUpcoming,
  pollReservations,
  updateReservationNotes,
  type ReservationReader,
} from "../../services/reservations";
import { resolveTimezone } from "../../services/sales-window";
import { approvalAsked, restApprovalAsked } from "../../platform/approval-help";
import type { Consequences } from "../../platform/approval-rule";
import type { ProcedureScope } from "../../platform/permissions";
import { confirmUnderLock, mayRead, type ProductContext } from "./product-context";

/**
 * Reservation follow-up, on every transport: the dashboard (RPC),
 * `/api/v1/reservations` (OpenAPI) and the `reservations_*` MCP tools. The
 * logic is in services/reservations.ts and services/reservation-status.ts;
 * this file holds the contract, the rights and the confirmations.
 *
 * A caller that may read reservations but not customers gets every answer
 * without the customer's data (contracts/reservations.ts).
 */

const reader = (context: ProductContext): ReservationReader => ({
  storeId: context.actor.storeId,
  currency: context.store.settings?.currency ?? "EUR",
  timezone: context.store.settings?.timezone ?? null,
  customers: mayRead(context, "customers"),
  payments: mayRead(context, "payments"),
  depositReturnDeadline: depositReturnDeadlineOf(context.store.settings),
  testReservations: canSeeTestReservations(context.actor),
});

/** A test reservation the caller may not see answers as an id the store does not have. */
async function refuseHiddenTestReservation(context: ProductContext, id: string) {
  if (await hidesTestReservation(context.actor, id)) throw reservationErrors.notFound(id);
}

const statusCaller = (context: ProductContext): StatusChangeCaller => ({
  storeId: context.actor.storeId,
  userId: context.actor.credential.userId,
  credential: { kind: context.actor.credential.kind, id: context.actor.credential.id },
  transport: context.actor.transport,
  customers: mayRead(context, "customers"),
  store: {
    id: context.store.id,
    name: context.store.name,
    slug: context.store.slug,
    ownerUserId: context.store.userId,
  },
  ports: context.ports,
});

const archiveCaller = (context: ProductContext): ArchiveCaller => ({
  storeId: context.actor.storeId,
  userId: context.actor.credential.userId,
  transport: context.actor.transport,
  store: statusCaller(context).store,
  currency: context.store.settings?.currency ?? "EUR",
  ports: context.ports,
});

/** The right a status change needs: what a person's approval of one asks of the approver. */
const RESERVATIONS_WRITE: ProcedureScope = { domain: "reservations", level: "write" };

/**
 * The confirmation of a status change, bound to what its preview shows (the
 * status it starts from, the dates, the amounts, the messages, the money and
 * the shortfalls booked over or confirmed past the turnover buffer, and that
 * buffer), to where the messages go, and to the stock the change takes (each
 * line's product and quantity, and a consumable's units). A change since (the
 * reservation moved, a payment recorded, a setting that stops a message, the
 * customer's email or phone, a shortfall that grew or changed, a line
 * changed) voids the token or the approval. A
 * confirmation sent with either override is a stock override, even when
 * nothing is short (decision D2 and slice 5,
 * docs/domain/reservation-changes.md); a message to the customer is one too.
 * A late return shows and binds the fee it charges or cancels: one the rule
 * computes, grown since the preview, asks again.
 */
const statusConfirmation = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: StatusChangePreview) => {
      const { summary: _summary, recipientsHash, demand, ...details } = preview;
      // The recipients and the stock demand are bound, and never shown.
      return {
        state: { ...details, recipientsHash, demand },
        details,
        consequences: statusChangeConsequences(preview),
      };
    },
    RESERVATIONS_WRITE,
  );

/** What the status change the preview shows does, branch by branch. */
function statusChangeConsequences(preview: StatusChangePreview): Consequences {
  // A flag the change passes is set on the preview, even with nothing short.
  const overrides = preview.overbooking !== null || preview.turnoverBuffer !== null;
  const message = preview.messages.length > 0;
  if (overrides && message) return ["stock_override", "customer_message"];
  if (overrides) return ["stock_override"];
  if (message) return ["customer_message"];
  return ["change"];
}

/**
 * The confirmation of a date change, bound to what its preview shows (the
 * dates before and after, each line's old and new price, the totals, the tax,
 * the deposit, the stock verdicts, the units, the message and the warnings),
 * to the reservation as the change read it (`fingerprint`: its lines, units
 * and stored prices), to its stock demand and to where the message goes. A
 * change since (a line or a price changed, a competing booking that changes
 * the shortfalls, the customer's address) voids the token or the approval.
 */
const dateChangeConfirmation = (context: ProductContext, path: readonly string[], input: unknown) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: DateChangePreview) => {
      const { summary: _summary, recipientsHash, demand, fingerprint, ...details } = preview;
      // The recipients, the stock demand and the fingerprint are bound, and never shown.
      return {
        state: { ...details, recipientsHash, demand, fingerprint },
        details,
        consequences: dateChangeConsequences(preview),
      };
    },
    RESERVATIONS_WRITE,
  );

/**
 * What a date change does: a change the store can put back, always; a
 * message to the customer when one goes; a stock override when either flag
 * is sent, even with nothing short (D2, slice 5). Never money: the
 * difference is reported, not charged or refunded.
 */
function dateChangeConsequences(preview: DateChangePreview): Consequences {
  return [
    "change",
    ...(preview.messages.length > 0 ? (["customer_message"] as const) : []),
    ...(preview.overbooking !== null || preview.turnoverBuffer !== null
      ? (["stock_override"] as const)
      : []),
  ];
}

/**
 * The confirmation of a delivery fee, bound to what its preview shows (the fee
 * and the totals before and after, what remains to pay, the message), to the
 * reservation as the change read it and to where the message goes. A change
 * the store can put back, and a message to the customer when one goes. Never
 * money: the difference is reported, not charged or refunded.
 */
const deliveryFeeConfirmation = (
  context: ProductContext,
  path: readonly string[],
  input: unknown,
) =>
  confirmUnderLock(
    context,
    path,
    input,
    (preview: DeliveryFeePreview) => {
      const { summary: _summary, recipientsHash, fingerprint, ...details } = preview;
      return {
        state: { ...details, recipientsHash, fingerprint },
        details,
        consequences: preview.messages.length > 0 ? ["change", "customer_message"] : ["change"],
      };
    },
    RESERVATIONS_WRITE,
  );

/**
 * The links an answer's records get: each reservation its dashboard page,
 * each customer shown its own. A customer is shown only to a caller who may
 * read customers (null otherwise), so its link follows the same rule.
 */
const linker = (context: ProductContext) => {
  const { urls } = context.ports;
  const { store } = context;
  return {
    reservation: <T extends { id: string }>(record: T) => ({
      ...record,
      links: reservationLinks(urls, store, record),
    }),
    customer: <T extends { id: string }>(customer: T | null) =>
      customer && { ...customer, links: customerLinks(urls, store, customer) },
    product: <T extends { id: string }>(product: T) => ({
      ...product,
      links: productLinks(urls, store, product),
    }),
  };
};

/** A reservation with its links, and its customer's when it is shown. */
const withLinks = <T extends { id: string; customer: { id: string } | null }>(
  link: ReturnType<typeof linker>,
  record: T,
) => ({ ...link.reservation(record), customer: link.customer(record.customer) });

const LINKS_NOTE =
  "Each reservation has `links` (its dashboard page) and each customer shown its own, the URLs to give the user.";

/** The REST reference's own texts (`.route({ description })`), for a developer. */
const REST_LINKS_NOTE =
  "Each reservation, and its customer when shown, comes with `links.dashboard`: its page in the Louez dashboard.";

const REST_CUSTOMER_NOTE =
  "With a key that cannot read customers, the customer's name, email, addresses and notes are left out; with one that cannot read payments, so are the payment rows and Stripe ids (`rentalPaid` stays).";

const REST_WINDOW_NOTE =
  "`from` and `to` are ISO 8601 dates at most 400 days apart, read in the store's time zone when they carry no offset. Without `limit`, the answer holds the whole window; with one, pass `nextCursor` back as `cursor` to read on.";

const CUSTOMER_NOTE =
  "Without read access to customers, the customer's name, email, addresses and notes are left out; without read access to payments, so are payment rows and Stripe ids (rentalPaid stays).";

// --- Reads -------------------------------------------------------------------

const list = storeProcedure
  .meta({
    capability: "reservations.list",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list",
      title: "List Reservations",
      description: `List the store's reservations as the dashboard does: by status (default: every open one), by period (today, this week, this month, on the start or the end date), by payment method (needs read access to payments), by part of the number or the customer's name, in or out of the archive (archived: include by default, exclude as the daily list, only as the archive), or by the year the rental starts. Sorted by start date (newest first) unless sort says otherwise: number, customer (needs read access to customers), status, startDate, endDate, amount or paymentStatus, each way, ties broken by id. Each reservation carries paymentStatus, where its rental's payment stands without the deposit (paid, partial, unpaid; null for a quote or a cancelled one). Returns up to \`limit\` reservations (default 25, at most 100), the counts per status, the total that match and a nextCursor: passed back as cursor, with the same filters and sort, it gives the next page; it is null on the last page. Page numbers stop at the first 10,000 reservations. One reservation's lines, payments and history are in reservations_get. ${LINKS_NOTE} ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations",
    description: `Lists the store's reservations, by start date, newest first. Filter by \`status\` (by default, every open one), \`period\` (today, this week or this month, on the start date or, with \`operation: return\`, the end date), \`paymentMethod\` (with a key that can read payments), \`search\` (part of the number, or of the customer's name with a key that can read customers), \`archived\` (\`include\` by default, \`exclude\` as the dashboard's daily list, \`only\` as its archive) or \`year\` (the year the rental starts, in the store's time zone); \`sort\` (\`number\`, \`customer\` with a key that can read customers, \`status\`, \`startDate\`, \`endDate\`, \`amount\`, \`paymentStatus\`) and \`sortDirection\` change the order, ties broken by the id so no page skips or repeats a reservation. Each reservation carries \`paymentStatus\`: where its rental's payment stands, refunds taken off and the deposit left out (\`paid\`, \`partial\`, \`unpaid\`), null for a quote or a cancelled, rejected or declined reservation; the \`paymentStatus\` sort reads it, descending from \`unpaid\`. Returns up to \`limit\` reservations (25 by default, 100 at most), the count per status and the total that match. To read on, pass \`nextCursor\` back as \`cursor\` with the same filters and sort; it is null on the last page. Numbered pages (\`page\`) stop at the first 10,000 reservations. A reservation's lines, payments and history are in \`GET /reservations/{id}\`. ${REST_LINKS_NOTE} ${REST_CUSTOMER_NOTE}`,
  })
  .input(listReservationsInput)
  .output(listReservationsOutput)
  .handler(async ({ context, input }) => {
    // The dashboard's numbered pages go as deep as the list; an agent follows the cursor.
    const offset = (input.page ?? 1) * (input.limit ?? RESERVATION_PAGE_DEFAULT);
    if (
      context.actor.credential.kind !== "session" &&
      !input.cursor &&
      offset > RESERVATION_AGENT_OFFSET_MAX
    ) {
      throw reservationErrors.pageTooDeep();
    }
    const link = linker(context);
    const page = await listReservations(reader(context), input);
    return { ...page, items: page.items.map((item) => withLinks(link, item)) };
  });

const get = storeProcedure
  .meta({
    capability: "reservations.get",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_get",
      title: "Get Reservation",
      description: `Get one reservation with everything its dashboard page shows: status and dates, customer, lines with their products, assigned units and partial returns, amounts and taxes, payments, deposit, delivery or pickup, insurance, notes, documents and history (newest first), when it was archived (archivedAt) and what keeps it from being archived (archiveBlockers). Once it is returned, when the store keeps a deposit return deadline, depositReturn says what of the deposit was held on a card, collected, kept for damages, given back and is still to give back, and by when (due, overdue or settled); it records nothing. ${LINKS_NOTE} ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/{id}",
    description: `Returns one reservation with everything its dashboard page shows: status and dates, customer, lines with their products, assigned units and partial returns (\`items[].returns\`), amounts and taxes, payments, deposit, delivery or pickup, insurance, notes, documents and history (newest first), when it was archived (\`archivedAt\`) and what keeps it from being archived (\`archiveBlockers\`). Once it is returned, when the store keeps a deposit return deadline (\`depositReturnDeadlineDays\` of \`GET /settings\`), \`depositReturn\` gives its deposit's follow-up, read from its payments: held on a card and not captured, collected, kept for the damages recorded, given back and still to give back, with \`dueAt\` and \`status\` (\`due\`, \`overdue\` or \`settled\`); null otherwise, and without payments read. ${REST_LINKS_NOTE} ${REST_CUSTOMER_NOTE}`,
  })
  .input(getReservationInput)
  .output(reservationOutput)
  .handler(async ({ context, input }) =>
    withLinks(linker(context), await getReservation(reader(context), input.id)),
  );

const getPreparationSheetProcedure = storeProcedure
  .meta({
    capability: "reservations.getPreparationSheet",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_get_preparation_sheet",
      title: "Get Reservation Preparation Sheet",
      description: `The preparation sheet of one reservation: what the team takes out of the stock to hand it over. Returns its number, status and dates with the store's time zone, the customer and their custom fields, how the goods go out and come back, each line with its product, options and quantity, the units assigned and how many are still to assign (a unit deleted from the stock since is listed apart and never counts as assigned), the accessories that go with it (every required one, and an optional one booked), what was recorded for each rented unit, the required accessories the reservation lacks (one entry per accessory, naming every product that requires it), and the team's and the customer's notes. Custom fields the store flags sensitive are never on it. \`links.dashboard\` is the printable sheet in the dashboard, the URL to give the user to print it; the reservation and its customer have their own \`links\`. Without read access to customers, the customer, their custom fields, the addresses, what was recorded for each unit and the notes are left out.`,
      bundle: "daily",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "GET",
    path: "/reservations/{id}/preparation-sheet",
    description:
      "Returns the preparation sheet of a reservation, built from what it already holds: its number, status and dates with the store's time zone (`store.timezone`), the customer and their custom fields, how the goods go out and come back (`outbound`, `return`, read as the reservation's other pages read them), each line with its product, options and quantity, the units assigned and how many are still to assign (`units.missing`; a unit deleted from the stock since is in `units.deleted` and never counts as assigned), the accessories that go with it (every required one, and an optional one booked), what was recorded for each rented unit (`details`), the required accessories the reservation books too few of (`missingAccessories`, one entry per accessory with every product that requires it), and the team's and the customer's notes. Custom fields the store flags sensitive are never included. `links.dashboard` is the printable sheet in the Louez dashboard; `reservation.links.dashboard` is the reservation's page. With a key that cannot read customers, the customer, their custom fields, the delivery and return addresses, what was recorded for each unit and the notes are left out. An id the store does not have answers 404 `RESERVATION_NOT_FOUND`.",
  })
  .input(getPreparationSheetInput)
  .output(preparationSheetOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const sheet = await getPreparationSheet(
      {
        ...reader(context),
        store: {
          name: context.store.name,
          timezone: context.store.settings?.timezone ?? "UTC",
        },
      },
      input.id,
    );
    return {
      ...sheet,
      reservation: link.reservation(sheet.reservation),
      customer: link.customer(sheet.customer),
      links: reservationPreparationSheetLinks(context.ports.urls, context.store, sheet.reservation),
    };
  });

const poll = storeProcedure
  .meta({
    capability: "reservations.poll",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_poll",
      title: "Poll Reservation Changes",
      description:
        "Quick counters: requests waiting for an answer (with the five newest, each with `links`, its dashboard page to give the user), reservations per status, and supplier invoices to handle. Cheap to call often.",
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/counters",
    description:
      "Counters cheap enough to poll: the requests waiting for an answer (with the five newest), the reservations per status, and the supplier invoices to handle. Each reservation listed comes with `links.dashboard`, its page in the Louez dashboard.",
  })
  .input(pollReservationsInput)
  .output(pollReservationsOutput)
  .handler(async ({ context }) => {
    const link = linker(context);
    const poll = await pollReservations(reader(context));
    return {
      ...poll,
      pendingReservations: poll.pendingReservations.map(link.reservation),
      latestReservation: poll.latestReservation && link.reservation(poll.latestReservation),
    };
  });

/** The windows' lists come a page at a time to an agent (`answerPage`). */
const WINDOW_PAGE_NOTE = `Without a limit, a page holds ${ANSWER_PAGE_MCP_DEFAULT} entries over MCP and every entry over the REST API; nextCursor, when not null, reads on.`;

/** The window's bounds, those without an offset read on the store's clock. */
const windowOf = (
  context: ProductContext,
  { from, to }: Pick<z.infer<typeof reservationWindowInput>, "from" | "to">,
) => ({
  from: toStoreInstant(from, context.store.settings?.timezone),
  to: toStoreInstant(to, context.store.settings?.timezone),
});

const listCalendarPeriodProcedure = storeProcedure
  .meta({
    capability: "reservations.listCalendarPeriod",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list_calendar_period",
      title: "List Calendar Period",
      description: `The reservations that overlap a window (from, to: ISO 8601, at most 400 days apart), by start date, as the calendar shows them: status, dates, amounts, customer, lines and delivery legs. Archived reservations are left out (reservations_list with archived: only lists them). ${WINDOW_PAGE_NOTE} ${LINKS_NOTE} ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/calendar",
    description: `Lists the reservations that overlap a window, by start date, as the dashboard's calendar shows them: status, dates, amounts, customer, lines and delivery legs. Archived reservations are left out (\`GET /reservations?archived=only\` lists them). ${REST_WINDOW_NOTE} ${REST_LINKS_NOTE} ${REST_CUSTOMER_NOTE}`,
  })
  .input(reservationWindowInput)
  .output(listCalendarPeriodOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const period = await listCalendarPeriod(reader(context), windowOf(context, input));
    // By start date, then id: the calendar's order, total.
    const order = {
      key: (item: CalendarEntry) => `${item.startDate.toISOString()}\u0000${item.id}`,
    };
    const page = answerPage(period.items, order, input, {
      transport: context.actor.transport,
      tool: "reservations_list_calendar_period",
    });
    return {
      ...period,
      items: page.items.map((item) => withLinks(link, item)),
      nextCursor: page.nextCursor,
    };
  });

const getPlanningTimelineProcedure = storeProcedure
  .meta({
    capability: "reservations.getPlanningTimeline",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_get_planning_timeline",
      title: "Get Planning Timeline",
      description: `The planning of a window (from, to: ISO 8601, at most 400 days apart): one entry per reservation and product, with the quantity, the assigned units and the delivery legs. Archived reservations are left out. ${WINDOW_PAGE_NOTE} Each entry has \`links\`, its reservation's dashboard page, to give the user. ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/planning",
    description: `Returns the planning of a window: one entry per reservation and product, with the quantity, the assigned units and the delivery legs. Archived reservations are left out. ${REST_WINDOW_NOTE} Each entry comes with \`links.dashboard\`, its reservation's page in the Louez dashboard. ${REST_CUSTOMER_NOTE}`,
  })
  .input(reservationWindowInput)
  .output(getPlanningTimelineOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const planning = await getPlanningTimeline(reader(context), windowOf(context, input));
    // By start date, then the reservation and the product of the entry.
    const order = {
      key: (item: PlanningEntry) =>
        `${item.startDate.toISOString()}\u0000${item.id}\u0000${item.productId}`,
    };
    const page = answerPage(planning.items, order, input, {
      transport: context.actor.transport,
      tool: "reservations_get_planning_timeline",
    });
    return { ...planning, items: page.items.map(link.reservation), nextCursor: page.nextCursor };
  });

const listUpcomingProcedure = storeProcedure
  .meta({
    capability: "reservations.listUpcoming",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list_upcoming",
      title: "List Upcoming Pickups and Returns",
      description: `What comes from the start of today over the next days (7 by default, 1 for today only, at most 90): confirmed reservations to hand over (pickups) and ongoing ones due back (returns), soonest first. ${LINKS_NOTE} ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/upcoming",
    description: `Lists what is due from the start of today over the next \`days\` (7 by default, 1 for today only, 90 at most), soonest first: the confirmed reservations to hand over (\`pickups\`) and the ongoing ones due back (\`returns\`). ${REST_LINKS_NOTE} ${REST_CUSTOMER_NOTE}`,
  })
  .input(listUpcomingInput)
  .output(listUpcomingOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const agenda = await listUpcoming(reader(context), input);
    return {
      ...agenda,
      pickups: agenda.pickups.map((item) => withLinks(link, item)),
      returns: agenda.returns.map((item) => withLinks(link, item)),
    };
  });

const listOverdueProcedure = storeProcedure
  .meta({
    capability: "reservations.listOverdue",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list_overdue",
      title: "List Overdue Reservations",
      description: `Late returns, by the hour: ongoing reservations past their end time, a return due earlier today included, the longest overdue first, with the days late. The dashboard's overdue figure (get_dashboard_stats reservations.overdue, reservations_list with period overdue) counts only what previous days left over, pickups included. ${LINKS_NOTE} ${CUSTOMER_NOTE}`,
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/overdue",
    description: `Lists the late returns: ongoing reservations past their end date, the longest overdue first, with the number of days late. ${REST_LINKS_NOTE} ${REST_CUSTOMER_NOTE}`,
  })
  .input(listOverdueInput)
  .output(listOverdueOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const overdue = await listOverdue(reader(context), input);
    return { ...overdue, items: overdue.items.map((item) => withLinks(link, item)) };
  });

// --- Writes ------------------------------------------------------------------

const updateStatus = storeProcedure
  .meta({
    capability: "reservations.updateStatus",
    scope: RESERVATIONS_WRITE,
    sensitive: "send",
    personApproval: true,
    mcp: {
      name: "reservations_update_status",
      title: "Change Reservation Status",
      description: `Change a reservation's status as the dashboard does: confirm a request or a quote (its items leave the stock, the customer gets the acceptance message, the insurance contract is created), reject a request (the customer gets the rejection message, with rejectionReason), mark it picked up (ongoing; refused with CONTRACT_UNSIGNED when the store requires the signed contract and the customer has not signed) or returned (completed), each refused with INSPECTION_REQUIRED (details.type: departure or return) when the store requires an inventory inspection that the team has not finished yet (a draft does not count; a reservation with no line of the catalog has nothing to inspect and requires none), or cancel it (as reservations_cancel: the customer gets the cancellation message). A return after the due date charges the late fee of the rule the reservation was created with, owed apart from its total and never collected by itself: a preview shows its amount first (CONFIRMATION_REQUIRED); send lateFee: { amount } to charge another amount, or that very one whatever the time passed since the preview, and lateFee: { waive: true, reason } to charge nothing. Seven days after the due date or more, it is only noted unless lateFee sets an amount. The customer's messages go out on the channels the store set for each, and the store's notifications follow as set. Confirming without either flag below, rejecting and cancelling first answer CONFIRMATION_REQUIRED with a preview of the messages and the stock. A confirmation the stock cannot cover answers RESERVATION_INSUFFICIENT_CAPACITY with each line short (details.shortfalls: each short line by its reservationItemId, with its product, its combination or the attributes it chose, requested, available). The same input with allowOverbooking: true books over the stock, for when the user chose to: its preview lists every shortfall, and the approval holds only while the shortfalls stay as previewed. A confirmation refused with RESERVATION_TURNOVER_BUFFER_CONFLICT (lines that fit the stock but not the turnover buffer the store keeps between rentals, details.shortfalls counted with the buffer) is confirmed all the same with overrideTurnoverBuffer: true, for when the user chose a shorter turnaround: its preview lists those lines and the buffer, and it covers this confirmation only. Neither flag passes the other's refusal: a reservation short both ways needs both, and one preview lists both. Neither passes RESERVATION_UNITS_UNAVAILABLE or a consumable out of stock. Confirming with either flag, even when nothing is short, is the user's to approve. ${approvalAsked("that preview")} Returns the change, what a late return charged (lateFee), the warnings the dashboard shows (opening hours, notice, durations, insurance), the customer messages that could not go out (messagesNotSent: an e-mail on an instance with no e-mail service, an SMS on one with no SMS provider, which the inbox lists for the user to tell the customer) and the reservation's \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
      effect: "overwrite",
      reach: "customer",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/status",
    description: [
      "Changes a reservation's status, with the same effects as in the dashboard:",
      "",
      "- `confirmed` confirms a request or a quote: its items leave the stock and the customer gets the acceptance message. For a reservation with insurance, Louez then creates the insurance contract; a failure comes back in `warnings`, and the confirmation stands.",
      "- `rejected` rejects a request; the customer gets the rejection message, with `rejectionReason`.",
      "- `ongoing` marks it picked up. Refused with `CONTRACT_UNSIGNED` when the store requires a signed contract and the customer has not signed.",
      '- `completed` marks it returned. After the due date, it charges the late fee of the rule the reservation was created with (`lateFee.ruleSnapshot` on `GET /reservations/{id}`), owed apart from its total and never collected by itself. `lateFee` sets another amount (`{ "amount": "25.00" }`) or cancels it (`{ "waive": true, "reason": "…" }`). From seven days after the due date, the fee is only noted unless `lateFee` sets an amount.',
      "- `cancelled` cancels it, as `POST /reservations/{id}/cancel` does.",
      "",
      "When the store requires inventory inspections (inspection mode `required`), marking it picked up without a finished departure inspection, or returned without a finished return inspection, is refused with `INSPECTION_REQUIRED`, `details.type` saying which; a draft does not count. A reservation with no line of the catalog has nothing to inspect and requires none. The team records or finishes it from the reservation's page in the dashboard.",
      "",
      "The customer's messages go out on the channels the store set for each. On a key set to ask for confirmations (the default), confirming a request or a quote without either flag below, rejecting, cancelling and a late return with a fee first answer 412 `CONFIRMATION_REQUIRED`, with a preview of the messages and the stock; on a key whose confirmations are off, they run at once.",
      "",
      "A confirmation the stock cannot cover answers `RESERVATION_INSUFFICIENT_CAPACITY`, with each short line in `details.shortfalls`. The same request with `allowOverbooking: true` confirms over the stock: its preview lists every shortfall, and the approval holds only while the shortfalls stay as previewed. Lines that fit the stock but not the turnover buffer the store keeps between rentals answer `RESERVATION_TURNOVER_BUFFER_CONFLICT`; `overrideTurnoverBuffer: true` passes it, for this confirmation only, with a preview of those lines and the buffer. Each flag passes only its own refusal, and neither passes `RESERVATION_UNITS_UNAVAILABLE` or a consumable out of stock.",
      "",
      `Confirming with either flag, even when nothing is short, is the key's owner's to approve. ${restApprovalAsked("the preview")}`,
      "",
      "The preview of a late return shows the fee. One the rule computes can grow with the time: the call then answers with a new preview, unless `lateFee.amount` sets the amount.",
      "",
      "Returns the change, what a late return charged (`lateFee`), the warnings the dashboard shows (opening hours, notice, durations, insurance), the customer messages that could not go out (`messagesNotSent`: an e-mail on an instance with no e-mail service, an SMS on one with no SMS provider, listed in the inbox) and the reservation's `links.dashboard`.",
    ].join("\n"),
  })
  .input(updateReservationStatusInput)
  .output(statusChangeOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    return linker(context).reservation(
      await changeStoreReservationStatus(
        statusCaller(context),
        {
          id: input.id,
          to: input.status,
          rejectionReason: input.rejectionReason,
          allowOverbooking: input.allowOverbooking,
          overrideTurnoverBuffer: input.overrideTurnoverBuffer,
          lateFee: input.lateFee,
          catchUp: input.catchUp,
        },
        { confirm: statusConfirmation(context, path, input) },
      ),
    );
  });

const update = storeProcedure
  .meta({
    capability: "reservations.update",
    scope: RESERVATIONS_WRITE,
    sensitive: "send",
    personApproval: true,
    mcp: {
      name: "reservations_update",
      title: "Change Reservation Dates",
      description: `Move a pending, quote, confirmed or ongoing reservation's dates (startDate, endDate: ISO 8601 with offset; an absent one stays; an ongoing reservation's start cannot move), or whether its pickup day is billed (pickupDayUnbilled: true bills lines priced per day from the day after pickup through the return day; absent, kept as stored whatever the dates). Its lines keep their products, quantities and assigned units; the deposit and the delivery stay as stored. It is priced by the checkout's own pricing and taxes, and only when they give the reservation's stored prices back to the cent: otherwise, and for an insured, custom-priced, discounted, marketplace or delivered reservation, or one with an extension checkout open, it answers RESERVATION_EDIT_IN_DASHBOARD with details.reason and changes nothing; give the user the reservation's dashboard link then. The same dates and pickup day as stored answer changed: false and do nothing. notifyCustomer is required: true sends the customer the “booking modified” e-mail. New dates the stock cannot cover answer RESERVATION_INSUFFICIENT_CAPACITY with each short line; allowOverbooking: true moves them all the same. Lines stopped only by the turnover buffer answer RESERVATION_TURNOVER_BUFFER_CONFLICT; overrideTurnoverBuffer: true passes them, for this change only. Neither passes RESERVATION_UNITS_UNAVAILABLE. Sending either flag, even when nothing is short, is the user's to approve. A change first answers CONFIRMATION_REQUIRED with a preview (old and new dates, each line's old and new price, the new total, the tax, the difference, the message, the warnings) when the connection asks for confirmations. ${approvalAsked("that preview")} Nothing is charged or refunded: the difference is reported, with warnings for an open payment session, a deposit hold that lapses before the new end, and a balance now owed or over-paid. Returns the reservation as reservations_get does, with previousStartDate, previousEndDate, previousTotal, difference (in the reservation's currency), warnings, capacity and its \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
      effect: "overwrite",
      reach: "customer",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}",
    description: [
      "Moves a reservation's dates, or changes whether its pickup day is billed. Only `startDate`, `endDate` (ISO 8601 with an offset; an absent one keeps its stored value) and `pickupDayUnbilled` change: `true` does not bill the pickup day, and lines priced per day or longer are billed per day from the day after pickup through the return day; absent, it stays as stored, whatever the new dates and the store's rule today. Its lines keep their products, quantities and assigned units, and its deposit and delivery stay as stored. Any other field is refused. Only a pending, quote, confirmed or ongoing reservation is changed (`RESERVATION_NOT_EDITABLE` otherwise); the end must come after the start, and an ongoing reservation's start cannot move (`RESERVATION_WINDOW_INVALID`).",
      "",
      "The new prices come from the checkout's own pricing and the tax engine, and only when they give the reservation's stored prices back, to the cent, over its stored dates. When they do not (a promotion that ended, a price or a tax setting changed, a price typed by hand), and for an insured, discounted, marketplace or delivered reservation, or one whose extension checkout is open, the answer is `RESERVATION_EDIT_IN_DASHBOARD` with `details.reason`, and nothing changes: the change is made from the reservation's page in the dashboard.",
      "",
      "The same dates and pickup day as stored answer `changed: false` and write nothing. `notifyCustomer` is required: `true` queues the customer's “booking modified” e-mail with the change; it is refused with `RESERVATION_CUSTOMER_UNREACHABLE` when the customer has no e-mail address or the instance sends no e-mail.",
      "",
      "New dates the stock cannot cover answer `RESERVATION_INSUFFICIENT_CAPACITY` with each short line; `allowOverbooking: true` moves them all the same. Lines that fit the stock but not the turnover buffer answer `RESERVATION_TURNOVER_BUFFER_CONFLICT`; `overrideTurnoverBuffer: true` passes them, for this change only. Neither passes `RESERVATION_UNITS_UNAVAILABLE`. Dates that stay inside the stored ones are never refused for the stock.",
      "",
      `On a key set to ask for confirmations (the default), the change first answers 412 \`CONFIRMATION_REQUIRED\` with its preview. Sending either flag, even when nothing is short, is the key's owner's to approve. ${restApprovalAsked("the preview")}`,
      "",
      "Nothing is charged or refunded. Returns the reservation as `GET /reservations/{id}` does, with `previousStartDate`, `previousEndDate`, `previousTotal` and `difference` in the reservation's currency, `warnings`, `capacity`, `customerMessage`, `changed` and `links.dashboard`.",
    ].join("\n"),
  })
  .input(updateReservationInput)
  .output(updateReservationOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    const change = await changeReservationDates(
      {
        storeId: context.actor.storeId,
        userId: context.actor.credential.userId,
        credential: { kind: context.actor.credential.kind, id: context.actor.credential.id },
        transport: context.actor.transport,
        customers: mayRead(context, "customers"),
        reader: reader(context),
        store: statusCaller(context).store,
        ports: context.ports,
      },
      {
        id: input.id,
        startDate: input.startDate === undefined ? undefined : new Date(input.startDate),
        endDate: input.endDate === undefined ? undefined : new Date(input.endDate),
        pickupDayUnbilled: input.pickupDayUnbilled,
        notifyCustomer: input.notifyCustomer,
        allowOverbooking: input.allowOverbooking,
        overrideTurnoverBuffer: input.overrideTurnoverBuffer,
      },
      { confirm: dateChangeConfirmation(context, path, input) },
    );
    // The reservation as the change's own transaction read it after its write.
    const { reservation, ...facts } = change;
    return { ...withLinks(linker(context), reservation), ...facts };
  });

const updateDeliveryFee = storeProcedure
  .meta({
    capability: "reservations.updateDeliveryFee",
    scope: RESERVATIONS_WRITE,
    sensitive: "send",
    mcp: {
      name: "reservations_update_delivery_fee",
      title: "Update Reservation Delivery Fee",
      description: `Set a reservation's delivery fee by hand (amount: a decimal string for both legs together, "0.00" to offer the delivery), or go back to the automatic calculation (amount: null: the store's current rates, free distance and free delivery amount over the distances the reservation keeps). A fee set by hand (deliveryFeeManual: true) is replaced by no calculation, whatever changes in the reservation, while a leg goes to an address; the customer sees the amount, or that delivery is free, never that it was changed. Everything else stays as stored: the lines, the insurance, the discount and the deposit; the tax and the totals follow. For a pending, quote, confirmed or ongoing reservation with a leg to an address: RESERVATION_NOT_DELIVERED without one, RESERVATION_NOT_EDITABLE once it is completed, cancelled, rejected or declined, RESERVATION_ARCHIVED, RESERVATION_MARKETPLACE_PRICE for a marketplace booking. A fee already as asked answers changed: false and does nothing. notifyCustomer: true (default false) sends the customer the “booking modified” e-mail. The first call answers CONFIRMATION_REQUIRED with a preview (the fee, the total and the balance before and after, the message) when the connection asks for confirmations. Nothing is charged or refunded: balanceDue is what remains to pay, overpaid what was paid beyond the new total. Returns the reservation as reservations_get does, with previousDeliveryFee, previousDeliveryFeeManual, previousTotal, difference, balanceDue, overpaid and its \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
      effect: "overwrite",
      reach: "customer",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/reservations/{id}/delivery-fee",
    description: [
      "Sets a reservation's delivery fee by hand, or goes back to the automatic calculation. `amount` is the fee for both legs together, a decimal string in the reservation's currency, on the same basis (tax included or not) as its other prices: `\"0.00\"` offers the delivery. `null` works the fee out again from the store's current rates, free distance and free delivery amount, over the distances the reservation keeps.",
      "",
      "A fee set by hand (`deliveryFeeManual: true`) is replaced by no calculation, whatever changes in the reservation, while a leg goes to an address. The customer sees the amount, or that delivery is free, never that it was changed. The lines, the insurance, the discount and the deposit stay as stored; the tax and the totals follow the fee.",
      "",
      "Refused with `RESERVATION_NOT_DELIVERED` when neither leg goes to an address, `RESERVATION_NOT_EDITABLE` once the reservation is completed, cancelled, rejected or declined, `RESERVATION_ARCHIVED` when it is archived, `RESERVATION_MARKETPLACE_PRICE` for a marketplace booking, `DELIVERY_FEE_INVALID` for more decimals than the currency allows, and `DELIVERY_DISTANCE_UNKNOWN` when the automatic calculation charges a leg no distance was kept for.",
      "",
      "A fee already as asked answers `changed: false` and writes nothing. `notifyCustomer: true` (`false` by default) queues the customer's “booking modified” e-mail with the change; it is refused with `RESERVATION_CUSTOMER_UNREACHABLE` when the customer has no e-mail address or the instance sends no e-mail. On a key set to ask for confirmations (the default), the change first answers 412 `CONFIRMATION_REQUIRED` with its preview.",
      "",
      "Nothing is charged or refunded. Returns the reservation as `GET /reservations/{id}` does, with `previousDeliveryFee`, `previousDeliveryFeeManual`, `previousTotal`, `difference`, `balanceDue` (what remains to pay for the rental) and `overpaid` (what was paid beyond its total) in the reservation's currency, `customerMessage`, `changed` and `links.dashboard`.",
    ].join("\n"),
  })
  .input(updateReservationDeliveryFeeInput)
  .output(updateReservationDeliveryFeeOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    // The reservation as the change's own transaction read it after its write.
    const {
      view,
      status: _status,
      total: _total,
      ...facts
    } = await changeReservationDeliveryFee(
      {
        storeId: context.actor.storeId,
        userId: context.actor.credential.userId,
        transport: context.actor.transport,
        customers: mayRead(context, "customers"),
        store: statusCaller(context).store,
        ports: context.ports,
      },
      {
        id: input.id,
        amount: input.amount === null ? null : Number(input.amount),
        notifyCustomer: input.notifyCustomer,
      },
      {
        view: (tx) => getReservation(reader(context), input.id, tx),
        confirm: deliveryFeeConfirmation(context, path, input),
      },
    );
    return { ...withLinks(linker(context), view), ...facts };
  });

const cancel = storeProcedure
  .meta({
    capability: "reservations.cancel",
    scope: RESERVATIONS_WRITE,
    sensitive: "destructive",
    mcp: {
      name: "reservations_cancel",
      title: "Cancel Reservation",
      description:
        "Cancel a reservation that is not over (pending, quote, confirmed or ongoing): its items go back to the stock, its insurance contract is cancelled, the customer gets the cancellation message on the channels the store set for it, and the store's notifications follow. Nothing is refunded or released by itself, and the message says nothing of a refund. The first call answers CONFIRMATION_REQUIRED with a preview (the customer, the dates, what was paid, and the message the customer gets or that none goes). Returns the change and the reservation's `links`, its dashboard page to give the user.",
      bundle: "daily",
      effect: "overwrite",
      reach: "customer",
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/cancel",
    description:
      "Cancels a reservation that is not over (pending, quote, confirmed or ongoing): its items go back to the stock and the customer gets the cancellation message on the channels the store set. If the reservation has an insurance contract, Louez asks the insurer to cancel it; if that fails, the reservation is cancelled all the same and the answer does not say so. Nothing is refunded or released, and the message does not mention a refund. On a key set to ask for confirmations (the default), it first answers 412 `CONFIRMATION_REQUIRED`, with a preview of the customer, the dates, what was paid and the message; on a key whose confirmations are off, it runs at once. Returns the change and the reservation's `links.dashboard`.",
  })
  .input(cancelReservationInput)
  .output(statusChangeOutput)
  .handler(async ({ context, input, path }) => {
    await refuseHiddenTestReservation(context, input.id);
    return linker(context).reservation(
      await changeStoreReservationStatus(
        statusCaller(context),
        { id: input.id, to: "cancelled" },
        { confirm: statusConfirmation(context, path, input) },
      ),
    );
  });

const updateNotes = storeProcedure
  .meta({
    capability: "reservations.updateNotes",
    scope: { domain: "reservations", level: "write" },
    mcp: {
      name: "reservations_update_notes",
      title: "Update Reservation Notes",
      description:
        "Replace a reservation's internal notes, which only the store's team sees. An empty string clears them. Returns the notes and the reservation's `links`, its dashboard page to give the user.",
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "PATCH",
    path: "/reservations/{id}/notes",
    description:
      "Replaces a reservation's internal notes, which only the store's team sees; an empty string clears them. Returns the notes and the reservation's `links.dashboard`.",
  })
  .input(updateReservationNotesInput)
  .output(updateReservationNotesOutput)
  .handler(async ({ context, input }) =>
    linker(context).reservation(
      await updateReservationNotes(
        {
          storeId: context.actor.storeId,
          store: statusCaller(context).store,
          transport: context.actor.transport,
          testReservations: canSeeTestReservations(context.actor),
          ports: context.ports,
        },
        input,
      ),
    ),
  );

const setPrepared = storeProcedure
  .meta({
    capability: "reservations.setPrepared",
    scope: RESERVATIONS_WRITE,
    mcp: {
      name: "reservations_set_prepared",
      title: "Mark Reservation Prepared",
      description:
        "Mark a confirmed reservation prepared (prepared: true), its items ready for pickup, or clear the mark (prepared: false), as the team does from the reservation's page. It records who marked it and when, in preparedAt and preparedBy, and the reservation's history; its status does not change. Changing the reservation's lines, assigned units, dates or a required field of its customer or its rented units before pickup clears the mark by itself. Only for a store that marks reservations prepared (its reservation rules' reservationPreparationEnabled; RESERVATION_PREPARATION_DISABLED otherwise), and only a confirmed reservation not yet picked up (RESERVATION_NOT_PREPARABLE). preparationToken, from reservations_get, makes a mark refused with RESERVATION_PREPARATION_CHANGED when the reservation changed since it was read. A reservation already as asked is left as is (changed: false). Returns the flag and the reservation's `links`, its dashboard page to give the user.",
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/preparation",
    description: [
      "Marks a confirmed reservation prepared, its items ready for pickup (`prepared: true`), or clears the mark (`prepared: false`). The mark records who set it and when (`preparedAt`, `preparedBy`) and goes in the reservation's history; the status does not change. A change of the reservation's lines, assigned units, dates or a required field of its customer or its rented units before pickup clears the mark by itself, with the reason in the history.",
      "",
      "Refused with `RESERVATION_PREPARATION_DISABLED` when the store does not mark reservations prepared (`reservationPreparationEnabled` in `PATCH /settings/reservation-rules`), and with `RESERVATION_NOT_PREPARABLE` unless the reservation is confirmed and not yet picked up. Send `preparationToken`, read from `GET /reservations/{id}`: a mark is then refused with `RESERVATION_PREPARATION_CHANGED` when the reservation's dates, lines, assigned units or required details changed since that read.",
      "",
      "A reservation already as asked is left unchanged (`changed: false`). Returns the flag, who set it and when, and `links.dashboard`.",
    ].join("\n"),
  })
  .input(setReservationPreparedInput)
  .output(setReservationPreparedOutput)
  .handler(async ({ context, input }) => {
    await refuseHiddenTestReservation(context, input.id);
    return linker(context).reservation(
      await setReservationPrepared(
        {
          storeId: context.actor.storeId,
          userId: context.actor.credential.userId,
          transport: context.actor.transport,
          enabled: context.store.settings?.reservationPreparationEnabled === true,
          store: statusCaller(context).store,
          ports: context.ports,
        },
        input,
      ),
    );
  });

// --- Archive -----------------------------------------------------------------

const ARCHIVE_NOTE =
  "Its status, amounts, payments, deposit, refunds, documents and history stay as they are, and nothing is charged, refunded or released.";

const archive = storeProcedure
  .meta({
    capability: "reservations.archive",
    scope: RESERVATIONS_WRITE,
    mcp: {
      name: "reservations_archive",
      title: "Archive Reservation",
      description: `Archive a closed reservation (completed, cancelled, rejected or declined): it leaves the dashboard's daily list, the calendar and the planning, and stays in the archive, the customer's page, the exports, the invoices, the statistics and the API (reservations_list with archived: only lists the archive). ${ARCHIVE_NOTE} Needs read access to payments, as whether it may be archived depends on its money. Refused with RESERVATION_NOT_ARCHIVABLE, nothing written, while it is open or while money about it is: details.blockers says why (open_status, balance_due, deposit_held, refund_pending), as reservations_get's archiveBlockers does. An archived one answers changed: false. Returns its status, archivedAt and its \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/archive",
    description: `Archives a closed reservation (completed, cancelled, rejected or declined): it leaves the dashboard's daily list, the calendar and the planning, and stays in the archive, the customer's page, the exports, the invoices, the statistics and the API (\`GET /reservations?archived=only\`). ${ARCHIVE_NOTE} It needs a key that can read payments, as whether it may be archived depends on its money. Refused with \`RESERVATION_NOT_ARCHIVABLE\` and nothing written while it is open, its rental is not fully paid or a payment asked of the customer is open, a deposit is held or a refund is on its way: \`details.blockers\` lists the reasons (\`open_status\`, \`balance_due\`, \`deposit_held\`, \`refund_pending\`), as \`GET /reservations/{id}\` gives them in \`archiveBlockers\`. An archived reservation answers \`changed: false\`. Returns its status, \`archivedAt\` and \`links.dashboard\`.`,
  })
  .input(reservationArchiveInput)
  .output(reservationArchiveOutput)
  .handler(async ({ context, input }) => {
    // Whether it may be archived is a fact about its money: the caller reads it.
    if (!mayRead(context, "payments")) throw platformErrors.permissionDenied("payments:read");
    await refuseHiddenTestReservation(context, input.id);
    return linker(context).reservation(await archiveReservation(archiveCaller(context), input.id));
  });

const listArchiveYearsProcedure = storeProcedure
  .meta({
    capability: "reservations.listArchiveYears",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "reservations_list_archive_years",
      title: "List Archive Years",
      description:
        "The years the store's archive holds rentals of, newest first: the year each archived reservation starts in, in the store's time zone (timezone). reservations_list with archived: only and year lists the archived reservations of one of them.",
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/reservations/archive/years",
    description:
      "Lists the years the store's archive holds rentals of, newest first: the year each archived reservation starts in, in the store's time zone (`timezone`), as the dashboard's archive offers them in its year filter. `GET /reservations?archived=only&year=…` lists the archived reservations of one of them.",
  })
  .input(listArchiveYearsInput)
  .output(listArchiveYearsOutput)
  .handler(async ({ context }) => ({
    years: await listArchivedReservationYears(reader(context)),
    timezone: resolveTimezone(context.store.settings?.timezone),
  }));

const restore = storeProcedure
  .meta({
    capability: "reservations.restore",
    scope: RESERVATIONS_WRITE,
    mcp: {
      name: "reservations_restore",
      title: "Restore Archived Reservation",
      description: `Take a reservation out of the archive: it is back in the dashboard's daily list, the calendar and the planning, with the status it had. ${ARCHIVE_NOTE} One not archived answers changed: false. Returns its status, archivedAt (null) and its \`links\`, its dashboard page to give the user.`,
      bundle: "daily",
      effect: "overwrite",
      annotations: { idempotentHint: true },
    },
  })
  .route({
    method: "POST",
    path: "/reservations/{id}/restore",
    description: `Takes a reservation out of the archive: it is back in the dashboard's daily list, the calendar and the planning, with the status it had. ${ARCHIVE_NOTE} A reservation that is not archived answers \`changed: false\`. Returns its status, \`archivedAt\` (null) and \`links.dashboard\`.`,
  })
  .input(reservationArchiveInput)
  .output(reservationArchiveOutput)
  .handler(async ({ context, input }) => {
    await refuseHiddenTestReservation(context, input.id);
    return linker(context).reservation(await restoreReservation(archiveCaller(context), input.id));
  });

// --- Global search -----------------------------------------------------------

export const globalSearchProcedure = storeProcedure
  .meta({
    capability: "ui.globalSearch",
    scope: { domain: "reservations", level: "read" },
    mcp: {
      name: "search_global",
      title: "Search Store",
      description:
        "Search the store at once, as the dashboard's search bar does: up to 5 products by name, 5 reservations by number or customer name, and 5 customers by name, company, email, phone or a searchable custom field the store has not flagged sensitive. Products need read access to products, customers to customers; a section the connection may not read comes back empty. Each hit has `links`, its dashboard page to give the user.",
      bundle: "daily",
    },
  })
  .route({
    method: "GET",
    path: "/search",
    description:
      "Searches the store at once, as the dashboard's search bar does, for `query` (1 to 100 characters, matched anywhere in the field). Returns up to 5 products by name, A to Z; up to 5 reservations by number, or by the customer's name or company with a key that can read customers, newest first; and up to 5 customers by name, company, email, phone or a searchable custom field the store has not flagged sensitive, newest first. With a key that cannot read products, `products` comes back empty; with one that cannot read customers, so does `customers`, and each reservation's `customerName` is null. Each hit comes with `links.dashboard`, its page in the Louez dashboard.",
  })
  .input(globalSearchInput)
  .output(globalSearchOutput)
  .handler(async ({ context, input }) => {
    const link = linker(context);
    const hits = await globalSearch(
      {
        ...reader(context),
        products: mayRead(context, "products"),
        // An API key or an agent's grant never searches sensitive fields.
        sensitiveFields: context.actor.credential.kind === "session",
      },
      input.query,
    );
    return {
      products: hits.products.map(link.product),
      reservations: hits.reservations.map(link.reservation),
      customers: hits.customers.map((customer) => ({
        ...customer,
        links: customerLinks(context.ports.urls, context.store, customer),
      })),
    };
  });

// The follow-up procedures of `dashboard.reservations` (routers/dashboard/reservations.ts).
export {
  archive,
  cancel,
  get,
  getPlanningTimelineProcedure as getPlanningTimeline,
  getPreparationSheetProcedure as getPreparationSheet,
  list,
  listArchiveYearsProcedure as listArchiveYears,
  listCalendarPeriodProcedure as listCalendarPeriod,
  listOverdueProcedure as listOverdue,
  listUpcomingProcedure as listUpcoming,
  poll,
  setPrepared,
  update,
  updateDeliveryFee,
  restore,
  updateNotes,
  updateStatus,
};
