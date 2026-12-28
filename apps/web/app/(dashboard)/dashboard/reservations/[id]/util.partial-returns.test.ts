import assert from "node:assert/strict";
import { test } from "node:test";

import type { ReservationReturn } from "@louez/api/contracts/reservations";
import { recordReservationReturnInput } from "@louez/api/contracts/reservation-returns";

import {
  EMPTY_SELECTION,
  buildRecordReturnInput,
  canReturnInPart,
  lineReturnState,
  maintenanceConflictNumbers,
  newReturnActionKey,
  partialReturnEmailOption,
  partialReturnReceipt,
  returnableLines,
  returnedSummary,
  selectedCount,
  setBulk,
  toggleMaintenance,
  toggleUnit,
  type PartialReturnItem,
} from "./util.partial-returns";

const returned = (
  entry: Partial<ReservationReturn> & Pick<ReservationReturn, "quantity">,
): ReservationReturn => ({
  id: "ret_1",
  reservationItemId: "line_chairs",
  actionKey: "action_000001",
  units: [],
  returnedAt: new Date("2030-06-02T10:00:00Z"),
  returnedByUserId: null,
  cancelledAt: null,
  cancelledByUserId: null,
  ...entry,
});

const unit = (productUnitId: string, identifier: string) => ({
  productUnitId,
  identifierSnapshot: identifier,
});

// Five chairs, three of them tracked units, two not given a unit yet.
const chairs: PartialReturnItem = {
  id: "line_chairs",
  quantity: 5,
  isCustomItem: false,
  productId: "chair",
  productSnapshot: { name: "Chair" },
  product: { name: "Chair (today)", stockKind: "returnable" },
  assignedUnits: [unit("u1", "C-01"), unit("u2", "C-02"), unit("u3", "C-03")],
  returns: [],
};

test("a line rented whole has everything out: its units one by one, the rest in bulk", () => {
  assert.deepEqual(lineReturnState(chairs), {
    id: "line_chairs",
    name: "Chair",
    quantity: 5,
    returnable: true,
    returned: 0,
    outstanding: 5,
    unitsOut: [
      { productUnitId: "u1", identifier: "C-01" },
      { productUnitId: "u2", identifier: "C-02" },
      { productUnitId: "u3", identifier: "C-03" },
    ],
    unitsBack: [],
    bulkOut: 2,
  });
});

test("standing returns take back their units and their bulk; an undone one gives nothing back", () => {
  const state = lineReturnState({
    ...chairs,
    returns: [
      returned({
        quantity: 2,
        units: [{ productUnitId: "u1", identifier: "C-01", downtimeId: null }],
      }),
      returned({
        id: "ret_2",
        quantity: 1,
        units: [{ productUnitId: "u2", identifier: "C-02", downtimeId: null }],
        cancelledAt: new Date("2030-06-02T11:00:00Z"),
      }),
    ],
  });
  assert.equal(state.returned, 2);
  assert.equal(state.outstanding, 3);
  assert.deepEqual(state.unitsBack, ["C-01"]);
  assert.deepEqual(
    state.unitsOut.map((entry) => entry.identifier),
    ["C-02", "C-03"],
  );
  // One of the two unassigned chairs came back in bulk with C-01.
  assert.equal(state.bulkOut, 1);
});

test("a consumable, an untracked product or a custom line never comes back in part", () => {
  for (const item of [
    { ...chairs, product: { name: "Wood", stockKind: "consumable" as const } },
    { ...chairs, product: { name: "Tent", stockKind: "untracked" as const } },
    { ...chairs, isCustomItem: true, productId: null, product: null },
  ]) {
    assert.equal(lineReturnState(item).returnable, false);
  }
  assert.equal(canReturnInPart("ongoing", [{ ...chairs, isCustomItem: true }]), false);
});

test("a partial return is offered only on an ongoing reservation with something still out", () => {
  assert.equal(canReturnInPart("ongoing", [chairs]), true);
  assert.equal(canReturnInPart("confirmed", [chairs]), false);
  assert.equal(canReturnInPart("completed", [chairs]), false);
  const allBack = { ...chairs, returns: [returned({ quantity: 5 })] };
  assert.equal(canReturnInPart("ongoing", [allBack]), false);
  assert.deepEqual(
    returnableLines([allBack, chairs]).map((line) => line.id),
    ["line_chairs"],
  );
});

test("a selection becomes one request line per line giving something back", () => {
  let selection = setBulk(EMPTY_SELECTION, "line_chairs", 2);
  selection = toggleUnit(selection, "line_chairs", "u1", true);
  selection = toggleUnit(selection, "line_tables", "t1", true);
  selection = toggleMaintenance(selection, "t1", true);
  selection = setBulk(selection, "line_empty", 0);
  assert.equal(selectedCount(selection), 4);

  const input = buildRecordReturnInput({
    reservationId: "res_1",
    actionKey: "action_000001",
    selection,
    notifyCustomer: true,
  });
  assert.deepEqual(input, {
    id: "res_1",
    actionKey: "action_000001",
    lines: [
      { reservationItemId: "line_chairs", quantity: 2, unitIds: ["u1"] },
      { reservationItemId: "line_tables", unitIds: ["t1"] },
    ],
    notifyCustomer: true,
    maintenanceUnitIds: ["t1"],
    maintenanceReason: "repair",
  });
  // The contract takes it as it is.
  assert.ok(recordReservationReturnInput.safeParse(input).success);
});

test("a unit unticked leaves the maintenance too", () => {
  let selection = toggleUnit(EMPTY_SELECTION, "line_chairs", "u1", true);
  selection = toggleMaintenance(selection, "u1", true);
  selection = toggleUnit(selection, "line_chairs", "u1", false);
  assert.deepEqual(selection.maintenance, []);
  assert.equal(selectedCount(selection), 0);
  const input = buildRecordReturnInput({
    reservationId: "res_1",
    actionKey: "action_000001",
    selection: toggleMaintenance(EMPTY_SELECTION, "u9", true),
    notifyCustomer: false,
  });
  assert.deepEqual(input.lines, []);
  assert.equal("maintenanceUnitIds" in input, false);
});

test("each opening draws a key the contract takes", () => {
  const first = newReturnActionKey();
  const second = newReturnActionKey();
  assert.notEqual(first, second);
  for (const key of [first, second]) {
    assert.ok(
      recordReservationReturnInput.safeParse({
        id: "res_1",
        actionKey: key,
        lines: [{ reservationItemId: "line_chairs", quantity: 1 }],
      }).success,
      key,
    );
  }
});

test("the receipt is offered when the store sends it and the customer has an address", () => {
  assert.equal(
    partialReturnEmailOption({ emailEnabled: true, customerEmail: "ada@example.com" }),
    "available",
  );
  assert.equal(
    partialReturnEmailOption({ emailEnabled: false, customerEmail: "ada@example.com" }),
    "turned_off",
  );
  assert.equal(partialReturnEmailOption({ emailEnabled: true, customerEmail: "" }), "no_email");
  assert.equal(partialReturnEmailOption({ emailEnabled: true, customerEmail: null }), "no_email");
});

test("a line's quantity cell counts what its standing returns gave back", () => {
  assert.equal(returnedSummary(chairs), null);
  assert.deepEqual(
    returnedSummary({
      ...chairs,
      returns: [
        returned({ quantity: 3 }),
        returned({ id: "ret_2", quantity: 1, cancelledAt: new Date() }),
      ],
    }),
    { returned: 3, quantity: 5 },
  );
  assert.equal(returnedSummary({ quantity: 2 }), null);
});

test("the bookings of a unit put into maintenance are each named once", () => {
  assert.equal(
    maintenanceConflictNumbers([
      { reservationNumber: "2030-0007" },
      { reservationNumber: "2030-0009" },
      { reservationNumber: "2030-0007" },
    ]),
    "#2030-0007, #2030-0009",
  );
});

test("the receipt a selection makes: what comes back by identifier, then what the returnable lines still have out", () => {
  const tent: PartialReturnItem = {
    ...chairs,
    id: "line_tent",
    quantity: 1,
    productSnapshot: { name: "Tent" },
    assignedUnits: [],
  };
  const gas: PartialReturnItem = {
    ...chairs,
    id: "line_gas",
    quantity: 2,
    productSnapshot: { name: "Gas" },
    product: { name: "Gas", stockKind: "consumable" },
    assignedUnits: [],
  };
  const returnedAt = new Date("2030-06-02T10:00:00Z");
  const endDate = new Date("2030-06-05T18:00:00Z");
  const selection = toggleUnit(
    setBulk(EMPTY_SELECTION, "line_chairs", 1),
    "line_chairs",
    "u2",
    true,
  );

  assert.deepEqual(
    partialReturnReceipt({
      items: [chairs, tent, gas],
      selection,
      endDate,
      depositHeld: true,
      returnedAt,
      lateFeeCharged: true,
    }),
    {
      returnedAt,
      returned: [{ name: "Chair", quantity: 2, units: ["C-02"] }],
      stillOut: [
        { name: "Chair", quantity: 3 },
        { name: "Tent", quantity: 1 },
      ],
      endDate,
      depositHeld: true,
      lateFeeCharged: true,
    },
  );
  assert.equal(
    partialReturnReceipt({
      items: [chairs],
      selection: EMPTY_SELECTION,
      endDate,
      depositHeld: false,
      returnedAt,
      lateFeeCharged: false,
    }),
    null,
  );
});
