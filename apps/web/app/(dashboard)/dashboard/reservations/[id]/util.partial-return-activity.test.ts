import assert from "node:assert/strict";
import { test } from "node:test";

import { partialReturnActivityView } from "./util.partial-return-activity";

test("a partial return's row reads as what came back, what is still out and the email", () => {
  assert.deepEqual(
    partialReturnActivityView("partial_return", {
      actor: "store_user",
      actionKey: "action_000001",
      returnedAt: "2030-06-02T10:00:00.000Z",
      lines: [
        {
          reservationItemId: "line_chairs",
          product: "Chair",
          quantity: 3,
          units: ["C-01", "C-02"],
        },
        { reservationItemId: "line_tables", product: "Table", quantity: 1, units: [] },
      ],
      stillOut: [{ reservationItemId: "line_chairs", product: "Chair", quantity: 2 }],
      maintenance: { units: ["C-02"], reason: "repair" },
      customerEmail: "queued",
    }),
    {
      kind: "returned",
      returned: ["3 × Chair (C-01, C-02)", "1 × Table"],
      stillOut: ["2 × Chair"],
      maintenance: ["C-02"],
      email: "queued",
    },
  );
});

test("a row of an unexpected shape shows only what it can", () => {
  assert.deepEqual(
    partialReturnActivityView("partial_return", {
      lines: [{ product: 4, quantity: "3" }, null],
      stillOut: "everything",
      customerEmail: "sent_by_pigeon",
    }),
    { kind: "returned", returned: [], stillOut: [], maintenance: [], email: null },
  );
  assert.equal(partialReturnActivityView("partial_return", null), null);
  assert.equal(partialReturnActivityView("modified", { lines: [] }), null);
});

test("a return undone reads as its line and when it had come back", () => {
  const view = partialReturnActivityView("partial_return_cancelled", {
    returnId: "ret_1",
    product: "Chair",
    quantity: 2,
    units: ["C-01"],
    returnedAt: "2030-06-02T10:00:00.000Z",
    overbooked: true,
  });
  assert.deepEqual(view, {
    kind: "cancelled",
    line: "2 × Chair (C-01)",
    returnedAt: new Date("2030-06-02T10:00:00.000Z"),
  });
  assert.equal(partialReturnActivityView("partial_return_cancelled", { product: "Chair" }), null);
});
