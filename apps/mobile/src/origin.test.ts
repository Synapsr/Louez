import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readBackendOrigin } from "./origin";

describe("readBackendOrigin", () => {
  it("accepts https origins for every build profile", () => {
    assert.equal(
      readBackendOrigin("https://app.louez.io", { dev: false, buildProfile: "production" }),
      "https://app.louez.io",
    );
    assert.equal(
      readBackendOrigin("https://app.louez.app", { dev: false, buildProfile: "testflight" }),
      "https://app.louez.app",
    );
  });

  it("allows loopback http in local and development release builds", () => {
    for (const buildProfile of ["local", "development", "development-simulator"]) {
      assert.equal(
        readBackendOrigin("http://localhost:3000", { dev: false, buildProfile }),
        "http://localhost:3000",
      );
      assert.equal(
        readBackendOrigin("http://127.0.0.1:3000", { dev: false, buildProfile }),
        "http://127.0.0.1:3000",
      );
    }
    assert.equal(
      readBackendOrigin("http://localhost:3000", { dev: true, buildProfile: "preview" }),
      "http://localhost:3000",
    );
  });

  it("rejects loopback http in preview, testflight and production release builds", () => {
    for (const buildProfile of ["preview", "testflight", "production", undefined]) {
      assert.throws(
        () => readBackendOrigin("http://localhost:3000", { dev: false, buildProfile }),
        /backendOrigin must use https/,
      );
    }
  });

  it("rejects non-loopback http even in local and development builds", () => {
    assert.throws(
      () => readBackendOrigin("http://192.168.1.20:3000", { dev: true, buildProfile: "local" }),
      /backendOrigin must use https/,
    );
    assert.throws(
      () => readBackendOrigin("http://app.louez.io", { dev: false, buildProfile: "development" }),
      /backendOrigin must use https/,
    );
  });

  it("rejects invalid origins or paths", () => {
    assert.throws(
      () =>
        readBackendOrigin("https://app.louez.io/dashboard", {
          dev: false,
          buildProfile: "production",
        }),
      /no valid backendOrigin/,
    );
    assert.throws(
      () => readBackendOrigin(undefined, { dev: false, buildProfile: "production" }),
      /no valid backendOrigin/,
    );
  });
});
