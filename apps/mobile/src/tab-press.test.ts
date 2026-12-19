import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decideTabPress, hapticForTabPress } from "./tab-press";

describe("decideTabPress", () => {
  it("opens the Create sheet without changing tab", () => {
    const decision = decideTabPress("create", "customers", false);
    assert.deepEqual(decision, { kind: "open-create" });
    assert.equal(hapticForTabPress(decision), "createPress");
  });

  it("selects another tab", () => {
    const decision = decideTabPress("reservations", "home", true);
    assert.deepEqual(decision, { kind: "select", tab: "reservations" });
    assert.equal(hapticForTabPress(decision), "tabSelect");
  });

  it("brings the active tab back to its root, then tells its page", () => {
    assert.deepEqual(decideTabPress("customers", "customers", false), {
      kind: "go-to-root",
      tab: "customers",
    });
    const decision = decideTabPress("customers", "customers", true);
    assert.deepEqual(decision, { kind: "reselect", tab: "customers" });
    assert.equal(hapticForTabPress(decision), "tabReselect");
  });
});
