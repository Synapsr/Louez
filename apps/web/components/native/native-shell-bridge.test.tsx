import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import React, { isValidElement } from "react";

// tsx loads the shared UI package through CommonJS with the classic JSX runtime.
Object.assign(globalThis, { React });

let pathname = "/dashboard";
mock.module("next/navigation", { namedExports: { usePathname: () => pathname } });

const session = {
  signedIn: true,
  userId: "u1",
  sessionKey: "session-1",
  storeId: "s1",
  storeUrl: null,
};
const labels = { fileFailed: "fileFailed" };

let NativeShellBridge: typeof import("./native-shell-bridge").NativeShellBridge;
let NativePageBridge: typeof import("./native-page-bridge").NativePageBridge;

before(async () => {
  ({ NativeShellBridge } = await import("./native-shell-bridge"));
  ({ NativePageBridge } = await import("./native-page-bridge"));
});

const bridgeAt = (path: string) => {
  pathname = path;
  const element = NativeShellBridge({ session, labels });
  return isValidElement(element) && element.type === NativePageBridge;
};

test("the bridge runs on the app's own pages", () => {
  for (const path of ["/dashboard", "/login", "/onboarding/store", "/handoffs/abc", "/terms"]) {
    assert.equal(bridgeAt(path), true, path);
  }
});

test("a storefront of the dashboard host gets no bridge", () => {
  for (const path of ["/velo-brest", "/velo-brest/catalog", "/partner/abc"]) {
    assert.equal(bridgeAt(path), false, path);
  }
});
