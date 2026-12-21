import assert from "node:assert/strict";
import { test } from "node:test";

import { nativeLinkComponents } from "./util.native-app";

test("the dashboard and the account deletion link open the app, with their sub-pages only", () => {
  assert.deepEqual(nativeLinkComponents(), [
    { "/": "/dashboard" },
    { "/": "/dashboard/*" },
    { "/": "/account/delete/confirm" },
    { "/": "/account/delete/confirm/*" },
  ]);
});
