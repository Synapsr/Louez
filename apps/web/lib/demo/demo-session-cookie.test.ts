import assert from "node:assert/strict";
import { test } from "node:test";

import { parseDemoSessionCookie } from "./demo-session-cookie";

test("the demo cookie accepts existing sessions and refuses anything else", () => {
  const value = {
    vertical: "ski" as const,
    storeId: "abcDEF123_-xyz",
    visitorId: "abcDEF123_-xyz",
  };
  assert.deepEqual(parseDemoSessionCookie("ski.abcDEF123_-xyz.abcDEF123_-xyz"), value);
  for (const raw of [
    undefined,
    "",
    "ski",
    "surf.abc.def",
    "ski.abc",
    "ski.abc.def.ghi",
    "ski.a b.c",
    "ski.<script>.x",
  ]) {
    assert.equal(parseDemoSessionCookie(raw), null, String(raw));
  }
});
