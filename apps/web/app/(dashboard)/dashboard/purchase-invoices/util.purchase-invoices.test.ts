import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { resolveReceivedInvoiceStatus } from "./util.purchase-invoices";

describe("a supplier invoice's network status", () => {
  test("before any event, or handed over by the platform (fr:200–203), it is received", () => {
    for (const code of [null, "fr:200", "fr:201", "fr:202", "fr:203"]) {
      assert.equal(resolveReceivedInvoiceStatus(code).slug, "received", String(code));
    }
  });

  test("a code the inbox does not name is shown as is, never guessed", () => {
    assert.deepEqual(resolveReceivedInvoiceStatus("fr:299"), {
      code: "fr:299",
      slug: null,
      variant: "tertiary",
    });
  });
});
