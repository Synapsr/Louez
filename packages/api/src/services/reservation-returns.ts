import {
  db,
  getBlockingReservationStatuses,
  getReservationAvailabilityEnd,
  isReservationChangeBusyError,
  productUnitDowntimes,
  productUnitEvents,
  productUnits,
  reservationActivity,
  reservationItemReturnUnits,
  reservationItemReturns,
  reservations,
  runReservationChange,
  type Transaction,
} from "@louez/db";
import { withCustomerNotificationDefaults } from "@louez/types";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import type { z } from "zod";

import {
  RETURN_EMAIL_STATUSES,
  reservationReturnErrors,
  type ReservationReturnLine,
  type ReturnEmailStatus,
  type cancelReservationReturnInput,
  type recordReservationReturnInput,
} from "../contracts/reservation-returns";
import {
  describeShortfallLine,
  reservationErrors,
  type CapacityShortfall,
  type ReservationReturn,
} from "../contracts/reservations";
import type { Credential, Transport } from "../platform/actor";
import { raiseConfirmation, type ConfirmationRefusal } from "../platform/confirmation";
import { platformErrors } from "../platform/errors";
import { enqueueEffects } from "../platform/effects";
import { sha256, stableStringify } from "../platform/hash";
import type { ApiEventStore, ApiPorts } from "../platform/ports";
import type { ApprovalPresentation } from "./approval-display";
import { undoReturnPresentation } from "./approval-presentations";
import { lateFeeChargeSchema, type LateFeeCharge } from "../contracts/late-fees";
import {
  cancelReturnLateFee,
  decideReturnLateFee,
  describeLateFee,
  isReturnableLine,
  lateFeeChargeOf,
  lateFeeConfirmationOf,
  refusePaidLateFees,
  undoneLateFees,
  writeReturnLateFee,
  type LateFeeConfirmation,
} from "./late-fee-records";
import { fromHundredths, hundredthsOf } from "./payment-amount";
import {
  ReservationCapacityShortfallError,
  ReservationInventoryError,
  ReservationTurnoverBufferShortfallError,
  ReservationUnitConflictError,
  checkReturnCancellationInventory,
  checkReturnedUnitsNow,
} from "./reservation-inventory";
import { RETURNS_READ, toReservationReturn } from "./returned-stock";
import { getUnitConflicts } from "./unit-conflicts";
import { buildUnitEvent } from "./unit-mutations";

/**
 * Partial returns (docs/domain/reservation-invariants.md, S7): part of an
 * ongoing reservation's lines given back before the whole reservation is
 * returned, recorded and undone by the store from the dashboard, the API and
 * agents (`reservations.recordReturn`, `reservations.cancelReturn`).
 *
 * - Only an ongoing reservation, only a returnable product's line. A line
 *   gives back its tracked units one by one, and its quantity no tracked
 *   unit names in bulk; what its standing returns gave back never exceeds
 *   what it rents, and a unit comes back once while its return stands.
 * - A return frees its stock from its own time plus the turnover buffer, for
 *   every reader of the stock (`netOfExcludedUnits`, `findBusyUnitIds`). It
 *   changes no price, no total and no deposit: marking the reservation
 *   returned closes it as before, its earlier returns kept with their dates.
 *   A late one is charged by the reservation's late fee rule, apart from its
 *   total (`late-fee-records.ts`), in the same transaction.
 * - One action (one `action_key`) writes one return per line, its unit
 *   events, its activity row and at most one customer e-mail, an outbox row
 *   of its transaction. The same key sent again answers what it recorded.
 * - Undoing a return holds again, from now to the reservation's end, what it
 *   gave back: the stock it freed may have been booked since, so it is
 *   checked as a confirmation is (`checkReturnCancellationInventory`), and
 *   the store may book over a shortfall on purpose. It sends nothing.
 *
 * Lock order (docs/code-review/04-data-layer.md, DL-12): the owner entry
 * `runReservationChange` locks the reservation's products by id, then the
 * reservation, then the units the action names, by id. The work may run
 * three times: it holds no outside effect.
 */

/** Who records or undoes a return, on which store, and where the effects go. */
export interface ReturnCaller {
  storeId: string;
  /** The signed-in user, or the key's or grant's owner, recorded on the activity row. */
  userId: string | null;
  credential: Pick<Credential, "kind" | "id">;
  transport: Transport;
  /** May read customers: the preview and the answer then name where the e-mail goes. */
  customers: boolean;
  /** May take a unit out of service (products, write): a unit back damaged goes into maintenance. */
  manageUnits: boolean;
  store: ApiEventStore;
  ports: Pick<ApiPorts, "afterCommit" | "dispatchEffects" | "emailConfigured">;
}

type RecordReturnRequest = z.infer<typeof recordReservationReturnInput>;
type CancelReturnRequest = z.infer<typeof cancelReservationReturnInput>;

/** The customer's e-mail of a return action, in a preview. */
export const PARTIAL_RETURN_MESSAGE = "partial_return";

/** What a return action will record, under its locks, for its confirmation. */
export interface RecordReturnPreview {
  summary: string;
  reservation: { id: string; number: string };
  /** Null when the caller may not read customers. */
  customer: { name: string; email: string } | null;
  lines: Array<{ line: string; product: string; quantity: number; units: string[] }>;
  maintenance: {
    units: string[];
    reason: string;
    /** The other bookings that hold one of these units from now. */
    conflicts: Array<{ unit: string; reservationId: string; reservationNumber: string }>;
  } | null;
  messages: Array<{ message: typeof PARTIAL_RETURN_MESSAGE; channel: "email"; to?: string }>;
  /** What the return charges for being late, or cancels; null when it is not. */
  lateFee: LateFeeConfirmation | null;
  /** Where the message goes and in which language, never shown: the confirmation binds it. */
  recipientsHash: string;
  /** The reservation's returns as read, never shown: a return since voids the token. */
  returnsHash: string;
}

/** What undoing a return will do, under its locks, for its confirmation. */
export interface CancelReturnPreview {
  summary: string;
  reservation: { id: string; number: string };
  /** Null when the caller may not read customers. */
  customer: { name: string } | null;
  return: {
    id: string;
    line: string;
    product: string;
    quantity: number;
    units: string[];
    returnedAt: string;
  };
  /** The late fee the return charged, no longer owed; null when it charged none. */
  lateFee: { amount: string } | null;
  /** The stock verdict of the reservation as it would stand, counted without the buffer. */
  capacity: { overbooked: boolean; shortfalls: CapacityShortfall[] };
  /** Sent with `allowOverbooking`: the return's line booked over the stock (none when it fits). */
  overbooking: { shortfalls: CapacityShortfall[] } | null;
  /** Sent with `overrideTurnoverBuffer`: the line passed past the buffer, and the buffer. */
  turnoverBuffer: { shortfalls: CapacityShortfall[]; turnoverBufferMinutes: number } | null;
  /** The reservation's returns as read, never shown: a return since voids the token. */
  returnsHash: string;
}

/** Another booking that holds a unit put into maintenance at its return, from then on. */
export interface MaintenanceConflict {
  unitId: string;
  identifier: string;
  reservationId: string;
  reservationNumber: string;
  startDate: Date;
  endDate: Date;
}

/** Asks the caller under the write's locks: null goes on, a refusal stops, raised after the transaction. */
export type ReturnConfirmStep<Preview> = (
  preview: Preview,
  tx: Transaction,
  presentation: ApprovalPresentation | null,
) => Promise<ConfirmationRefusal | null>;

/** The reservation's lines, their returns and what is still out. */
export interface ReturnState {
  reservationId: string;
  status: string;
  endDate: Date;
  lines: ReservationReturnLine[];
  returns: ReservationReturn[];
}

/** The activity's actor, as the reservation's history shows it. */
const activityActor = (transport: Transport) =>
  transport === "rpc" ? "store_user" : transport === "mcp" ? "mcp" : "api";

/** Now, to the second: the columns hold whole seconds, and a return's time is shown as stored. */
const wholeSecondNow = () => new Date(Math.floor(Date.now() / 1000) * 1000);

/** Who acted, for the return's own row: a person, never a key or a grant. */
const personOf = (caller: ReturnCaller) =>
  caller.credential.kind === "session" ? caller.userId : null;

async function readLocked(executor: Transaction | typeof db, id: string, storeId: string) {
  return executor.query.reservations.findFirst({
    where: and(eq(reservations.id, id), eq(reservations.storeId, storeId)),
    columns: {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      depositAmount: true,
      locale: true,
      customerId: true,
      isTest: true,
    },
    with: {
      store: { columns: { customerNotificationSettings: true, settings: true } },
      // A live extension checkout holds the stock past the end (`getReservationAvailabilityEnd`).
      activity: { columns: { metadata: true } },
      customer: { columns: { firstName: true, lastName: true, email: true } },
      lateFees: {
        columns: {
          id: true,
          returnId: true,
          reservationItemId: true,
          amount: true,
          cancelledAt: true,
        },
      },
      items: {
        columns: {
          id: true,
          productId: true,
          isCustomItem: true,
          quantity: true,
          productSnapshot: true,
        },
        with: {
          product: { columns: { stockKind: true } },
          assignedUnits: { columns: { productUnitId: true, identifierSnapshot: true } },
          returns: RETURNS_READ,
        },
        orderBy: (item, { asc }) => [asc(item.createdAt), asc(item.id)],
      },
    },
  });
}
type LockedReservation = NonNullable<Awaited<ReturnType<typeof readLocked>>>;
type LockedItem = LockedReservation["items"][number];

const nameOf = (item: LockedItem) => item.productSnapshot?.name || "Item";

/** What a line's standing returns gave back: how many, which units, how many in bulk. */
function standingOf(item: LockedItem) {
  const standing = item.returns.filter((entry) => entry.cancelledAt === null);
  const unitIds = new Set(
    standing.flatMap((entry) =>
      entry.units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])),
    ),
  );
  const returned = standing.reduce((sum, entry) => sum + entry.quantity, 0);
  return { returned, unitIds, bulk: returned - unitIds.size };
}

/** What a line has given back and still has out: nothing once the reservation is returned whole. */
function lineStateOf(item: LockedItem, status: string): ReservationReturnLine {
  const { returned, unitIds } = standingOf(item);
  const closed = status === "completed";
  return {
    reservationItemId: item.id,
    productId: item.productId,
    name: nameOf(item),
    quantity: item.quantity,
    returned,
    outstanding: closed ? 0 : Math.max(0, item.quantity - returned),
    returnable: isReturnableLine(item),
    units: item.assignedUnits.flatMap((unit) =>
      unit.productUnitId
        ? [
            {
              productUnitId: unit.productUnitId,
              identifier: unit.identifierSnapshot,
              returned: closed || unitIds.has(unit.productUnitId),
            },
          ]
        : [],
    ),
  };
}

function stateOf(locked: LockedReservation): ReturnState {
  return {
    reservationId: locked.id,
    status: locked.status,
    endDate: locked.endDate,
    lines: locked.items.map((item) => lineStateOf(item, locked.status)),
    returns: locked.items
      .flatMap((item) => item.returns.map(toReservationReturn))
      .sort(
        (a, b) => a.returnedAt.getTime() - b.returnedAt.getTime() || a.id.localeCompare(b.id, "en"),
      ),
  };
}

/** The reservation's returns, as the confirmation binds them: any return since voids its token. */
const returnsHashOf = (locked: LockedReservation) =>
  sha256(
    stableStringify(
      locked.items.flatMap((item) =>
        item.returns.map((entry) => [entry.id, entry.cancelledAt?.getTime() ?? null]),
      ),
    ),
  );

const customerName = (locked: LockedReservation) =>
  [locked.customer?.firstName, locked.customer?.lastName].filter(Boolean).join(" ").trim();

/** One line of a return action, checked against what the line has out. */
interface PlannedLine {
  item: LockedItem;
  bulk: number;
  units: Array<{ unitId: string; identifier: string }>;
}

/**
 * The action's lines, each checked against the line it names: a returnable
 * line of this reservation, named once, giving something back; its units
 * assigned to it, named once and not already back; its bulk quantity at most
 * what it has out that no tracked unit names. Throws the refusal.
 */
function planReturn(locked: LockedReservation, request: RecordReturnRequest): PlannedLine[] {
  const seenLines = new Set<string>();
  const seenUnits = new Set<string>();
  const planned = request.lines.map((line): PlannedLine => {
    const item = locked.items.find((candidate) => candidate.id === line.reservationItemId);
    if (!item) throw reservationReturnErrors.itemNotFound(line.reservationItemId);
    if (seenLines.has(item.id)) {
      throw reservationReturnErrors.invalid("line_repeated", { reservationItemId: item.id });
    }
    seenLines.add(item.id);
    if (!isReturnableLine(item)) throw reservationReturnErrors.notReturnable(item.id);

    const bulk = line.quantity ?? 0;
    const unitIds = line.unitIds ?? [];
    if (bulk + unitIds.length === 0) {
      throw reservationReturnErrors.invalid("nothing_returned", { reservationItemId: item.id });
    }
    const standing = standingOf(item);
    const assigned = new Map(
      item.assignedUnits.flatMap((unit) =>
        unit.productUnitId ? [[unit.productUnitId, unit.identifierSnapshot] as const] : [],
      ),
    );
    const units = unitIds.map((unitId) => {
      const details = { reservationItemId: item.id, unitId };
      if (seenUnits.has(unitId)) throw reservationReturnErrors.invalid("unit_repeated", details);
      seenUnits.add(unitId);
      const identifier = assigned.get(unitId);
      if (identifier === undefined) {
        throw reservationReturnErrors.invalid("unit_not_assigned", details);
      }
      if (standing.unitIds.has(unitId)) {
        throw reservationReturnErrors.invalid("unit_already_returned", details);
      }
      return { unitId, identifier };
    });
    // The quantity no tracked unit names: what the units assigned to it leave,
    // less what earlier returns gave back in bulk.
    const returnable = Math.max(0, item.quantity - assigned.size - standing.bulk);
    const outstanding = item.quantity - standing.returned;
    if (bulk > returnable || bulk + units.length > outstanding) {
      throw reservationReturnErrors.exceedsOutstanding({
        reservationItemId: item.id,
        requested: bulk,
        returnable: Math.min(returnable, Math.max(0, outstanding - units.length)),
      });
    }
    return { item, bulk, units };
  });
  for (const unitId of request.maintenanceUnitIds ?? []) {
    if (!seenUnits.has(unitId)) {
      throw reservationReturnErrors.invalid("maintenance_unit_not_returned", { unitId });
    }
  }
  return planned;
}

/** What a return action asks of its late fee, as its activity row keeps it: the amount as stored. */
const lateFeeAskedOf = ({ lateFee }: RecordReturnRequest) =>
  lateFee &&
  ("waive" in lateFee ? lateFee : { amount: fromHundredths(hundredthsOf(lateFee.amount)) });

/**
 * Whether a return action already recorded is the one asked again: line for line, and
 * with the same word on its late fee, the amount, its cancellation and why, or none.
 */
function sameAction(
  recorded: LockedItem["returns"],
  lateFeeAsked: unknown,
  request: RecordReturnRequest,
) {
  if (recorded.length !== request.lines.length) return false;
  if (stableStringify(lateFeeAsked ?? null) !== stableStringify(lateFeeAskedOf(request) ?? null)) {
    return false;
  }
  return request.lines.every((line) => {
    const entry = recorded.find(
      (candidate) => candidate.reservationItemId === line.reservationItemId,
    );
    if (!entry) return false;
    const unitIds = [...(line.unitIds ?? [])].sort();
    const recordedUnitIds = entry.units
      .flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : []))
      .sort();
    return (
      entry.quantity === (line.quantity ?? 0) + unitIds.length &&
      stableStringify(unitIds) === stableStringify(recordedUnitIds)
    );
  });
}

/** Whether the customer gets the action's receipt, and why not. */
function emailStatusOf(
  caller: ReturnCaller,
  locked: LockedReservation,
  notify: boolean,
): ReturnEmailStatus {
  if (!notify) return "not_requested";
  const prefs = withCustomerNotificationDefaults(
    locked.store.customerNotificationSettings,
  ).customer_partial_return;
  if (!prefs.enabled || !prefs.email) return "turned_off";
  if (!locked.customer?.email) return "no_email";
  if (caller.ports.emailConfigured?.() === false) return "email_not_configured";
  return "queued";
}

type RecordOutcome =
  | { kind: "not_found" }
  | { kind: "confirm"; refusal: ConfirmationRefusal }
  | {
      kind: "done";
      replayed: boolean;
      actionKey: string;
      returnedAt: Date;
      state: ReturnState;
      emailStatus: ReturnEmailStatus;
      /** Where the receipt goes, to a caller who may read customers. */
      emailTo: string | null;
      lateFee: LateFeeCharge | null;
      maintenanceConflicts: MaintenanceConflict[];
      effectIds: string[];
    };

/**
 * What a return action asked of its late fee, and answered of it and of its receipt, kept
 * on its activity row: for its replay.
 */
async function recordedAction(
  tx: Transaction,
  reservationId: string,
  actionKey: string,
): Promise<{
  emailStatus: ReturnEmailStatus;
  lateFee: LateFeeCharge | null;
  lateFeeAsked: unknown;
}> {
  const rows = await tx
    .select({ metadata: reservationActivity.metadata })
    .from(reservationActivity)
    .where(
      and(
        eq(reservationActivity.reservationId, reservationId),
        eq(reservationActivity.activityType, "partial_return"),
      ),
    );
  const row = rows.find((candidate) => candidate.metadata?.actionKey === actionKey);
  const status = row?.metadata?.customerEmail;
  // As decided then, whatever the store changed since.
  const charge = lateFeeChargeSchema.safeParse(row?.metadata?.lateFee);
  return {
    emailStatus: RETURN_EMAIL_STATUSES.find((candidate) => candidate === status) ?? "not_requested",
    lateFee: charge.success ? charge.data : null,
    lateFeeAsked: row?.metadata?.lateFeeAsked,
  };
}

/**
 * Records a return action. Refuses, before anything is asked or written: a
 * reservation that is not the store's, one that is not ongoing, then each
 * line the action cannot give back (`planReturn`). The same `actionKey` sent
 * again answers what it recorded, writing and sending nothing; with other
 * lines, or another `lateFee`, it is refused. `confirm` is asked under the
 * locks; once it passes, the returns, the maintenance, the unit events, the
 * activity row and the customer's e-mail are written in one transaction.
 */
export async function recordReservationReturn(
  caller: ReturnCaller,
  request: RecordReturnRequest,
  options: { confirm?: ReturnConfirmStep<RecordReturnPreview> } = {},
) {
  const { storeId } = caller;
  const { id } = request;
  // A plain read first: a reservation that is not out is refused before any lock.
  const [current] = await db
    .select({ status: reservations.status })
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
  if (!current) throw reservationErrors.notFound(id);
  if (current.status !== "ongoing") throw reservationReturnErrors.notOngoing(id, current.status);
  // A downtime is the units' to declare: the same right as on the product page.
  if ((request.maintenanceUnitIds?.length ?? 0) > 0 && !caller.manageUnits) {
    throw platformErrors.permissionDenied("products:write");
  }

  const actionKey = request.actionKey ?? nanoid();
  let outcome: RecordOutcome;
  try {
    outcome = await runReservationChange({ reservationId: id, storeId }, async (tx) => {
      const locked = await readLocked(tx, id, storeId);
      if (!locked) return { kind: "not_found" };
      if (locked.status !== "ongoing") {
        throw reservationReturnErrors.notOngoing(id, locked.status);
      }
      const notify = request.notifyCustomer ?? true;

      // The same action, sent again: what it recorded, nothing more.
      const recorded = locked.items.flatMap((item) =>
        item.returns.filter((entry) => entry.actionKey === actionKey),
      );
      if (recorded.length > 0) {
        const { emailStatus, lateFee, lateFeeAsked } = await recordedAction(tx, id, actionKey);
        if (!sameAction(recorded, lateFeeAsked, request)) {
          throw reservationReturnErrors.actionReused(actionKey);
        }
        return {
          kind: "done",
          replayed: true,
          actionKey,
          returnedAt: recorded[0]?.returnedAt ?? new Date(),
          state: stateOf(locked),
          emailStatus,
          emailTo:
            emailStatus === "queued" && caller.customers ? (locked.customer?.email ?? null) : null,
          lateFee,
          maintenanceConflicts: [],
          effectIds: [],
        };
      }

      const planned = planReturn(locked, request);
      const unitIds = planned.flatMap((line) => line.units.map((unit) => unit.unitId)).sort();
      // The units, after the products and the reservation: the current identifier of each.
      const lockedUnits =
        unitIds.length > 0
          ? await tx
              .select({ id: productUnits.id, identifier: productUnits.identifier })
              .from(productUnits)
              .where(inArray(productUnits.id, unitIds))
              .orderBy(productUnits.id)
              .for("update")
          : [];
      const identifierOf = new Map(lockedUnits.map((unit) => [unit.id, unit.identifier]));
      const maintenanceUnitIds = new Set(request.maintenanceUnitIds ?? []);
      const maintenanceReason = request.maintenanceReason ?? "repair";
      const maintenanceNote = request.maintenanceNote?.trim() || null;
      // A test reservation holds no stock (TR1): its rehearsal never takes a
      // real unit out of service.
      if (maintenanceUnitIds.size > 0 && locked.isTest) {
        throw reservationReturnErrors.invalid("maintenance_on_test_reservation", {});
      }
      const returnedAt = wholeSecondNow();
      // A unit into maintenance from now: the other bookings that hold it
      // from then are named, as a downtime declared on the product page names
      // them, for the store to give them another unit.
      const maintenanceConflicts: MaintenanceConflict[] = [];
      for (const { item, units } of planned) {
        for (const unit of units) {
          if (!maintenanceUnitIds.has(unit.unitId)) continue;
          const conflicts = await getUnitConflicts(
            unit.unitId,
            { start: returnedAt, end: null },
            {
              storeId,
              executor: tx,
              pendingBlocksAvailability: locked.store.settings?.pendingBlocksAvailability,
              turnoverBufferMinutes: locked.store.settings?.turnoverBufferMinutes ?? 0,
              excludeReservationItemId: item.id,
            },
          );
          for (const conflict of conflicts) {
            maintenanceConflicts.push({
              unitId: unit.unitId,
              identifier: identifierOf.get(unit.unitId) ?? unit.identifier,
              reservationId: conflict.reservationId,
              reservationNumber: conflict.reservationNumber,
              startDate: conflict.startDate,
              endDate: conflict.endDate,
            });
          }
        }
      }

      const lateFee = await decideReturnLateFee(tx, storeId, id, {
        returnedAt,
        returning: new Map(
          planned.map(({ item, bulk, units }) => [item.id, bulk + units.length] as const),
        ),
        request: request.lateFee,
      });
      const lateFeeShown = lateFeeConfirmationOf(lateFee);
      const lateFeeCharge = lateFeeChargeOf(lateFee);
      const lateFeeAsked = lateFeeAskedOf(request);

      const emailStatus = emailStatusOf(caller, locked, notify);
      const messages: RecordReturnPreview["messages"] =
        emailStatus === "queued"
          ? [
              {
                message: PARTIAL_RETURN_MESSAGE,
                channel: "email",
                ...(caller.customers ? { to: locked.customer?.email } : {}),
              },
            ]
          : [];
      const name = customerName(locked);
      const lines = planned.map(({ item, bulk, units }) => ({
        line: item.id,
        product: nameOf(item),
        quantity: bulk + units.length,
        units: units.map((unit) => identifierOf.get(unit.unitId) ?? unit.identifier),
      }));
      const maintenanceUnits = planned.flatMap(({ units }) =>
        units.flatMap((unit) =>
          maintenanceUnitIds.has(unit.unitId)
            ? [identifierOf.get(unit.unitId) ?? unit.identifier]
            : [],
        ),
      );
      const preview: RecordReturnPreview = {
        summary: [
          `Record that ${lines
            .map(
              (line) =>
                `${line.quantity} × ${line.product}${line.units.length > 0 ? ` (${line.units.join(", ")})` : ""}`,
            )
            .join(
              ", ",
            )} came back from reservation #${locked.number}${caller.customers && name ? ` for ${name}` : ""}, before the rest. Its price, totals and deposit do not change.`,
          maintenanceUnits.length > 0
            ? `${maintenanceUnits.join(", ")} go into ${maintenanceReason} from now.`
            : null,
          maintenanceConflicts.length > 0
            ? `Other bookings hold them from then, and keep them until the store gives them another unit: ${maintenanceConflicts
                .map(
                  (conflict) =>
                    `${conflict.identifier} on reservation #${conflict.reservationNumber}`,
                )
                .join(", ")}.`
            : null,
          describeLateFee(lateFeeShown),
          messages.length > 0
            ? `${caller.customers && name ? `${name} (${locked.customer?.email})` : "The customer"} gets the return receipt by email.`
            : "No message goes to the customer.",
        ]
          .filter(Boolean)
          .join(" "),
        reservation: { id: locked.id, number: locked.number },
        customer:
          caller.customers && locked.customer ? { name, email: locked.customer.email } : null,
        lines,
        maintenance:
          maintenanceUnits.length > 0
            ? {
                units: maintenanceUnits,
                reason: maintenanceReason,
                conflicts: maintenanceConflicts.map((conflict) => ({
                  unit: conflict.identifier,
                  reservationId: conflict.reservationId,
                  reservationNumber: conflict.reservationNumber,
                })),
              }
            : null,
        lateFee: lateFeeShown,
        messages,
        recipientsHash: sha256(
          stableStringify({
            locale: locked.locale,
            to: messages.length > 0 ? (locked.customer?.email ?? null) : null,
          }),
        ),
        returnsHash: returnsHashOf(locked),
      };
      if (options.confirm) {
        const refusal = await options.confirm(preview, tx, null);
        // Committed: the preview stays recorded for its token.
        if (refusal) return { kind: "confirm", refusal };
      }

      const userId = personOf(caller);
      const unitEvents: Array<typeof productUnitEvents.$inferInsert> = [];
      const returnIds = new Map<string, string>();
      for (const { item, bulk, units } of planned) {
        const returnId = nanoid();
        returnIds.set(item.id, returnId);
        await tx.insert(reservationItemReturns).values({
          id: returnId,
          storeId,
          reservationId: id,
          reservationItemId: item.id,
          actionKey,
          quantity: bulk + units.length,
          returnedAt,
          returnedByUserId: userId,
        });
        for (const unit of units) {
          const identifier = identifierOf.get(unit.unitId) ?? unit.identifier;
          const event = { storeId, actorUserId: caller.userId, identifierSnapshot: identifier };
          let downtimeId: string | null = null;
          if (maintenanceUnitIds.has(unit.unitId)) {
            // Back damaged: out of the stock at once, until the store ends it.
            downtimeId = nanoid();
            await tx.insert(productUnitDowntimes).values({
              id: downtimeId,
              productUnitId: unit.unitId,
              storeId,
              reason: maintenanceReason,
              startsAt: returnedAt,
              endsAt: null,
              note: maintenanceNote,
              createdByUserId: caller.userId,
            });
            unitEvents.push(
              buildUnitEvent({
                productUnitId: unit.unitId,
                event: {
                  ...event,
                  type: "downtime_declared",
                  payload: {
                    downtimeId,
                    reason: maintenanceReason,
                    startsAt: returnedAt.toISOString(),
                    endsAt: null,
                    note: maintenanceNote,
                    reservationId: id,
                    reservationNumber: locked.number,
                  },
                },
              }),
            );
          }
          await tx.insert(reservationItemReturnUnits).values({
            id: nanoid(),
            returnId,
            productUnitId: unit.unitId,
            identifierSnapshot: identifier,
            downtimeId,
          });
          unitEvents.push(
            buildUnitEvent({
              productUnitId: unit.unitId,
              event: {
                ...event,
                type: "returned",
                payload: {
                  reservationId: id,
                  reservationNumber: locked.number,
                  reservationItemId: item.id,
                  returnId,
                  returnedAt: returnedAt.toISOString(),
                  maintenance: downtimeId !== null,
                },
              },
            }),
          );
        }
      }
      if (unitEvents.length > 0) await tx.insert(productUnitEvents).values(unitEvents);

      const after = await readLocked(tx, id, storeId);
      if (!after) return { kind: "not_found" };
      const state = stateOf(after);
      // What is still out to come back: the returnable lines (a consumable is used up).
      const outstanding = state.lines.filter((line) => line.returnable && line.outstanding > 0);
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: id,
        userId: caller.userId,
        activityType: "partial_return",
        metadata: {
          actor: activityActor(caller.transport),
          actionKey,
          returnedAt: returnedAt.toISOString(),
          lines: lines.map((line) => ({
            reservationItemId: line.line,
            product: line.product,
            quantity: line.quantity,
            units: line.units,
          })),
          stillOut: outstanding.map((line) => ({
            reservationItemId: line.reservationItemId,
            product: line.name,
            quantity: line.outstanding,
          })),
          ...(maintenanceUnits.length > 0
            ? {
                maintenance: {
                  units: maintenanceUnits,
                  reason: maintenanceReason,
                  conflicts: maintenanceConflicts.map((conflict) => ({
                    unit: conflict.identifier,
                    reservationId: conflict.reservationId,
                    reservationNumber: conflict.reservationNumber,
                  })),
                },
              }
            : {}),
          customerEmail: emailStatus,
          ...(lateFeeCharge ? { lateFee: lateFeeCharge } : {}),
          ...(lateFeeAsked ? { lateFeeAsked } : {}),
          ...(caller.credential.kind === "session"
            ? {}
            : { credential: { kind: caller.credential.kind, id: caller.credential.id } }),
        },
      });

      await writeReturnLateFee(tx, caller, lateFee, returnIds);

      const to = locked.customer?.email;
      const effectIds =
        emailStatus === "queued" && to
          ? await enqueueEffects(tx, storeId, [
              {
                type: "reservation.partialReturnEmail",
                orderingKey: `reservation:${id}:customer:email`,
                reservationId: id,
                customerId: locked.customerId,
                payload: {
                  storeId,
                  reservationId: id,
                  to,
                  actionKey,
                  returnedAt: returnedAt.toISOString(),
                  returned: lines.map((line) => ({
                    reservationItemId: line.line,
                    name: line.product,
                    quantity: line.quantity,
                    units: line.units,
                  })),
                  stillOut: outstanding.map((line) => ({
                    reservationItemId: line.reservationItemId,
                    name: line.name,
                    quantity: line.outstanding,
                  })),
                  endDate: locked.endDate.toISOString(),
                  depositHeld: Number(locked.depositAmount) > 0,
                  lateFeeCharged: lateFeeShown?.outcome === "applied",
                  locale: locked.locale,
                  userId: caller.userId,
                },
              },
            ])
          : [];
      return {
        kind: "done",
        replayed: false,
        actionKey,
        returnedAt,
        state,
        emailStatus,
        emailTo: emailStatus === "queued" && caller.customers ? (to ?? null) : null,
        lateFee: lateFeeCharge,
        maintenanceConflicts,
        effectIds,
      };
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    throw error;
  }

  if (outcome.kind === "not_found") throw reservationErrors.notFound(id);
  if (outcome.kind === "confirm") return raiseConfirmation(outcome.refusal);

  if (outcome.effectIds.length > 0) {
    try {
      caller.ports.dispatchEffects(outcome.effectIds);
    } catch (error) {
      // The row stays pending: the cron sends it.
      console.error("Dispatching the e-mail of a partial return failed:", error);
    }
  }
  if (!outcome.replayed) emitChanged(caller, id);
  const recorded = outcome.state.returns.filter((entry) => entry.actionKey === outcome.actionKey);
  return {
    ...outcome.state,
    actionKey: outcome.actionKey,
    replayed: outcome.replayed,
    returnedAt: outcome.returnedAt,
    recorded,
    customerEmail: { status: outcome.emailStatus, to: outcome.emailTo },
    lateFee: outcome.lateFee,
    maintenanceConflicts: outcome.maintenanceConflicts,
  };
}

type CancelOutcome =
  | { kind: "not_found" }
  | { kind: "confirm"; refusal: ConfirmationRefusal }
  | {
      kind: "done";
      state: ReturnState;
      effectIds: string[];
      cancelled: ReservationReturn;
      capacity: { overbooked: boolean; shortfalls: CapacityShortfall[] };
    };

/**
 * Undoes one return of an ongoing reservation. Refuses, before anything is
 * asked or written: a reservation that is not the store's or not ongoing, a
 * return it does not have or one already undone, then the stock's refusals
 * (`checkReturnCancellationInventory`). `confirm` is asked under the locks;
 * once it passes, the return is marked undone, with its unit events and the
 * activity row that records the stock verdict. It sends nothing.
 */
export async function cancelReservationReturn(
  caller: ReturnCaller,
  request: CancelReturnRequest,
  options: { confirm?: ReturnConfirmStep<CancelReturnPreview> } = {},
) {
  const { storeId } = caller;
  const { id, returnId } = request;
  const [current] = await db
    .select({ status: reservations.status })
    .from(reservations)
    .where(and(eq(reservations.id, id), eq(reservations.storeId, storeId)));
  if (!current) throw reservationErrors.notFound(id);
  if (current.status !== "ongoing") throw reservationReturnErrors.notOngoing(id, current.status);

  let outcome: CancelOutcome;
  try {
    outcome = await runReservationChange({ reservationId: id, storeId }, async (tx) => {
      const locked = await readLocked(tx, id, storeId);
      if (!locked) return { kind: "not_found" };
      if (locked.status !== "ongoing") {
        throw reservationReturnErrors.notOngoing(id, locked.status);
      }
      const item = locked.items.find((candidate) =>
        candidate.returns.some((entry) => entry.id === returnId),
      );
      const entry = item?.returns.find((candidate) => candidate.id === returnId);
      if (!item || !entry) throw reservationReturnErrors.notFound(returnId);
      if (entry.cancelledAt) throw reservationReturnErrors.alreadyCancelled(returnId);

      const unitIds = entry.units
        .flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : []))
        .sort();
      if (unitIds.length > 0) {
        await tx
          .select({ id: productUnits.id })
          .from(productUnits)
          .where(inArray(productUnits.id, unitIds))
          .orderBy(productUnits.id)
          .for("update");
      }

      // From now to the end, the reservation holds again what the return gave
      // back: to the end a live extension checkout holds, as every reader of
      // the stock counts it. An end already passed asks no stock, but its
      // units still cannot go back out while another booking or a downtime
      // holds them now.
      const now = wholeSecondNow();
      const window = {
        start: new Date(Math.max(now.getTime(), locked.startDate.getTime())),
        end: getReservationAvailabilityEnd(locked),
      };
      const allowOverbooking = request.allowOverbooking === true;
      const overrideTurnoverBuffer = request.overrideTurnoverBuffer === true;
      const stock =
        window.end > window.start
          ? await checkReturnCancellationInventory(tx, id, storeId, {
              returnId,
              productId: item.productId ?? "",
              unitIds,
              window,
              allowOverbooking,
              overrideTurnoverBuffer,
            })
          : null;
      if (!stock && unitIds.length > 0) {
        await checkReturnedUnitsNow(tx, {
          reservationItemId: item.id,
          units: entry.units.flatMap((unit) =>
            unit.productUnitId
              ? [{ productUnitId: unit.productUnitId, identifier: unit.identifierSnapshot }]
              : [],
          ),
          now,
          blockingStatuses: getBlockingReservationStatuses(
            locked.store.settings?.pendingBlocksAvailability ?? true,
          ),
          turnoverBufferMinutes: locked.store.settings?.turnoverBufferMinutes ?? 0,
        });
      }
      const bookedOver = stock?.bookedOver ?? [];
      const pastBuffer = stock?.pastBuffer ?? [];
      // The late fees that go with the return.
      const standingReturnId =
        locked.items
          .flatMap((candidate) => candidate.returns)
          .find(
            (candidate) =>
              candidate.id !== returnId &&
              candidate.actionKey === entry.actionKey &&
              candidate.cancelledAt === null,
          )?.id ?? null;
      const undoneFees = undoneLateFees(locked.lateFees, {
        returnId,
        standingReturnId,
        returnableLineIds: new Set(
          locked.items.filter(isReturnableLine).map((candidate) => candidate.id),
        ),
      });
      await refusePaidLateFees(tx, storeId, id, undoneFees);
      const lateFee = fromHundredths(
        undoneFees.cancelled.reduce((sum, fee) => sum + hundredthsOf(fee.amount), 0),
      );
      const returned = toReservationReturn(entry);
      const name = customerName(locked);
      const units = returned.units.map((unit) => unit.identifier);
      const preview: CancelReturnPreview = {
        summary: [
          `Undo the return of ${entry.quantity} × ${nameOf(item)}${units.length > 0 ? ` (${units.join(", ")})` : ""} recorded on ${entry.returnedAt.toISOString()} for reservation #${locked.number}${caller.customers && name ? ` (${name})` : ""}: it is held again until ${locked.endDate.toISOString()}. No message goes to the customer.`,
          hundredthsOf(lateFee) > 0
            ? `Its late fee of ${lateFee} is no longer owed; its next return computes it again.`
            : null,
          allowOverbooking
            ? bookedOver.length > 0
              ? `The stock cannot cover it, and it is held over the stock all the same: ${describeLines(bookedOver, "")}. The reservation's history records it.`
              : "The stock covers it: nothing is booked over it."
            : null,
          overrideTurnoverBuffer
            ? pastBuffer.length > 0
              ? `It fits the stock but not the ${stock?.turnoverBufferMinutes ?? 0}-minute turnover buffer, and is held all the same: ${describeLines(pastBuffer, " with the buffer")}. The reservation's history records it.`
              : "The turnover buffer stops nothing: nothing goes past it."
            : null,
        ]
          .filter(Boolean)
          .join(" "),
        reservation: { id: locked.id, number: locked.number },
        customer: caller.customers && locked.customer ? { name } : null,
        return: {
          id: entry.id,
          line: item.id,
          product: nameOf(item),
          quantity: entry.quantity,
          units,
          returnedAt: entry.returnedAt.toISOString(),
        },
        lateFee: hundredthsOf(lateFee) > 0 ? { amount: lateFee } : null,
        capacity: { overbooked: bookedOver.length > 0, shortfalls: bookedOver },
        overbooking: allowOverbooking ? { shortfalls: bookedOver } : null,
        turnoverBuffer: overrideTurnoverBuffer
          ? { shortfalls: pastBuffer, turnoverBufferMinutes: stock?.turnoverBufferMinutes ?? 0 }
          : null,
        returnsHash: returnsHashOf(locked),
      };
      if (options.confirm) {
        const presentation =
          allowOverbooking || overrideTurnoverBuffer ? undoReturnPresentation(preview) : null;
        const refusal = await options.confirm(preview, tx, presentation);
        if (refusal) return { kind: "confirm", refusal };
      }

      await tx
        .update(reservationItemReturns)
        .set({ cancelledAt: now, cancelledByUserId: personOf(caller) })
        .where(
          and(
            eq(reservationItemReturns.id, returnId),
            eq(reservationItemReturns.reservationId, id),
            isNull(reservationItemReturns.cancelledAt),
          ),
        );
      if (unitIds.length > 0) {
        await tx.insert(productUnitEvents).values(
          returned.units.flatMap((unit) =>
            unit.productUnitId
              ? [
                  buildUnitEvent({
                    productUnitId: unit.productUnitId,
                    event: {
                      storeId,
                      type: "return_cancelled",
                      actorUserId: caller.userId,
                      identifierSnapshot: unit.identifier,
                      payload: {
                        reservationId: id,
                        reservationNumber: locked.number,
                        reservationItemId: item.id,
                        returnId,
                        returnedAt: entry.returnedAt.toISOString(),
                      },
                    },
                  }),
                ]
              : [],
          ),
        );
      }
      const effectIds = await cancelReturnLateFee(tx, {
        storeId,
        reservationId: id,
        undone: undoneFees,
        standingReturnId,
        cancelledAt: now,
      });
      const overridden = bookedOver.length > 0 || pastBuffer.length > 0;
      await tx.insert(reservationActivity).values({
        id: nanoid(),
        reservationId: id,
        userId: caller.userId,
        activityType: "partial_return_cancelled",
        metadata: {
          actor: activityActor(caller.transport),
          returnId,
          actionKey: entry.actionKey,
          reservationItemId: item.id,
          product: nameOf(item),
          quantity: entry.quantity,
          units,
          returnedAt: entry.returnedAt.toISOString(),
          ...stock?.verdict.activityMetadata,
          // Held over the stock or past the buffer: by which key, grant or session.
          ...(overridden
            ? { credential: { kind: caller.credential.kind, id: caller.credential.id } }
            : {}),
        },
        createdAt: stock?.verdict.activityAt,
      });

      const after = await readLocked(tx, id, storeId);
      if (!after) return { kind: "not_found" };
      const state = stateOf(after);
      const cancelled = state.returns.find((candidate) => candidate.id === returnId);
      if (!cancelled) return { kind: "not_found" };
      return {
        kind: "done",
        state,
        effectIds,
        cancelled,
        capacity: { overbooked: bookedOver.length > 0, shortfalls: bookedOver },
      };
    });
  } catch (error) {
    if (isReservationChangeBusyError(error)) throw reservationErrors.busy(id);
    if (error instanceof ReservationUnitConflictError) {
      throw reservationReturnErrors.unitsUnavailable(error.conflicts);
    }
    if (error instanceof ReservationCapacityShortfallError) {
      throw reservationReturnErrors.insufficientCapacity(error.shortfalls);
    }
    if (error instanceof ReservationTurnoverBufferShortfallError) {
      throw reservationReturnErrors.turnoverBufferShortfall(error.shortfalls);
    }
    if (error instanceof ReservationInventoryError) {
      throw error.message === "errors.reservationNotFound"
        ? reservationErrors.notFound(id)
        : reservationErrors.itemsUnavailable(error.message);
    }
    throw error;
  }

  if (outcome.kind === "not_found") throw reservationErrors.notFound(id);
  if (outcome.kind === "confirm") return raiseConfirmation(outcome.refusal);
  if (outcome.effectIds.length > 0) caller.ports.dispatchEffects(outcome.effectIds);
  emitChanged(caller, id);
  return { ...outcome.state, cancelled: outcome.cancelled, capacity: outcome.capacity };
}

/** A reservation's returns and what each line still has out, as they stand. */
export async function listReservationReturns(storeId: string, id: string): Promise<ReturnState> {
  const reservation = await readLocked(db, id, storeId);
  if (!reservation) throw reservationErrors.notFound(id);
  return stateOf(reservation);
}

const describeLines = (shortfalls: readonly CapacityShortfall[], suffix: string) =>
  shortfalls
    .map(
      (shortfall) =>
        `${describeShortfallLine(shortfall)}, ${shortfall.requested} asked, ${shortfall.available} free${suffix}`,
    )
    .join("; ");

/** An effect must never fail a write that has committed. */
function emitChanged(caller: ReturnCaller, reservationId: string) {
  try {
    caller.ports.afterCommit({
      type: "reservation.returnsChanged",
      store: caller.store,
      reservationId,
    });
  } catch (error) {
    console.error("A reservation effect failed after its commit:", error);
  }
}
