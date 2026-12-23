import assert from "node:assert/strict";
import { test } from "node:test";

import { creationPickupDayUnbilled } from "./pickup-day-unbilled";

test("offered: the switch shows and sends the store's choice, else its rule's", () => {
  assert.deepEqual(creationPickupDayUnbilled({ offered: true, chosen: null, byRule: true }), {
    shown: true,
    sent: true,
  });
  assert.deepEqual(creationPickupDayUnbilled({ offered: true, chosen: false, byRule: true }), {
    shown: false,
    sent: false,
  });
});

test("not offered and untouched: nothing is sent, the server applies the store's rule", () => {
  // Only hourly, half-day or flat-rate lines: the pickup day changes no price.
  assert.deepEqual(creationPickupDayUnbilled({ offered: false, chosen: null, byRule: true }), {
    shown: false,
    sent: undefined,
  });
  assert.deepEqual(creationPickupDayUnbilled({ offered: false, chosen: null, byRule: false }), {
    shown: false,
    sent: undefined,
  });
});

test("not offered any more after the store chose: its choice is sent", () => {
  assert.deepEqual(creationPickupDayUnbilled({ offered: false, chosen: true, byRule: false }), {
    shown: false,
    sent: true,
  });
});
