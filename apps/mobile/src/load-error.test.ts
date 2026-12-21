import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPageFailure } from "./load-error";

describe("isPageFailure", () => {
  it("ignores navigations iOS cancelled itself", () => {
    for (const code of [-999, 102, 204]) {
      assert.equal(isPageFailure("ios", { code, domain: "WebKitErrorDomain" }), false);
    }
    assert.equal(isPageFailure("ios", { code: -1009, domain: "NSURLErrorDomain" }), true);
  });

  it("ignores aborted loads on Android", () => {
    assert.equal(isPageFailure("android", { code: -6, description: "net::ERR_ABORTED" }), false);
    assert.equal(
      isPageFailure("android", { code: -2, description: "net::ERR_INTERNET_DISCONNECTED" }),
      true,
    );
  });
});
