import assert from "node:assert/strict";
import { test } from "node:test";

import { pageOfEvent } from "./processor-event";

test("an event names a page, in a form or in JSON", () => {
  assert.equal(pageOfEvent("id=tr_5B8cwPMGnU"), "tr_5B8cwPMGnU");
  assert.equal(
    pageOfEvent('{"event_type":"CHECKOUT_STATUS_CHANGED","id":"4e425463-3e1b"}'),
    "4e425463-3e1b",
  );
});

test("anything else names none", () => {
  for (const body of ["", "hello", "{", "[]", '{"id":7}', `id=${"a".repeat(5_000)}`]) {
    assert.equal(pageOfEvent(body), null);
  }
});
