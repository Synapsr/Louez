import type { LateFeeRequestInput } from "@louez/api/contracts/late-fees";
import type { recordReservationReturnInput } from "@louez/api/contracts/reservation-returns";
import type { ReservationReturn } from "@louez/api/contracts/reservations";
import { nanoid } from "nanoid";
import type { PartialReturnDetails } from "@/lib/email/compose";
import type { z } from "zod";

/**
 * Partial returns as the reservation's page reads them: what each line still
 * has out, what may come back now, and the request a selection makes. The
 * same arithmetic as the service (packages/api services/reservation-returns.ts),
 * which decides: tracked units come back one by one, the quantity no unit
 * names comes back in bulk, and a return undone gives nothing back.
 */

/** A reservation line, as `reservations.get` returns it. */
export interface PartialReturnItem {
  id: string;
  quantity: number;
  isCustomItem: boolean;
  productId: string | null;
  productSnapshot: { name: string } | null;
  product: { name: string; stockKind: "returnable" | "consumable" | "untracked" } | null;
  assignedUnits: ReadonlyArray<{ productUnitId: string | null; identifierSnapshot: string }>;
  /** Absent on a reservation read before returns existed (a landing demo's). */
  returns?: readonly ReservationReturn[];
}

/** What a line has given back and still has out. */
export interface LineReturnState {
  id: string;
  name: string;
  quantity: number;
  /** A returnable product's line: only it comes back in part. */
  returnable: boolean;
  /** What its standing returns gave back. */
  returned: number;
  /** What is still out. */
  outstanding: number;
  /** Its tracked units still out, each coming back on its own. */
  unitsOut: Array<{ productUnitId: string; identifier: string }>;
  /** Its tracked units already back. */
  unitsBack: string[];
  /** How many of what is still out no tracked unit names: the most that comes back in bulk. */
  bulkOut: number;
}

/** A line's name as it was booked, else its product's today. */
export const lineName = (item: {
  productSnapshot?: { name?: string } | null;
  product?: { name: string } | null;
}) => item.productSnapshot?.name || item.product?.name || "";

/** The returns of a line that stand: an undone one gives nothing back. */
export const standingReturns = (item: Pick<PartialReturnItem, "returns">) =>
  (item.returns ?? []).filter((entry) => entry.cancelledAt === null);

export function lineReturnState(item: PartialReturnItem): LineReturnState {
  const standing = standingReturns(item);
  const backUnitIds = new Set(
    standing.flatMap((entry) =>
      entry.units.flatMap((unit) => (unit.productUnitId ? [unit.productUnitId] : [])),
    ),
  );
  const returned = standing.reduce((sum, entry) => sum + entry.quantity, 0);
  const bulkBack = returned - backUnitIds.size;
  const assigned = item.assignedUnits.flatMap((unit) =>
    unit.productUnitId
      ? [{ productUnitId: unit.productUnitId, identifier: unit.identifierSnapshot }]
      : [],
  );
  const outstanding = Math.max(0, item.quantity - returned);
  const unitsOut = assigned.filter((unit) => !backUnitIds.has(unit.productUnitId));
  return {
    id: item.id,
    name: lineName(item),
    quantity: item.quantity,
    returnable:
      !item.isCustomItem && item.productId !== null && item.product?.stockKind === "returnable",
    returned,
    outstanding,
    unitsOut,
    unitsBack: assigned
      .filter((unit) => backUnitIds.has(unit.productUnitId))
      .map((unit) => unit.identifier),
    bulkOut: Math.max(
      0,
      Math.min(item.quantity - assigned.length - bulkBack, outstanding - unitsOut.length),
    ),
  };
}

/** The lines that can give something back now: returnable, with something still out. */
export const returnableLines = (items: readonly PartialReturnItem[]) =>
  items.map(lineReturnState).filter((line) => line.returnable && line.outstanding > 0);

/** Whether the page offers a partial return: an ongoing reservation with something to give back. */
export const canReturnInPart = (status: string, items: readonly PartialReturnItem[]) =>
  status === "ongoing" && returnableLines(items).length > 0;

/** What the store ticked: per line, the bulk quantity and the units; the units put into maintenance. */
export interface PartialReturnSelection {
  bulk: Readonly<Record<string, number>>;
  units: Readonly<Record<string, readonly string[]>>;
  maintenance: readonly string[];
}

export const EMPTY_SELECTION: PartialReturnSelection = { bulk: {}, units: {}, maintenance: [] };

/** How many units the selection gives back. */
export const selectedCount = (selection: PartialReturnSelection) =>
  Object.values(selection.bulk).reduce((sum, quantity) => sum + quantity, 0) +
  Object.values(selection.units).reduce((sum, units) => sum + units.length, 0);

export function toggleUnit(
  selection: PartialReturnSelection,
  lineId: string,
  unitId: string,
  selected: boolean,
): PartialReturnSelection {
  const current = selection.units[lineId] ?? [];
  return {
    ...selection,
    units: {
      ...selection.units,
      [lineId]: selected
        ? [...current.filter((id) => id !== unitId), unitId]
        : current.filter((id) => id !== unitId),
    },
    // A unit that does not come back goes into no maintenance.
    maintenance: selected
      ? selection.maintenance
      : selection.maintenance.filter((id) => id !== unitId),
  };
}

export const setBulk = (
  selection: PartialReturnSelection,
  lineId: string,
  quantity: number,
): PartialReturnSelection => ({
  ...selection,
  bulk: { ...selection.bulk, [lineId]: Math.max(0, Math.floor(quantity)) },
});

export const toggleMaintenance = (
  selection: PartialReturnSelection,
  unitId: string,
  damaged: boolean,
): PartialReturnSelection => ({
  ...selection,
  maintenance: damaged
    ? [...selection.maintenance.filter((id) => id !== unitId), unitId]
    : selection.maintenance.filter((id) => id !== unitId),
});

type RecordReturnInput = z.input<typeof recordReservationReturnInput>;

/** How many of each line a selection gives back, for the lateness it is charged. */
export const returnedQuantities = (selection: PartialReturnSelection) =>
  [...new Set([...Object.keys(selection.bulk), ...Object.keys(selection.units)])]
    .map((reservationItemId) => ({
      reservationItemId,
      quantity:
        (selection.bulk[reservationItemId] ?? 0) +
        (selection.units[reservationItemId] ?? []).length,
    }))
    .filter((line) => line.quantity > 0);

/** The request a selection makes: one entry per line giving something back. */
export function buildRecordReturnInput(params: {
  reservationId: string;
  actionKey: string;
  selection: PartialReturnSelection;
  notifyCustomer: boolean;
  /** What the store decided of the late fee, when the reservation keeps a rule. */
  lateFee?: LateFeeRequestInput;
}): RecordReturnInput {
  const { selection } = params;
  const lineIds = [...new Set([...Object.keys(selection.bulk), ...Object.keys(selection.units)])];
  const lines = lineIds.flatMap((reservationItemId) => {
    const quantity = selection.bulk[reservationItemId] ?? 0;
    const unitIds = [...(selection.units[reservationItemId] ?? [])];
    return quantity + unitIds.length > 0
      ? [
          {
            reservationItemId,
            ...(quantity > 0 ? { quantity } : {}),
            ...(unitIds.length > 0 ? { unitIds } : {}),
          },
        ]
      : [];
  });
  const returnedUnitIds = new Set(lines.flatMap((line) => line.unitIds ?? []));
  const maintenanceUnitIds = selection.maintenance.filter((unitId) => returnedUnitIds.has(unitId));
  return {
    id: params.reservationId,
    actionKey: params.actionKey,
    lines,
    notifyCustomer: params.notifyCustomer,
    ...(params.lateFee ? { lateFee: params.lateFee } : {}),
    ...(maintenanceUnitIds.length > 0
      ? { maintenanceUnitIds, maintenanceReason: "repair" as const }
      : {}),
  };
}

/**
 * The receipt the customer would get for a selection, as the service writes it
 * (packages/api services/reservation-returns.ts): the lines coming back in the
 * request's order, each tracked unit by its identifier, then what the
 * returnable lines still have out. Null while nothing is ticked.
 */
export function partialReturnReceipt(params: {
  items: readonly PartialReturnItem[];
  selection: PartialReturnSelection;
  endDate: Date;
  depositHeld: boolean;
  returnedAt: Date;
  /** The return charges a late fee. */
  lateFeeCharged: boolean;
}): PartialReturnDetails | null {
  const states = new Map(params.items.map((item) => [item.id, lineReturnState(item)]));
  const { lines } = buildRecordReturnInput({
    reservationId: "",
    actionKey: "",
    selection: params.selection,
    notifyCustomer: false,
  });
  const returned = lines.flatMap((line) => {
    const state = states.get(line.reservationItemId);
    if (!state) return [];
    const identifiers = new Map(
      state.unitsOut.map((unit) => [unit.productUnitId, unit.identifier]),
    );
    const unitIds = line.unitIds ?? [];
    return [
      {
        id: state.id,
        name: state.name,
        quantity: (line.quantity ?? 0) + unitIds.length,
        units: unitIds.map((unitId) => identifiers.get(unitId) ?? unitId),
      },
    ];
  });
  if (returned.length === 0) return null;
  const back = new Map(returned.map((line) => [line.id, line.quantity]));
  const stillOut = [...states.values()].flatMap((state) => {
    const quantity = state.outstanding - (back.get(state.id) ?? 0);
    return state.returnable && quantity > 0 ? [{ name: state.name, quantity }] : [];
  });
  return {
    returnedAt: params.returnedAt,
    returned: returned.map(({ name, quantity, units }) => ({ name, quantity, units })),
    stillOut,
    endDate: params.endDate,
    depositHeld: params.depositHeld,
    lateFeeCharged: params.lateFeeCharged,
  };
}

/**
 * The other bookings that hold a unit put into maintenance, each named once by
 * its number, for the store to give them another unit.
 */
export const maintenanceConflictNumbers = (
  conflicts: ReadonlyArray<{ reservationNumber: string }>,
) => [...new Set(conflicts.map((conflict) => `#${conflict.reservationNumber}`))].join(", ");

/**
 * The key of one return action: one per opening of the dialog, so a double
 * click or a retry records it, and e-mails the customer, once.
 */
export const newReturnActionKey = () => nanoid();

/** Whether the customer can get the receipt, and why not. */
export type PartialReturnEmailOption = "available" | "turned_off" | "no_email";

export const partialReturnEmailOption = (params: {
  /** The store's “partial return” e-mail is on (Settings > Notifications). */
  emailEnabled: boolean;
  customerEmail: string | null | undefined;
}): PartialReturnEmailOption =>
  !params.emailEnabled ? "turned_off" : !params.customerEmail ? "no_email" : "available";

/** What a line's quantity cell says of its returns; null when none stands. */
export function returnedSummary(item: Pick<PartialReturnItem, "quantity" | "returns">) {
  const returned = standingReturns(item).reduce((sum, entry) => sum + entry.quantity, 0);
  return returned > 0 ? { returned, quantity: item.quantity } : null;
}
